// @vitest-environment node
/**
 * Vehicle specifications and equipment, at the database level.
 *
 * Four columns, three enums and two projections landed in 20261227100000. What
 * is checked here is what a passing unit test cannot see:
 *
 *   - the columns exist, with the constraints that make them honest;
 *   - `public.vehicle_fleet` RETURNS them, which is the half of the `doors`
 *     defect that went unnoticed for months -- a form fed from a view that
 *     drops a column opens blank and writes the blank back;
 *   - RLS still scopes the fleet to the agency reading it, with the new
 *     columns on it;
 *   - `app.public_booking_vehicles` exposes the four and NOTHING else, is
 *     still callable by `service_role` alone, and still names no private
 *     column -- the migration drops and recreates that function, and a
 *     drop-and-recreate that forgot the grants would look like success;
 *   - equipment is a set, filterable with `@>`, and is not a price.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase

/** The seventeen features, as the enum must hold them. */
const EQUIPMENT_VALUES = [
  'air_conditioning',
  'climate_control',
  'heated_seats',
  'keyless_entry',
  'push_button_start',
  'sunroof',
  'bluetooth',
  'apple_carplay',
  'android_auto',
  'usb_charging',
  'built_in_navigation',
  'cruise_control',
  'adaptive_cruise_control',
  'reversing_camera',
  'parking_sensors',
  'blind_spot_monitoring',
  'lane_departure_warning',
]

/**
 * `::text[]` on every equipment read below, and it is not decoration.
 *
 * PGlite ships wire-protocol parsers for the built-in array types; an array of
 * a type this schema invented has no registered parser, so it comes back as
 * the raw literal `{bluetooth,sunroof}` rather than as a list. The cast gives
 * the harness a type it can parse. NOTHING ABOUT THE PRODUCT DEPENDS ON THIS:
 * the application reads this column through PostgREST, which serialises it to
 * a JSON array, and the Edge Function and the browser both receive a real
 * array. Reading an uncast enum array here would be testing the harness.
 */
let seq = 0

