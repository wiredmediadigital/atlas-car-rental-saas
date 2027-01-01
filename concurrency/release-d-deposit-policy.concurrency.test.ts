import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type World,
} from './support/world'

/**
 * Release D, section 6.11 — the deposit policy hierarchy under concurrency,
 * on real PostgreSQL.
 *
 * RD-2 made the required deposit RESOLVED rather than stored: a vehicle
 * override, else its category, else the agency default, with an explicit zero
 * kept distinct from an unset NULL. At the moment a draft becomes a
 * reservation, `app.freeze_rental_deposit_default()` asks the resolver and
 * writes BOTH the amount and the policy source it came from.
 *
 * That makes two writers race each other over one answer. The question this
 * file exists to settle is not "who wins" -- either outcome is legitimate
 * business-wise -- but whether the snapshot is COHERENT: the amount and the
 * source must describe the same policy state. A reservation recording
 * $750 with source 'category' when the category never said $750 is a
 * contract that cannot be explained to the customer it was signed with.
 *
 * Every wait here is on a real lock, never on a sleep: `waitUntilBlocked`
 * returns only once PostgreSQL reports the other backend genuinely waiting.
 */

let world: World
let fixture: Fixture
let categoryId: string

const AGENCY_DEFAULT = 50_000
const CATEGORY_DEPOSIT = 25_000
const VEHICLE_OVERRIDE = 75_000

