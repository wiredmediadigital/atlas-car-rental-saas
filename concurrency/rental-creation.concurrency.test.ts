/**
 * WP5A creation and distance settlement, under genuine concurrency, against a
 * real PostgreSQL.
 *
 * Two things cannot be shown in `supabase/tests/`, where PGlite has a single
 * connection: that a booking submitted twice at the same instant produces one
 * contract rather than two, and that a return recorded twice at the same
 * instant settles the distance once rather than twice. Both are the failures
 * the work package names, and both are quiet — nobody notices a second
 * contract for one hire until the vehicle is double-booked, or a second
 * settlement until the customer disputes the bill.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type World,
} from './support/world'

let world: World
let fixture: Fixture

const MODEL_C = { daily: 2400, distance: 195 }

/** A vehicle hired on a daily rate plus distance, priced as the owner's is. */
async function modelCVehicle(label: string): Promise<string> {
  const setup = await world.open()
  await setup.reset()
  const [row] = await setup.query<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor, included_distance)
     values ($1,'Mazda','Mazda3',$2,'USD',54500,$3,'daily_distance',0,$4,0)
     returning id`,
    [fixture.organizationId, `CONC-${label}`, MODEL_C.daily, MODEL_C.distance],
  )
  await setup.end()
  return row!.id
}

/** The call the booking wizard makes. */
function bookingCall(vehicleId: string, label: string, key: string | null): [string, unknown[]] {
  return [
    `select id from public.rental_create(
       p_vehicle_id => $1, p_customer_id => $2, p_primary_driver_id => $2,
       p_starts_at => $3::timestamptz, p_ends_at => $4::timestamptz,
       p_billable_days => 3, p_tax_rate_bps => 2000,
       p_pricing_model => 'daily_distance'::public.rental_pricing_model,
       p_daily_rate_minor => ${MODEL_C.daily}, p_distance_rate_minor => ${MODEL_C.distance},
       p_estimated_distance => 40, p_confirm => true, p_idempotency_key => $5::uuid)`,
    [
      vehicleId,
      fixture.customerId,
      `2043-06-${label}T09:00:00Z`,
      `2043-06-${label}T18:00:00Z`,
      key,
    ],
  ]
}

beforeAll(async () => {
  world = await startWorld()
  const setup = await world.open()
  fixture = await seedFixture(setup, 'wp5a')
  await subscribeFixture(setup, fixture.organizationId)
  await setup.end()
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('two submissions of one booking, at the same instant', () => {
  it('produce one contract, not two', async () => {
    const vehicleId = await modelCVehicle('01')
    const key = 'aaaaaaaa-1111-2222-3333-444444444444'

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const [sql, params] = bookingCall(vehicleId, '01', key)
    // Neither is awaited before the other is issued.
    const settled = await Promise.allSettled([a.query(sql, params), b.query(sql, params)])

    const watcher = await world.open()
    const [count] = await watcher.query<{ n: number }>(
      `select count(*)::int as n from public.rentals where vehicle_id = $1`,
      [vehicleId],
    )
    expect(count!.n, 'one contract for one hire').toBe(1)

    // Whichever way the race went, nobody was told a lie: either both calls
    // answered with the same contract, or one was refused outright.
    const ids = settled
      .filter((result) => result.status === 'fulfilled')
      .map((result) => (result.value as { id: string }[])[0]!.id)
    if (ids.length === 2) expect(ids[0]).toBe(ids[1])

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('charge the estimated distance once', async () => {
    const vehicleId = await modelCVehicle('02')
    const key = 'bbbbbbbb-1111-2222-3333-444444444444'

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const [sql, params] = bookingCall(vehicleId, '02', key)
    await Promise.allSettled([a.query(sql, params), b.query(sql, params)])

    const watcher = await world.open()
    const [row] = await watcher.query<{ n: number; total: string }>(
      `select count(*)::int as n, coalesce(sum(l.amount_minor), 0)::text as total
         from public.rental_line_items l
         join public.rentals r on r.id = l.rental_id
        where r.vehicle_id = $1 and l.kind = 'distance'`,
      [vehicleId],
    )
    expect(row!.n).toBe(1)
    expect(Number(row!.total), '40 km at $1.95, once').toBe(7_800)

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('without a key, cannot both hold the same vehicle for the same dates', async () => {
    const vehicleId = await modelCVehicle('03')

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const [sql, params] = bookingCall(vehicleId, '03', null)
    const settled = await Promise.allSettled([a.query(sql, params), b.query(sql, params)])

    // The overlap exclusion is what refuses the second: a key makes a retry
    // idempotent, and its absence does not make a double booking possible.
    expect(settled.filter((result) => result.status === 'fulfilled').length).toBe(1)

    await a.end()
    await b.end()
  })
})

describe('two returns of one hire, at the same instant', () => {
  /** A confirmed, handed-over Model C hire with its estimate billed. */
  async function outOnHire(label: string): Promise<string> {
    const vehicleId = await modelCVehicle(label)
    const session = await world.open()
    await session.asUser(fixture.ownerId)
    const [sql, params] = bookingCall(vehicleId, label, null)
    const [row] = await session.query<{ id: string }>(sql, params)
    await session.query(
      `select public.rental_check_out($1, 54500, null, null,
         (select starts_at from public.rentals where id = $1))`,
      [row!.id],
    )
    await session.end()
    return row!.id
  }

  it('settle the distance once', async () => {
    const rentalId = await outOnHire('10')

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const call = `select public.rental_check_in($1, 54570)`
    await Promise.allSettled([a.query(call, [rentalId]), b.query(call, [rentalId])])

    const watcher = await world.open()
    const rows = await watcher.query<{ distance_role: string; amount_minor: string }>(
      `select distance_role, amount_minor from public.rental_line_items
        where rental_id = $1 and kind = 'distance' order by distance_role`,
      [rentalId],
    )
    expect(rows.map((row) => row.distance_role)).toEqual(['estimate', 'reconciliation'])

    const [total] = await watcher.query<{ total_minor: string }>(
      `select total_minor from public.rentals where id = $1`,
      [rentalId],
    )
    // $72 hire, $136.50 for 70 km however the race went, plus 20%.
    expect(Number(total!.total_minor)).toBe(25_020)

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('make the second wait on the rental rather than read it stale', async () => {
    const rentalId = await outOnHire('11')

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await a.query(`select public.rental_check_in($1, 54600)`, [rentalId])

    const bDone = b
      .query('begin')
      .then(() => b.query(`select public.rental_check_in($1, 54600)`, [rentalId]))
      .then(
        () => b.query('commit').then(() => 'committed'),
        () => b.query('rollback').then(() => 'refused'),
      )

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B waits on the rental, it does not race past it').toBe('Lock')

    await a.query('commit')
    await bDone

    const [row] = await watcher.query<{ n: number }>(
      `select count(*)::int as n from public.rental_line_items
        where rental_id = $1 and distance_role = 'reconciliation'`,
      [rentalId],
    )
    expect(row!.n).toBe(1)

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('never leave a rental whose distance was settled twice', async () => {
    // The invariant stated directly, over everything this file has done.
    const watcher = await world.open()
    const [row] = await watcher.query<{ n: number }>(
      `select count(*)::int as n
         from (
           select rental_id
             from public.rental_line_items
            where kind = 'distance' and reverses_line_item_id is null
            group by rental_id, distance_role
           having count(*) > 1
         ) doubled`,
    )
    expect(row!.n).toBe(0)
    await watcher.end()
  })
})
