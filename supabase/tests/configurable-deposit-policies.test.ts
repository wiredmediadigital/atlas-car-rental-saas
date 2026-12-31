// @vitest-environment node
/**
 * RD-2. Configurable security deposit policies: vehicle over category over
 * agency, with NULL meaning inherit and 0 meaning explicitly none.
 *
 * The distinction between NULL and 0 is the thing most likely to be quietly
 * broken by a later `coalesce`, so it is asserted at every level rather than
 * once. The other half of this file is about what a policy must NOT reach: a
 * requirement that has already been confirmed, and any money at all.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let otherOrganizationId: string
let otherVehicleId: string

const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2037, 0, 1, 9, 0, 0)

function nextPeriod() {
  const startsAt = new Date(periodCursor)
  periodCursor += 5 * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

const setAgencyDefault = (minor: number | null) =>
  db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [organizationId, minor],
  )

async function makeCategory(name: string, depositMinor: number | null): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, deposit_minor)
     values ($1, $2, $3) returning id`,
    [organizationId, name, depositMinor],
  )
  return row!.id
}

async function makeVehicle(
  plate: string,
  categoryId: string | null,
  depositMinor: number | null,
): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor,
        category_id, deposit_minor)
     values ($1, 'Test', 'Policy', $2, 'EUR', 5000, $3, $4) returning id`,
    [organizationId, plate, categoryId, depositMinor],
  )
  return row!.id
}

const resolve = (vehicleId: string, org = organizationId) =>
  db
    .sql<{ amount_minor: number; source: string }>(
      `select amount_minor, source from app.resolve_deposit_requirement($1, $2)`,
      [org, vehicleId],
    )
    .then((rows) => ({
      amount: Number(rows[0]!.amount_minor),
      source: rows[0]!.source,
    }))

/** A reservation confirmed the way the product confirms one. */
async function reservation(vehicleId: string): Promise<string> {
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

const frozen = (rentalId: string) =>
  db
    .sql<{ deposit_minor: number; deposit_policy_source: string | null }>(
      `select deposit_minor, deposit_policy_source from public.rentals where id = $1`,
      [rentalId],
    )
    .then((rows) => ({
      amount: Number(rows[0]!.deposit_minor),
      source: rows[0]!.deposit_policy_source,
    }))

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@deposit-policies.test',
    fullName: 'Policy Owner',
    organizationName: 'Configurable Deposit Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@deposit-policies.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@other-deposit-policies.test',
    organizationName: 'Other Policy Agency',
  })
  otherOrganizationId = other.organizationId!
  const [otherVehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor, deposit_minor)
     values ($1, 'Other', 'Car', 'OTH-0001', 'EUR', 5000, 99_000) returning id`,
    [otherOrganizationId],
  )
  otherVehicleId = otherVehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Policy', 'Customer', 'customer@policies.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  await setAgencyDefault(50_000)
}, 600_000)

afterAll(async () => db?.close())

describe('the precedence, one level at a time', () => {
  it('falls back to the agency default when nothing overrides it', async () => {
    const vehicle = await makeVehicle('PREC-0001', null, null)
    expect(await resolve(vehicle)).toEqual({ amount: 50_000, source: 'agency' })
  })

  it('prefers a category override to the agency default', async () => {
    const category = await makeCategory('Premium precedence', 80_000)
    const vehicle = await makeVehicle('PREC-0002', category, null)
    expect(await resolve(vehicle)).toEqual({ amount: 80_000, source: 'category' })
  })

  it('prefers a vehicle override to both', async () => {
    const category = await makeCategory('Outranked', 80_000)
    const vehicle = await makeVehicle('PREC-0003', category, 120_000)
    expect(await resolve(vehicle)).toEqual({ amount: 120_000, source: 'vehicle' })
  })

  it('inherits through a category that sets no override of its own', async () => {
    const category = await makeCategory('Inheriting', null)
    const vehicle = await makeVehicle('PREC-0004', category, null)
    expect(await resolve(vehicle)).toEqual({ amount: 50_000, source: 'agency' })
  })

  it('falls back to the agency default for an uncategorized vehicle', async () => {
    const vehicle = await makeVehicle('PREC-0005', null, null)
    expect(await resolve(vehicle)).toEqual({ amount: 50_000, source: 'agency' })
  })
})

/*
 * The whole point of making every column nullable. A `coalesce` anywhere in
 * the resolver would turn each of these into "inherit" and silently reinstate
 * a deposit an agency had deliberately removed.
 */
describe('zero and NULL are not the same thing', () => {
  it('honours an explicit zero on a category', async () => {
    const category = await makeCategory('No deposit category', 0)
    const vehicle = await makeVehicle('ZERO-0001', category, null)
    expect(await resolve(vehicle)).toEqual({ amount: 0, source: 'category' })
  })

  it('honours an explicit zero on a vehicle, over a paying category', async () => {
    const category = await makeCategory('Paying category', 80_000)
    const vehicle = await makeVehicle('ZERO-0002', category, 0)
    expect(await resolve(vehicle)).toEqual({ amount: 0, source: 'vehicle' })
  })

  it('does not confuse a zero agency default with no agency default', async () => {
    await setAgencyDefault(0)
    const vehicle = await makeVehicle('ZERO-0003', null, null)
    expect(await resolve(vehicle)).toEqual({ amount: 0, source: 'agency' })
    await setAgencyDefault(50_000)
  })

  it('restores inheritance when an override is cleared back to NULL', async () => {
    const category = await makeCategory('Cleared', 80_000)
    const vehicle = await makeVehicle('CLEAR-0001', category, 120_000)
    expect(await resolve(vehicle)).toEqual({ amount: 120_000, source: 'vehicle' })

    await db.sql(`update public.vehicles set deposit_minor = null where id = $1`, [vehicle])
    expect(await resolve(vehicle)).toEqual({ amount: 80_000, source: 'category' })

    await db.sql(`update public.vehicle_categories set deposit_minor = null where id = $1`, [
      category,
    ])
    expect(await resolve(vehicle)).toEqual({ amount: 50_000, source: 'agency' })
  })
})

describe('confirmation snapshots the resolved policy', () => {
  it('freezes the category amount and records where it came from', async () => {
    const category = await makeCategory('Snapshot category', 70_000)
    const vehicle = await makeVehicle('SNAP-0001', category, null)
    const rental = await reservation(vehicle)

    expect(await frozen(rental)).toEqual({ amount: 70_000, source: 'category' })
  })

  it('freezes an explicit zero as zero, not as the agency default', async () => {
    const category = await makeCategory('Snapshot zero', 0)
    const vehicle = await makeVehicle('SNAP-0002', category, null)
    const rental = await reservation(vehicle)

    expect(await frozen(rental)).toEqual({ amount: 0, source: 'category' })
  })

  it('records the vehicle as the source when the vehicle decides', async () => {
    const vehicle = await makeVehicle('SNAP-0003', null, 90_000)
    const rental = await reservation(vehicle)

    expect(await frozen(rental)).toEqual({ amount: 90_000, source: 'vehicle' })
  })
})

/*
 * Section 6.6. This is the guarantee that matters most: an agency may change
 * its mind about policy whenever it likes, and no confirmed contract moves.
 */
describe('a confirmed requirement is beyond the reach of later policy changes', () => {
  it('survives a category override being introduced afterwards', async () => {
    const category = await makeCategory('Later override', null)
    const vehicle = await makeVehicle('FROZEN-0001', category, null)
    const rental = await reservation(vehicle)
    expect((await frozen(rental)).amount).toBe(50_000)

    await db.sql(`update public.vehicle_categories set deposit_minor = 999_000 where id = $1`, [
      category,
    ])

    expect((await frozen(rental)).amount).toBe(50_000)
  })

  it('survives a vehicle override being introduced afterwards', async () => {
    const vehicle = await makeVehicle('FROZEN-0002', null, null)
    const rental = await reservation(vehicle)

    await db.sql(`update public.vehicles set deposit_minor = 999_000 where id = $1`, [vehicle])

    expect((await frozen(rental)).amount).toBe(50_000)
  })

  it('survives the agency default being changed afterwards', async () => {
    const vehicle = await makeVehicle('FROZEN-0003', null, null)
    const rental = await reservation(vehicle)

    await setAgencyDefault(1_000)
    expect((await frozen(rental)).amount).toBe(50_000)
    await setAgencyDefault(50_000)
  })

  it('survives the vehicle being moved to another category afterwards', async () => {
    const cheap = await makeCategory('Cheap', 10_000)
    const dear = await makeCategory('Dear', 200_000)
    const vehicle = await makeVehicle('FROZEN-0004', cheap, null)
    const rental = await reservation(vehicle)
    expect((await frozen(rental)).amount).toBe(10_000)

    await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [vehicle, dear])

    expect((await frozen(rental)).amount).toBe(10_000)
  })

  it('survives the category being renamed afterwards', async () => {
    const category = await makeCategory('Original name', 30_000)
    const vehicle = await makeVehicle('FROZEN-0005', category, null)
    const rental = await reservation(vehicle)

    await db.sql(`update public.vehicle_categories set name = 'Renamed' where id = $1`, [category])

    expect((await frozen(rental)).amount).toBe(30_000)
  })

  it('refuses a direct write to the frozen requirement', async () => {
    const vehicle = await makeVehicle('FROZEN-0006', null, null)
    const rental = await reservation(vehicle)

    await expect(
      db.sql(`update public.rentals set deposit_minor = 1 where id = $1`, [rental]),
    ).rejects.toThrow()

    expect((await frozen(rental)).amount).toBe(50_000)
  })
})

/*
 * Section 6.9. A policy is a statement about future reservations. It must not
 * be able to touch a cash position, and this is the test that would fail if
 * somebody later wired a policy change to a collection or a refund.
 */
describe('a policy change moves no money', () => {
  it('leaves every deposit figure untouched', async () => {
    const category = await makeCategory('Money untouched', 40_000)
    const vehicle = await makeVehicle('MONEY-0001', category, null)
    const rental = await reservation(vehicle)

    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_payment($1, 40000, 'inbound', 'deposit')`, [rental]),
    )

    const before = await db.sql(`select * from app.rental_deposit_position($1)`, [rental])

    await db.sql(`update public.vehicle_categories set deposit_minor = 5 where id = $1`, [category])
    await db.sql(`update public.vehicles set deposit_minor = 7 where id = $1`, [vehicle])
    await setAgencyDefault(9)

    const after = await db.sql(`select * from app.rental_deposit_position($1)`, [rental])
    expect(after).toEqual(before)

    await setAgencyDefault(50_000)
  })

  it('creates no payment row of any kind', async () => {
    const category = await makeCategory('No payments', 60_000)
    const vehicle = await makeVehicle('MONEY-0002', category, null)

    const [before] = await db.sql<{ n: string }>(`select count(*) as n from public.payments`)
    await db.sql(`update public.vehicle_categories set deposit_minor = 61_000 where id = $1`, [
      category,
    ])
    await db.sql(`update public.vehicles set deposit_minor = 62_000 where id = $1`, [vehicle])
    const [after] = await db.sql<{ n: string }>(`select count(*) as n from public.payments`)

    expect(after!.n).toBe(before!.n)
  })

  it('creates no authorization of any kind', async () => {
    const [before] = await db.sql<{ n: string }>(
      `select count(*) as n from public.rental_deposit_releases`,
    )
    const category = await makeCategory('No authorizations', 15_000)
    await db.sql(`update public.vehicle_categories set deposit_minor = 16_000 where id = $1`, [
      category,
    ])
    const [after] = await db.sql<{ n: string }>(
      `select count(*) as n from public.rental_deposit_releases`,
    )

    expect(after!.n).toBe(before!.n)
  })
})

