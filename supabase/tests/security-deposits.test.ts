// @vitest-environment node
/**
 * WP5 Security Deposit Management.
 *
 * The existing architecture already separated deposits from revenue, kept an
 * authoritative held balance and refused over-refunds. What is new here is
 * applying a held deposit to a charge, authorizing a release without paying it,
 * and the gross figures that let the desk tell those apart.
 *
 * These run on the repository's PGlite harness, which replays the real ordered
 * migrations. PGlite is one connection, so genuinely concurrent behaviour is
 * verified separately with independent PostgreSQL sessions. Nothing here is
 * manual acceptance.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2034, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(periodCursor)
  periodCursor += (days + 2) * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

async function freshVehicle(): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Deposit', $2, 'EUR', 5000) returning id`,
    [organizationId, `DEP-${String(seq).padStart(4, '0')}`],
  )
  return row!.id
}

async function makeRental(depositMinor = 20_000, status = 'reserved'): Promise<string> {
  if (status === 'reserved') {
    await db.sql(
      `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
      [organizationId, depositMinor],
    )
  }
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', $6::public.rental_status,
             $7, 0, 5000)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, status, depositMinor],
  )
  return row!.id
}

/** A hire charge, so the rental has something outstanding to settle. */
async function addCharge(rentalId: string, amount = 15_000): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, is_taxable)
     values ($1, $2, 'base_rental', 'Hire', 1, $3, $3, false)
     returning id`,
    [organizationId, rentalId, amount],
  )
  return row!.id
}

const collect = (rentalId: string, amount: number, userId = staffId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [rentalId, amount]),
  )

/**
 * Refunding a deposit the only way the system now permits: authorize the
 * return, then record the refund against that authorization.
 *
 * RC-UAT-008. Owner UAT found that Record refund could be completed without
 * Authorize return ever having happened, and the money left. The approval is a
 * prerequisite now, so a test that wants a refund has to obtain one first --
 * which is the point, and is why this helper is two calls rather than one.
 */
const refund = async (rentalId: string, amount: number, userId = ownerId) => {
  const [release] = await db.asUser(userId, (s) =>
    s.sql<{ id: string }>(
      `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
      [rentalId, amount],
    ),
  )
  await db.asUser(userId, (s) =>
    s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
  )
}

/** The route the owner's UAT took. It is refused now, by every writer. */
const refundWithoutAuthorization = (rentalId: string, amount: number, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_record_payment($1, $2, 'outbound', 'deposit')`, [rentalId, amount]),
  )

const apply = (rentalId: string, amount: number, lineId: string, userId = ownerId, key?: string) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_apply_deposit($1, $2, $3, 'Damage', $4::uuid)`, [
      rentalId,
      amount,
      lineId,
      key ?? null,
    ]),
  )

type Position = {
  required_minor: number
  collected_minor: number
  applied_minor: number
  refunded_minor: number
  held_minor: number
  outstanding_minor: number
  release_pending_minor: number
  available_minor: number
  settlement: string
}

async function position(rentalId: string): Promise<Position> {
  const [row] = await db.sql<Position>(`select * from app.rental_deposit_position($1)`, [rentalId])
  return row!
}

