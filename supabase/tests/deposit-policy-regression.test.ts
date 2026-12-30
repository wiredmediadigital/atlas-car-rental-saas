// @vitest-environment node
/**
 * Durable regression cover for the W2-D deposit requirement policy
 * (`20270103100000`), which until now had no behavioural test of its own.
 *
 * The ledger side of deposits — holding, applying, refunding, authorized
 * releases, the transfer pair — is covered in `security-deposits.test.ts` and
 * nothing here weakens any of it. What is asserted here is the policy layer
 * above it: when the requirement is decided, that it stops being editable once
 * it is, who may change it and on what evidence, and what the desk is stopped
 * from doing at handover.
 *
 * Every attempt to get around the policy is made through a path a caller can
 * actually reach — the authenticated PostgREST surface under RLS, the RPC, and
 * a service-role table write — because a guard that is only tested through the
 * function it guards has not been tested.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, checkOutAtAgreedStart, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string
let otherManagerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2036, 0, 1, 9, 0, 0)

function nextPeriod() {
  const startsAt = new Date(periodCursor)
  periodCursor += 5 * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

async function setAgencyDefault(minor: number): Promise<void> {
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [organizationId, minor],
  )
}

/**
 * A reservation created the way the product creates one: a draft that is then
 * confirmed, so the freezing trigger decides the requirement rather than the
 * caller stating it.
 */
async function reservation(): Promise<string> {
  seq += 1
  const period = nextPeriod()
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'draft', 0, 5000)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [organizationId, rental!.id, customerId],
  )
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, amount_minor, currency, is_taxable)
     values ($1, $2, 'base_rental', 'Hire', 10000, 'EUR', false)`,
    [organizationId, rental!.id],
  )
  await db.sql(`select public.rental_confirm($1)`, [rental!.id])
  return rental!.id
}

const requirementOf = (rentalId: string) =>
  db
    .sql<{ deposit_minor: number }>(`select deposit_minor from public.rentals where id = $1`, [
      rentalId,
    ])
    .then((rows) => Number(rows[0]!.deposit_minor))

type Position = {
  required_minor: number
  collected_minor: number
  held_minor: number
  release_pending_minor: number
  available_minor: number
  settlement: string
}

const position = (rentalId: string) =>
  db
    .sql<Position>(`select * from app.rental_deposit_position($1)`, [rentalId])
    .then((rows) => rows[0]!)

const collect = (rentalId: string, amount: number, actor = staffId) =>
  db.asUser(actor, (session) =>
    session.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
      rentalId,
      amount,
    ]),
  )

const adjust = (
  rentalId: string,
  requiredMinor: number,
  reason: string,
  waive = false,
  actor = managerId,
) =>
  db.asUser(actor, (session) =>
    session.sql<{ deposit_minor: number }>(
      `select deposit_minor from public.rental_adjust_deposit_requirement($1, $2, $3, $4)`,
      [rentalId, requiredMinor, reason, waive],
    ),
  )

const checkOut = (rentalId: string, actor = staffId) =>
  db.asUser(actor, (session) => checkOutAtAgreedStart(session, rentalId, 10_000 + seq))

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@deposit-policy.test',
    fullName: 'Policy Owner',
    organizationName: 'Deposit Policy Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@deposit-policy.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@deposit-policy.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@other-deposit-policy.test',
    organizationName: 'Other Deposit Agency',
  })
  otherManagerId = other.userId
  otherOrganizationId = other.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Deposit', 'Policy', 'deposit@policy.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Policy', 'POL-0001', 'EUR', 5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 600_000)

afterAll(async () => db?.close())

describe('the requirement is decided when the reservation is confirmed', () => {
  it('freezes the agency amount at confirmation', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    expect(await requirementOf(rental)).toBe(20_000)
  })

  it('does not change an existing reservation when the agency default changes', async () => {
    await setAgencyDefault(20_000)
    const early = await reservation()

    await setAgencyDefault(75_000)
    const later = await reservation()

    // The agreement the customer already has is the one that holds.
    expect(await requirementOf(early)).toBe(20_000)
    expect(await requirementOf(later)).toBe(75_000)
  })

  it('does not reach backwards into a rental that is already under way', async () => {
    await setAgencyDefault(0)
    const rental = await reservation()
    await checkOut(rental)

    await setAgencyDefault(90_000)
    expect(await requirementOf(rental)).toBe(0)
  })
})

describe('zero is a requirement, not an absence of one', () => {
  it('freezes zero as the decided amount', async () => {
    await setAgencyDefault(0)
    const rental = await reservation()
    expect(await requirementOf(rental)).toBe(0)

    const p = await position(rental)
    expect(Number(p.required_minor)).toBe(0)
  })

  it('hands the vehicle over with nothing collected, because nothing is required', async () => {
    await setAgencyDefault(0)
    const rental = await reservation()
    await checkOut(rental)
    const [status] = await db.sql<{ status: string }>(
      `select status::text as status from public.rentals where id = $1`,
      [rental],
    )
    expect(status!.status).toBe('active')
  })

  it('keeps a waiver to zero distinguishable from an agency default of zero', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await adjust(rental, 0, 'Long-standing corporate account', true)

    const [waiver] = await db.sql<{
      adjustment_kind: string
      previous_minor: number
      reason: string
    }>(
      `select adjustment_kind, previous_minor, reason
         from public.rental_deposit_requirement_adjustments where rental_id = $1`,
      [rental],
    )
    expect(waiver).toEqual({
      adjustment_kind: 'waive',
      previous_minor: 20_000,
      reason: 'Long-standing corporate account',
    })
    expect(await requirementOf(rental)).toBe(0)
  })
})

describe('who may change a frozen requirement, and on what evidence', () => {
  it('refuses a staff member an adjustment and a waiver alike', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(staffId, async (session) => {
      await session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, 5000, 'Customer asked', false)`,
            [rental],
          ),
        /not found/i,
      )
      await session.expectRejection(
        () =>
          session.sql(`select public.rental_adjust_deposit_requirement($1, 0, 'Waive it', true)`, [
            rental,
          ]),
        /not found/i,
      )
    })
    expect(await requirementOf(rental)).toBe(20_000)
  })

  it('allows a manager, and records who and why', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    const [adjusted] = await adjust(rental, 5_000, 'Returning customer, agreed with the owner')
    expect(Number(adjusted!.deposit_minor)).toBe(5_000)

    const [row] = await db.sql<{ actor_id: string; adjustment_kind: string; consumed_at: string }>(
      `select actor_id, adjustment_kind, consumed_at
         from public.rental_deposit_requirement_adjustments where rental_id = $1`,
      [rental],
    )
    expect(row).toMatchObject({ actor_id: managerId, adjustment_kind: 'adjust' })
    expect(row!.consumed_at).not.toBeNull()
  })

  it('demands a reason, and refuses a mislabelled waiver', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(managerId, async (session) => {
      await session.expectRejection(
        () =>
          session.sql(`select public.rental_adjust_deposit_requirement($1, 5000, '  ', false)`, [
            rental,
          ]),
        /reason between 3 and 1000/i,
      )
      await session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, null, 'Reasonable', false)`,
            [rental],
          ),
        /non-negative deposit amount/i,
      )
      await session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, 5000, 'Reasonable', true)`,
            [rental],
          ),
        /waive only when setting the requirement to zero/i,
      )
    })
    expect(await requirementOf(rental)).toBe(20_000)
  })

  it('refuses an adjustment once the vehicle has gone out', async () => {
    await setAgencyDefault(0)
    const rental = await reservation()
    await checkOut(rental)
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, 5000, 'Too late', false)`,
            [rental],
          ),
        /only be adjusted on a confirmed reservation before checkout/i,
      ),
    )
  })

  it('refuses a manager from another agency', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(otherManagerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, 1000, 'Not my agency', false)`,
            [rental],
          ),
        /not found/i,
      ),
    )
    expect(await requirementOf(rental)).toBe(20_000)
    expect(
      await db.asUser(otherManagerId, (session) =>
        session.sql(`select id from public.rentals where id = $1`, [rental]),
      ),
    ).toEqual([])
    expect(otherOrganizationId).not.toBe(organizationId)
  })
})

