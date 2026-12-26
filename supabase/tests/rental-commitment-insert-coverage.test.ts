// @vitest-environment node
/**
 * D-28 — the deposit requirement, on every path that reaches a rental.
 *
 * D-28 recorded that the control did not cover every write path, reasoning
 * from two triggers declared `before update of status` and a table-level
 * INSERT grant held by `authenticated`. Measured, it does not reproduce: Wave 1
 * added `app.guard_rental_insert_lifecycle`, a BEFORE INSERT trigger that
 * refuses any insert past `reserved`, and a direct status edit is refused
 * separately again. The first half of this file is that measurement, kept as a
 * regression so the disposition stays true rather than remaining an argument.
 *
 * The second half is the one change that followed from it. The guard holding
 * the line is scoped to `current_user`, so it does not run inside a SECURITY
 * DEFINER function; the deposit requirement now holds on INSERT regardless of
 * caller. Defence in depth against a path that does not exist yet.
 *
 * PGlite is one connection, so genuinely concurrent sessions cannot be run
 * here. The concurrency case below is the serialized equivalent: the state a
 * second transaction would have committed, applied before the checkout, with
 * the server re-reading rather than trusting what the client last saw. That is
 * the property under test; it is not a substitute for a two-session race, and
 * nothing here is manual acceptance.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, checkOutAtAgreedStart, signUp } from './support/harness'

let db: TestDatabase

let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let customerId: string
let otherOwnerId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2041, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(periodCursor)
  periodCursor += (days + 2) * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

async function freshVehicle(orgId = organizationId): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Commitment', $2, 'EUR', 5000) returning id`,
    [orgId, `D28-${String(seq).padStart(4, '0')}`],
  )
  return row!.id
}

const setAgencyDefaultDeposit = (minor: number) =>
  db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [organizationId, minor],
  )

/**
 * An INSERT of whatever columns the caller chooses. `as` decides who issues it:
 * 'owner' keeps every privilege, so only a trigger can refuse; 'staff' is the
 * position a browser session occupies.
 */
async function insertRental(
  columns: Record<string, unknown>,
  as: 'owner' | 'staff' = 'owner',
): Promise<unknown> {
  const period = nextPeriod()
  const vehicleId = await freshVehicle()
  const row: Record<string, unknown> = {
    organization_id: organizationId,
    vehicle_id: vehicleId,
    customer_id: customerId,
    starts_at: period.startsAt,
    ends_at: period.endsAt,
    currency: 'EUR',
    daily_rate_minor: 5000,
    ...columns,
  }
  const names = Object.keys(row)
  const values = names.map((name) => row[name])
  const sql = `insert into public.rentals (${names.join(', ')}) values (${names
    .map((_, index) => `$${index + 1}`)
    .join(', ')}) returning id`

  if (as === 'owner') return db.sql(sql, values)
  return db.asUser(staffId, (session) => session.sql(sql, values))
}

/** A reserved rental created the way the product creates one. */
async function reservedRental(): Promise<string> {
  const period = nextPeriod()
  const vehicleId = await freshVehicle()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved', 5000, 3, 0)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [organizationId, row!.id, customerId],
  )
  return row!.id
}

const collect = (rentalId: string, amount: number) =>
  db.asUser(staffId, (session) =>
    session.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
      rentalId,
      amount,
    ]),
  )

const adjust = (
  rentalId: string,
  requiredMinor: number,
  reason: string,
  waive: boolean,
  userId: string,
) =>
  db.asUser(userId, (session) =>
    session.sql(`select public.rental_adjust_deposit_requirement($1, $2, $3, $4)`, [
      rentalId,
      requiredMinor,
      reason,
      waive,
    ]),
  )

async function numberOf(rentalId: string, column: string): Promise<number> {
  const [row] = await db.sql<Record<string, number>>(
    `select ${column} as value from public.rentals where id = $1`,
    [rentalId],
  )
  return Number(row!.value)
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'd28-owner@example.test',
    fullName: 'Commitment Owner',
    organizationName: 'Commitment Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'd28-manager@example.test', fullName: 'Mgr' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'd28-staff@example.test', fullName: 'Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Commitment', 'Customer', 'd28-customer@example.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const other = await signUp(db, {
    email: 'd28-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'Other Agency',
    currency: 'EUR',
  })
  otherOwnerId = other.userId
})