const n = (value: number | string) => Number(value)

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'owner@deposits.test',
    fullName: 'Deposit Owner',
    organizationName: 'Deposit Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@deposits.test', fullName: 'Deposit Staff' })
  staffId = staff.userId
  await db.sql(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'staff')`,
    [organizationId, staffId],
  )

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Dep', 'Osit', 'dep@osit.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id
  vehicleId = await freshVehicle()
})

afterAll(async () => {
  await db?.close()
})

describe('the deposit position', () => {
  it('reports a rental with no deposit requirement', async () => {
    const rental = await makeRental(0)
    const p = await position(rental)
    expect(n(p.required_minor)).toBe(0)
    expect(n(p.collected_minor)).toBe(0)
    expect(p.settlement).toBe('not_required')
  })

  it('reports a required but uncollected deposit', async () => {
    const rental = await makeRental(20_000)
    const p = await position(rental)
    expect(n(p.required_minor)).toBe(20_000)
    expect(n(p.outstanding_minor)).toBe(20_000)
    expect(p.settlement).toBe('not_collected')
  })

  it('reports a partial collection', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 8_000)
    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(8_000)
    expect(n(p.held_minor)).toBe(8_000)
    expect(n(p.outstanding_minor)).toBe(12_000)
    expect(p.settlement).toBe('partially_collected')
  })

  it('reports a full collection', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(20_000)
    expect(n(p.outstanding_minor)).toBe(0)
    expect(p.settlement).toBe('held')
  })

  it('adds up multiple collections', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 5_000)
    await collect(rental, 7_000)
    await collect(rental, 8_000)
    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(20_000)
    expect(n(p.outstanding_minor)).toBe(0)
  })
})

describe('outstanding is measured against what was collected, not what is held', () => {
  it('does not ask for the deposit again after a legitimate refund', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await refund(rental, 20_000)

    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(20_000)
    expect(n(p.refunded_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(0)
    // The defect this replaces would have reported 20,000 outstanding here and
    // invited the desk to take a deposit it had deliberately returned.
    expect(n(p.outstanding_minor)).toBe(0)
    expect(p.settlement).toBe('fully_refunded')
  })

  it('does not ask for the deposit again after a deduction', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await apply(rental, 15_000, charge)

    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(20_000)
    expect(n(p.applied_minor)).toBe(15_000)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(5_000)
    expect(n(p.outstanding_minor)).toBe(0)
  })
})

describe('applying a deposit to a charge', () => {
  it('settles the charge and reduces the held deposit, in one transaction', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)

    const [before] = await db.sql<{ balance_due_minor: number; deposit_held_minor: number }>(
      `select balance_due_minor, deposit_held_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(before!.balance_due_minor)).toBe(15_000)

    await apply(rental, 15_000, charge)

    const [after] = await db.sql<{ balance_due_minor: number; deposit_held_minor: number }>(
      `select balance_due_minor, deposit_held_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(after!.balance_due_minor)).toBe(0)
    expect(n(after!.deposit_held_minor)).toBe(5_000)
  })

  it('writes exactly two linked payments and nothing else', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await apply(rental, 10_000, charge)

    const rows = await db.sql<{
      direction: string
      purpose: string
      amount_minor: number
      deposit_transfer_id: string | null
      settles_line_item_id: string | null
    }>(
      `select direction, purpose, amount_minor, deposit_transfer_id, settles_line_item_id
         from public.payments where rental_id = $1 and deposit_transfer_id is not null
        order by direction`,
      [rental],
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]!.deposit_transfer_id).toBe(rows[1]!.deposit_transfer_id)
    expect(rows.every((r) => r.settles_line_item_id === charge)).toBe(true)
    expect(rows.map((r) => `${r.direction}/${r.purpose}`).sort()).toEqual([
      'inbound/rental_charge',
      'outbound/deposit',
    ])
  })

  it('leaves the charge line and its tax untouched', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    const [before] = await db.sql(
      `select amount_minor, quantity, unit_amount_minor, is_taxable from public.rental_line_items where id = $1`,
      [charge],
    )
    await apply(rental, 10_000, charge)
    const [after] = await db.sql(
      `select amount_minor, quantity, unit_amount_minor, is_taxable from public.rental_line_items where id = $1`,
      [charge],
    )
    expect(after).toEqual(before)
  })

  it('supports a partial deduction', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await apply(rental, 6_000, charge)

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(6_000)
    expect(n(p.held_minor)).toBe(14_000)
    expect(p.settlement).toBe('partially_applied')
  })

  it('refuses more than the held deposit', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 5_000)
    await db.expectRejection(
      () => apply(rental, 10_000, charge),
      /only .* is available from the deposit/i,
    )
  })

  it('refuses more than the outstanding balance, even when the charge allows it', async () => {
    /*
     * The charge is large enough that its own ceiling does not bind, and most
     * of the rental has already been paid in the ordinary way, so the limit
     * that must fire is the rental's outstanding balance.
     */
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 20_000)
    await collect(rental, 50_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_record_payment($1, 18000, 'inbound', 'rental_charge')`, [rental]),
    )

    const [row] = await db.sql<{ balance_due_minor: number }>(
      `select balance_due_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(row!.balance_due_minor)).toBe(2_000)

    await db.expectRejection(() => apply(rental, 10_000, charge), /only .* is outstanding/i)
  })

  it('refuses a charge that belongs to another rental', async () => {
    const rental = await makeRental(20_000)
    const other = await makeRental(20_000)
    const foreign = await addCharge(other, 10_000)
    await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await db.expectRejection(() => apply(rental, 5_000, foreign), /not on this rental/i)
  })

  it('refuses a charge that has been reversed', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    // A charge is reversed by a counter-line, not by a flag.
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable, reverses_line_item_id, reversal_reason)
       values ($1, $2, 'base_rental', 'Reversal', 1, -10000, -10000, false, $3, 'Keyed in error')`,
      [organizationId, rental, charge],
    )
    await db.expectRejection(() => apply(rental, 5_000, charge), /reversed/i)
  })

  it('treats a repeated request as the same deduction', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    const key = '11111111-2222-3333-4444-555555555555'
    await apply(rental, 5_000, charge, ownerId, key)
    await apply(rental, 5_000, charge, ownerId, key)

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(5_000)
  })
})

