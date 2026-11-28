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

const refund = (rentalId: string, amount: number, userId = ownerId) =>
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
