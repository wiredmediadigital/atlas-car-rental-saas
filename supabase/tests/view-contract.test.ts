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

import { toRow } from '@/features/vehicles/api'
import { buildVehicleSchema, emptyVehicleForm } from '@/features/vehicles/schemas'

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

/**
 * Every specification field the staff vehicle form writes back.
 *
 * Same second opinion, different half of the row. These are the columns
 * `vehicleToFormInput` reads off a fleet row and the edit form then saves: a
 * column the type claims and the view does not return opens the field blank
 * and writes the blank back on the next save, whatever the save was about.
 *
 * `doors` is the one this list was written for. It was on `vehicles` from
 * 20260813090300 and returned by the public booking RPCs, and absent from this
 * view until 20261226100000 -- the same shape of gap as the pricing columns
 * above, caught before a form was built on it rather than after.
 */
const FLEET_SPECIFICATION_COLUMNS = [
  'make',
  'model',
  'model_year',
  'registration_plate',
  'vin',
  'color',
  'category',
  'fuel_type',
  'transmission',
  'seats',
  'doors',
  /*
   * The four from 20261227100000, added to this list in the same commit that
   * added the form fields. The whole value of this file is that the list is
   * written by hand rather than derived from the type that was wrong -- so a
   * new specification column belongs here the moment the form can write it.
   */
  'body_type',
  'drivetrain',
  'luggage_capacity',
  'vehicle_equipment',
  'odometer',
  'public_booking_enabled',
  'insurance_expires_on',
  'inspection_expires_on',
  'registration_expires_on',
  'notes',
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

  /*
   * THE DEFECT CLASS, STATED AS A RULE RATHER THAN AS A LIST.
   *
   * The two lists above are hand-written second opinions, and each was
   * written after a column went missing: `pricing_model` priced a $30 vehicle
   * at nought, `doors` reopened blank, `category_id` took a reassignment with
   * it. `deposit_minor` made it four, and a list that has to be extended
   * every time is a list that is always one defect behind.
   *
   * So this asks the WRITER what it writes -- the real `toRow`, the function
   * whose object supabase-js turns into the UPDATE -- and demands that the
   * reader return every one of those columns. It is still a second opinion:
   * the payload and the view are two different declarations, and the whole
   * family of defects is exactly the gap between them.
   *
   * A column the form can write and the fleet row cannot return opens the
   * field empty on the next edit and saves the emptiness back, whatever that
   * edit was about. That is not a presentation problem. It is how a $750
   * deposit and two vehicles' categories were lost on staging.
   */
  it('returns every column a vehicle edit writes back', async () => {
    const columns = await columnsOf('vehicle_fleet')
    const values = buildVehicleSchema('USD').parse({
      ...emptyVehicleForm('USD'),
      make: 'Hyundai',
      model: 'Elantra',
      registrationPlate: 'CONTRACT-1',
      odometer: '8500',
      dailyRate: '50',
      // Stated so that the CSV import's column is covered too: a form save
      // omits the name, and `toRow` then omits the key entirely.
      category: 'Economy',
    })
    const written = Object.keys(toRow(values))
    const missing = written.filter((name) => !columns.has(name))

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

describe('the fleet read model carries the specification the form writes back', () => {
  it('returns every specification column the staff form reads', async () => {
    const columns = await columnsOf('vehicle_fleet')
    const missing = FLEET_SPECIFICATION_COLUMNS.filter((name) => !columns.has(name))

    // Before 20261226100000 this returned ['doors'] — a column on `vehicles`
    // since the fleet shipped, printed on the public booking card, and
    // invisible to every staff screen because this projection skipped it.
    expect(missing).toEqual([])
  })

  it('reads a vehicle’s doors back through the view', async () => {
    /*
     * THE REGRESSION, stated in SQL. `fetchVehicle` selects from this view and
     * hands the row to `vehicleToFormInput`. If `doors` is not projected the
     * field is undefined, the form renders blank, and the next save — about
     * the colour, about anything — parses the blank to null and overwrites a
     * real number. UAT-001 was exactly this with `pricing_model`.
     *
     * So this writes a vehicle with 3 doors, reads it back the way the form
     * does, and then performs the save the form would perform: an UPDATE that
     * names `doors` with the value that came out of the view. The number has
     * to survive both legs.
     */
    const [org] = await db.sql<{ id: string }>(
      `insert into public.organizations (name, slug, default_currency)
       values ('Doors Agency','doors-agency','USD') returning id`,
    )
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, odometer,
          daily_rate_minor, seats, doors)
       values ($1,'Renault','Clio','DOORS-1','USD',1000,3000,5,3)
       returning id`,
      [org!.id],
    )

    const [read] = await db.sql<{ doors: number | null; seats: number | null }>(
      `select doors, seats from public.vehicle_fleet where vehicle_id = $1`,
      [vehicle!.id],
    )
    expect(read!.doors).toBe(3)
    expect(read!.seats).toBe(5)

    // The round trip: what the view returned is what the form would send back.
    await db.sql(`update public.vehicles set color = 'Blue', doors = $2 where id = $1`, [
      vehicle!.id,
      read!.doors,
    ])

    const [after] = await db.sql<{ doors: number | null; color: string | null }>(
      `select doors, color from public.vehicle_fleet where vehicle_id = $1`,
      [vehicle!.id],
    )
    expect(after!.doors).toBe(3)
    expect(after!.color).toBe('Blue')
  })

  it('refuses a door count the form is now also bounded by', async () => {
    /*
     * `check (doors is null or doors between 1 and 9)` has always been here.
     * What was missing was a client that said so first: `optionalWholeNumber`
     * bounded only the ceiling, so 0 reached Postgres and came back as a
     * constraint string. The schema now refuses it; this records what it would
     * otherwise have hit.
     */
    const [org] = await db.sql<{ id: string }>(
      `insert into public.organizations (name, slug, default_currency)
       values ('Doors Check Agency','doors-check-agency','USD') returning id`,
    )

    await expect(
      db.sql(
        `insert into public.vehicles
           (organization_id, make, model, registration_plate, currency, odometer,
            daily_rate_minor, doors)
         values ($1,'Renault','Clio','DOORS-2','USD',1000,3000,0)`,
        [org!.id],
      ),
    ).rejects.toThrow()
  })
})
