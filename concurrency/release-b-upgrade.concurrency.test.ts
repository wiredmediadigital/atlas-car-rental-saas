/**
 * The 242 → 253 upgrade, on real PostgreSQL.
 *
 * WHY THIS EXISTS, AND WHY PGLITE WAS NOT ENOUGH. There is already a
 * `release-b-upgrade.test.ts` in the PGlite suite doing the same shape of
 * thing: stop at the deployed ledger, seed, apply the release, assert nothing
 * moved. It passed throughout, and it would have passed on the candidate that
 * could not be deployed.
 *
 * `20270131100000` asserted its own purge inventory by sorting an array and
 * comparing it with a literal. `order by` uses the database's collation.
 * PGlite sorts like C; a Supabase database sorts like `en_US.UTF-8`, where the
 * underscore is ignored at the primary level, so `optional_products` and
 * `optional_product_taxes` swap places. The arrays held the same names in a
 * different order and the migration refused to apply — on real PostgreSQL
 * only, at migration 248 of 253, which is to say halfway through a staging
 * apply.
 *
 * So the upgrade is exercised here as well, against the engine that will
 * actually receive it, and in two stages against ONE container: the deployed
 * ledger, then a seeded agency, then the eleven.
 */
import { readFileSync } from 'node:fs'

import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  migrationFiles,
  psql,
  replayMigrations,
  startDisposablePostgres,
  type DisposablePostgres,
} from '../scripts/qa/pg-harness.mjs'

/** The last migration of the deployed Release A ledger. */
const RELEASE_A_FINAL = '20270125100000'
/**
 * The last migration of Release B.
 *
 * This file used to take "everything after Release A" to mean Release B,
 * which was true while Release B was the tip of the branch and stopped being
 * true the moment Release C existed. Naming the far end as well keeps "all
 * eleven" an assertion about Release B rather than about whatever happens to
 * be newest, and lets the same container prove Release C applies on top.
 */
const RELEASE_B_FINAL = '20270205100000'

let db: DisposablePostgres
let client: pg.Client
let organizationId: string
let rentalId: string
let releaseBFiles: string[]
let releaseCFiles: string[]

const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
  (await client.query(sql, params)).rows as T[]

type Money = { rentals: number; line_items: number; payments: number; total: string }

const money = async (): Promise<Money> => {
  const [row] = await rows<Money>(
    `select
       (select count(*) from public.rentals where organization_id = $1)::int as rentals,
       (select count(*) from public.rental_line_items where organization_id = $1)::int as line_items,
       (select count(*) from public.payments where organization_id = $1)::int as payments,
       (select coalesce(sum(amount_minor),0) from public.rental_line_items
         where organization_id = $1)::text as total`,
    [organizationId],
  )
  return row!
}

let before: Money

