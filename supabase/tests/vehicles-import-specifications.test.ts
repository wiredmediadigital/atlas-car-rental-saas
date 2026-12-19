// @vitest-environment node
/**
 * The import carries the specifications and the equipment, or it says so.
 *
 * THE BUG THIS FILE EXISTS FOR has no error message. `jsonb_to_recordset`
 * names the columns it reads and silently drops the rest, so before
 * 20261228100000 an import carrying `doors` or `vehicle_equipment` returned a
 * row per vehicle, reported a complete success, and persisted none of it. A
 * test that asserts only on the function's return value cannot see that: the
 * returned row is the INSERTED row, so it is the table that has to be read
 * back, which is what every assertion here does.
 *
 * PGLITE AND ENUM ARRAYS. PGlite has no wire-protocol parser for an array of a
 * schema-defined enum and hands back the literal `{bluetooth,sunroof}` instead
 * of a list. That is a harness limitation and not a product one -- the
 * application reads this column over PostgREST, which serialises it as a JSON
 * array -- so every read of it here casts to `text[]`, which PGlite does
 * understand.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let owner: string
let seq = 0
let plate = 0

function catalogueEntry(planKey: string) {
  return {
    plan_key: planKey,
    display_name: planKey,
    stripe_price_id: `price_test_${planKey}`,
    currency: 'EUR',
    amount_minor: 4900,
    interval: 'month',
    interval_count: 1,
    mode: 'test',
    sort_order: 0,
  }
}

/**
 * `billing_require_write` refuses an agency with no live subscription, so an
 * import into a freshly provisioned agency is read-only until this runs.
 */
async function subscribeStarter(): Promise<void> {
  const tag = organizationId.slice(0, 8)
  await db.sql(
    `select app.billing_apply_subscription(
       $1, $2, 'test', 'active'::public.stripe_subscription_status, $3,
       'EUR', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $4
     )`,
    [`sub_test_${tag}`, `cus_test_${tag}`, 'price_test_starter_monthly', `evt_${tag}`],
  )
}

/** The columns every row here shares; the specifications are added per test. */
function baseRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  plate += 1
  return {
    make: 'Renault',
    model: 'Clio',
    model_year: 2022,
    registration_plate: `SPEC-${plate}`,
    fuel_type: 'petrol',
    transmission: 'manual',
    seats: 5,
    odometer: 1200,
    daily_rate_minor: 4500,
    currency: 'EUR',
    ...over,
  }
}

async function importAs<T = unknown>(
  userId: string,
  orgId: string,
  batch: unknown[],
): Promise<T[]> {
  return db.asUser(userId, (session) =>
    session.sql<T>(`select * from public.vehicles_import_batch($1, $2::jsonb)`, [
      orgId,
      JSON.stringify(batch),
    ]),
  )
}

interface StoredSpecification {
  registration_plate: string
  doors: number | null
  body_type: string | null
  drivetrain: string | null
  luggage_capacity: number | null
  equipment: string[]
}

/** Read back from the TABLE, never from the function's return value. */
async function storedFor(plateValue: string): Promise<StoredSpecification | undefined> {
  const [row] = await db.sql<StoredSpecification>(
    `select registration_plate, doors, body_type::text as body_type,
            drivetrain::text as drivetrain, luggage_capacity,
            vehicle_equipment::text[] as equipment
       from public.vehicles
      where organization_id = $1 and registration_plate = $2`,
    [organizationId, plateValue],
  )
  return row
}

beforeAll(async () => {
  db = await TestDatabase.create()
  await db.sql(`select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`)
  await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([catalogueEntry('starter_monthly')]),
  ])
})

afterAll(async () => {
  await db.close()
})

beforeEach(async () => {
  seq += 1
  const account = await signUp(db, {
    email: `owner${seq}@importspec.test`,
    fullName: 'Owner One',
    organizationName: `Import spec ${seq}`,
    currency: 'EUR',
    timeZone: 'Europe/Paris',
  })
  if (!account.organizationId) throw new Error('provisioning failed')
  organizationId = account.organizationId
  owner = account.userId
  const tag = organizationId.slice(0, 8)
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', $3)`, [
    organizationId,
    `cus_test_${tag}`,
    'billing@agency.test',
  ])
  await subscribeStarter()
})