describe('a deduction cannot be counterfeited or half-undone', () => {
  it('refuses a client writing the transfer link directly', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(
            `insert into public.payments
               (organization_id, rental_id, direction, method, amount_minor, currency,
                purpose, deposit_transfer_id, settles_line_item_id)
             values ($1, $2, 'outbound', 'other', 1000, 'EUR', 'deposit', gen_random_uuid(), $3)`,
            [organizationId, rental, charge],
          ),
        ),
      /not by writing a payment/i,
    )
  })

  it('refuses voiding one side of a deduction', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await apply(rental, 10_000, charge)

    const [leg] = await db.sql<{ id: string }>(
      `select id from public.payments
        where rental_id = $1 and deposit_transfer_id is not null and direction = 'outbound'`,
      [rental],
    )
    await db.expectRejection(
      () => db.sql(`update public.payments set voided_at = now() where id = $1`, [leg!.id]),
      /reversed as a whole/i,
    )
  })

  it('reverses both sides together', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await apply(rental, 10_000, charge)

    const [row] = await db.sql<{ deposit_transfer_id: string }>(
      `select distinct deposit_transfer_id from public.payments
        where rental_id = $1 and deposit_transfer_id is not null`,
      [rental],
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_reverse_deposit_application($1, 'Keyed in error')`, [
        row!.deposit_transfer_id,
      ]),
    )

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)

    const [rental_row] = await db.sql<{ balance_due_minor: number }>(
      `select balance_due_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(rental_row!.balance_due_minor)).toBe(10_000)
  })
})

describe('authorizing a release is not refunding it', () => {
  const authorize = (rentalId: string, amount: number, userId = ownerId) =>
    db.asUser(userId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
        [rentalId, amount],
      ),
    )

  it('reserves funds without reporting a refund', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await authorize(rental, 12_000)

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)
    expect(n(p.release_pending_minor)).toBe(12_000)
    expect(n(p.available_minor)).toBe(8_000)
    expect(p.settlement).toBe('release_pending')
  })

  it('stops reserved funds being deducted as well', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await authorize(rental, 15_000)

    await db.expectRejection(
      () => apply(rental, 10_000, charge),
      /only .* is available from the deposit/i,
    )
  })

  it('refuses authorizing more than is available', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 10_000)
    await authorize(rental, 10_000)
    await db.expectRejection(
      () => authorize(rental, 1_000),
      /only .* is available from the deposit/i,
    )
  })

  it('records the refund only when it is settled', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 12_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'bank_transfer')`, [release!.id]),
    )

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(12_000)
    expect(n(p.held_minor)).toBe(8_000)
    expect(n(p.release_pending_minor)).toBe(0)
  })

  it('releases the reservation when an authorization is cancelled', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 12_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_cancel_deposit_release($1, 'Customer changed their mind')`, [
        release!.id,
      ]),
    )

    const p = await position(rental)
    expect(n(p.available_minor)).toBe(20_000)
    expect(n(p.release_pending_minor)).toBe(0)
    expect(n(p.refunded_minor)).toBe(0)
  })

  it('refuses paying an authorization twice', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 5_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
        ),
      /already been paid/i,
    )
  })
})

