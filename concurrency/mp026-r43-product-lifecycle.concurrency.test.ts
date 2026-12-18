/**
 * R4.3 moved optional product commitment from the clock to actual handover.
 *
 * The owner's policy is about the boundary, not about loosening what happens
 * beyond it: before handover every eligible product is removable on every
 * pricing basis, and after handover protection is locked while a standard
 * product is committed once its own service has begun.
 *
 * The risk the boundary creates is at the far end rather than the near one.
 * `status = 'active'` is true for exactly one phase of a rental's life, so a
 * guard written only against it says nothing about a rental that has since
 * moved on. The previous expression happened to cover those states by
 * accident -- `clock_timestamp() >= starts_at` stays true forever once a
 * rental has started -- so this walks the whole lifecycle and asserts the
 * boundary did not quietly reopen a committed charge at the other end.
 *
 * Every removal here goes through the ordinary audited reversal RPC, which is
 * what a member of staff can reach. Nothing in this file deletes a charge row.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let setup: Session
let fixture: Fixture

/** The four pricing bases the owner named, with the price each was sold at. */
const products: Record<string, { id: string; price: number }> = {}

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'r43')
  await setup.asUser(fixture.ownerId)

  const catalogue: [string, string, string, string, number][] = [
    ['perRental', 'Additional Driver', 'other', 'per_rental', 1500],
    ['perUnit', 'Child Seat', 'other', 'per_unit', 900],
    ['perDay', 'GPS Navigation', 'other', 'per_day', 700],
    ['protection', 'Vehicle Protection', 'insurance', 'per_day', 1200],
  ]
  for (const [key, name, kind, basis, price] of catalogue) {
    const lifecycle = kind === 'insurance' ? 'full_duration_protection' : 'standard'
    const [row] = await setup.query<{ id: string }>(
      `select public.optional_product_create(
         $1, $2, null, $3, $4, 'USD', $5, $6, '{}'::uuid[]
       ) as id`,
      [fixture.organizationId, name, kind, price, basis, lifecycle],
    )
    products[key] = { id: row!.id, price }
  }
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

/**
 * A fresh reserved rental, optionally one whose scheduled start has passed.
 *
 * The rental is inserted as `reserved` the way `seedFixture` does rather than
 * confirmed through the RPC, which would require a named primary driver this
 * file has no reason to exercise. Each case gets its own vehicle, because the
 * historical cases all sit on today's dates and would otherwise contend for
 * the same car.
 */