beforeAll(async () => {
  const all = migrationFiles()
  const boundary = all.findIndex((file) => file.includes(RELEASE_A_FINAL))
  if (boundary === -1) throw new Error(`No migration matches ${RELEASE_A_FINAL}`)

  const releaseBEnd = all.findIndex((file) => file.includes(RELEASE_B_FINAL))
  if (releaseBEnd === -1) throw new Error(`No migration matches ${RELEASE_B_FINAL}`)

  const releaseA = all.slice(0, boundary + 1)
  releaseBFiles = all.slice(boundary + 1, releaseBEnd + 1)
  releaseCFiles = all.slice(releaseBEnd + 1)

  db = await startDisposablePostgres({ label: 'relb-upgrade' })

  try {
    // Stage one: the ledger as it is deployed today.
    const applied = await replayMigrations(db.containerName, { files: releaseA })
    if (applied !== 242) {
      throw new Error(`Expected the deployed ledger to be 242 migrations, got ${applied}`)
    }

    client = new pg.Client({ connectionString: db.connectionString })
    await client.connect()

    // An agency with the shapes Release B touches, on the OLD schema.
    const [owner] = await rows<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('owner@relb-upgrade.invalid', '{"full_name":"Upgrade Owner"}'::jsonb) returning id`,
    )
    await client.query(`set request.jwt.claim.sub = '${owner!.id}'`)
    await client.query(`set request.jwt.claims = '{"aal":"aal2"}'`)
    await client.query('set role authenticated')
    const [org] = await rows<{ id: string }>(
      `select id from public.create_organization('Upgrade Agency', 'US', 'USD', 'UTC', 'en')`,
    )
    await client.query('reset role')
    await client.query('reset request.jwt.claim.sub')
    await client.query('reset request.jwt.claims')
    organizationId = org!.id

    const [vehicle] = await rows<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Skoda', 'Octavia', 'UPG-PG-1', 'USD', 5000) returning id`,
      [organizationId],
    )
    const [customer] = await rows<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Upgrade', 'Customer') returning id`,
      [organizationId],
    )

    /*
     * Returned late and nearly empty: exactly what the new proposal engine
     * would fire on if it were retroactive.
     */
    const [rental] = await rows<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
          picked_up_at, returned_at, pickup_odometer, return_odometer,
          pickup_fuel_percent, return_fuel_percent)
       values ($1, $2, $3, now() - interval '10 days', now() - interval '7 days', 'USD', 'active',
               5000, 3, 0, 0,
               now() - interval '10 days', now() - interval '4 days', 10000, 10400, 100, 25)
       returning id`,
      [organizationId, vehicle!.id, customer!.id],
    )
    rentalId = rental!.id

    await client.query(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency)
       values ($1, $2, 'base_rental', 'Three days', 3, 5000, 15000, 'USD')`,
      [organizationId, rentalId],
    )
    await client.query(
      `insert into public.payments (organization_id, rental_id, customer_id, amount_minor, currency)
       values ($1, $2, $3, 15000, 'USD')`,
      [organizationId, rentalId, customer!.id],
    )

    before = await money()

    /*
     * Stage two: the eleven, applied one at a time so a failure names the
     * file. The Supabase doubles are deliberately NOT re-applied — they are
     * already in this database, and `replayMigrations` would lay them down a
     * second time.
     */
    const staged: [string, string[]][] = [
      ['Release B', releaseBFiles],
      ['Release C', releaseCFiles],
    ]
    for (const [release, files] of staged) {
      for (const [index, file] of files.entries()) {
        try {
          await psql(db.containerName, readFileSync(file, 'utf8'))
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          throw new Error(
            `${release} migration ${index + 1} of ${files.length} ` +
              `(${file.split(/[\\/]/).pop()}) failed on real PostgreSQL: ${detail}`,
            { cause: error },
          )
        }
      }
    }
  } catch (error) {
    await client?.end().catch(() => undefined)
    await db.stop()
    throw error
  }
}, 900_000)

afterAll(async () => {
  await client?.end().catch(() => undefined)
  await db?.stop()
}, 120_000)