describe('authorization and tenancy', () => {
  it('refuses a staff member to forge the held balance on an existing rental', async () => {
    const rental = await makeRental(20_000)

    await db.asUser(staffId, async (session) => {
      // A caller-controlled custom GUC must not impersonate the trusted
      // payment synchronization path.
      await session.sql(`select set_config('app.payment_sync', 'on', false)`)
      await session.sql(`update public.rentals set deposit_held_minor = 12_345 where id = $1`, [
        rental,
      ])
      await session.sql(`select set_config('app.payment_sync', '', false)`)
    })

    const [row] = await db.sql<{ deposit_held_minor: number }>(
      `select deposit_held_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(row!.deposit_held_minor)).toBe(0)
  })

  it('refuses direct staff changes to lifecycle actor attribution', async () => {
    const rental = await makeRental(20_000)

    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(
            `update public.rentals
                set pickup_recorded_by = $2,
                    return_recorded_by = $2,
                    cancelled_by = $2
              where id = $1`,
            [rental, ownerId],
          ),
        ),
      /cancellation actor.*set by the action/i,
    )

    const [row] = await db.sql<{
      pickup_recorded_by: string | null
      return_recorded_by: string | null
      cancelled_by: string | null
    }>(
      `select pickup_recorded_by, return_recorded_by, cancelled_by
         from public.rentals where id = $1`,
      [rental],
    )
    expect(row).toEqual({ pickup_recorded_by: null, return_recorded_by: null, cancelled_by: null })
  })

  it('does not accept a forged held balance on a direct staff rental insert', async () => {
    const period = nextPeriod()
    const [row] = await db.asUser(staffId, (session) =>
      session.sql<{ id: string }>(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
            deposit_minor, deposit_held_minor, daily_rate_minor)
         values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'draft',
                 20_000, 12_345, 5_000)
         returning id`,
        [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
      ),
    )
    const [created] = await db.sql<{ deposit_held_minor: number }>(
      `select deposit_held_minor from public.rentals where id = $1`,
      [row!.id],
    )
    expect(n(created!.deposit_held_minor)).toBe(0)
  })

  it('refuses direct staff insertion of a rental already in checkout state', async () => {
    const period = nextPeriod()
    await db.expectRejection(() =>
      db.asUser(staffId, (session) =>
        session.sql(
          `insert into public.rentals
             (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
              picked_up_at, pickup_odometer, daily_rate_minor)
           values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'active',
                   $4::timestamptz, 54_375, 5_000)`,
          [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
        ),
      ),
    )
  })

  it('refuses handover condition facts on a direct reservation insert', async () => {
    const period = nextPeriod()
    await db.expectRejection(() =>
      db.asUser(staffId, (session) =>
        session.sql(
          `insert into public.rentals
             (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
              pickup_condition_notes, daily_rate_minor)
           values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved',
                   'handover fact supplied directly', 5_000)`,
          [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
        ),
      ),
    )
  })

  it('refuses lifecycle-owned facts on authenticated and service-role inserts', async () => {
    const staffUuid = `'${staffId}'::uuid`
    const lifecycleFacts = [
      ['confirmed_at', 'now()'],
      ['cancelled_at', 'now()'],
      ['cancelled_by', staffUuid],
      ['cancellation_reason', "'direct cancellation'"],
      ['picked_up_at', 'now()'],
      ['returned_at', 'now()'],
      ['pickup_odometer', '12345'],
      ['return_odometer', '12346'],
      ['pickup_fuel_percent', '60'],
      ['return_fuel_percent', '50'],
      ['pickup_condition_notes', "'direct pickup condition'"],
      ['return_condition_notes', "'direct return condition'"],
      ['pickup_recorded_by', staffUuid],
      ['return_recorded_by', staffUuid],
      ['original_ends_at', "now() + interval '2 days'"],
      ['extension_count', '1'],
      ['no_show_at', 'now()'],
      ['completed_at', 'now()'],
    ] as const

    for (const [, actor] of [
      ['authenticated', (run: (session: typeof db) => Promise<unknown>) => db.asUser(staffId, run)],
      [
        'service_role',
        (run: (session: typeof db) => Promise<unknown>) => db.asServiceRole(staffId, run),
      ],
    ] as const) {
      for (const [column, value] of lifecycleFacts) {
        const period = nextPeriod()
        await db.expectRejection(
          () =>
            actor((session) =>
              session.sql(
                `insert into public.rentals
                   (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
                    status, ${column}, daily_rate_minor)
                 values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved',
                         ${value}, 5_000)`,
                [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
              ),
            ),
          /rental lifecycle facts must be recorded through the authorized rental operation/i,
        )
      }
    }
  })

  it('refuses a staff member applying a deposit', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await db.expectRejection(() => apply(rental, 5_000, charge, staffId), /rental not found/i)
  })

  it('still lets a staff member record a collection', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 5_000, staffId)
    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(5_000)
  })

  it('refuses another agency entirely', async () => {
    const outsider = await signUp(db, {
      email: 'out@deposits.test',
      fullName: 'Outsider',
      organizationName: 'Other Agency',
      currency: 'EUR',
    })
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 20_000)
    await db.expectRejection(
      () => apply(rental, 5_000, charge, outsider.userId),
      /rental not found/i,
    )
  })
})