let plate = 0
async function reservedRental(historical: boolean): Promise<string> {
  await setup.asUser(fixture.ownerId)
  plate += 1
  const [vehicle] = await setup.query<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Harness', 'Lifecycle', $2, 'USD', 5000) returning id`,
    [fixture.organizationId, `R43-${plate}`],
  )
  const window = historical
    ? `now() - interval '3 days', now() + interval '4 days'`
    : `'2029-07-01T09:00:00Z'::timestamptz, '2029-07-05T09:00:00Z'::timestamptz`
  const [rental] = await setup.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, ${window}, 'USD', 'reserved', 0, 0, 5000)
     returning id`,
    [fixture.organizationId, vehicle!.id, fixture.customerId],
  )
  return rental!.id
}

/** Sells a product onto a rental and returns the charge it posted. */
async function sell(rentalId: string, productKey: string): Promise<string> {
  await setup.asUser(fixture.ownerId)
  const product = products[productKey]!
  await setup.query(`select public.rental_add_optional_product($1, $2, 1, $3, '{}'::uuid[], $4)`, [
    rentalId,
    product.id,
    product.price,
    crypto.randomUUID(),
  ])
  const [line] = await setup.query<{ line_item_id: string }>(
    `select line_item_id from public.rental_line_item_optional_products
      where rental_id = $1 order by selection_at desc limit 1`,
    [rentalId],
  )
  return line!.line_item_id
}

/** The ordinary audited removal a member of staff can reach. */
async function removeOrdinarily(lineItemId: string): Promise<string | null> {
  try {
    await setup.query(`select public.rental_reverse_charge($1, $2)`, [
      lineItemId,
      'Removed at the customer request before the vehicle went out.',
    ])
    return null
  } catch (error) {
    return (error as Error).message
  }
}

async function handOver(rentalId: string): Promise<void> {
  await setup.asUser(fixture.ownerId)
  await setup.query(`select public.rental_check_out($1, 10000, 100::smallint, null, now())`, [
    rentalId,
  ])
}

async function recordReturn(rentalId: string): Promise<void> {
  await setup.query(`select public.rental_check_in($1, 10500, 90::smallint, null, now())`, [
    rentalId,
  ])
}

describe('R4.3 optional product commitment across the rental lifecycle', () => {
  describe('before actual handover every eligible product is removable', () => {
    for (const historical of [false, true]) {
      const shape = historical ? 'a historical' : 'a future'
      for (const key of ['perRental', 'perUnit', 'perDay', 'protection']) {
        it(`removes ${key} from ${shape} Reserved rental`, async () => {
          const rentalId = await reservedRental(historical)
          const lineItemId = await sell(rentalId, key)
          expect(await removeOrdinarily(lineItemId)).toBeNull()
        })
      }
    }

    it('leaves the original charge standing and records an audited reversal', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      expect(await removeOrdinarily(lineItemId)).toBeNull()
      const [counts] = await setup.query<{ originals: number; reversals: number }>(
        `select count(*) filter (where reverses_line_item_id is null)::int as originals,
                count(*) filter (where reverses_line_item_id = $2)::int as reversals
           from public.rental_line_items where rental_id = $1 and kind = 'insurance'`,
        [rentalId, lineItemId],
      )
      expect(counts).toEqual({ originals: 1, reversals: 1 })
    })
  })

  describe('actual handover activates the restrictions', () => {
    it('locks full-duration protection once the vehicle has gone out', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await handOver(rentalId)
      expect(await removeOrdinarily(lineItemId)).toMatch(/protection is locked/i)
    })

    it('commits a standard product whose service has begun', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'perDay')
      await handOver(rentalId)
      expect(await removeOrdinarily(lineItemId)).toMatch(/service has begun/i)
    })

    it('locks protection on a historical active rental with no picked_up_at', async () => {
      // The backfill case the boundary was chosen for: genuinely out with a
      // customer, but with no recorded handover timestamp to read.
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await handOver(rentalId)
      // `app.guard_rental_lifecycle_columns` refuses this edit to anyone but
      // the table owner, which is how a backfill migration would have made it
      // and the only honest way to reproduce the row this guard must survive.
      await setup.reset()
      await setup.query(`update public.rentals set picked_up_at = null where id = $1`, [rentalId])
      await setup.asUser(fixture.ownerId)
      expect(await removeOrdinarily(lineItemId)).toMatch(/protection is locked/i)
    })
  })

  describe('the restrictions survive the states beyond active', () => {
    it('keeps protection locked once the vehicle is back and completion is pending', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await handOver(rentalId)
      await recordReturn(rentalId)
      const [state] = await setup.query<{ status: string; returned: boolean }>(
        `select status::text as status, returned_at is not null as returned
           from public.rentals where id = $1`,
        [rentalId],
      )
      expect(state).toEqual({ status: 'active', returned: true })
      expect(await removeOrdinarily(lineItemId)).toMatch(/protection is locked/i)
    })

    it('keeps protection locked after the rental is completed', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await handOver(rentalId)
      await recordReturn(rentalId)
      await setup.query(`select public.rental_complete($1)`, [rentalId])
      const [state] = await setup.query<{ status: string }>(
        `select status::text as status from public.rentals where id = $1`,
        [rentalId],
      )
      expect(state!.status).toBe('completed')
      expect(await removeOrdinarily(lineItemId)).toMatch(/protection is locked/i)
    })

    it('keeps a commenced standard product committed after completion', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'perDay')
      await handOver(rentalId)
      await recordReturn(rentalId)
      await setup.query(`select public.rental_complete($1)`, [rentalId])
      expect(await removeOrdinarily(lineItemId)).toMatch(/service has begun/i)
    })
  })

  describe('the existing bypasses are preserved exactly', () => {
    it('lets cancellation settle the product rather than locking it', async () => {
      // Cancellation zeroes every line but the cancellation fee, so by the
      // time anyone could ask, the settlement has already posted the reversal.
      // That is the bypass doing its job: the guard did not stand in its way.
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await setup.query(`select public.rental_cancel($1, 'Customer cancelled.')`, [rentalId])
      const [row] = await setup.query<{ reversals: number; status: string }>(
        `select (select count(*) from public.rental_line_items rev
                  where rev.reverses_line_item_id = $1)::int as reversals,
                (select status::text from public.rentals where id = $2) as status`,
        [lineItemId, rentalId],
      )
      expect(row).toEqual({ reversals: 1, status: 'cancelled' })
      // And a second attempt is refused for being a duplicate, not for a lock.
      expect(await removeOrdinarily(lineItemId)).toMatch(/already been reversed/i)
    })

    it('still allows the audited billing correction after handover', async () => {
      const rentalId = await reservedRental(true)
      const lineItemId = await sell(rentalId, 'protection')
      await handOver(rentalId)
      expect(await removeOrdinarily(lineItemId)).toMatch(/protection is locked/i)
      await setup.query(
        `select public.rental_correct_optional_product_charge($1, 'duplicate_post', $2)`,
        [lineItemId, 'Posted twice by the desk in error and corrected by a manager.'],
      )
      const [row] = await setup.query<{ reversals: number }>(
        `select count(*)::int as reversals from public.rental_line_items
          where reverses_line_item_id = $1`,
        [lineItemId],
      )
      expect(row!.reversals).toBe(1)
    })
  })
})
