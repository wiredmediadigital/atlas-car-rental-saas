// @vitest-environment node
/**
 * Retiring the agency-level mileage defaults, against data that is actually
 * there.
 *
 * WHY THIS IS A SEPARATE FILE. Replaying every migration onto an empty
 * database proves only that the retirement runs when there is nothing to
 * retire. The question the owner asked is the opposite one: the fields were
 * filled in during UAT, and then set to zero. So this applies everything up to
 * the migration BEFORE the retirement, puts real values in, and only then
 * applies it.
 *
 * WHAT IT HOLDS.
 *
 *   * Zero is not a configured value. It drops, and the deployment continues.
 *   * NULL is not a configured value either.
 *   * A real number STOPS the migration and names the agency.
 *   * Whatever was there is recorded before it goes, zeros included, so
 *     "was it zero or null?" has an answer afterwards.
 *   * Vehicle pricing, rental terms and the distance engine do not move.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

/** The migration immediately before `20270207100000`. */
const BEFORE_RETIREMENT = '20270206100000'

type Agency = { organizationId: string; vehicleId: string; rentalTerms: Record<string, unknown> }

/** An agency with a priced vehicle, so the test can prove its pricing survives. */
const seedAgency = async (
  db: TestDatabase,
  email: string,
  name: string,
  included: number | null,
  rateMinor: number | null,
): Promise<Agency> => {
  const { organizationId } = await signUp(db, {
    email,
    fullName: 'Owner',
    organizationName: name,
  })
  const orgId = organizationId!

  await db.sql(
    `update public.organization_settings
        set default_included_distance = $2, default_distance_rate_minor = $3
      where organization_id = $1`,
    [orgId, included, rateMinor],
  )

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, distance_rate_minor, included_distance)
     values ($1,'Skoda','Octavia',$2,'EUR',0,7500,'daily_included',190,1200)
     returning id`,
    [orgId, `MIL-${name.slice(0, 4)}`],
  )

  return { organizationId: orgId, vehicleId: vehicle!.id, rentalTerms: {} }
}

const vehiclePricing = (db: TestDatabase, vehicleId: string) =>
  db.sql<Record<string, unknown>>(
    `select daily_rate_minor, distance_rate_minor, included_distance,
            base_charge_minor, pricing_model::text
       from public.vehicles where id = $1`,
    [vehicleId],
  )

describe('zero and null are both safe to retire', () => {
  let db: TestDatabase
  let zeroed: Agency
  let never: Agency
  let pricingBefore: Record<string, unknown>[]

  beforeAll(async () => {
    db = await TestDatabase.create({ upTo: BEFORE_RETIREMENT })

    // The owner's agency: the fields were filled in during UAT and have since
    // been set to zero through Rental policies. The deployed form persists a
    // typed 0 as the number zero, not as NULL.
    zeroed = await seedAgency(db, 'owner@zeroed.test', 'Zeroed Agency', 0, 0)
    // An agency that never touched the section at all.
    never = await seedAgency(db, 'owner@never.test', 'Never Agency', null, null)

    pricingBefore = [
      ...(await vehiclePricing(db, zeroed.vehicleId)),
      ...(await vehiclePricing(db, never.vehicleId)),
    ]

    await db.applyMigrationsAfter(BEFORE_RETIREMENT)
  }, 240_000)

  afterAll(async () => {
    await db?.close()
  })

  it('retires the columns rather than stopping on a zero', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public' and table_name = 'organization_settings'
          and column_name in ('default_included_distance', 'default_distance_rate_minor')`,
    )
    expect(row!.n).toBe('0')
  })

  it('records the zeros that were there, so the answer survives the column', async () => {
    const rows = await db.sql<{ setting_key: string; retired_value: string | null }>(
      `select setting_key, retired_value from public.retired_setting_audit
        where organization_id = $1 order by setting_key`,
      [zeroed.organizationId],
    )
    expect(rows).toEqual([
      { setting_key: 'rental_policies.default_distance_rate_minor', retired_value: '0' },
      { setting_key: 'rental_policies.default_included_distance', retired_value: '0' },
    ])
  })

  it('records nothing for an agency that never set one, which is how NULL reads', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.retired_setting_audit where organization_id = $1`,
      [never.organizationId],
    )
    expect(row!.n).toBe('0')
  })

  it('names the migration that retired it', async () => {
    const [row] = await db.sql<{ retired_in_migration: string; note: string | null }>(
      `select retired_in_migration, note from public.retired_setting_audit limit 1`,
    )
    expect(row!.retired_in_migration).toBe('20270207100000')
    expect(row!.note).toMatch(/ever read it/i)
  })

  it('moves no vehicle pricing', async () => {
    const after = [
      ...(await vehiclePricing(db, zeroed.vehicleId)),
      ...(await vehiclePricing(db, never.vehicleId)),
    ]
    expect(after).toEqual(pricingBefore)
  })

  it('keeps the distance engine and the per-rental agreed terms', async () => {
    const [engine] = await db.sql<{ n: string }>(
      `select count(*)::text n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'app' and p.proname = 'post_rental_distance_charge')
           or (n.nspname = 'public' and p.proname in ('rental_billable_distance','rental_distance_charge_minor'))`,
    )
    expect(Number(engine!.n)).toBeGreaterThanOrEqual(3)

    const [terms] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public' and table_name = 'rentals'
          and column_name in ('included_distance','distance_rate_minor','distance_unit')`,
    )
    expect(terms!.n).toBe('3')
  })

  it('keeps the agency distance unit, which is regional and not a default', async () => {
    const [row] = await db.sql<{ distance_unit: string }>(
      `select distance_unit from public.organization_settings where organization_id = $1`,
      [zeroed.organizationId],
    )
    expect(row!.distance_unit).toBe('km')
  })

  it('lets no client write the record and no stranger read it', async () => {
    const [writes] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'retired_setting_audit'
          and grantee in ('anon','authenticated')
          and privilege_type in ('INSERT','UPDATE','DELETE')`,
    )
    expect(writes!.n).toBe('0')

    const [anon] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'retired_setting_audit' and grantee = 'anon'`,
    )
    expect(anon!.n).toBe('0')
  })

  it('takes the record with the agency when the account is closed', async () => {
    const [row] = await db.sql<{ present: boolean }>(
      `select 'retired_setting_audit' = any (app.organization_purge_tables()) as present`,
    )
    expect(row!.present).toBe(true)
  })
})

describe('a number somebody chose stops the deployment', () => {
  let db: TestDatabase

  beforeAll(async () => {
    db = await TestDatabase.create({ upTo: BEFORE_RETIREMENT })
    // The values owner UAT actually showed: 400 km and $2.00.
    await seedAgency(db, 'owner@configured.test', 'Configured Agency', 400, 200)
  }, 240_000)

  afterAll(async () => {
    await db?.close()
  })

  it('refuses rather than discarding it, and says which agency', async () => {
    await expect(db.applyMigrationsAfter(BEFORE_RETIREMENT)).rejects.toThrow(
      /still hold a non-zero value/i,
    )
  })

  it('leaves the configured values exactly where they were', async () => {
    const [row] = await db.sql<{
      default_included_distance: number | null
      default_distance_rate_minor: number | null
    }>(
      `select default_included_distance, default_distance_rate_minor
         from public.organization_settings`,
    )
    expect(row!.default_included_distance).toBe(400)
    expect(row!.default_distance_rate_minor).toBe(200)
  })
})