describe('a deduction is bounded by the charge it names', () => {
  /*
   * This is a DEPOSIT limit, not payment allocation. Pevvy still cannot say how
   * much of an ordinary card payment settled which line -- that is WP7. It can
   * say exactly how much deposit money has been applied to a line, because
   * every deduction records it.
   */
  it('refuses more than the charge is worth', async () => {
    const rental = await makeRental(50_000)
    const small = await addCharge(rental, 4_000)
    await addCharge(rental, 30_000)
    await collect(rental, 50_000)

    await db.expectRejection(
      () => apply(rental, 10_000, small),
      /only .* of that charge is left to settle/i,
    )
  })

  it('counts deposit money already applied to the same charge', async () => {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 10_000)
    await addCharge(rental, 20_000)
    await collect(rental, 50_000)

    await apply(rental, 6_000, charge)
    await db.expectRejection(
      () => apply(rental, 6_000, charge),
      /only .* of that charge is left to settle/i,
    )
    // …but the remainder is still allowed.
    await apply(rental, 4_000, charge)

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(10_000)
  })

  it('frees the charge again when the deduction is reversed', async () => {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 50_000)
    await apply(rental, 10_000, charge)

    const [row] = await db.sql<{ deposit_transfer_id: string }>(
      `select distinct deposit_transfer_id from public.payments
        where rental_id = $1 and deposit_transfer_id is not null`,
      [rental],
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_reverse_deposit_application($1, 'Wrong charge')`, [
        row!.deposit_transfer_id,
      ]),
    )

    // The whole charge is deductible again.
    await apply(rental, 10_000, charge)
    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(10_000)
  })
})

describe('a charge carrying a deduction cannot be reversed out from under it', () => {
  async function deductedCharge() {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 50_000)
    await apply(rental, 10_000, charge)
    return { rental, charge }
  }

  const reverseCharge = (rental: string, charge: string) =>
    db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable, reverses_line_item_id, reversal_reason)
       values ($1, $2, 'base_rental', 'Reversal', 1, -10000, -10000, false, $3, 'Keyed in error')`,
      [organizationId, rental, charge],
    )

  it('refuses the reversal and names the required sequence', async () => {
    const { rental, charge } = await deductedCharge()
    const message = await db.expectRejection(() => reverseCharge(rental, charge))
    expect(message).toMatch(/deposit money of .* has been applied/i)
  })

  it('allows it once the deduction is reversed, restoring both positions', async () => {
    const { rental, charge } = await deductedCharge()

    const [row] = await db.sql<{ deposit_transfer_id: string }>(
      `select distinct deposit_transfer_id from public.payments
        where rental_id = $1 and deposit_transfer_id is not null`,
      [rental],
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_reverse_deposit_application($1, 'Charge was wrong')`, [
        row!.deposit_transfer_id,
      ]),
    )

    const afterDeduction = await position(rental)
    expect(n(afterDeduction.held_minor)).toBe(50_000)
    expect(n(afterDeduction.applied_minor)).toBe(0)

    await reverseCharge(rental, charge)

    const [r] = await db.sql<{ balance_due_minor: number; total_minor: number }>(
      `select balance_due_minor, total_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(r!.total_minor)).toBe(0)
    expect(n(r!.balance_due_minor)).toBe(0)

    const p = await position(rental)
    expect(n(p.held_minor)).toBe(50_000)
    expect(n(p.refunded_minor)).toBe(0)
  })

  it('leaves an ordinary charge reversible', async () => {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 50_000)
    await reverseCharge(rental, charge)

    const [r] = await db.sql<{ total_minor: number }>(
      `select total_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(r!.total_minor)).toBe(0)
  })
})

describe('an internal transfer is not cash', () => {
  /*
   * The pair design makes every rental-level figure right by construction and
   * every organization-level CASH figure wrong, because no cash moved. These
   * assert the exclusion, which is the half that needs saying out loud.
   */
  async function deducted() {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 10_000)
    await collect(rental, 50_000)
    await apply(rental, 10_000, charge)
    return rental
  }

  it('does not report the outbound leg as a customer refund', async () => {
    const rental = await deducted()
    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.applied_minor)).toBe(10_000)
  })

  it('does not report the inbound leg as a deposit collection', async () => {
    const rental = await deducted()
    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(50_000)
  })

  it('keeps the rental settlement correct, which is the point of the pair', async () => {
    const rental = await deducted()
    const [row] = await db.sql<{ balance_due_minor: number; deposit_held_minor: number }>(
      `select balance_due_minor, deposit_held_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(n(row!.balance_due_minor)).toBe(0)
    expect(n(row!.deposit_held_minor)).toBe(40_000)
  })

  it('excludes transfers from every patched cash aggregate', async () => {
    const functions = [
      'report_business_summary',
      'report_financial_series',
      'report_fleet_performance',
      'report_rental_values',
      'report_customer_revenue',
      'organization_overview',
      'organization_financial_series',
    ]
    for (const fn of functions) {
      const [row] = await db.sql<{ def: string }>(
        `select pg_get_functiondef(p.oid) as def from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = $1`,
        [fn],
      )
      expect(row?.def, `${fn} must exclude internal transfers`).toContain(
        'deposit_transfer_id is null',
      )
    }
  })

  it('still shows the transfer in the customer ledger, marked', async () => {
    const rental = await deducted()
    const rows = await db.sql<{ deposit_transfer_id: string | null; direction: string }>(
      `select deposit_transfer_id, direction from public.customer_payment_ledger
        where rental_id = $1 and deposit_transfer_id is not null`,
      [rental],
    )
    expect(rows).toHaveLength(2)
  })
})

describe('agency-level visibility of unsettled deposits', () => {
  it('lists a rental still holding a deposit', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)

    const [row] = await db.asUser(ownerId, (s) =>
      s.sql<{ held_minor: number; settlement: string }>(
        `select held_minor, settlement from public.rental_deposit_overview where rental_id = $1`,
        [rental],
      ),
    )
    expect(n(row!.held_minor)).toBe(20_000)
    expect(row!.settlement).toBe('held')
  })

  it('drops a rental once its deposit is settled', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await refund(rental, 20_000)

    const rows = await db.asUser(ownerId, (s) =>
      s.sql(`select rental_id from public.rental_deposit_overview where rental_id = $1`, [rental]),
    )
    expect(rows).toHaveLength(0)
  })

  it('keeps a rental whose deposit was never collected', async () => {
    const rental = await makeRental(20_000)
    const [row] = await db.asUser(ownerId, (s) =>
      s.sql<{ outstanding_minor: number; settlement: string }>(
        `select outstanding_minor, settlement from public.rental_deposit_overview
          where rental_id = $1`,
        [rental],
      ),
    )
    expect(n(row!.outstanding_minor)).toBe(20_000)
    expect(row!.settlement).toBe('not_collected')
  })

  it('does not leak another agency’s deposits', async () => {
    const outsider = await signUp(db, {
      email: 'peek@deposits.test',
      fullName: 'Peeker',
      organizationName: 'Peek Agency',
      currency: 'EUR',
    })
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)

    const rows = await db.asUser(outsider.userId, (s) =>
      s.sql(`select rental_id from public.rental_deposit_overview where rental_id = $1`, [rental]),
    )
    expect(rows).toHaveLength(0)
  })
})