afterAll(async () => {
  await db?.close()
})

describe('D-28 — every write path that reaches the rental, measured', () => {
  /*
   * D-28 recorded that the deposit control did not cover every write path,
   * reasoning from the shape of two triggers: both `before update of status`,
   * with `authenticated` holding table-level INSERT. The reasoning was sound
   * and the conclusion was wrong, because it left out a third guard.
   *
   * `app.guard_rental_insert_lifecycle`, added by Wave 1 in 20270101100000,
   * fires BEFORE INSERT and refuses any insert whose status is past reserved.
   * These tests exercise each door rather than reading the triggers, so the
   * disposition rests on behaviour.
   */

  it('refuses a rental created already out, from a member of staff', async () => {
    await setAgencyDefaultDeposit(45_000)

    await db.expectRejection(
      () => insertRental({ status: 'active' }, 'staff'),
      /Rental lifecycle facts must be recorded through the authorized rental operation/,
    )
  })

  it('refuses one created already completed', async () => {
    await db.expectRejection(
      () => insertRental({ status: 'completed' }, 'staff'),
      /Rental lifecycle facts must be recorded through the authorized rental operation/,
    )
  })

  it('refuses the same insert from the service role', async () => {
    const period = nextPeriod()
    const vehicleId = await freshVehicle()
    await db.expectRejection(
      () =>
        db.asServiceRole(staffId, (session) =>
          session.sql(
            `insert into public.rentals
               (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
                daily_rate_minor, status)
             values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 5000, 'active')`,
            [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
          ),
        ),
      /Rental lifecycle facts must be recorded through the authorized rental operation/,
    )
  })

  it('writes the agency requirement onto a reservation that tried to state zero', async () => {
    await setAgencyDefaultDeposit(45_000)

    const rows = (await insertRental({ status: 'reserved', deposit_minor: 0 }, 'staff')) as {
      id: string
    }[]

    // Stating zero on a reserved insert buys nothing: the freeze trigger takes
    // the agency amount, so there is no requirement to have bypassed.
    expect(await numberOf(rows[0]!.id, 'deposit_minor')).toBe(45_000)
  })

  it('refuses a direct status edit from staff, from the service role, and in either shape', async () => {
    await setAgencyDefaultDeposit(45_000)

    const plain = await reservedRental()
    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => session.sql(`update public.rentals set status = 'active' where id = $1`, [plain]),
        /The status of a rental is set by the action that changes it/,
      ),
    )

    const combined = await reservedRental()
    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `update public.rentals set deposit_minor = 0, status = 'active' where id = $1`,
            [combined],
          ),
        /The deposit requirement cannot be changed after handover or outside a confirmed reservation/,
      ),
    )

    const viaService = await reservedRental()
    await db.expectRejection(
      () =>
        db.asServiceRole(staffId, (session) =>
          session.sql(`update public.rentals set status = 'active' where id = $1`, [viaService]),
        ),
      /The status of a rental is set by the action that changes it/,
    )
  })

  /*
   * The other half of the measurement: the supported path still works. A
   * refusal everywhere is easy and useless, and the guards above are only
   * worth anything if the way the product actually creates a rental is
   * untouched by them.
   */
  it('still creates a rental through the path the product uses', async () => {
    await setAgencyDefaultDeposit(0)
    const vehicleId = await freshVehicle()
    const period = nextPeriod()

    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_create_taxed(
           $1, $2, $3, $4::timestamptz, $5::timestamptz, 3,
           '{}'::uuid[], '{}'::uuid[], null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [vehicleId, customerId, customerId, period.startsAt, period.endsAt],
      ),
    )

    expect(rows).toHaveLength(1)
    const [created] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rows[0]!.id],
    )
    expect(created!.status).toBe('draft')
  })

  it('throws away a forged held balance rather than letting it satisfy anything', async () => {
    await setAgencyDefaultDeposit(45_000)
    const rentalId = await reservedRental()

    await db.asUser(staffId, (session) =>
      session.sql(`update public.rentals set deposit_held_minor = 45000 where id = $1`, [rentalId]),
    )

    expect(await numberOf(rentalId, 'deposit_held_minor')).toBe(0)
  })
})