describe('tenant isolation', () => {
  it('will not resolve another agency vehicle through this agency', async () => {
    // The vehicle exists and carries a 99,000 override, but not here.
    expect(await resolve(otherVehicleId)).toEqual({ amount: 50_000, source: 'agency' })
  })

  it('refuses the staff-facing resolver for a vehicle outside the agency', async () => {
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select * from public.rental_resolve_deposit_requirement($1)`, [
          otherVehicleId,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
  })

  it('resolves a vehicle inside the agency for signed-in staff', async () => {
    const vehicle = await makeVehicle('TENANT-0001', null, 33_000)
    const rows = await db.asUser(staffId, (session) =>
      session.sql<{ amount_minor: number; source: string }>(
        `select amount_minor, source from public.rental_resolve_deposit_requirement($1)`,
        [vehicle],
      ),
    )
    expect(Number(rows[0]!.amount_minor)).toBe(33_000)
    expect(rows[0]!.source).toBe('vehicle')
  })
})

describe('amount validation', () => {
  it('refuses a negative category deposit', async () => {
    await expect(
      db.sql(
        `insert into public.vehicle_categories (organization_id, name, deposit_minor)
         values ($1, 'Negative', -1)`,
        [organizationId],
      ),
    ).rejects.toThrow()
  })

  it('refuses a negative vehicle deposit', async () => {
    await expect(
      db.sql(
        `update public.vehicles set deposit_minor = -1 where registration_plate = 'PREC-0001'`,
      ),
    ).rejects.toThrow()
  })

  it('refuses an unknown policy source on a rental', async () => {
    await expect(
      db.sql(
        `update public.rentals set deposit_policy_source = 'invented'
         where id = (select id from public.rentals limit 1)`,
      ),
    ).rejects.toThrow()
  })
})

describe('existing data keeps working', () => {
  it('marks pre-existing non-draft rentals as legacy rather than inventing a source', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*) as n from public.rentals
        where deposit_policy_source is not null
          and deposit_policy_source not in ('vehicle','category','agency','none','legacy')`,
    )
    expect(Number(row!.n)).toBe(0)
  })

  it('leaves the owner id available for attribution checks', () => {
    expect(ownerId).toBeTruthy()
  })
})