/*
 * Owner acceptance scenario 6.
 *
 * $200 collected, $150 applied, $50 held, $50 authorized to return. The desk
 * pressed "Record refund" and the result was a deposit reported as SETTLED
 * while the authorization still read "Awaiting payment".
 *
 * Three defects, two of them here. The ordinary refund path knew nothing about
 * reservations, so it spent money that was already promised; and the
 * settlement derivation tested its held = 0 branches before the pending one,
 * so a deposit with an unfulfilled authorization reported as finished.
 */
describe('an authorized release reserves funds against every route', () => {
  async function authorizedState() {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 20_000)
    await collect(rental, 20_000)
    await apply(rental, 15_000, charge)
    const [release] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 5000, 'Final settlement')`,
        [rental],
      ),
    )
    return { rental, release: release!.id }
  }

  it('refuses an unauthorized refund, and says where to record it instead', async () => {
    const { rental } = await authorizedState()
    const message = await db.expectRejection(() => refundWithoutAuthorization(rental, 5_000))
    expect(message).toMatch(/record this refund against the authorization/i)
    expect(message).toMatch(/5000 is authorized for return/i)
  })

  it('leaves the held balance intact when that refund is refused', async () => {
    const { rental } = await authorizedState()
    await db.expectRejection(() => refundWithoutAuthorization(rental, 5_000))
    const p = await position(rental)
    expect(n(p.held_minor)).toBe(5_000)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(5_000)
  })

  it('does not report a deposit as settled while a release is unpaid', async () => {
    const { rental } = await authorizedState()
    const p = await position(rental)
    expect(p.settlement).toBe('release_pending')
  })

  it('refuses the unreserved remainder too, until that is authorized as well', async () => {
    /*
     * This is the rule the owner changed. Uncommitted deposit money used to be
     * refundable the ordinary way, and 8,000 of this 20,000 is uncommitted --
     * so under the old rule this refund went through. An authorization is now
     * a prerequisite for the money leaving, not a reservation that other money
     * can be refunded around.
     */
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_authorize_deposit_release($1, 12000, 'Part')`, [rental]),
    )

    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 8_000),
      /record this refund against the authorization/i,
    )
    expect(n((await position(rental)).refunded_minor)).toBe(0)

    // Authorized on its own terms, it goes through.
    await refund(rental, 8_000)
    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(8_000)
    expect(n(p.release_pending_minor)).toBe(12_000)
  })

  it('settles through the authorization, which fulfils it', async () => {
    const { rental, release } = await authorizedState()
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release]),
    )
    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(5_000)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(0)
    expect(p.settlement).toBe('settled')

    const [row] = await db.sql<{ settled_at: Date | null; settled_payment_id: string | null }>(
      `select settled_at, settled_payment_id from public.rental_deposit_releases where id = $1`,
      [release],
    )
    expect(row!.settled_at).not.toBeNull()
    expect(row!.settled_payment_id).not.toBeNull()
  })

  it('handles several pending authorizations together', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [first] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 6000, 'A')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_authorize_deposit_release($1, 4000, 'B')`, [rental]),
    )

    let p = await position(rental)
    expect(n(p.release_pending_minor)).toBe(10_000)
    expect(n(p.available_minor)).toBe(10_000)

    // An unauthorized refund is refused whatever the amount, and the message
    // names what IS authorized rather than what happens to be uncommitted.
    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 11_000),
      /10000 is authorized for return/i,
    )

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [first!.id]),
    )
    p = await position(rental)
    expect(n(p.refunded_minor)).toBe(6_000)
    expect(n(p.release_pending_minor)).toBe(4_000)
    expect(p.settlement).toBe('release_pending')
  })

  it('refuses settling the same authorization twice', async () => {
    const { release } = await authorizedState()
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release]),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release]),
        ),
      /already been paid/i,
    )
  })

  it('keeps cancelled and fulfilled authorizations in the history', async () => {
    /*
     * Its own fixture with headroom: authorizedState reserves everything it
     * holds, and authorizing against nothing is correctly refused -- which is
     * the behaviour the test above covers.
     */
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)

    const [cancelled] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 6000, 'Changed mind')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_cancel_deposit_release($1, 'Not needed')`, [cancelled!.id]),
    )

    const [fulfilled] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 5000, 'Agreed')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [fulfilled!.id]),
    )

    const rows = await db.sql<{ settled_at: Date | null; cancelled_at: Date | null }>(
      `select settled_at, cancelled_at from public.rental_deposit_releases where rental_id = $1`,
      [rental],
    )
    // Nothing is deleted: one fulfilled, one cancelled, both still readable.
    expect(rows).toHaveLength(2)
    expect(rows.filter((r) => r.settled_at !== null)).toHaveLength(1)
    expect(rows.filter((r) => r.cancelled_at !== null)).toHaveLength(1)

    // And a cancelled authorization reserves nothing.
    const p = await position(rental)
    expect(n(p.release_pending_minor)).toBe(0)
    expect(n(p.refunded_minor)).toBe(5_000)
    expect(n(p.held_minor)).toBe(15_000)
  })
})

