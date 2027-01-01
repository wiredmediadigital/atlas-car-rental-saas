// @vitest-environment node
/**
 * The deposit hierarchy, driven from the vehicle editor rather than from the
 * table -- RD-UAT-005, section 6.3.
 *
 * `configurable-deposit-policies.test.ts` already proves the RULES: vehicle
 * over category over agency, NULL meaning inherit and 0 meaning explicitly
 * none. It sets every policy it tests by writing the column directly, as the
 * ambient superuser, which is the right way to test a resolver and is exactly
 * why it could not see RD-UAT-005-03. The resolver was never wrong. What was
 * wrong was that a person could not configure it and keep the configuration.
 *
 * So this file changes policies the way an agency changes them -- through the
 * vehicle editor and through `public.vehicle_category_set_deposit` -- and then
 * asks what a customer would be quoted and what a confirmed reservation is
 * signed with.
 *
 * THE FIXTURE IS THE ONE FROM STAGING, to the figure. The agency requires
 * $500. Economy requires $1,000. A vehicle may say $750 of its own. Those are
 * the numbers on `yeklucfthspvejlkffln` on 2027-01-01, and the reason they
 * are repeated here is that the owner will retest against them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, checkOutAtAgreedStart, signUp } from './support/harness'
import { openVehicleEditor, saveVehicleEditor } from './support/vehicle-editor'

const CURRENCY = 'USD'
const AGENCY_DEFAULT = 50000
const ECONOMY_DEPOSIT = 100000
const VEHICLE_OVERRIDE = 75000

const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2037, 0, 1, 9, 0, 0)
let plate = 0

let db: TestDatabase
let organizationId: string
let ownerId: string
let customerId: string
let economyId: string

function nextPeriod() {
  const startsAt = new Date(periodCursor)
  periodCursor += 5 * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

const openEditor = (vehicleId: string) => openVehicleEditor(db, ownerId, vehicleId)
const save = (vehicleId: string, form: Awaited<ReturnType<typeof openEditor>>) =>
  saveVehicleEditor(db, ownerId, vehicleId, form, CURRENCY)

/** Sets a vehicle's override through the EDITOR, the way an agency does. */
async function setOverrideInEditor(vehicleId: string, value: string): Promise<void> {
  const form = await openEditor(vehicleId)
  await save(vehicleId, { ...form, depositOverride: value })
}

/** Sets a category's policy through its RPC, the way Settings does. */
const setCategoryDeposit = (categoryId: string, minor: number | null) =>
  db.asUser(ownerId, (session) =>
    session.sql(`select public.vehicle_category_set_deposit($1, $2)`, [categoryId, minor]),
  )

/**
 * What a customer would be quoted, asked the way the rental wizard and the
 * public booking page ask it -- the staff-facing wrapper, as a signed-in
 * member, not the private resolver as a superuser.
 */
const quote = (vehicleId: string) =>
  db
    .asUser(ownerId, (session) =>
      session.sql<{ amount_minor: string; source: string }>(
        `select amount_minor, source from public.rental_resolve_deposit_requirement($1)`,
        [vehicleId],
      ),
    )
    .then((rows) => ({ amount: Number(rows[0]!.amount_minor), source: rows[0]!.source }))

/** What the editor would say it falls back to if the override were cleared. */
const editorPolicy = (vehicleId: string) =>
  db
    .asUser(ownerId, (session) =>
      session.sql<{
        effective_minor: string
        effective_source: string
        fallback_minor: string
        fallback_source: string
      }>(
        `select effective_minor, effective_source, fallback_minor, fallback_source
           from public.vehicle_deposit_policy($1)`,
        [vehicleId],
      ),
    )
    .then((rows) => ({
      effective: Number(rows[0]!.effective_minor),
      effectiveSource: rows[0]!.effective_source,
      fallback: Number(rows[0]!.fallback_minor),
      fallbackSource: rows[0]!.fallback_source,
    }))