describe('applying Release B to a populated Release A database, on real PostgreSQL', () => {
  it('applies all eleven, which is the thing PGlite could not establish', () => {
    expect(releaseBFiles).toHaveLength(11)
  })

  it('then applies the nine of Release C, corrections included, on top of them', () => {
    /*
     * The same container, in a third stage: Release C against a database that
     * has Release A's data in it and Release B's schema over the top. This is
     * the only place the Release C migrations meet real PostgreSQL rather
     * than PGlite, and the only place the categories backfill runs against
     * rows inserted before the categories existed.
     *
     * SIX BECAME NINE with the owner UAT remediation, and TEN with the
     * deposit refund authorization control. The number is stated rather than
     * derived on purpose: a count that reads "everything after Release B"
     * silently retargets itself at whatever is newest and stops asserting
     * what its name says. The four additions are the assessment read model,
     * the category reassignment correction, the archive refusal wording and
     * RC-UAT-008.
     */
    expect(releaseCFiles).toHaveLength(10)
  })

  it('reaches ledger 253 with the eleven new functions in place', async () => {
    const [row] = await rows<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('rental_charge_review', 'vehicle_dispose', 'vehicle_disposal_reverse',
                            'report_fleet_availability', 'report_vehicle_disposals',
                            'organization_export_manifest', 'organization_export_page',
                            'organization_audit_trail', 'record_operational_event',
                            'organization_operational_summary', 'protection_package_upsert')`,
    )
    expect(row!.n).toBe(11)
  })

  it('carries the inventory the three corrected migrations assert, with no duplicate', async () => {
    /*
     * Reaching this point already proves the assertions passed — they are
     * `raise exception` inside the migrations. This states the result they
     * were asserting, under this database's own collation.
     */
    const [row] = await rows<{ total: number; distinct_names: number }>(
      `select array_length(app.organization_purge_tables(), 1)::int as total,
              (select count(distinct t)::int from unnest(app.organization_purge_tables()) t)
                as distinct_names`,
    )
    /*
     * 69, not the 66 Release B left behind. Release C adds three tenant-owned
     * tables and each one has to be purged with the agency that owns it:
     * `rental_damage_assessments` (20270206100000), `retired_setting_audit`
     * (20270207100000) and `vehicle_categories` (20270208100000). The count
     * is stated rather than derived so that a table arriving without a purge
     * entry, or an entry arriving twice, is a failure here.
     */
    expect(row!.total).toBe(69)
    expect(row!.distinct_names).toBe(69)
  })

  it('orders the purge so no restricting foreign key is violated', async () => {
    const violations = await rows<{ detail: string }>(
      `with inventory as (select app.organization_purge_tables() as t)
       select cc.relname || ' is purged after ' || pc.relname as detail
         from pg_constraint c
         join pg_class cc on cc.oid = c.conrelid
         join pg_class pc on pc.oid = c.confrelid
         join pg_namespace cn on cn.oid = cc.relnamespace
         join pg_namespace pn on pn.oid = pc.relnamespace
         cross join inventory i
        where c.contype = 'f' and c.confdeltype in ('a','r')
          and cn.nspname = 'public' and pn.nspname = 'public'
          and cc.relname <> pc.relname
          and cc.relname = any(i.t) and pc.relname = any(i.t)
          and array_position(i.t, cc.relname) > array_position(i.t, pc.relname)`,
    )
    expect(violations.map((row) => row.detail)).toEqual([])
  })

  it('leaves every structured policy switched off and every rate at zero', async () => {
    const [row] = await rows<Record<string, unknown>>(
      `select fuel_charge_method::text, fuel_charge_per_percent_minor::int,
              late_return_charge_method::text, late_return_hourly_minor::int,
              damage_charge_method::text
         from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    expect(row).toEqual({
      fuel_charge_method: 'not_configured',
      fuel_charge_per_percent_minor: 0,
      late_return_charge_method: 'not_configured',
      late_return_hourly_minor: 0,
      damage_charge_method: 'not_configured',
    })
  })

  it('gives no existing rental a policy snapshot, and proposes nothing against it', async () => {
    const [row] = await rows<{ snapshots: number; proposals: number }>(
      `select (select count(*)::int from public.rentals
                where organization_id = $1 and rental_policy_terms is not null) as snapshots,
              (select count(*)::int from public.rental_proposed_charges
                where rental_id = $2) as proposals`,
      [organizationId, rentalId],
    )
    expect(row).toEqual({ snapshots: 0, proposals: 0 })
  })

  it('changes no money', async () => {
    expect(await money()).toEqual(before)
  })

  it('leaves the rental completable, because nothing is waiting on it', async () => {
    await client.query(`update public.rentals set status = 'completed' where id = $1`, [rentalId])
    const [row] = await rows<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('completed')
  })
})
