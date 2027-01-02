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
let ownerId: string
let customerId: string
/** Deposit history written on the OLD schema, the only way it could be. */
let settledReleaseId: string
let openReleaseId: string
let strayRefundId: string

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
    ownerId = owner!.id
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
    customerId = customer!.id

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

    /*
     * DEPOSIT HISTORY, WRITTEN THE OLD WAY, BEFORE RC-UAT-008 EXISTS.
     *
     * This is the state 20270215100000 has to meet on a real agency: an
     * authorization settled in full under the old single-payment function, an
     * authorization still open, and a refund recorded with NO authorization
     * behind it at all -- which is precisely what the owner's UAT did and what
     * the migration must leave alone. There is no `settled_minor` column here
     * yet, which is the point.
     *
     * Written as the table owner, which is how every one of these got there:
     * through a SECURITY DEFINER function the guard exempts.
     */
    await client.query(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, $2, $3, 'inbound', 'deposit', 'cash', 50000, 'USD',
               now() - interval '9 days')`,
      [organizationId, rentalId, customerId],
    )

    const [oldRefund] = await rows<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, $2, $3, 'outbound', 'deposit', 'cash', 20000, 'USD',
               now() - interval '8 days')
       returning id`,
      [organizationId, rentalId, customerId],
    )
    const [settled] = await rows<{ id: string }>(
      `insert into public.rental_deposit_releases
         (organization_id, rental_id, amount_minor, currency, reason, authorized_by,
          settled_payment_id, settled_at)
       values ($1, $2, 20000, 'USD', 'Returned at close', $3, $4, now() - interval '8 days')
       returning id`,
      [organizationId, rentalId, ownerId, oldRefund!.id],
    )
    settledReleaseId = settled!.id

    const [open] = await rows<{ id: string }>(
      `insert into public.rental_deposit_releases
         (organization_id, rental_id, amount_minor, currency, reason, authorized_by)
       values ($1, $2, 10000, 'USD', 'Agreed, not yet paid', $3)
       returning id`,
      [organizationId, rentalId, ownerId],
    )
    openReleaseId = open!.id

    // The owner's finding, as history: a refund nobody authorized.
    const [stray] = await rows<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, $2, $3, 'outbound', 'deposit', 'cash', 5000, 'USD',
               now() - interval '6 days')
       returning id`,
      [organizationId, rentalId, customerId],
    )
    strayRefundId = stray!.id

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

  it('then applies the seventeen of Release C and D, corrections included, on top of them', () => {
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
     * what its name says.
     *
     * TEN BECAME SIXTEEN with Release D, and the count moving is the
     * assertion doing its job rather than failing: configurable deposit
     * policies (20270216100000), internal transfers are not external cash
     * (20270217100000), identification numbers are revealed not served
     * (20270218100000), the guards restored after a function replacement
     * (20270219100000), the category deposit policy made writable
     * (20270220100000), and the billing gate that came with those rights
     * (20270221100000).
     *
     * SIXTEEN BECAME SEVENTEEN with the RD-UAT-005 remediation
     * (20270222100000), which gives the fleet read model the deposit
     * override column it has been missing since 20270216100000 and teaches
     * the deposit resolver to answer what a vehicle would require WITHOUT
     * its own override. That migration is why this number moved, and a
     * number that moves when a migration is added is the assertion working.
     *
     * SEVENTEEN BECAME EIGHTEEN with the consolidated UAT remediation
     * (20270223100000), which gives `customer_rental_summary` the count of a
     * customer's rentals that are contracts rather than quotations, and stops
     * `report_fleet_by_category` counting a two-currency vehicle's hires and
     * days twice. Again: the number moved because a migration was added.
     */
    expect(releaseCFiles).toHaveLength(18)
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
     * 70, not the 66 Release B left behind. Release C adds three tenant-owned
     * tables and each one has to be purged with the agency that owns it:
     * `rental_damage_assessments` (20270206100000), `retired_setting_audit`
     * (20270207100000) and `vehicle_categories` (20270208100000). Release D
     * adds the fourth, `customer_document_reveals` (20270218100000) -- the
     * record of who looked at an identification number, which belongs to the
     * agency and goes when the agency does. The count is stated rather than
     * derived so that a table arriving without a purge entry, or an entry
     * arriving twice, is a failure here.
     */
    expect(row!.total).toBe(70)
    expect(row!.distinct_names).toBe(70)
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

/**
 * RC-UAT-008 meeting a populated database on real PostgreSQL.
 *
 * The migration adds a column to an existing table and backfills it, closes a
 * route that was open, and reorders the agency purge. Every one of those is a
 * claim about rows that are already there, and PGlite replays migrations onto
 * an empty schema. This is the only place the claim is tested.
 */
describe('historical deposit authorizations and refunds across the upgrade', () => {
  const asOwner = async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
    await client.query(`set request.jwt.claim.sub = '${ownerId}'`)
    await client.query(`set request.jwt.claims = '{"aal":"aal2"}'`)
    await client.query('set role authenticated')
    try {
      return (await client.query(sql, params)).rows as T[]
    } finally {
      await client.query('reset role')
      await client.query('reset request.jwt.claim.sub')
      await client.query('reset request.jwt.claims')
    }
  }

  const position = async () => {
    const [row] = await rows<{
      collected_minor: string
      applied_minor: string
      refunded_minor: string
      held_minor: string
      release_pending_minor: string
      available_minor: string
    }>(`select * from app.rental_deposit_position($1)`, [rentalId])
    return {
      collected: Number(row!.collected_minor),
      applied: Number(row!.applied_minor),
      refunded: Number(row!.refunded_minor),
      held: Number(row!.held_minor),
      pending: Number(row!.release_pending_minor),
      available: Number(row!.available_minor),
    }
  }

  it('backfills an authorization settled under the old function as fully drawn', async () => {
    const [row] = await rows<{
      amount_minor: string
      settled_minor: string
      settled_at: Date | null
      settled_payment_id: string | null
      authorized_by: string | null
      reason: string | null
    }>(
      `select amount_minor::text, settled_minor::text, settled_at, settled_payment_id,
              authorized_by, reason
         from public.rental_deposit_releases where id = $1`,
      [settledReleaseId],
    )
    expect(Number(row!.settled_minor)).toBe(20000)
    expect(Number(row!.amount_minor)).toBe(20000)
    // Attribution, timestamp and reason are untouched by the backfill.
    expect(row!.settled_at).not.toBeNull()
    expect(row!.settled_payment_id).not.toBeNull()
    expect(row!.authorized_by).toBe(ownerId)
    expect(row!.reason).toBe('Returned at close')
  })

  it('leaves an authorization that was never paid at zero, and still outstanding', async () => {
    const [row] = await rows<{ settled_minor: string; settled_at: Date | null }>(
      `select settled_minor::text, settled_at from public.rental_deposit_releases where id = $1`,
      [openReleaseId],
    )
    expect(Number(row!.settled_minor)).toBe(0)
    expect(row!.settled_at).toBeNull()
    expect((await position()).pending).toBe(10000)
  })

  it('keeps the unauthorized historical refund exactly as it was', async () => {
    const [row] = await rows<{
      amount_minor: string
      deposit_release_id: string | null
      voided_at: Date | null
    }>(
      `select amount_minor::text, deposit_release_id, voided_at
         from public.payments where id = $1`,
      [strayRefundId],
    )
    expect(Number(row!.amount_minor)).toBe(5000)
    // No authorization was manufactured behind it, and it was not reversed.
    expect(row!.deposit_release_id).toBeNull()
    expect(row!.voided_at).toBeNull()
  })

  it('reconciles the whole deposit after the upgrade', async () => {
    const p = await position()
    expect(p).toEqual({
      collected: 50000,
      applied: 0,
      refunded: 25000,
      held: 25000,
      pending: 10000,
      available: 15000,
    })
    expect(p.collected - p.refunded - p.applied).toBe(p.held)
  })

  it('refuses a new unauthorized refund on that same populated agency', async () => {
    await expect(
      asOwner(
        `select public.rental_record_payment(
           $1::uuid, 5000, 'outbound'::public.payment_direction,
           'deposit'::public.payment_purpose, 'cash'::public.payment_method,
           now(), null, null, null)`,
        [rentalId],
      ),
    ).rejects.toThrow(/authorized/i)

    expect((await position()).refunded).toBe(25000)
  })

  it('lets the standing authorization be drawn in part, and keeps the rest', async () => {
    await asOwner(
      `select public.rental_settle_deposit_release(
         $1::uuid, 'cash'::public.payment_method, now(), null, null, 4000)`,
      [openReleaseId],
    )

    const [row] = await rows<{ settled_minor: string; settled_at: Date | null }>(
      `select settled_minor::text, settled_at from public.rental_deposit_releases where id = $1`,
      [openReleaseId],
    )
    expect(Number(row!.settled_minor)).toBe(4000)
    expect(row!.settled_at, 'a part-paid approval stays open').toBeNull()

    const p = await position()
    expect(p.refunded).toBe(29000)
    expect(p.held).toBe(21000)
    expect(p.pending).toBe(6000)
  })

  it('refuses to draw more than that authorization has left', async () => {
    await expect(
      asOwner(
        `select public.rental_settle_deposit_release(
           $1::uuid, 'cash'::public.payment_method, now(), null, null, 6001)`,
        [openReleaseId],
      ),
    ).rejects.toThrow(/still outstanding/i)

    expect((await position()).refunded).toBe(29000)
  })
})