describe('D-28 — the deposit guard does not depend on who is calling', () => {
  /*
   * The guard that refuses a committed INSERT today is scoped
   * `IF current_user IN ('authenticated', 'service_role')`. Inside a SECURITY
   * DEFINER function owned by postgres that is neither, so the guard does not
   * run. Nothing exploits that today. These tests are about the deposit
   * requirement holding anyway, which is the part that should not depend on
   * the caller, and they use the owner identity because it is the one with
   * every privilege — so only the trigger can refuse.
   */

  it('refuses a rental created already out when the agency requires a deposit', async () => {
    await setAgencyDefaultDeposit(45_000)

    await db.expectRejection(
      () => insertRental({ status: 'active' }),
      /Collect the full required deposit/,
    )
  })

  it('refuses one that understates the requirement to zero', async () => {
    await setAgencyDefaultDeposit(45_000)

    const message = await db.expectRejection(
      () => insertRental({ status: 'active', deposit_minor: 0 }),
      /Collect the full required deposit/,
    )
    expect(message).toContain('45000')
  })

  it('accepts one created already out when the agency requires nothing', async () => {
    await setAgencyDefaultDeposit(0)

    const rows = (await insertRental({ status: 'active' })) as { id: string }[]
    expect(rows).toHaveLength(1)
  })

  it('accepts one whose stated held funds cover the agency requirement', async () => {
    await setAgencyDefaultDeposit(20_000)

    const rows = (await insertRental({
      status: 'active',
      deposit_minor: 20_000,
      deposit_held_minor: 20_000,
    })) as { id: string }[]
    expect(rows).toHaveLength(1)
  })

  it('does not rewrite a stated requirement', async () => {
    await setAgencyDefaultDeposit(10_000)

    const rows = (await insertRental({
      status: 'active',
      deposit_minor: 25_000,
      deposit_held_minor: 25_000,
    })) as { id: string }[]

    // 25,000 was stated and 25,000 stands. Freezing the agency default over it
    // would be rewriting a historical requirement decision.
    expect(await numberOf(rows[0]!.id, 'deposit_minor')).toBe(25_000)
  })

  /*
   * A completed rental has normally had its deposit refunded, so a zero held
   * balance there is honest. Requiring funds on a completed insert refused
   * three existing fixtures that represent exactly that, which is how the
   * scope of this arm was decided.
   */
  it('leaves a completed rental with a settled deposit alone', async () => {
    await setAgencyDefaultDeposit(0)

    const rows = (await insertRental({
      status: 'completed',
      deposit_minor: 30_000,
      deposit_held_minor: 0,
    })) as { id: string }[]
    expect(rows).toHaveLength(1)
  })

  it('fires on INSERT as well as UPDATE, by its declaration', async () => {
    const [row] = await db.sql<{ on_insert: boolean; on_update: boolean }>(
      `select (t.tgtype & 4) = 4 as on_insert, (t.tgtype & 16) = 16 as on_update
         from pg_catalog.pg_trigger t
        where t.tgrelid = 'public.rentals'::regclass
          and t.tgname = 'rentals_require_deposit_before_checkout'
          and not t.tgisinternal`,
    )
    expect(row!.on_insert).toBe(true)
    expect(row!.on_update).toBe(true)
  })

  it('keeps the trigger function out of reach of the roles it guards', async () => {
    const [row] = await db.sql<{ authenticated: boolean; anon: boolean }>(
      `select has_function_privilege('authenticated',
                'app.require_deposit_before_rental_checkout()', 'EXECUTE') as authenticated,
              has_function_privilege('anon',
                'app.require_deposit_before_rental_checkout()', 'EXECUTE') as anon`,
    )
    expect(row!.authenticated).toBe(false)
    expect(row!.anon).toBe(false)
  })
})