describe('the frozen requirement cannot be edited around the authorized action', () => {
  it('refuses a direct client write of the requirement', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () => session.sql(`update public.rentals set deposit_minor = 0 where id = $1`, [rental]),
        /authorized deposit adjustment action/i,
      ),
    )
    expect(await requirementOf(rental)).toBe(20_000)
  })

  it('refuses a service-role table write too', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await expect(
      db.asServiceRole(ownerId, (session) =>
        session.sql(`update public.rentals set deposit_minor = 1 where id = $1`, [rental]),
      ),
    ).rejects.toThrow(/authorized deposit adjustment action/i)
    expect(await requirementOf(rental)).toBe(20_000)
  })

  it('refuses a forged provenance row, because the client cannot write that table either', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(managerId, async (session) => {
      await session.expectRejection(() =>
        session.sql(
          `insert into public.rental_deposit_requirement_adjustments
             (organization_id, rental_id, previous_minor, required_minor, adjustment_kind, reason, actor_id)
           values ($1, $2, 20000, 0, 'waive', 'Forged', $3)`,
          [organizationId, rental, managerId],
        ),
      )
      await session.expectRejection(() =>
        session.sql(
          `select * from public.rental_deposit_requirement_adjustments where rental_id = $1`,
          [rental],
        ),
      )
    })
  })

  it('consumes an authorization once and will not let it license a second change', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await adjust(rental, 5_000, 'Agreed reduction')

    const [used] = await db.sql<{ consumed_at: string | null }>(
      `select consumed_at from public.rental_deposit_requirement_adjustments where rental_id = $1`,
      [rental],
    )
    expect(used!.consumed_at).not.toBeNull()

    // The spent row cannot license putting the figure back, and no second
    // authorization exists to license anything else.
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`update public.rentals set deposit_minor = 20000 where id = $1`, [rental]),
        /authorized deposit adjustment action/i,
      ),
    )
    expect(await requirementOf(rental)).toBe(5_000)
  })

  it('refuses a repeat of the same amount through the authorized action', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `select public.rental_adjust_deposit_requirement($1, 20000, 'No change at all', false)`,
            [rental],
          ),
        /already has that amount/i,
      ),
    )
  })
})