describe('the five specification columns persist', () => {
  it('writes every one of them to the table, not just to the returned row', async () => {
    const row = baseRow({
      doors: 5,
      body_type: 'suv',
      drivetrain: 'awd',
      luggage_capacity: 4,
      vehicle_equipment: ['air_conditioning', 'bluetooth', 'reversing_camera'],
    })

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored).toBeDefined()
    expect(stored!.doors).toBe(5)
    expect(stored!.body_type).toBe('suv')
    expect(stored!.drivetrain).toBe('awd')
    expect(stored!.luggage_capacity).toBe(4)
    expect(stored!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('keeps the order and the exact set of equipment it was given', async () => {
    const row = baseRow({
      vehicle_equipment: ['sunroof', 'apple_carplay', 'lane_departure_warning'],
    })

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored!.equipment).toEqual(['sunroof', 'apple_carplay', 'lane_departure_warning'])
  })

  it('imports a whole batch of differing specifications independently', async () => {
    const first = baseRow({ body_type: 'van', doors: 4, vehicle_equipment: ['bluetooth'] })
    const second = baseRow({ body_type: 'coupe', doors: 2, vehicle_equipment: [] })

    await importAs(owner, organizationId, [first, second])

    const a = await storedFor(first.registration_plate as string)
    const b = await storedFor(second.registration_plate as string)
    expect([a!.body_type, a!.doors, a!.equipment]).toEqual(['van', 4, ['bluetooth']])
    expect([b!.body_type, b!.doors, b!.equipment]).toEqual(['coupe', 2, []])
  })
})

describe('what an unrecorded specification means', () => {
  it('leaves all four nullable specifications null when the file omits them', async () => {
    // This is a legacy file: it carries none of the five keys at all.
    const row = baseRow()

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored!.doors).toBeNull()
    expect(stored!.body_type).toBeNull()
    expect(stored!.drivetrain).toBeNull()
    expect(stored!.luggage_capacity).toBeNull()
  })

  it('gives a legacy file the empty equipment array rather than null', async () => {
    // The column is NOT NULL with a '{}' default, and the coalesce in the
    // function is what keeps a file that says nothing from failing the batch.
    const row = baseRow()

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored!.equipment).toEqual([])
  })

  it('treats an explicit null the same as an absent key', async () => {
    const row = baseRow({
      doors: null,
      body_type: null,
      drivetrain: null,
      luggage_capacity: null,
      vehicle_equipment: null,
    })

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored!.doors).toBeNull()
    expect(stored!.body_type).toBeNull()
    expect(stored!.luggage_capacity).toBeNull()
    expect(stored!.equipment).toEqual([])
  })

  it('keeps zero luggage capacity as zero and NOT as unrecorded', async () => {
    /*
     * The distinction the whole nullable design exists for: a two-seater with
     * no boot carries nothing, which is a fact, and is not the same as nobody
     * having measured it. A coalesce to null here would erase a real answer.
     */
    const row = baseRow({ luggage_capacity: 0 })

    await importAs(owner, organizationId, [row])

    const stored = await storedFor(row.registration_plate as string)
    expect(stored!.luggage_capacity).toBe(0)
    expect(stored!.luggage_capacity).not.toBeNull()
  })
})

describe('the batch refuses what the column constraints refuse', () => {
  it('fails the whole batch on an out-of-range doors value, writing nothing', async () => {
    const good = baseRow({ doors: 5 })
    const bad = baseRow({ doors: 12 })

    await db.expectRejection(() => importAs(owner, organizationId, [good, bad]))

    // All or nothing: the valid row in the same batch must not survive.
    expect(await storedFor(good.registration_plate as string)).toBeUndefined()
  })

  it('fails the batch on a body type outside the enum', async () => {
    const row = baseRow({ body_type: 'spaceship' })

    await db.expectRejection(() => importAs(owner, organizationId, [row]))
    expect(await storedFor(row.registration_plate as string)).toBeUndefined()
  })

  it('fails the batch on an equipment identifier outside the enum', async () => {
    const row = baseRow({ vehicle_equipment: ['bluetooth', 'ejector_seat'] })

    await db.expectRejection(() => importAs(owner, organizationId, [row]))
    expect(await storedFor(row.registration_plate as string)).toBeUndefined()
  })
})

describe('the tenant and role boundary is unchanged', () => {
  it('still refuses a member below manager, specifications or not', async () => {
    const staff = await signUp(db, {
      email: `staff${seq}@importspec.test`,
      fullName: 'Staff One',
      organizationName: `Staff Own ${seq}`,
      currency: 'EUR',
      timeZone: 'Europe/Paris',
    })
    await addMember(db, organizationId, staff.userId, 'staff')
    const row = baseRow({ body_type: 'suv', vehicle_equipment: ['bluetooth'] })

    await db.expectRejection(() => importAs(staff.userId, organizationId, [row]), /manager role/)
    expect(await storedFor(row.registration_plate as string)).toBeUndefined()
  })

  it('refuses an owner of one agency importing specifications into another', async () => {
    const other = await signUp(db, {
      email: `outsider${seq}@importspec.test`,
      fullName: 'Outsider',
      organizationName: `Other ${seq}`,
      currency: 'EUR',
      timeZone: 'Europe/Paris',
    })
    const row = baseRow({ body_type: 'suv', doors: 5, vehicle_equipment: ['sunroof'] })

    await db.expectRejection(() => importAs(other.userId, organizationId, [row]), /manager role/)
    expect(await storedFor(row.registration_plate as string)).toBeUndefined()
  })
})

describe('the function kept its shape', () => {
  it('still names every one of the five columns in its body', async () => {
    /*
     * The migration asserts this at apply time; this asserts it at test time,
     * so that a later edit which drops a column from the recordset is caught
     * by the suite and not only by a fresh database.
     */
    const [row] = await db.sql<{ src: string }>(
      `select p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'vehicles_import_batch'`,
    )
    for (const column of [
      'doors',
      'body_type',
      'drivetrain',
      'luggage_capacity',
      'vehicle_equipment',
    ]) {
      expect(row!.src).toContain(column)
    }
  })

  it('still refuses anon and still grants authenticated', async () => {
    const [row] = await db.sql<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', 'public.vehicles_import_batch(uuid, jsonb)', 'EXECUTE') as anon,
              has_function_privilege('authenticated', 'public.vehicles_import_batch(uuid, jsonb)', 'EXECUTE') as authed`,
    )
    expect(row!.anon).toBe(false)
    expect(row!.authed).toBe(true)
  })

  it('does not let a bulk file publish a vehicle to the public booking page', async () => {
    /*
     * `public_booking_enabled` is deliberately still absent from the recordset.
     * Publishing a car to a public page is a per-vehicle decision somebody
     * makes, not a column a spreadsheet should be able to flip on for forty
     * cars at once.
     */
    const row = baseRow({ public_booking_enabled: true })

    await importAs(owner, organizationId, [row])

    const [stored] = await db.sql<{ published: boolean }>(
      `select public_booking_enabled as published from public.vehicles
        where organization_id = $1 and registration_plate = $2`,
      [organizationId, row.registration_plate],
    )
    expect(stored!.published).toBe(false)
  })
})