/*
 * Owner acceptance scenario 6: an authorized refund paid around rather than
 * fulfilled.
 *
 * $200 collected, $150 applied, $50 held, $50 authorized to return. The desk
 * used the ordinary refund route, which knew nothing about the authorization.
 * The money left, the authorization stayed open, and the deposit reported as
 * SETTLED while the authorization read "awaiting payment".
 */
describe('reserved deposit funds', () => {
  const authorize = (rentalId: string, amount: number, userId = ownerId) =>
    db.asUser(userId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
        [rentalId, amount],
      ),
    )

  /** The acceptance fixture, up to the point the refund was attempted. */
  async function scenarioSix() {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await apply(rental, 15_000, charge)
    const [release] = await authorize(rental, 5_000)
    return { rental, charge, releaseId: release!.id }
  }

  it('refuses an ordinary refund that would spend them', async () => {
    const { rental } = await scenarioSix()

    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 5_000),
      /record this refund against the authorization/i,
    )
  })

  it('says what is authorized, and where the payment belongs', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await authorize(rental, 15_000)

    const message = await db.expectRejection(() => refundWithoutAuthorization(rental, 6_000))
    expect(message).toMatch(/15000 is authorized for return/i)
    expect(message).toMatch(/record this refund against the authorization/i)
  })

  it('refuses what is genuinely free, because free is not authorized', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await authorize(rental, 15_000)

    // 5,000 is uncommitted and genuinely there. It is still nobody's approval.
    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 5_000),
      /record this refund against the authorization/i,
    )
    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)
    expect(n(p.available_minor)).toBe(5_000)
  })

  it('refuses a DIRECT payment insert too, not only the function', async () => {
    /*
     * public.payments carries an RLS insert policy for staff, so a check
     * living only inside rental_record_payment would leave this route open.
     * This is the test that distinguishes a guard from a convention.
     */
    const { rental } = await scenarioSix()

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(
            `insert into public.payments
               (organization_id, rental_id, customer_id, direction, purpose, method,
                amount_minor, currency, paid_at)
             values ($1, $2, $3, 'outbound', 'deposit', 'cash', 5000, 'EUR', now())`,
            [organizationId, rental, customerId],
          ),
        ),
      /record this refund against the authorization/i,
    )
  })

  it('refuses a direct insert on a rental with no authorization at all', async () => {
    /*
     * The owner's finding, at the route a convention cannot reach. The
     * held-balance refusal lived only inside rental_record_payment, which the
     * payments_insert policy lets a client go around, and the independent-
     * session run proved it -- two direct inserts returned 40000 of a 20000
     * deposit. Both amounts are refused here now, the one that was never there
     * and the one that was: neither of them was approved.
     */
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)

    const directInsert = (amount: number) =>
      db.asUser(ownerId, (s) =>
        s.sql(
          `insert into public.payments
             (organization_id, rental_id, customer_id, direction, purpose, method,
              amount_minor, currency, paid_at)
           values ($1, $2, $3, 'outbound', 'deposit', 'cash', $4, 'EUR', now())`,
          [organizationId, rental, customerId, amount],
        ),
      )

    await db.expectRejection(() => directInsert(25_000), /nothing is authorized for return/i)
    await db.expectRejection(() => directInsert(20_000), /nothing is authorized for return/i)

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)
  })

  it('refuses a direct insert that would overdraw an authorization it ignores', async () => {
    // 5,000 approved, 20,000 attempted. The guard refuses the route, so the
    // amount never reaches the ceiling the settlement function would apply.
    const { rental } = await scenarioSix()

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(
            `insert into public.payments
               (organization_id, rental_id, customer_id, direction, purpose, method,
                amount_minor, currency, paid_at)
             values ($1, $2, $3, 'outbound', 'deposit', 'cash', 20000, 'EUR', now())`,
            [organizationId, rental, customerId],
          ),
        ),
      /record this refund against the authorization/i,
    )

    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })

  it('lets the settlement spend them, because that is what they were reserved for', async () => {
    const { rental, releaseId } = await scenarioSix()

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [releaseId]),
    )

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(5_000)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(0)
    expect(p.settlement).toBe('settled')
  })

  it('leaves an applied deduction alone, because it is a transfer and not a refund', async () => {
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await authorize(rental, 5_000)

    // 200 held, 50 committed, 150 free: a 150 deduction still goes through.
    await apply(rental, 15_000, charge)
    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(15_000)
  })
})

