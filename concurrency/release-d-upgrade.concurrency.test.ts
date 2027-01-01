import { readFileSync } from 'node:fs'

import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  POSTGRES_LOCALE,
  migrationFiles,
  psql,
  replayMigrations,
  startDisposablePostgres,
  type DisposablePostgres,
} from '../scripts/qa/pg-harness.mjs'

/**
 * The Release C → Release D upgrade, on real PostgreSQL, against an agency
 * that already has money and identification in it.
 *
 * WHY THIS EXISTS. `supabase/tests/deposit-policies-upgrade.test.ts` does the
 * same shape of thing in PGlite and passes. PGlite sorts like C; a Supabase
 * database sorts like `en_US.UTF-8`. That exact difference once stopped a
 * migration at file 248 of 253, halfway through a staging apply, after the
 * PGlite suite had been green throughout. So the three Release D migrations
 * are applied here too, against the engine that will actually receive them,
 * on data that exists before they run.
 *
 * WHAT IT HOLDS.
 *
 *   * All three apply cleanly, one at a time, so a failure names the file.
 *   * NOT ONE AMOUNT MOVES. Every rental total, deposit figure, payment
 *     amount and customer balance is identical afterwards.
 *   * The deposit-policy backfill marks existing contracts `legacy` and
 *     leaves drafts alone, and the two new override columns arrive NULL.
 *   * The internal-transfer backfill finds the pair that was written before
 *     the marker existed, and marks nothing else.
 *   * The identification number stops being readable by `authenticated`
 *     while every other column stays readable.
 *   * The purge inventory and the schema still agree.
 */

/** The last migration of the accepted, deployed Release C ledger. */
const RELEASE_C_FINAL = '20270215100000'

let db: DisposablePostgres
let client: pg.Client
let releaseDFiles: string[]
let organizationId: string
let ownerId: string
let customerId: string
let draftRentalId: string
let cancelledRentalId: string

const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
  (await client.query(sql, params)).rows as T[]

interface Snapshot {
  rentals: string
  deposits: string
  held: string
  payments: string
  paid: string
  documents: string
}

const snapshot = async (): Promise<Snapshot> => {
  const [row] = await rows<Snapshot>(
    `select
       (select coalesce(sum(total_minor), 0) from public.rentals where organization_id = $1)::text as rentals,
       (select coalesce(sum(deposit_minor), 0) from public.rentals where organization_id = $1)::text as deposits,
       (select coalesce(sum(deposit_held_minor), 0) from public.rentals where organization_id = $1)::text as held,
       (select count(*) from public.payments where organization_id = $1)::text as payments,
       (select coalesce(sum(amount_minor), 0) from public.payments where organization_id = $1)::text as paid,
       (select count(*) from public.customer_documents where organization_id = $1)::text as documents`,
    [organizationId],
  )
  return row!
}

let before: Snapshot
/** Files actually applied, counted as they are applied. See the ledger test. */
let appliedInTotal = 0

