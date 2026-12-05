// @vitest-environment node
/**
 * The database's read models must return what the TypeScript says they do.
 *
 * THE DEFECT THIS EXISTS FOR. `src/types/database.ts` declared
 * `VehicleFleetRow.pricing_model`, `.base_charge_minor`, `.distance_rate_minor`
 * and `.included_distance` as non-optional. `public.vehicle_fleet` returned
 * none of them — `20261202100100` put them in a second view,
 * `vehicle_fleet_pricing`, that nothing ever read.
 *
 * So the compiler was told the columns were there and could not catch it, and
 * every test fixture built a `VehicleFleetEntry` as an object literal with the
 * fields present, because the type demanded them. 5,228 tests passed. What
 * nobody tested was **the view actually returning them**, which is the only
 * thing that was wrong.
 *
 * The consequence was financial. `inheritedPricingTerms()` read
 * `vehicle.pricing_model`, got `undefined`, and
 * `pricingModelUses(undefined).dailyRate` is false — so the normaliser cleared
 * the $30 day rate it had just been handed, and a three-day booking persisted
 * as a rental costing nothing.
 *
 * WHAT THIS FILE CHECKS, therefore: not the figures, but the SHAPE. The column
 * list of each read model, read from the catalog of a database with the whole
 * migration history replayed, against the list the application is written
 * against. A column the type claims and the view does not return fails here
 * rather than in a customer's invoice.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

let db: TestDatabase

/**
 * Every pricing field the application reads off a fleet row.
 *
 * Kept as a literal list rather than derived from the type, deliberately: a
 * check generated from the same declaration that was wrong would have agreed
 * with it. This is the second opinion.
 */
const FLEET_PRICING_COLUMNS = [
  'vehicle_id',
  'currency',
  'daily_rate_minor',
  'pricing_model',
  'base_charge_minor',
  'distance_rate_minor',
  'included_distance',
] as const

async function columnsOf(view: string): Promise<Set<string>> {
  const rows = await db.sql<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = $1`,
    [view],
  )
  return new Set(rows.map((row) => row.column_name))
}

beforeAll(async () => {
  db = await TestDatabase.create()
})

afterAll(async () => {
  await db?.close()
})

describe('the fleet read model carries the pricing the app reads from it', () => {
  it('returns every pricing column the application expects', async () => {
    const columns = await columnsOf('vehicle_fleet')
    const missing = FLEET_PRICING_COLUMNS.filter((name) => !columns.has(name))

    // Before 20261205100000 this returned four names, and the product priced a
    // $30 vehicle at nought because of it.
    expect(missing).toEqual([])
  })

  it('keeps only one projection of a vehicle’s price', async () => {
    const rows = await db.sql<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'v'
          and c.relname like 'vehicle_fleet%'
        order by c.relname`,
    )
    // Two views over one table with different pricing fields is the defect,
    // not the cure: whichever a caller picked, it could be the one without the
    // figures.
    expect(rows.map((row) => row.relname)).toEqual(['vehicle_fleet'])
  })

  it('still scopes the fleet to the agency reading it', async () => {
    const [row] = await db.sql<{ invoker: boolean; anon: boolean }>(
      `select c.reloptions @> array['security_invoker=true'] as invoker,
              has_table_privilege('anon','public.vehicle_fleet','select') as anon
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'vehicle_fleet'`,
    )
    expect(row!.invoker).toBe(true)
    expect(row!.anon).toBe(false)
  })

  it('reads a real vehicle’s configuration back through the view', async () => {
    /*
     * The column list above proves the shape. This proves the values survive
     * the journey, which is the half that actually failed: a vehicle was
     * saved with a configuration and read back without one.
     */
    const [org] = await db.sql<{ id: string }>(
      `insert into public.organizations (name, slug, default_currency)
       values ('Contract Agency','contract-agency','USD') returning id`,
    )
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, odometer,
          daily_rate_minor, pricing_model, distance_rate_minor, included_distance)
       values ($1,'Mazda','Mazda3','CONTRACT-1','USD',1000,3000,
               'daily_included'::public.rental_pricing_model,195,200)
       returning id`,
      [org!.id],
    )

    const [row] = await db.sql<{
      daily_rate_minor: number
      pricing_model: string
      distance_rate_minor: number
      included_distance: number
    }>(
      `select daily_rate_minor::int as daily_rate_minor, pricing_model::text as pricing_model,
              distance_rate_minor::int as distance_rate_minor, included_distance
         from public.vehicle_fleet where vehicle_id = $1`,
      [vehicle!.id],
    )

    expect(row!.daily_rate_minor).toBe(3000)
    expect(row!.pricing_model).toBe('daily_included')
    expect(row!.distance_rate_minor).toBe(195)
    expect(row!.included_distance).toBe(200)
  })
})