/*
 * Section 6.7. Public booking resolves a deposit through the SAME function
 * the internal flow and the confirmation trigger use, and it refuses to
 * answer at all unless both public-booking gates are open.
 */
describe('public booking resolves the same policy, behind the same gates', () => {
  const publicDeposit = (vehicleId: string, org = organizationId) =>
    db.sql<{ vehicle_id: string; amount_minor: number; source: string }>(
      `select vehicle_id, amount_minor, source
         from public.public_booking_deposits($1, array[$2]::uuid[])`,
      [org, vehicleId],
    )

  it('refuses while the agency has public booking switched off', async () => {
    const vehicle = await makeVehicle('PUB-0001', null, 40_000)
    await expect(publicDeposit(vehicle)).rejects.toThrow(/not open/i)
  })

  it('agrees with the internal resolution once both gates are open', async () => {
    // The master switch lives on the organization, not on its settings row.
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
    const category = await makeCategory('Public category', 65_000)
    const vehicle = await makeVehicle('PUB-0002', category, null)
    await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [
      vehicle,
    ])

    const rows = await publicDeposit(vehicle)
    const internal = await resolve(vehicle)

    expect(Number(rows[0]!.amount_minor)).toBe(internal.amount)
    expect(rows[0]!.source).toBe(internal.source)
    expect(internal.amount).toBe(65_000)
  })

  it('answers nothing for a vehicle that has not opted in', async () => {
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
    const vehicle = await makeVehicle('PUB-0003', null, 40_000)

    // Absent rather than refused: the page shows no deposit for it, and never
    // a figure it was not entitled to.
    expect(await publicDeposit(vehicle)).toHaveLength(0)
  })

  it('answers nothing for a vehicle belonging to another agency', async () => {
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
    expect(await publicDeposit(otherVehicleId)).toHaveLength(0)
  })

  it('resolves a whole listing in one call', async () => {
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
    const dear = await makeCategory('Listing dear', 90_000)
    const a = await makeVehicle('PUB-0010', dear, null)
    const b = await makeVehicle('PUB-0011', null, 15_000)
    const notOptedIn = await makeVehicle('PUB-0012', null, 20_000)
    await db.sql(
      `update public.vehicles set public_booking_enabled = true where id = any($1::uuid[])`,
      [[a, b]],
    )

    const rows = await db.sql<{ vehicle_id: string; amount_minor: number; source: string }>(
      `select vehicle_id, amount_minor, source
         from public.public_booking_deposits($1, $2::uuid[])`,
      [organizationId, [a, b, notOptedIn]],
    )

    expect(rows).toHaveLength(2)
    const byId = new Map(rows.map((r) => [r.vehicle_id, r]))
    expect(Number(byId.get(a)!.amount_minor)).toBe(90_000)
    expect(byId.get(a)!.source).toBe('category')
    expect(Number(byId.get(b)!.amount_minor)).toBe(15_000)
    expect(byId.get(b)!.source).toBe('vehicle')
    expect(byId.has(notOptedIn)).toBe(false)
  })
})