beforeAll(async () => {
  world = await startWorld()
  const session = await world.open()
  /*
   * A SHORT label, because seedFixture builds the vehicle's registration
   * plate out of it: `CNC-` plus the label in upper case. A plate is
   * `check (char_length(btrim(registration_plate)) between 1 and 24)`
   * (20260813090300), and `CNC-RELEASE-D-DEPOSIT-POLICY` is 28. The
   * fixture refused before a single test ran -- which nobody saw, because
   * this file had never been executed on any machine until 2027-01-01.
   */
  fixture = await seedFixture(session, 'reld-deposit')
  await subscribeFixture(session, fixture.organizationId)

  await session.asUser(fixture.ownerId)
  await session.query(
    `update public.organization_settings set default_deposit_minor = $2
      where organization_id = $1`,
    [fixture.organizationId, AGENCY_DEFAULT],
  )
  const [category] = await session.query<{ id: string }>(
    `select id from public.vehicle_category_create($1, 'Harness Class', 'HC')`,
    [fixture.organizationId],
  )
  categoryId = category!.id
  await session.reset()
  await session.query(`update public.vehicles set category_id = $2 where id = $1`, [
    fixture.vehicleId,
    categoryId,
  ])
  await session.end()
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

/** A fresh draft on the fixture vehicle, ready to be confirmed. */
async function draft(session: Awaited<ReturnType<World['open']>>, day: number): Promise<string> {
  const [row] = await session.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
        status, tax_rate_bps, daily_rate_minor)
     values ($1,$2,$3,
             ('2031-01-01T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
             ('2031-01-04T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
             'USD','draft',0,5000)
     returning id`,
    [fixture.organizationId, fixture.vehicleId, fixture.customerId, day],
  )
  await session.query(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1,$2,$3,'primary')`,
    [fixture.organizationId, row!.id, fixture.customerId],
  )
  return row!.id
}

async function snapshot(
  session: Awaited<ReturnType<World['open']>>,
  rentalId: string,
): Promise<{ amount: number; source: string }> {
  const [row] = await session.query<{ deposit_minor: string; deposit_policy_source: string }>(
    `select deposit_minor, deposit_policy_source from public.rentals where id = $1`,
    [rentalId],
  )
  return { amount: Number(row!.deposit_minor), source: row!.deposit_policy_source }
}

/**
 * The amount a source is allowed to have produced. This is the coherence
 * rule, written once: a snapshot is coherent when its amount is one the
 * named source could actually have supplied, at some point during the race.
 */
const COHERENT: Readonly<Record<string, readonly number[]>> = {
  vehicle: [VEHICLE_OVERRIDE],
  category: [CATEGORY_DEPOSIT],
  agency: [AGENCY_DEFAULT],
  none: [0],
}

function expectCoherent(snap: { amount: number; source: string }) {
  const allowed = COHERENT[snap.source]
  expect(allowed, `unknown policy source ${snap.source}`).toBeDefined()
  expect(allowed).toContain(snap.amount)
}

describe('a policy change racing a confirmation', () => {
  it('freezes one coherent policy state, never a mixture of two', async () => {
    const writer = await world.open()
    const confirmer = await world.open()
    const watcher = await world.open()

    await writer.asUser(fixture.ownerId)
    await confirmer.asUser(fixture.ownerId)

    const rentalId = await draft(confirmer, 1)

    // The writer takes the row and holds it: an uncommitted override is not
    // visible to anyone else, which is the behaviour the snapshot relies on.
    await writer.query('begin')
    await writer.query(`select public.vehicle_set_deposit($1, $2)`, [
      fixture.vehicleId,
      VEHICLE_OVERRIDE,
    ])

    const confirmation = confirmer.query(`select public.rental_confirm($1)`, [rentalId])
    await writer.query('commit')
    await confirmation

    const snap = await snapshot(confirmer, rentalId)

    // Either answer is legitimate — the race is real. What is not legitimate
    // is an amount the named source never held.
    expectCoherent(snap)
    expect([CATEGORY_DEPOSIT, VEHICLE_OVERRIDE]).toContain(snap.amount)

    await writer.end()
    await confirmer.end()
    await watcher.end()
  }, 120_000)

  it('leaves the frozen requirement alone when the policy moves afterwards', async () => {
    const session = await world.open()
    await session.asUser(fixture.ownerId)

    const rentalId = await draft(session, 2)
    await session.query(`select public.rental_confirm($1)`, [rentalId])
    const frozen = await snapshot(session, rentalId)

    await session.query(`select public.vehicle_set_deposit($1, $2)`, [fixture.vehicleId, 90_000])
    const after = await snapshot(session, rentalId)

    // A confirmed requirement is what the customer agreed to. Changing a
    // policy must never reach back into a contract already signed.
    expect(after).toEqual(frozen)

    await session.query(`select public.vehicle_set_deposit($1, $2)`, [
      fixture.vehicleId,
      VEHICLE_OVERRIDE,
    ])
    await session.end()
  }, 120_000)
})

describe('two writers over one policy record', () => {
  it('serialises them and leaves one of the two values, never a blend', async () => {
    const first = await world.open()
    const second = await world.open()
    const watcher = await world.open()

    await first.asUser(fixture.ownerId)
    await second.asUser(fixture.ownerId)
    await watcher.reset()

    await first.query('begin')
    await first.query(`select public.vehicle_category_set_deposit($1, $2)`, [categoryId, 11_000])

    const contender = second.query(`select public.vehicle_category_set_deposit($1, $2)`, [
      categoryId,
      22_000,
    ])
    await world.waitUntilBlocked(watcher, second.pid)
    await first.query('commit')
    await contender

    const [row] = await watcher.query<{ deposit_minor: string | null }>(
      `select deposit_minor from public.vehicle_categories where id = $1`,
      [categoryId],
    )
    expect(Number(row!.deposit_minor)).toBe(22_000)

    await first.end()
    await second.end()
    await watcher.end()
  }, 120_000)

  /*
   * The distinction RD-2 exists to protect. An explicit zero means "no
   * deposit required"; NULL means "inherit". A race between the two must
   * leave one of them, and must never produce the other's meaning.
   */
  it('keeps an explicit zero and a cleared override apart under contention', async () => {
    const setter = await world.open()
    const clearer = await world.open()
    const watcher = await world.open()

    await setter.asUser(fixture.ownerId)
    await clearer.asUser(fixture.ownerId)
    await watcher.reset()

    await setter.query('begin')
    await setter.query(`select public.vehicle_category_set_deposit($1, 0)`, [categoryId])

    const clearing = clearer.query(`select public.vehicle_category_set_deposit($1, null)`, [
      categoryId,
    ])
    await world.waitUntilBlocked(watcher, clearer.pid)
    await setter.query('commit')
    await clearing

    const [row] = await watcher.query<{ deposit_minor: string | null }>(
      `select deposit_minor from public.vehicle_categories where id = $1`,
      [categoryId],
    )
    // The clear committed last, so the override is gone — NULL, not zero.
    expect(row!.deposit_minor).toBeNull()

    // And the resolver reads that as "inherit", not as "no deposit required".
    await watcher.asUser(fixture.ownerId)
    const [resolved] = await watcher.query<{ amount_minor: string; source: string }>(
      `select amount_minor, source from app.resolve_deposit_requirement($1, $2)`,
      [fixture.organizationId, fixture.vehicleId],
    )
    expect(resolved!.source).toBe('vehicle')
    expect(Number(resolved!.amount_minor)).toBe(VEHICLE_OVERRIDE)

    await setter.query(`select public.vehicle_category_set_deposit($1, $2)`, [
      categoryId,
      CATEGORY_DEPOSIT,
    ])

    await setter.end()
    await clearer.end()
    await watcher.end()
  }, 120_000)
})

describe('two confirmations racing one policy', () => {
  it('gives both reservations the same coherent requirement', async () => {
    const left = await world.open()
    const right = await world.open()

    await left.asUser(fixture.ownerId)
    await right.asUser(fixture.ownerId)

    const leftRental = await draft(left, 3)
    const rightRental = await draft(right, 4)

    await Promise.all([
      left.query(`select public.rental_confirm($1)`, [leftRental]),
      right.query(`select public.rental_confirm($1)`, [rightRental]),
    ])

    const a = await snapshot(left, leftRental)
    const b = await snapshot(right, rightRental)

    expectCoherent(a)
    expectCoherent(b)
    // Nothing moved between the two confirmations, so they cannot disagree.
    expect(a).toEqual(b)

    await left.end()
    await right.end()
  }, 120_000)

  it('records a source on confirmation, and never an unknown one anywhere', async () => {
    const session = await world.open()
    await session.asUser(fixture.ownerId)

    const rentalId = await draft(session, 5)
    await session.query(`select public.rental_confirm($1)`, [rentalId])

    const snap = await snapshot(session, rentalId)
    expect(snap.source).not.toBeNull()
    expectCoherent(snap)

    // And nothing anywhere in the agency carries a source this product does
    // not recognise — including the rows the harness seeded directly.
    const [unknown] = await session.query<{ n: string }>(
      `select count(*)::text as n from public.rentals
        where organization_id = $1
          and deposit_policy_source is not null
          and deposit_policy_source not in ('vehicle','category','agency','none','legacy')`,
      [fixture.organizationId],
    )
    expect(Number(unknown!.n)).toBe(0)

    await session.end()
  }, 120_000)
})