describe('handover is refused until the required deposit is actually available', () => {
  it('refuses a partial collection and names what is short', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await collect(rental, 5_000)

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rental, 12_345),
        /collect the full required deposit/i,
      ),
    )
    const [status] = await db.sql<{ status: string }>(
      `select status::text as status from public.rentals where id = $1`,
      [rental],
    )
    expect(status!.status).toBe('reserved')
  })

  it('allows it once the rest is collected', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await collect(rental, 5_000)
    await collect(rental, 15_000)
    await checkOut(rental)
    const [status] = await db.sql<{ status: string }>(
      `select status::text as status from public.rentals where id = $1`,
      [rental],
    )
    expect(status!.status).toBe('active')
  })

  it('allows it after an authorized waiver instead', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await adjust(rental, 0, 'Waived for a long-standing account', true)
    await checkOut(rental)
    expect(await requirementOf(rental)).toBe(0)
  })

  it('measures availability, not the gross collected amount', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await collect(rental, 20_000)

    // A pending authorized return reserves funds. They are still held, but they
    // are spoken for, and the handover guard must not count them.
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_authorize_deposit_release($1, 8000, 'Agreed in advance')`, [
        rental,
      ]),
    )
    const p = await position(rental)
    expect(Number(p.held_minor)).toBe(20_000)
    expect(Number(p.release_pending_minor)).toBe(8_000)
    expect(Number(p.available_minor)).toBe(12_000)

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rental, 23_456),
        /collect the full required deposit/i,
      ),
    )
  })

  it('lets the handover proceed once the reservation is cancelled and the funds are free again', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await collect(rental, 20_000)
    const [release] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 8000, 'Agreed in advance')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_cancel_deposit_release($1, 'Not needed after all')`, [
        release!.id,
      ]),
    )
    expect(Number((await position(rental)).available_minor)).toBe(20_000)
    await checkOut(rental)
  })
})

describe('applying and refunding the deposit does not rewrite what was required', () => {
  it('leaves the frozen requirement alone through a deduction and a refund', async () => {
    await setAgencyDefault(20_000)
    const rental = await reservation()
    await collect(rental, 20_000)
    await checkOut(rental)

    const [charge] = await db.sql<{ id: string }>(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable)
       values ($1, $2, 'damage', 'Damage', 1, 6000, 6000, false) returning id`,
      [organizationId, rental],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_apply_deposit($1, 6000, $2, 'Damage', null)`, [
        rental,
        charge!.id,
      ]),
    )
    /*
     * RC-UAT-008: authorized first, then recorded. The requirement is what
     * this test is about, and a requirement is not money -- neither the
     * authorization nor the refund may rewrite it.
     */
    const [release] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 14000, 'Agreed at return')`,
        [rental],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
    )

    const p = await position(rental)
    expect(Number(p.required_minor)).toBe(20_000)
    expect(Number(p.held_minor)).toBe(0)
    expect(await requirementOf(rental)).toBe(20_000)
  })
})

describe('the policy surface itself', () => {
  it('keeps the adjustment action on authenticated only, and the triggers in place', async () => {
    const [facts] = await db.sql<Record<string, boolean>>(
      `select
         has_function_privilege('authenticated',
           'public.rental_adjust_deposit_requirement(uuid,bigint,text,boolean)','execute') as client_may_adjust,
         has_function_privilege('anon',
           'public.rental_adjust_deposit_requirement(uuid,bigint,text,boolean)','execute') as anon_may_adjust,
         has_function_privilege('service_role',
           'public.rental_adjust_deposit_requirement(uuid,bigint,text,boolean)','execute') as service_may_adjust,
         has_table_privilege('authenticated',
           'public.rental_deposit_requirement_adjustments','insert') as client_may_forge,
         exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = 'public.rentals'::regclass
                  and t.tgname = 'rentals_freeze_deposit_default') as freeze_trigger,
         exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = 'public.rentals'::regclass
                  and t.tgname = 'rentals_guard_frozen_deposit_requirement') as guard_trigger,
         exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = 'public.rentals'::regclass
                  and t.tgname = 'rentals_require_deposit_before_checkout') as checkout_trigger`,
    )
    expect(facts).toEqual({
      client_may_adjust: true,
      anon_may_adjust: false,
      service_may_adjust: false,
      client_may_forge: false,
      freeze_trigger: true,
      guard_trigger: true,
      checkout_trigger: true,
    })
  })

  it('keeps the adjustment history in the account-closure purge inventory', async () => {
    const [agreement] = await db.sql<{ listed: boolean; agree: boolean }>(
      `select 'rental_deposit_requirement_adjustments' = any(app.organization_purge_tables()) as listed,
              app.organization_purge_lists_agree() as agree`,
    )
    expect(agreement).toEqual({ listed: true, agree: true })
  })
})