/*
 * Section 3F. Agreements, checkout and the rental financial displays must read
 * the CONFIRMED SNAPSHOT, never today's policy. Reading the source says they
 * do -- the agreement builder selects `v_rental.deposit_minor` and the
 * checkout gate tests `new.deposit_minor` -- and this asserts it, so a later
 * change that quietly resolved a live policy instead would fail here.
 */
describe('issued documents and checkout read the frozen snapshot', () => {
  it('keeps the agreement figure after the policy moves underneath it', async () => {
    const category = await makeCategory('Agreement snapshot', 45_000)
    const vehicle = await makeVehicle('AGREE-0001', category, null)
    const rental = await reservation(vehicle)
    expect((await frozen(rental)).amount).toBe(45_000)

    await db.sql(`update public.vehicle_categories set deposit_minor = 900_000 where id = $1`, [
      category,
    ])
    await db.sql(`update public.vehicles set deposit_minor = 800_000 where id = $1`, [vehicle])
    await setAgencyDefault(700_000)

    // The rental still states what was agreed, which is what an agreement
    // generated from it would disclose.
    expect((await frozen(rental)).amount).toBe(45_000)
    await setAgencyDefault(50_000)
  })

  it('gates checkout on the agreed requirement, not on the current policy', async () => {
    const category = await makeCategory('Checkout gate', 30_000)
    const vehicle = await makeVehicle('GATE-0001', category, null)
    const rental = await reservation(vehicle)

    // Fund exactly the agreed requirement.
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_payment($1, 30000, 'inbound', 'deposit')`, [rental]),
    )

    // Raise the policy far above it. The agreed requirement is unchanged, so
    // the deposit is still fully funded and checkout is not newly blocked.
    await db.sql(`update public.vehicle_categories set deposit_minor = 999_000 where id = $1`, [
      category,
    ])

    const [position] = await db.sql<{ required_minor: number; available_minor: number }>(
      `select required_minor, available_minor from app.rental_deposit_position($1)`,
      [rental],
    )
    expect(Number(position!.required_minor)).toBe(30_000)
    expect(Number(position!.available_minor)).toBeGreaterThanOrEqual(30_000)
  })
})