async function newAgency(): Promise<{ organizationId: string; ownerId: string; slug: string }> {
  seq += 1
  const owner = await signUp(db, {
    email: `owner${seq}@specs.test`,
    organizationName: `Specs ${seq}`,
    currency: 'EUR',
    timeZone: 'Europe/Paris',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  const [row] = await db.sql<{ slug: string }>(
    `select slug from public.organizations where id = $1`,
    [owner.organizationId],
  )
  return { organizationId: owner.organizationId, ownerId: owner.userId, slug: row!.slug }
}

async function createVehicle(
  organizationId: string,
  plate: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const values: Record<string, unknown> = {
    organization_id: organizationId,
    make: 'Renault',
    model: 'Clio',
    registration_plate: plate,
    currency: 'EUR',
    daily_rate_minor: 4500,
    ...overrides,
  }
  const names = Object.keys(values)
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles (${names.join(', ')})
     values (${names.map((_, index) => `$${index + 1}`).join(', ')}) returning id`,
    Object.values(values),
  )
  return row!.id
}

async function enumValues(typeName: string): Promise<string[]> {
  const rows = await db.sql<{ label: string }>(
    `select e.enumlabel as label
       from pg_enum e join pg_type t on t.oid = e.enumtypid
      where t.typname = $1 and t.typnamespace = 'public'::regnamespace
      order by e.enumsortorder`,
    [typeName],
  )
  return rows.map((row) => row.label)
}

beforeAll(async () => {
  db = await TestDatabase.create()
})

afterAll(async () => {
  await db?.close()
})

describe('the specification types', () => {
  it('holds every body shape the interface offers', async () => {
    expect(await enumValues('body_type')).toEqual([
      'hatchback',
      'saloon',
      'estate',
      'suv',
      'coupe',
      'convertible',
      'mpv',
      'van',
      'pickup',
    ])
  })

  it('holds exactly the four drivetrains and no synonyms', async () => {
    // `awd` and `4wd` are separate answers, not two spellings of one: an
    // agency that distinguishes them on its own paperwork keeps doing so.
    expect(await enumValues('drivetrain')).toEqual(['fwd', 'rwd', 'awd', '4wd'])
  })

  it('holds the seventeen equipment features', async () => {
    expect(await enumValues('vehicle_equipment')).toEqual(EQUIPMENT_VALUES)
  })
})

describe('what a vehicle can now record', () => {
  it('stores a complete specification and reads it back unchanged', async () => {
    const agency = await newAgency()
    const vehicle = await createVehicle(agency.organizationId, 'SPEC-FULL', {
      body_type: 'estate',
      drivetrain: 'awd',
      luggage_capacity: 4,
      vehicle_equipment: '{air_conditioning,bluetooth,reversing_camera}',
    })

    const [row] = await db.sql<{
      body_type: string
      drivetrain: string
      luggage_capacity: number
      vehicle_equipment: string[]
    }>(
      `select body_type::text, drivetrain::text, luggage_capacity,
               vehicle_equipment::text[] as vehicle_equipment
          from public.vehicles where id = $1`,
      [vehicle],
    )

    expect(row!.body_type).toBe('estate')
    expect(row!.drivetrain).toBe('awd')
    expect(row!.luggage_capacity).toBe(4)
    expect([...row!.vehicle_equipment].sort()).toEqual([
      'air_conditioning',
      'bluetooth',
      'reversing_camera',
    ])
  })

  it('leaves a vehicle that records none of it entirely valid', async () => {
    /*
     * THE COMPATIBILITY GUARANTEE, in SQL. An agency with four hundred
     * vehicles already in the product is not going to be told it may not add
     * the four hundred and first until it has classified a body shape. Every
     * new specification is optional, and the insert below is the one every
     * existing row effectively performs.
     */
    const agency = await newAgency()
    const vehicle = await createVehicle(agency.organizationId, 'SPEC-NONE')

    const [row] = await db.sql<{
      body_type: string | null
      drivetrain: string | null
      luggage_capacity: number | null
      vehicle_equipment: string[]
    }>(
      `select body_type::text, drivetrain::text, luggage_capacity,
               vehicle_equipment::text[] as vehicle_equipment
          from public.vehicles where id = $1`,
      [vehicle],
    )

    expect(row!.body_type).toBeNull()
    expect(row!.drivetrain).toBeNull()
    expect(row!.luggage_capacity).toBeNull()
    // Never null: the column is NOT NULL with a `'{}'` default, so every code
    // path reads an array and none has to guard for one.
    expect(row!.vehicle_equipment).toEqual([])
  })

  it('accepts nought bags, because a car with no boot is a real vehicle', async () => {
    const agency = await newAgency()
    const vehicle = await createVehicle(agency.organizationId, 'SPEC-ZERO', {
      luggage_capacity: 0,
    })
    const [row] = await db.sql<{ luggage_capacity: number }>(
      `select luggage_capacity from public.vehicles where id = $1`,
      [vehicle],
    )
    // 0 and null are different answers and the column keeps them apart: one is
    // "it carries nothing", the other is "nobody has said".
    expect(row!.luggage_capacity).toBe(0)
  })

  it('refuses a negative or absurd luggage capacity', async () => {
    const agency = await newAgency()
    await expect(
      createVehicle(agency.organizationId, 'SPEC-NEG', { luggage_capacity: -1 }),
    ).rejects.toThrow()
    await expect(
      createVehicle(agency.organizationId, 'SPEC-BIG', { luggage_capacity: 500 }),
    ).rejects.toThrow()
  })

  it('refuses a body type or a feature that is not in the catalogue', async () => {
    const agency = await newAgency()
    // The whole reason these are enums rather than text: a typo is refused by
    // the type, not by a check constraint somebody has to remember to write.
    await expect(
      createVehicle(agency.organizationId, 'SPEC-BAD1', { body_type: 'spaceship' }),
    ).rejects.toThrow()
    await expect(
      createVehicle(agency.organizationId, 'SPEC-BAD2', {
        vehicle_equipment: '{heated_steering_wheel}',
      }),
    ).rejects.toThrow()
  })

  it('finds vehicles by the equipment they all have', async () => {
    const agency = await newAgency()
    await createVehicle(agency.organizationId, 'EQ-BOTH', {
      vehicle_equipment: '{bluetooth,reversing_camera,sunroof}',
    })
    await createVehicle(agency.organizationId, 'EQ-ONE', {
      vehicle_equipment: '{bluetooth}',
    })

    const rows = await db.sql<{ registration_plate: string }>(
      `select registration_plate from public.vehicles
        where organization_id = $1
          and vehicle_equipment @> '{bluetooth,reversing_camera}'::public.vehicle_equipment[]`,
      [agency.organizationId],
    )

    // `@>`, not `&&`: asked for both, answered with the car that has both.
    expect(rows.map((row) => row.registration_plate)).toEqual(['EQ-BOTH'])
  })
})

describe('the fleet read model', () => {
  it('returns every new specification column', async () => {
    const rows = await db.sql<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'vehicle_fleet'`,
    )
    const columns = new Set(rows.map((row) => row.column_name))
    for (const name of ['body_type', 'drivetrain', 'luggage_capacity', 'vehicle_equipment']) {
      expect(columns.has(name)).toBe(true)
    }
  })

  it('reads a vehicle’s specification back the way the staff form does', async () => {
    /*
     * THE REGRESSION THIS FILE EXISTS FOR, restated for four more columns.
     * `fetchVehicle` selects from this view and hands the row to
     * `vehicleToFormInput`. A column the view does not project arrives
     * undefined, renders blank, and the next save -- about the colour, about
     * anything -- writes the blank back over a real value.
     */
    const agency = await newAgency()
    const vehicle = await createVehicle(agency.organizationId, 'VIEW-SPEC', {
      body_type: 'suv',
      drivetrain: '4wd',
      luggage_capacity: 6,
      vehicle_equipment: '{air_conditioning,parking_sensors}',
    })

    const [row] = await db.sql<{
      body_type: string
      drivetrain: string
      luggage_capacity: number
      vehicle_equipment: string[]
    }>(
      `select body_type::text, drivetrain::text, luggage_capacity,
               vehicle_equipment::text[] as vehicle_equipment
          from public.vehicle_fleet where vehicle_id = $1`,
      [vehicle],
    )

    expect(row!.body_type).toBe('suv')
    expect(row!.drivetrain).toBe('4wd')
    expect(row!.luggage_capacity).toBe(6)
    expect([...row!.vehicle_equipment].sort()).toEqual(['air_conditioning', 'parking_sensors'])

    // And the save the form would perform, with what it read, survives.
    await db.sql(
      `update public.vehicles
          set body_type = $2::public.body_type,
              drivetrain = $3::public.drivetrain,
              luggage_capacity = $4,
              vehicle_equipment = $5::public.vehicle_equipment[]
        where id = $1`,
      [
        vehicle,
        row!.body_type,
        row!.drivetrain,
        row!.luggage_capacity,
        // Handed back as a Postgres array literal because PGlite's parameter
        // serialiser has no encoder for an array of a type this schema
        // invented. The product never does this: PostgREST takes a JSON array
        // and binds it itself. What is under test is that the VALUES survive
        // the round trip, not how a particular driver spells them.
        `{${row!.vehicle_equipment.join(',')}}`,
      ],
    )

    const [after] = await db.sql<{ luggage_capacity: number; vehicle_equipment: string[] }>(
      `select luggage_capacity, vehicle_equipment::text[] as vehicle_equipment
         from public.vehicle_fleet where vehicle_id = $1`,
      [vehicle],
    )
    expect(after!.luggage_capacity).toBe(6)
    expect(after!.vehicle_equipment).toHaveLength(2)
  })

  it('still scopes the fleet to the agency reading it', async () => {
    const [row] = await db.sql<{ invoker: boolean; anon: boolean }>(
      `select c.reloptions @> array['security_invoker=true'] as invoker,
              has_table_privilege('anon','public.vehicle_fleet','select') as anon
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'vehicle_fleet'`,
    )
    // Replacing a view silently drops its options if they are not restated.
    expect(row!.invoker).toBe(true)
    expect(row!.anon).toBe(false)
  })

  it('shows one agency nothing of another agency’s specifications', async () => {
    const mine = await newAgency()
    const theirs = await newAgency()
    await createVehicle(theirs.organizationId, 'ISO-THEIRS', {
      body_type: 'van',
      vehicle_equipment: '{bluetooth}',
    })
    await createVehicle(mine.organizationId, 'ISO-MINE', { body_type: 'hatchback' })

    const rows = await db.asUser(mine.ownerId, (session) =>
      session.sql<{ registration_plate: string; body_type: string | null }>(
        `select registration_plate, body_type::text from public.vehicle_fleet`,
      ),
    )

    // The new columns ride on the same read model and inherit the same
    // boundary; nothing about them widens it.
    expect(rows.map((row) => row.registration_plate)).toEqual(['ISO-MINE'])
  })
})