describe('an authorization that was never paid', () => {
  const authorize = (rentalId: string, amount: number) =>
    db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed')`,
        [rentalId, amount],
      ),
    )

  it('is not concealed by a zero held balance', async () => {
    /*
     * The exact reporting defect. The derivation tested its `held = 0`
     * branches before the pending one, so once the balance reached zero the
     * release_pending branch became unreachable, and a deposit with an
     * unfulfilled authorization outstanding reported as settled.
     *
     * Reproduced the only way the database now permits: the authorization is
     * written directly, because the route that emptied the balance underneath
     * a standing authorization is exactly what the guard above now refuses.
     */
    const rental = await makeRental(20_000)
    const charge = await addCharge(rental, 15_000)
    await collect(rental, 20_000)
    await apply(rental, 15_000, charge)
    await refund(rental, 5_000)

    expect((await position(rental)).settlement).toBe('settled')

    await db.sql(
      `insert into public.rental_deposit_releases
         (organization_id, rental_id, amount_minor, currency, reason)
       values ($1, $2, 5000, 'EUR', 'Stranded authorization')`,
      [organizationId, rental],
    )

    const p = await position(rental)
    expect(p.settlement).toBe('release_pending')
    expect(n(p.release_pending_minor)).toBe(5_000)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.available_minor)).toBe(0)
  })

  it('keeps reporting release_pending while any authorization is open', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await authorize(rental, 1_000)

    const p = await position(rental)
    expect(p.settlement).toBe('release_pending')
    expect(n(p.available_minor)).toBe(19_000)
  })
})

describe('paying one authorization once', () => {
  const authorize = (rentalId: string, amount: number) =>
    db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed')`,
        [rentalId, amount],
      ),
    )

  const settle = (releaseId: string) =>
    db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [releaseId]),
    )

  it('refuses a second settlement of the same authorization', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 5_000)

    await settle(release!.id)
    await db.expectRejection(() => settle(release!.id), /already been paid/i)

    const rows = await db.sql<{ count: string }>(
      `select count(*) from public.payments
        where rental_id = $1 and direction = 'outbound' and purpose = 'deposit'`,
      [rental],
    )
    expect(n(rows[0]!.count)).toBe(1)
  })

  it('refuses to pay a cancelled authorization', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 5_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_cancel_deposit_release($1, 'Not needed')`, [release!.id]),
    )
    await db.expectRejection(() => settle(release!.id), /was cancelled/i)
  })

  it('refuses to cancel one that has been paid', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await authorize(rental, 5_000)

    await settle(release!.id)
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(`select public.rental_cancel_deposit_release($1, 'Too late')`, [release!.id]),
        ),
      /already been paid/i,
    )
  })

  it('keeps two authorizations on one rental independently identifiable', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [first] = await authorize(rental, 5_000)
    const [second] = await authorize(rental, 3_000)

    expect(first!.id).not.toBe(second!.id)
    await settle(first!.id)

    const rows = await db.sql<{
      id: string
      amount_minor: number
      settled_at: Date | null
    }>(
      `select id, amount_minor, settled_at from public.rental_deposit_releases
        where rental_id = $1 order by amount_minor desc`,
      [rental],
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]!.settled_at).not.toBeNull()
    expect(rows[1]!.settled_at).toBeNull()

    // Only the unpaid one still reserves.
    const p = await position(rental)
    expect(n(p.release_pending_minor)).toBe(3_000)
  })
})

describe('voiding the refund that fulfilled an authorization', () => {
  it('reopens the authorization instead of leaving it answered by nothing', async () => {
    /*
     * Voiding says the payment never happened. If it never happened then the
     * authorization was never fulfilled -- and the money is back in the held
     * balance, so it has to be reserved again or it can be spent twice.
     */
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    const [release] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 5000, 'Agreed')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
    )

    const [paid] = await db.sql<{ settled_payment_id: string }>(
      `select settled_payment_id from public.rental_deposit_releases where id = $1`,
      [release!.id],
    )

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_void_payment($1, 'Never actually paid')`, [
        paid!.settled_payment_id,
      ]),
    )

    const [after] = await db.sql<{ settled_at: Date | null; settled_payment_id: string | null }>(
      `select settled_at, settled_payment_id from public.rental_deposit_releases where id = $1`,
      [release!.id],
    )
    expect(after!.settled_at).toBeNull()
    expect(after!.settled_payment_id).toBeNull()

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)
    expect(n(p.release_pending_minor)).toBe(5_000)
    expect(p.settlement).toBe('release_pending')
  })
})

describe('direct client privileges on the authorizations', () => {
  it('grants authenticated nothing but SELECT', async () => {
    /*
     * Supabase grants ALL on a new public table to authenticated by default,
     * and granting SELECT in the table's own migration does not take the rest
     * away. RLS was refusing the writes on its own; now the privilege is gone
     * as well, so two independent things would have to be wrong.
     */
    const rows = await db.sql<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_schema = 'public'
          and table_name = 'rental_deposit_releases'
          and grantee = 'authenticated'
        order by privilege_type`,
    )
    expect(rows.map((row) => row.privilege_type)).toEqual(['SELECT'])
  })

  it('still lets a member read the history the panel shows', async () => {
    const rental = await makeRental(20_000)
    await collect(rental, 20_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_authorize_deposit_release($1, 5000, 'Agreed')`, [rental]),
    )

    const rows = await db.asUser(staffId, (s) =>
      s.sql<{ id: string }>(`select id from public.rental_deposit_releases where rental_id = $1`, [
        rental,
      ]),
    )
    expect(rows).toHaveLength(1)
  })
})