describe('D-28 — the checkout path is unchanged', () => {
  it('refuses checkout with no deposit collected', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rentalId, 1000),
        /Collect the full required deposit/,
      ),
    )
  })

  it('refuses checkout on a partial deposit', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])
    await collect(rentalId, 10_000)

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rentalId, 1000),
        /Collect the full required deposit/,
      ),
    )
  })

  it('allows checkout once the requirement is satisfied', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])
    await collect(rentalId, 30_000)

    await db.asUser(staffId, (session) => checkOutAtAgreedStart(session, rentalId, 1000))

    const [row] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('active')
  })

  it('refuses checkout again after the requirement is raised past what was collected', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])
    await collect(rentalId, 30_000)

    await adjust(rentalId, 45_000, 'Damage history on the previous hire.', false, managerId)

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rentalId, 1000),
        /Collect the full required deposit/,
      ),
    )
  })

  it('allows checkout after an authorized waiver, and does not touch the held funds', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])
    await collect(rentalId, 30_000)
    const heldBefore = await numberOf(rentalId, 'deposit_held_minor')

    await adjust(rentalId, 0, 'Long-standing corporate account.', true, managerId)
    await db.asUser(staffId, (session) => checkOutAtAgreedStart(session, rentalId, 1000))

    expect(await numberOf(rentalId, 'deposit_minor')).toBe(0)
    // Requirement state and money movement are separate concepts. Waiving the
    // requirement must not refund, apply or convert a penny.
    expect(await numberOf(rentalId, 'deposit_held_minor')).toBe(heldBefore)
  })

  it('refuses a checkout driven by a client that still believes the old requirement', async () => {
    await setAgencyDefaultDeposit(10_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 10000 where id = $1`, [rentalId])
    await collect(rentalId, 10_000)

    // The requirement moves after the browser last read it. The client has no
    // idea and asks for the handover anyway; the server re-reads the position
    // inside the transaction rather than trusting what the client last saw.
    await adjust(rentalId, 25_000, 'Vehicle class changed on the agreement.', false, managerId)

    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () => checkOutAtAgreedStart(session, rentalId, 1000),
        /Collect the full required deposit/,
      ),
    )
  })
})

describe('D-28 — who may change a requirement, and on what terms', () => {
  it('refuses a waiver from a member of staff', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.expectRejection(
      () => adjust(rentalId, 0, 'No reason the desk should decide.', true, staffId),
      /Rental not found/,
    )
    expect(await numberOf(rentalId, 'deposit_minor')).toBe(30_000)
  })

  it('refuses an adjustment with no reason, and one that is too short', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.expectRejection(
      () => adjust(rentalId, 45_000, '   ', false, managerId),
      /Provide a reason/,
    )
    await db.expectRejection(
      () => adjust(rentalId, 45_000, 'ok', false, managerId),
      /Provide a reason/,
    )
    expect(await numberOf(rentalId, 'deposit_minor')).toBe(30_000)
  })

  it('refuses a waiver that does not set the requirement to zero', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.expectRejection(
      () => adjust(rentalId, 15_000, 'Half, as a goodwill gesture.', true, managerId),
      /Select waive only when setting the requirement to zero/,
    )
  })

  it('refuses a direct UPDATE of the requirement with no authorized adjustment behind it', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () => session.sql(`update public.rentals set deposit_minor = 0 where id = $1`, [rentalId]),
        /Use the authorized deposit adjustment action/,
      ),
    )
    expect(await numberOf(rentalId, 'deposit_minor')).toBe(30_000)
  })

  it('refuses an adjustment from another agency', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await db.sql(`update public.rentals set deposit_minor = 30000 where id = $1`, [rentalId])

    await db.expectRejection(
      () => adjust(rentalId, 0, 'Not my agency, not my rental.', true, otherOwnerId),
      /Rental not found/,
    )
    expect(await numberOf(rentalId, 'deposit_minor')).toBe(30_000)
  })
})

/**
 * W2-F01 — the requirement history, which until now nothing could read.
 *
 * The table has recorded every field since 20270103100000 and both the table
 * grants and a deny-all policy kept it unreadable, so the interface could not
 * tell a waived requirement from one that never existed. The read path is a
 * function rather than a grant, because that policy is asserted by a later
 * migration and is meant to stay.
 */
describe('W2-F01 — reading how the requirement got where it is', () => {
  const history = (rentalId: string, userId: string) =>
    db.asUser(userId, (session) =>
      session.sql<{
        previous_minor: number
        required_minor: number
        adjustment_kind: string
        reason: string | null
        actor_id: string
      }>(`select * from public.rental_deposit_requirement_history($1)`, [rentalId]),
    )

  it('returns nothing for a rental whose requirement has never changed', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()

    expect(await history(rentalId, managerId)).toEqual([])
  })

  it('tells a waiver apart from a rental that never required a deposit', async () => {
    await setAgencyDefaultDeposit(0)
    const neverRequired = await reservedRental()

    await setAgencyDefaultDeposit(30_000)
    const waived = await reservedRental()
    await adjust(waived, 0, 'Long-standing corporate account.', true, managerId)

    // Both now sit at a zero requirement. Only one of them is a decision.
    expect(await numberOf(neverRequired, 'deposit_minor')).toBe(0)
    expect(await numberOf(waived, 'deposit_minor')).toBe(0)

    expect(await history(neverRequired, managerId)).toEqual([])
    const waivedHistory = await history(waived, managerId)
    expect(waivedHistory).toHaveLength(1)
    expect(waivedHistory[0]!.adjustment_kind).toBe('waive')
  })

  it('carries the original requirement, each revision, the actor and the reason', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()

    await adjust(rentalId, 45_000, 'Damage history on the previous hire.', false, managerId)
    await adjust(rentalId, 0, 'Goodwill after the branch error.', true, managerId)

    const rows = await history(rentalId, managerId)
    expect(rows).toHaveLength(2)
    // Oldest first, so the first row's previous amount is what the rental
    // inherited when it was confirmed.
    expect(Number(rows[0]!.previous_minor)).toBe(30_000)
    expect(Number(rows[0]!.required_minor)).toBe(45_000)
    expect(rows[0]!.adjustment_kind).toBe('adjust')
    expect(rows[0]!.reason).toMatch(/damage history/i)
    expect(rows[0]!.actor_id).toBe(managerId)

    expect(Number(rows[1]!.previous_minor)).toBe(45_000)
    expect(Number(rows[1]!.required_minor)).toBe(0)
    expect(rows[1]!.adjustment_kind).toBe('waive')
  })

  /*
   * A member of staff has to be able to tell a waiver from a rental that never
   * required a deposit -- that is operational. WHY a manager waived it is
   * management reasoning and stays with management, as the confidential
   * explanation on an eligibility decision does.
   */
  it('gives staff the amounts and the decision, and withholds the reason', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()
    await adjust(rentalId, 0, 'Commercially sensitive, management only.', true, managerId)

    const rows = await history(rentalId, staffId)
    expect(rows).toHaveLength(1)
    expect(Number(rows[0]!.previous_minor)).toBe(30_000)
    expect(rows[0]!.adjustment_kind).toBe('waive')
    expect(rows[0]!.reason).toBeNull()
  })

  it('refuses a rental in another agency without saying whether it exists', async () => {
    await setAgencyDefaultDeposit(30_000)
    const rentalId = await reservedRental()

    await db.expectRejection(() => history(rentalId, otherOwnerId), /Rental not found/)
  })

  it('is denied to anon', async () => {
    const rentalId = await reservedRental()
    await db.asAnon((session) =>
      session.expectRejection(() =>
        session.sql(`select * from public.rental_deposit_requirement_history($1)`, [rentalId]),
      ),
    )
  })

  it('leaves the table itself unreadable, which is what the policy asserts', async () => {
    const [row] = await db.sql<{ authenticated: boolean; anon: boolean; policy: boolean }>(
      `select has_table_privilege('authenticated',
                'public.rental_deposit_requirement_adjustments', 'SELECT') as authenticated,
              has_table_privilege('anon',
                'public.rental_deposit_requirement_adjustments', 'SELECT') as anon,
              exists (select 1 from pg_catalog.pg_policy p
                       where p.polrelid = 'public.rental_deposit_requirement_adjustments'::regclass
                         and p.polname = 'rental_deposit_requirement_adjustments_no_api_access')
                as policy`,
    )
    expect(row!.authenticated).toBe(false)
    expect(row!.anon).toBe(false)
    expect(row!.policy).toBe(true)
  })
})