describe('what a stranger on the booking page may learn', () => {
  async function publishedFleet(agency: {
    organizationId: string
    ownerId: string
  }): Promise<Record<string, unknown>[]> {
    return db.asServiceRole(agency.ownerId, (session) =>
      session.sql<Record<string, unknown>>(
        `select v.*, v.vehicle_equipment::text[] as equipment
           from app.public_booking_vehicles($1, $2, $3) v`,
        [agency.organizationId, '2027-03-01T09:00:00Z', '2027-03-04T09:00:00Z'],
      ),
    )
  }

  it('publishes the four specifications', async () => {
    const agency = await newAgency()
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      agency.organizationId,
    ])
    await createVehicle(agency.organizationId, 'PUB-SPEC', {
      public_booking_enabled: true,
      body_type: 'mpv',
      drivetrain: 'fwd',
      luggage_capacity: 7,
      vehicle_equipment: '{air_conditioning,usb_charging}',
    })

    const [row] = await publishedFleet(agency)

    expect(row!.body_type).toBe('mpv')
    expect(row!.drivetrain).toBe('fwd')
    expect(Number(row!.luggage_capacity)).toBe(7)
    expect([...(row!.equipment as string[])].sort()).toEqual(['air_conditioning', 'usb_charging'])
  })

  it('publishes nothing that identifies the car or the agency’s books', async () => {
    /*
     * THE BOUNDARY, asserted on the shape rather than on one row. The
     * migration drops and recreates this function, and the easiest way to
     * widen a projection is to copy a select list and add one column too many.
     */
    const rows = await db.sql<{ name: string }>(
      `select unnest(p.proargnames) as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'public_booking_vehicles'`,
    )
    const published = new Set(rows.map((row) => row.name))

    for (const forbidden of [
      'vin',
      'registration_plate',
      'odometer',
      'notes',
      'acquisition_price_minor',
      'acquisition_supplier',
      'insurance_expires_on',
      'organization_id',
      'current_customer_id',
      'maintenance_id',
    ]) {
      expect(published.has(forbidden)).toBe(false)
    }

    // And it still returns what it did, plus exactly the four added.
    for (const expected of [
      'make',
      'model',
      'seats',
      'doors',
      'body_type',
      'drivetrain',
      'luggage_capacity',
      'vehicle_equipment',
    ]) {
      expect(published.has(expected)).toBe(true)
    }
  })

  it('is still callable by the service role alone', async () => {
    const [row] = await db.sql<{ anon: boolean; authenticated: boolean; service: boolean }>(
      `select
         has_function_privilege('anon',
           'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') as anon,
         has_function_privilege('authenticated',
           'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') as authenticated,
         has_function_privilege('service_role',
           'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') as service`,
    )
    // A drop-and-recreate that forgot the revoke would hand the public role
    // execute on the whole projection and still look like a clean migration.
    expect(row!.anon).toBe(false)
    expect(row!.authenticated).toBe(false)
    expect(row!.service).toBe(true)
  })

  it('still answers with nothing for an agency that is not publishing', async () => {
    const agency = await newAgency()
    await createVehicle(agency.organizationId, 'PUB-CLOSED', {
      public_booking_enabled: true,
      body_type: 'suv',
    })
    // The agency switch is off. Equipment does not become a reason to answer.
    expect(await publishedFleet(agency)).toEqual([])
  })

  it('charges nothing for equipment', async () => {
    /*
     * THE COMMERCIAL BOUNDARY. Equipment is bolted to the car; it is not an
     * optional product, has no price and must never move a quoted total. Two
     * identical vehicles, one fully equipped and one bare, quote the same.
     */
    const agency = await newAgency()
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      agency.organizationId,
    ])
    await createVehicle(agency.organizationId, 'PRICE-BARE', {
      public_booking_enabled: true,
      daily_rate_minor: 5000,
    })
    await createVehicle(agency.organizationId, 'PRICE-LOADED', {
      public_booking_enabled: true,
      daily_rate_minor: 5000,
      vehicle_equipment: `{${EQUIPMENT_VALUES.join(',')}}`,
    })

    const rows = await publishedFleet(agency)
    const totals = new Set(rows.map((row) => Number(row.quoted_total_minor)))

    expect(rows).toHaveLength(2)
    expect(totals.size).toBe(1)
  })
})