async function makeVehicle(categoryId: string | null, depositMinor: number | null) {
  plate += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor,
        category_id, deposit_minor, odometer)
     values ($1,'Toyota','Corolla',$2,$3,5000,$4,$5,12000) returning id`,
    [organizationId, `HIER-${plate}`, CURRENCY, categoryId, depositMinor],
  )
  return row!.id
}

/** A reservation confirmed the way the product confirms one. */
async function reserve(vehicleId: string): Promise<string> {
  const period = nextPeriod()
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        tax_rate_bps, daily_rate_minor)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,$6,'draft',0,5000)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, CURRENCY],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1,$2,$3,'primary')`,
    [organizationId, rental!.id, customerId],
  )
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, amount_minor, currency, is_taxable)
     values ($1,$2,'base_rental','Hire',21000,$3,false)`,
    [organizationId, rental!.id, CURRENCY],
  )
  await db.sql(`select public.rental_confirm($1)`, [rental!.id])
  return rental!.id
}

const frozen = (rentalId: string) =>
  db
    .sql<{ deposit_minor: string; deposit_policy_source: string | null }>(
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
    email: 'owner@deposit-hierarchy.test',
    fullName: 'Ola Owner',
    organizationName: 'Deposit Hierarchy Agency',
    currency: CURRENCY,
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@deposit-hierarchy.test' })
  await addMember(db, organizationId, manager.userId, 'manager')

  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2
      where organization_id = $1`,
    [organizationId, AGENCY_DEFAULT],
  )

  const [economy] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name) values ($1,'Economy')
     returning id`,
    [organizationId],
  )
  economyId = economy!.id
  await setCategoryDeposit(economyId, ECONOMY_DEPOSIT)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1,'Cass','Customer','cass@deposit-hierarchy.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------
describe('what a customer is quoted, after the agency configures it', () => {
  it('uses the vehicle override when one is set through the editor', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    expect(await quote(id)).toEqual({ amount: VEHICLE_OVERRIDE, source: 'vehicle' })
  })

  /*
   * THE DEFECT, stated as the thing the owner saw. The override was set, it
   * was effective, and the next save took it away -- so the quote silently
   * went back to the agency default while the screen still said $750 was
   * possible. This is the line that would have caught it.
   */
  it('still uses it after the vehicle is reopened and saved untouched', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    await save(id, await openEditor(id))
    expect(await quote(id)).toEqual({ amount: VEHICLE_OVERRIDE, source: 'vehicle' })
  })

  it('requires nothing when the vehicle override is an explicit zero', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '0')
    expect(await quote(id)).toEqual({ amount: 0, source: 'vehicle' })
  })

  it('falls back to the category when the vehicle override is cleared', async () => {
    const id = await makeVehicle(economyId, VEHICLE_OVERRIDE)
    await setOverrideInEditor(id, '')
    expect(await quote(id)).toEqual({ amount: ECONOMY_DEPOSIT, source: 'category' })
  })

  it('falls back to the agency when the category policy is cleared too', async () => {
    const [spare] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Spare Economy')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(spare!.id, ECONOMY_DEPOSIT)
    const id = await makeVehicle(spare!.id, null)
    expect((await quote(id)).amount).toBe(ECONOMY_DEPOSIT)

    await setCategoryDeposit(spare!.id, null)
    expect(await quote(id)).toEqual({ amount: AGENCY_DEFAULT, source: 'agency' })
  })

  it('falls back to the agency when the vehicle is deliberately uncategorized', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, categoryId: '' })
    expect(await quote(id)).toEqual({ amount: AGENCY_DEFAULT, source: 'agency' })
  })

  /*
   * A category that requires NOTHING is a decision, and it must not read as a
   * category that has not decided -- otherwise the agency default reappears
   * underneath it and the agency charges a deposit it said it would not.
   */
  it('respects a category override of zero', async () => {
    const [free] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'No Deposit')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(free!.id, 0)
    const id = await makeVehicle(free!.id, null)
    expect(await quote(id)).toEqual({ amount: 0, source: 'category' })
  })

  it('lets a vehicle override outrank a category override of zero', async () => {
    const [free] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Free Class')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(free!.id, 0)
    const id = await makeVehicle(free!.id, null)
    await setOverrideInEditor(id, '750')
    expect(await quote(id)).toEqual({ amount: VEHICLE_OVERRIDE, source: 'vehicle' })
  })
})

// -----------------------------------------------------------------------------
describe('what the editor says it would fall back to', () => {
  /*
   * RD-UAT-005-01, as a figure rather than as a sentence. The screen said
   * "Leave empty to inherit $750.00 from this vehicle", which is the
   * EFFECTIVE requirement wearing the word "inherit". A vehicle cannot
   * inherit from itself, and these two columns are now different numbers with
   * different names.
   */
  it('names the category, not the vehicle, while an override is set', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    const policy = await editorPolicy(id)
    expect(policy.effective).toBe(VEHICLE_OVERRIDE)
    expect(policy.effectiveSource).toBe('vehicle')
    expect(policy.fallback).toBe(ECONOMY_DEPOSIT)
    expect(policy.fallbackSource).toBe('category')
  })

  it('never reports the vehicle itself as the fallback', async () => {
    for (const override of [null, 0, VEHICLE_OVERRIDE]) {
      const id = await makeVehicle(economyId, override)
      expect((await editorPolicy(id)).fallbackSource).not.toBe('vehicle')
    }
  })

  it('names the agency when the vehicle has no category', async () => {
    const id = await makeVehicle(null, VEHICLE_OVERRIDE)
    const policy = await editorPolicy(id)
    expect(policy.fallback).toBe(AGENCY_DEFAULT)
    expect(policy.fallbackSource).toBe('agency')
  })

  it('agrees with the quote whenever no override is set', async () => {
    const id = await makeVehicle(economyId, null)
    const policy = await editorPolicy(id)
    const quoted = await quote(id)
    expect(policy.effective).toBe(quoted.amount)
    expect(policy.fallback).toBe(quoted.amount)
  })

  it('is closed to another agency', async () => {
    const id = await makeVehicle(economyId, null)
    const outsider = await signUp(db, {
      email: `outsider${plate}@elsewhere.test`,
      fullName: 'Ona Outsider',
      organizationName: `Elsewhere ${plate}`,
      currency: CURRENCY,
    })
    await expect(
      db.asUser(outsider.userId, (session) =>
        session.sql(`select * from public.vehicle_deposit_policy($1)`, [id]),
      ),
    ).rejects.toThrow(/Vehicle not found/)
  })
})

// -----------------------------------------------------------------------------
describe('the authoritative confirmation path', () => {
  it('signs a reservation with the same figure the quote named', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    const quoted = await quote(id)
    const rentalId = await reserve(id)
    expect(await frozen(rentalId)).toEqual({ amount: quoted.amount, source: quoted.source })
  })

  it('signs an explicit zero as zero rather than as the inherited figure', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '0')
    const rentalId = await reserve(id)
    expect(await frozen(rentalId)).toEqual({ amount: 0, source: 'vehicle' })
  })
})

// -----------------------------------------------------------------------------
// 6.4 -- a confirmed requirement is frozen
// -----------------------------------------------------------------------------
describe('a confirmed reservation keeps the requirement it was signed with', () => {
  /*
   * The staging evidence this mirrors: RNT-2027-00068 on DEMO-003 was
   * confirmed at $250 from the category, and the owner then moved Economy to
   * $1,000 and edited the vehicle twice. The reservation is still $250. That
   * held on staging and it has to keep holding, because a requirement that
   * drifted after a contract was signed is a customer being asked for money
   * they did not agree to.
   */
  it('is unmoved by a later category policy change', async () => {
    const [own] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Frozen Class')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(own!.id, 25000)
    const id = await makeVehicle(own!.id, null)
    const rentalId = await reserve(id)
    expect(await frozen(rentalId)).toEqual({ amount: 25000, source: 'category' })

    await setCategoryDeposit(own!.id, ECONOMY_DEPOSIT)
    expect((await frozen(rentalId)).amount).toBe(25000)
  })

  it('is unmoved by a later vehicle override', async () => {
    const [own] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Frozen Two')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(own!.id, 25000)
    const id = await makeVehicle(own!.id, null)
    const rentalId = await reserve(id)

    await setOverrideInEditor(id, '750')
    expect((await frozen(rentalId)).amount).toBe(25000)
  })

  it('is unmoved by the vehicle losing its category altogether', async () => {
    const [own] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Frozen Three')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(own!.id, 25000)
    const id = await makeVehicle(own!.id, null)
    const rentalId = await reserve(id)

    const form = await openEditor(id)
    await save(id, { ...form, categoryId: '' })
    expect((await frozen(rentalId)).amount).toBe(25000)
    // And the quote for a NEW reservation did move, so the test above is
    // about the freeze rather than about nothing having happened.
    expect((await quote(id)).amount).toBe(AGENCY_DEFAULT)
  })

  it('is unmoved by an ordinary edit that touches no policy at all', async () => {
    const id = await makeVehicle(economyId, null)
    const rentalId = await reserve(id)
    const before = await frozen(rentalId)

    const form = await openEditor(id)
    await save(id, { ...form, color: 'Pewter', odometer: '61000' })

    expect(await frozen(rentalId)).toEqual(before)
  })
})

// -----------------------------------------------------------------------------
// 6.3 -- checkout enforces the CONFIRMED requirement, not the current policy
// -----------------------------------------------------------------------------
describe('checkout enforcement', () => {
  const collect = (rentalId: string, minor: number) =>
    db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_record_payment($1, $2::bigint,
           'inbound'::public.payment_direction, 'deposit'::public.payment_purpose)`,
        [rentalId, minor],
      ),
    )

  it('refuses a handover until the confirmed deposit is collected', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    const rentalId = await reserve(id)
    expect((await frozen(rentalId)).amount).toBe(VEHICLE_OVERRIDE)

    await expect(
      db.asUser(ownerId, (session) => checkOutAtAgreedStart(session, rentalId, 12500)),
    ).rejects.toThrow()

    await collect(rentalId, VEHICLE_OVERRIDE)
    await db.asUser(ownerId, (session) => checkOutAtAgreedStart(session, rentalId, 12500))
    const [row] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('active')
  })

  /*
   * THE FROZEN FIGURE IS THE ONE ENFORCED. Collecting what the contract was
   * signed with must be enough even after the agency has raised its policy,
   * or a customer who paid in full would be turned away at the counter for a
   * change made after they booked.
   */
  it('measures the collection against what was signed, not against today’s policy', async () => {
    const [own] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name) values ($1,'Checkout Class')
       returning id`,
      [organizationId],
    )
    await setCategoryDeposit(own!.id, 25000)
    const id = await makeVehicle(own!.id, null)
    const rentalId = await reserve(id)
    expect((await frozen(rentalId)).amount).toBe(25000)

    // The agency quadruples the policy after the booking.
    await setCategoryDeposit(own!.id, ECONOMY_DEPOSIT)
    await setOverrideInEditor(id, '750')

    await collect(rentalId, 25000)
    await db.asUser(ownerId, (session) => checkOutAtAgreedStart(session, rentalId, 12600))
    const [row] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('active')
  })
})

// -----------------------------------------------------------------------------
// 6.3 -- the public reservation path
// -----------------------------------------------------------------------------
describe('the public booking path', () => {
  /*
   * Section 6.3 asks that the public reservation path be verified "where it
   * uses the same resolver". IT DOES NOT USE IT, and that is the answer
   * rather than an omission: a stranger's submission becomes a LEAD for staff
   * to convert, never a reservation, so no deposit is ever frozen without a
   * member of the agency confirming one. A public surface that could freeze a
   * financial requirement would be a far larger change than a deposit policy.
   *
   * Asserted structurally, so that a later edit which taught the booking
   * function to resolve deposits has to come past this line.
   */
  it('does not resolve or freeze a deposit requirement of its own', async () => {
    const rows = await db.sql<{ qualified: string }>(
      `select n.nspname || '.' || p.proname as qualified
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public','app')
          -- pg_get_functiondef refuses an aggregate, and the schema has some.
          and p.prokind = 'f'
          and pg_get_functiondef(p.oid) like '%resolve_deposit_requirement%'
        order by 1`,
    )
    /*
     * The complete list of everything in the database that reads the deposit
     * hierarchy, named rather than counted, so that a new reader shows up
     * here by name and has to be looked at.
     */
    expect(rows.map((row) => row.qualified)).toEqual([
      'app.freeze_rental_deposit_default',
      'app.public_booking_deposits',
      // Two forms of one function: the three-argument implementation and the
      // two-argument one that delegates to it. 20270222100000.
      'app.resolve_deposit_requirement',
      'app.resolve_deposit_requirement',
      'public.rental_resolve_deposit_requirement',
      'public.vehicle_deposit_policy',
    ])
  })

  /*
   * IT DOES USE THE SAME RESOLVER -- through the two-argument form, which
   * 20270222100000 rewrote to delegate. So its answer has to be shown to be
   * the same answer, not merely assumed to be.
   */
  it('quotes a visitor exactly what the counter would quote', async () => {
    const id = await makeVehicle(economyId, null)
    await setOverrideInEditor(id, '750')
    await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [id])
    // The agency's master switch, which lives on the organization itself.
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])

    const rows = await db.sql<{ vehicle_id: string; amount_minor: string; source: string }>(
      `select vehicle_id, amount_minor, source
         from public.public_booking_deposits($1, array[$2]::uuid[])`,
      [organizationId, id],
    )
    expect(rows).toHaveLength(1)
    expect(Number(rows[0]!.amount_minor)).toBe(VEHICLE_OVERRIDE)
    expect(rows[0]!.source).toBe('vehicle')
    expect(Number(rows[0]!.amount_minor)).toBe((await quote(id)).amount)
  })

  it('says nothing at all about a vehicle that has not opted in', async () => {
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
    const id = await makeVehicle(economyId, VEHICLE_OVERRIDE)
    const rows = await db.sql(
      `select vehicle_id from public.public_booking_deposits($1, array[$2]::uuid[])`,
      [organizationId, id],
    )
    expect(rows).toEqual([])
  })

  /*
   * RESERVATION-ONLY, which is the behaviour section 6.3 asks to be left
   * alone. Reading a deposit is all the public surface does: the figure is
   * frozen by `app.freeze_rental_deposit_default`, which fires when a rental
   * becomes `reserved`, and nothing a stranger can reach creates one.
   */
  it('is closed to anon and to a signed-in member alike', async () => {
    for (const role of ['anon', 'authenticated']) {
      const [row] = await db.sql<{ allowed: boolean }>(
        `select has_function_privilege($1, 'public.public_booking_deposits(uuid, uuid[])', 'execute') as allowed`,
        [role],
      )
      expect(row!.allowed).toBe(false)
    }
  })
})