beforeAll(async () => {
  const all = migrationFiles()
  const boundary = all.findIndex((file) => file.includes(RELEASE_C_FINAL))
  if (boundary === -1) throw new Error(`No migration matches ${RELEASE_C_FINAL}`)

  const releaseC = all.slice(0, boundary + 1)
  releaseDFiles = all.slice(boundary + 1)
  if (releaseDFiles.length === 0) {
    throw new Error('There are no Release D migrations to apply.')
  }

  db = await startDisposablePostgres({ label: 'reld-upgrade' })

  try {
    // Stage one: the ledger as Release C left it, which is what staging runs.
    const applied = await replayMigrations(db.containerName, { files: releaseC })
    if (applied !== releaseC.length) {
      throw new Error(`Expected ${releaseC.length} migrations, applied ${applied}`)
    }

    client = new pg.Client({ connectionString: db.connectionString })
    await client.connect()

    const [owner] = await rows<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('owner@reld-upgrade.invalid', '{"full_name":"Upgrade Owner"}'::jsonb) returning id`,
    )
    ownerId = owner!.id

    /*
     * BOTH claims, not just the subject.
     *
     * app.is_org_member() is `app.has_second_factor() and exists (...)`,
     * and has_second_factor reads the `aal` claim out of
     * request.jwt.claims. A session that sets only the subject is a
     * session that has not passed its second factor, so every
     * membership-gated read refuses -- correctly, and in a way that
     * reads as "Customer not found." rather than as a missing claim.
     *
     * The PGlite harness and concurrency/support/world.ts have both set
     * both claims since MFA became mandatory. This file predates its own
     * first execution and set one.
     */
    await client.query(`set request.jwt.claim.sub = '${ownerId}'`)
    await client.query(`set request.jwt.claims = '{"aal":"aal2"}'`)
    const [org] = await rows<{ id: string }>(
      `select id from public.create_organization('Release D Upgrade', 'US', 'USD', 'UTC', 'en')`,
    )
    organizationId = org!.id

    const [vehicle] = await rows<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Upgrade', 'Contender', 'RELD-1', 'USD', 5000) returning id`,
      [organizationId],
    )
    const [customer] = await rows<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Upgrade', 'Customer') returning id`,
      [organizationId],
    )
    customerId = customer!.id

    // Identification, so the reveal migration has something to mask.
    await client.query(
      `insert into public.customer_documents
         (organization_id, customer_id, document_type, document_number, issuing_country)
       values ($1, $2, 'passport', 'UP-5566-Z', 'US'),
              ($1, $2, 'driver_license', 'DL-7788-Y', 'US')`,
      [organizationId, customerId],
    )

    const makeRental = async (status: string, deposit: number, offset: number) => {
      const [rental] = await rows<{ id: string }>(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
            deposit_minor, daily_rate_minor, billable_days, tax_rate_bps)
         values ($1,$2,$3,
                 ('2044-01-01T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
                 ('2044-01-04T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
                 'USD', $5, $6, 5000, 3, 0)
         returning id`,
        [organizationId, vehicle!.id, customerId, offset, status, deposit],
      )
      await client.query(
        `insert into public.rental_line_items
           (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
            amount_minor, currency)
         values ($1, $2, 'base_rental', '3 day hire', 1, 15000, 15000, 'USD')`,
        [organizationId, rental!.id],
      )
      return rental!.id
    }

    draftRentalId = await makeRental('draft', 11_100, 1)
    await makeRental('reserved', 22_200, 2)
    await makeRental('completed', 33_300, 3)
    cancelledRentalId = await makeRental('reserved', 44_400, 4)

    // Real external money, which must keep counting as external money.
    await client.query(
      `select public.rental_record_payment($1, 15000, 'inbound', 'rental_charge')`,
      [cancelledRentalId],
    )
    await client.query(`select public.rental_cancel($1, 'called off', 0)`, [cancelledRentalId])

    /*
     * And one internal transfer, written by the Release C schema, which has
     * no marker to write. This is the row the backfill has to find.
     */
    await client.query(`select public.rental_move_to_account($1, 15000)`, [cancelledRentalId])

    before = await snapshot()

    // Stage two: Release D, one file at a time, so a failure names the file.
    appliedInTotal = releaseC.length
    for (const [index, file] of releaseDFiles.entries()) {
      try {
        await psql(db.containerName, readFileSync(file, 'utf8'))
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        throw new Error(
          `Release D migration ${index + 1} of ${releaseDFiles.length} ` +
            `(${file.split(/[\\/]/).pop()}) failed on real PostgreSQL: ${detail}`,
          { cause: error },
        )
      }
      appliedInTotal += 1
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

describe('the engine this was proved on', () => {
  it('is PostgreSQL 17 with a staging-equivalent collation', async () => {
    const [row] = await rows<{ version: string; collation: string; ctype: string }>(
      `select current_setting('server_version') as version,
              datcollate as collation, datctype as ctype
         from pg_database where datname = current_database()`,
    )

    expect(Number.parseInt(row!.version.split('.')[0] ?? '0', 10)).toBe(17)
    expect(row!.collation.toLowerCase().replace('-', '')).toBe(
      POSTGRES_LOCALE.toLowerCase().replace('-', ''),
    )
    // `order by` reads this, and PGlite reads C. That is the whole point.
    expect(row!.collation).not.toBe('C')
  })
})

describe('the upgrade moves no money', () => {
  it('leaves every total, deposit, payment and document exactly as it was', async () => {
    expect(await snapshot()).toEqual(before)
  })

  it('leaves the customer’s account balance where it was', async () => {
    const [row] = await rows<{ on_account_minor: string }>(
      `select on_account_minor::text from public.customer_account_balance($1) where currency = 'USD'`,
      [customerId],
    )
    expect(Number(row!.on_account_minor)).toBe(15_000)
  })
})

describe('the deposit-policy migration, against contracts that already existed', () => {
  it('marks every pre-existing non-draft contract legacy', async () => {
    const rowsOut = await rows<{ status: string; source: string | null }>(
      `select status, deposit_policy_source as source from public.rentals
        where organization_id = $1 order by status`,
      [organizationId],
    )

    for (const row of rowsOut) {
      expect(row.source).toBe(row.status === 'draft' ? null : 'legacy')
    }
    expect(rowsOut.filter((row) => row.status !== 'draft').length).toBeGreaterThan(0)
  })

  it('leaves the draft unmarked, because it has agreed nothing', async () => {
    const [row] = await rows<{ source: string | null }>(
      `select deposit_policy_source as source from public.rentals where id = $1`,
      [draftRentalId],
    )
    expect(row!.source).toBeNull()
  })

  it('gives both new override columns NULL, meaning inherit, not zero', async () => {
    const [row] = await rows<{ categories: string; vehicles: string }>(
      `select
         (select count(*) filter (where deposit_minor is not null)
            from public.vehicle_categories)::text as categories,
         (select count(*) filter (where deposit_minor is not null)
            from public.vehicles)::text as vehicles`,
    )
    expect(Number(row!.categories)).toBe(0)
    expect(Number(row!.vehicles)).toBe(0)
  })
})

describe('the internal-transfer migration, against a transfer written before it existed', () => {
  it('finds the pair and marks both halves with one id', async () => {
    const rowsOut = await rows<{ direction: string; transfer: string | null }>(
      `select direction, account_transfer_id as transfer from public.payments
        where organization_id = $1 and account_transfer_id is not null
        order by direction`,
      [organizationId],
    )

    expect(rowsOut).toHaveLength(2)
    expect(rowsOut[0]!.direction).toBe('inbound')
    expect(rowsOut[1]!.direction).toBe('outbound')
    expect(rowsOut[0]!.transfer).toBe(rowsOut[1]!.transfer)
  })

  it('marks nothing else — the real receipt stays a receipt', async () => {
    const [row] = await rows<{ n: string }>(
      `select count(*)::text n from public.payments
        where organization_id = $1 and account_transfer_id is null`,
      [organizationId],
    )
    // The genuine inbound payment on the cancelled booking is untouched.
    expect(Number(row!.n)).toBeGreaterThan(0)
  })

  it('leaves every marker naming a balanced pair', async () => {
    const unbalanced = await rows<{ account_transfer_id: string }>(
      `select account_transfer_id from public.payments
        where account_transfer_id is not null
        group by account_transfer_id
       having count(*) <> 2
           or count(distinct currency) <> 1
           or count(distinct customer_id) <> 1
           or coalesce(sum(amount_minor) filter (where direction = 'inbound'), 0)
              <> coalesce(sum(amount_minor) filter (where direction = 'outbound'), 0)`,
    )
    expect(unbalanced).toEqual([])
  })

  it('takes the transfer out of the report’s gross lines', async () => {
    await client.query(`set role authenticated`)
    try {
      const [row] = await rows<{
        charges_in: string
        refunds_out: string
        count: string
      }>(
        `select rental_charges_in_minor::text as charges_in,
                rental_refunds_out_minor::text as refunds_out,
                rental_payment_count::text as count
           from public.report_business_summary($1, '2026-01-01'::date, '2048-01-01'::date)
          where currency = 'USD'`,
        [organizationId],
      )

      // One genuine receipt of 15,000, and nothing else: the transfer's two
      // halves are counted nowhere.
      expect(Number(row!.charges_in)).toBe(15_000)
      expect(Number(row!.refunds_out)).toBe(0)
      expect(Number(row!.count)).toBe(1)
    } finally {
      await client.query(`reset role`)
    }
  })
})

describe('the identification migration, against documents that already existed', () => {
  it('stops serving the number to a signed-in user', async () => {
    const granted = await rows<{ column_name: string }>(
      `select column_name from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'customer_documents'
          and grantee = 'authenticated' and privilege_type = 'SELECT'
          and column_name = 'document_number'`,
    )
    expect(granted).toEqual([])
  })

  it('masks what was already stored, without touching it', async () => {
    const rowsOut = await rows<{ masked: string; number: string }>(
      `select document_number_masked as masked, document_number as number
         from public.customer_documents where organization_id = $1
        order by document_type`,
      [organizationId],
    )

    expect(rowsOut.map((row) => row.number)).toEqual(['UP-5566-Z', 'DL-7788-Y'])
    expect(rowsOut.map((row) => row.masked)).toEqual(['•••• 66-Z', '•••• 88-Y'])
  })

  it('leaves the rest of the record readable to a signed-in user', async () => {
    const granted = await rows<{ column_name: string }>(
      `select column_name from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'customer_documents'
          and grantee = 'authenticated' and privilege_type = 'SELECT'
          and column_name in ('expires_on', 'license_classes', 'file_path',
                              'document_number_masked')`,
    )
    expect(granted.map((row) => row.column_name).sort()).toEqual([
      'document_number_masked',
      'expires_on',
      'file_path',
      'license_classes',
    ])
  })
})

describe('what must still be true of the whole schema', () => {
  /*
   * Counted as they were applied, not read back from
   * supabase_migrations.schema_migrations.
   *
   * That table is the Supabase CLI's own ledger, written by `supabase db
   * push`. This harness applies the files straight into a disposable
   * container with psql, so the table does not exist here and the
   * assertion was failing on its absence rather than on a count -- which
   * nobody had seen, because this file had never run.
   *
   * What matters is the same either way: every file in the directory was
   * applied to this database, in two stages, and the two stages add up.
   */
  it('reaches the full Release D ledger', () => {
    expect(appliedInTotal).toBe(migrationFiles().length)
  })

  it('keeps the purge inventory and the schema in agreement', async () => {
    const [row] = await rows<{ agree: boolean }>(
      `select app.organization_purge_lists_agree() as agree`,
    )
    expect(row!.agree).toBe(true)
  })
})
