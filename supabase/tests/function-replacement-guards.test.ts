// @vitest-environment node
/**
 * Guards that exist in the database and in no file, and what happens to them.
 *
 * THE HAZARD. Sixty-four migrations in this history reach for
 * `pg_get_functiondef`. Twenty-three of them use it to PATCH: read the
 * then-current body, splice a rule in with `replace()`, execute the result.
 * That works, and it leaves the rule nowhere a person can read it. The next
 * author who recreates the function from a literal body carries forward what
 * they can see, and a spliced guard is exactly what they cannot.
 *
 * It has happened twice, and both are remediated by 20270219100000:
 *
 *   public.rental_record_payment   lost the customer-credit refund ceiling to
 *                                  20270217100000. Caught by the certification
 *                                  campaign of 2026-12-31.
 *   public.rental_extend           lost the "quote it first" requirement to
 *                                  20270209100000. Caught by the audit that
 *                                  the first one prompted -- and that one is in
 *                                  the deployed Release C baseline.
 *
 * WHAT THIS FILE IS FOR. The migration asserts these rules once, as it
 * applies. This file asserts them on every replay, which is the difference
 * between a rule that was true on the day and a rule that is true. It also
 * holds the general sweep, which does not need to know what the next guard
 * will be.
 *
 * THE OTHER FORTY-ONE migrations use `pg_get_functiondef` read-only, to assert
 * an invariant at apply time. Those assertions are equally one-shot: they ran
 * when the migration ran and nothing re-runs them, so a later replacement can
 * quietly break one. The last section re-states the ones that protect a
 * boundary, so that they are checked every time as well.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string

const RECORD_PAYMENT_SIG =
  'public.rental_record_payment(uuid,bigint,public.payment_direction,public.payment_purpose,public.payment_method,timestamptz,text,text,uuid,uuid)'
const EXTEND_SIG = 'public.rental_extend(uuid,timestamptz,bigint,text,integer)'

async function definitionOf(signature: string): Promise<string> {
  const [row] = await db.sql<{ def: string }>(
    `select pg_get_functiondef($1::regprocedure) as def`,
    [signature],
  )
  return row!.def
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'guards-owner@example.test',
    fullName: 'Ola Guard',
    organizationName: 'Guards Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model)
     values ($1,'Mazda','3','GUARD-0001','USD',0,5000,'daily') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Dana','Okafor') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------
describe('the payment writer carries every rule it has ever been given', () => {
  /*
   * Named one at a time rather than as a count, so that a failure says which
   * rule went rather than that the number changed.
   */
  it.each([
    ['the customer-credit ceiling', 'is available as customer credit'],
    ['its one exemption', 'dr_d_r3_internal_allocation_reversal'],
    ['the received-payments ceiling', 'has been received on this contract'],
    ['the deposit ceiling', 'is held as a deposit on this contract'],
    ['the cancelled-reservation deposit rule', 'cannot take a deposit'],
    ['the cancelled-reservation charge rule', 'is owed on this cancelled reservation'],
    ['the positive-amount rule', 'A payment must be for a positive amount'],
    ['idempotency', 'idempotency_key'],
    ['the internal-transfer marker', 'account_transfer_id'],
  ])('keeps %s', async (_label, rule) => {
    expect(await definitionOf(RECORD_PAYMENT_SIG)).toContain(rule)
  })

  /*
   * Order is not cosmetic here. A refund above the amount received is refused
   * for that reason; if the credit ceiling came first, the desk would be told
   * about credit when the real problem is that the money never arrived.
   */
  it('consults the received-payments ceiling before the credit ceiling', async () => {
    const body = await definitionOf(RECORD_PAYMENT_SIG)

    expect(body.indexOf('has been received on this contract')).toBeLessThan(
      body.indexOf('is available as customer credit'),
    )
  })

  it('stays SECURITY INVOKER, so row-level security keeps applying', async () => {
    const [row] = await db.sql<{ prosecdef: boolean }>(
      `select prosecdef from pg_proc where oid = $1::regprocedure`,
      [RECORD_PAYMENT_SIG],
    )
    expect(row!.prosecdef).toBe(false)
  })

  it('is closed to anon and open to the desk', async () => {
    const [row] = await db.sql<{ anon: boolean; authenticated: boolean; service: boolean }>(
      `select has_function_privilege('anon', $1, 'EXECUTE') as anon,
              has_function_privilege('authenticated', $1, 'EXECUTE') as authenticated,
              has_function_privilege('service_role', $1, 'EXECUTE') as service`,
      [RECORD_PAYMENT_SIG],
    )
    expect(row!.anon).toBe(false)
    expect(row!.authenticated).toBe(true)
    expect(row!.service).toBe(true)
  })
})

// -----------------------------------------------------------------------------
describe('an extension has to be quoted first', () => {
  async function reservedRental(dayOffset: number): Promise<string> {
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3, now() + ($4 || ' days')::interval,
               now() + (($4::int + 3) || ' days')::interval,
               'USD','reserved',5000,3,0,0,'daily')
       returning id`,
      [organizationId, vehicleId, customerId, String(dayOffset)],
    )
    return rental!.id
  }

  async function endsAt(rentalId: string): Promise<string> {
    const [row] = await db.sql<{ ends_at: string }>(
      `select ends_at::text as ends_at from public.rentals where id = $1`,
      [rentalId],
    )
    return row!.ends_at
  }

  it('carries the requirement in the body that actually runs', async () => {
    const body = await definitionOf(EXTEND_SIG)

    expect(body).toContain('Confirm a current server extension preview')
    expect(body).toContain('r4_extension_quote_verified')
  })

  /*
   * The defect this replaces was reachable exactly here: an authenticated
   * caller over PostgREST, naming their own p_charge_minor, with no preview
   * behind it. p_charge_minor is what the customer is billed.
   */
  it('refuses a direct call from an authenticated session', async () => {
    const rentalId = await reservedRental(400)
    const current = await endsAt(rentalId)

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_extend($1, ($2::timestamptz + interval '2 days'), 99999, 'Two more days')`,
            [rentalId, current],
          ),
        ),
      /Confirm a current server extension preview/i,
    )

    const [row] = await db.sql<{ extension_count: number; ends_at: string }>(
      `select extension_count, ends_at::text as ends_at from public.rentals where id = $1`,
      [rentalId],
    )
    expect(Number(row!.extension_count)).toBe(0)
    expect(row!.ends_at).toBe(current)
  })

  it('allows the same extension once it has been previewed and confirmed', async () => {
    const rentalId = await reservedRental(500)
    const current = await endsAt(rentalId)

    await db.asUser(ownerId, async (session) => {
      const [quote] = await session.sql<{ quote: { quote_id: string } }>(
        `select public.rental_extension_preview(
           $1, ($2::timestamptz + interval '2 days'), 10000, 'Two more days'
         ) as quote`,
        [rentalId, current],
      )
      await session.sql(`select public.rental_extension_confirm($1)`, [quote!.quote.quote_id])
    })

    const [row] = await db.sql<{ extension_count: number }>(
      `select extension_count from public.rentals where id = $1`,
      [rentalId],
    )
    expect(Number(row!.extension_count)).toBe(1)
  })

  /*
   * The guard binds the authenticated role only. Fixtures, triggers and
   * service-role callers were never the thing it was protecting against, and
   * making it universal would have broken every lifecycle test for no gain in
   * safety.
   */
  it('does not bind callers that are not an authenticated session', async () => {
    const rentalId = await reservedRental(600)
    const current = await endsAt(rentalId)

    await db.sql(
      `select public.rental_extend($1, ($2::timestamptz + interval '1 day'), 0, 'Ambient')`,
      [rentalId, current],
    )

    const [row] = await db.sql<{ extension_count: number }>(
      `select extension_count from public.rentals where id = $1`,
      [rentalId],
    )
    expect(Number(row!.extension_count)).toBe(1)
  })

  it('stays SECURITY DEFINER and closed to anon', async () => {
    const [row] = await db.sql<{ prosecdef: boolean; anon: boolean }>(
      `select prosecdef, has_function_privilege('anon', $1, 'EXECUTE') as anon
         from pg_proc where oid = $1::regprocedure`,
      [EXTEND_SIG],
    )
    expect(row!.prosecdef).toBe(true)
    expect(row!.anon).toBe(false)
  })
})

// -----------------------------------------------------------------------------
describe('the sweep that does not need to know what the next guard is', () => {
  /*
   * Every guard dropped this way leaves the same fingerprint: a session
   * setting some function still WRITES and no function READS any more. That is
   * literally what was left behind for three weeks --
   * payment_allocation_reverse setting a flag whose only reader had been
   * deleted with the body it lived in.
   *
   * app.r4_handover_daily_rate_minor is the single exception, and it is not a
   * casualty: 20261223100000 introduced it already write-only and no reader
   * has ever existed. It is named here rather than removed, because deleting
   * it means editing functions for tidiness.
   */
  const WRITE_ONLY_BY_DESIGN = ['app.r4_handover_daily_rate_minor']

  it('finds no session setting that is written and never read', async () => {
    const rows = await db.sql<{ name: string }>(
      `with bodies as (
         select pg_get_functiondef(p.oid) as def
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public','app') and p.prokind = 'f'
       ),
       written as (
         select distinct m[1] as name
           from bodies, regexp_matches(def, 'set_config\\(\\s*''(app\\.[a-z0-9_]+)''', 'gi') m
       ),
       reads as (
         select distinct m[1] as name
           from bodies, regexp_matches(def, 'current_setting\\(\\s*''(app\\.[a-z0-9_]+)''', 'gi') m
       )
       select w.name from written w
        where not exists (select 1 from reads r where r.name = w.name)
        order by 1`,
    )

    expect(rows.map((row) => row.name)).toEqual(WRITE_ONLY_BY_DESIGN)
  })

  it('still finds settings in both directions, so the query is not vacuously green', async () => {
    const [row] = await db.sql<{ written: number; read: number }>(
      `with bodies as (
         select pg_get_functiondef(p.oid) as def
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public','app') and p.prokind = 'f'
       )
       select
         (select count(distinct m[1]) from bodies,
            regexp_matches(def, 'set_config\\(\\s*''(app\\.[a-z0-9_]+)''', 'gi') m)::int as written,
         (select count(distinct m[1]) from bodies,
            regexp_matches(def, 'current_setting\\(\\s*''(app\\.[a-z0-9_]+)''', 'gi') m)::int as read`,
    )
    expect(Number(row!.written)).toBeGreaterThan(10)
    expect(Number(row!.read)).toBeGreaterThan(10)
  })
})

// -----------------------------------------------------------------------------
describe('invariants that were asserted once, at apply time, and never again', () => {
  /*
   * Each of these was checked by a `do $assert$` block in the migration that
   * introduced it. That block ran on the day and nothing re-runs it, so a
   * later CREATE OR REPLACE could break any of them in silence -- the same
   * failure mode as a spliced guard, arriving from the other direction.
   */

  it('keeps the membership check in the public availability read (20261113100300)', async () => {
    const body = await definitionOf(
      'public.vehicles_available_between(uuid,timestamptz,timestamptz,uuid)',
    )
    expect(body).toContain('is_org_member')
  })

  it('keeps the public booking projection free of the columns it must never carry', async () => {
    for (const signature of [
      'app.public_booking_agency(text)',
      'app.public_booking_vehicles(uuid,timestamptz,timestamptz)',
    ]) {
      const body = await definitionOf(signature)
      expect(body).not.toMatch(
        /\b(registration_plate|vin|odometer|acquisition_price_minor|insurance_expires_on|inspection_expires_on|registration_expires_on|next_service_on)\b/,
      )
    }
  })

  /*
   * The two-argument form the original assertion named is now a thin shim that
   * resolves the single-tax case and delegates. The rules live in the
   * five-argument worker, which is the one to hold to them -- asserting
   * against the shim would pass for the wrong reason, by finding nothing in a
   * body that does nothing.
   */
  const CONVERT_WORKER = 'public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text)'

  it('keeps lead conversion locking the row before it reads the status (20261113100500)', async () => {
    const body = (await definitionOf(CONVERT_WORKER)).toLowerCase()

    const lock = body.indexOf('for update')
    const statusRead = body.indexOf("status = 'converted'")

    expect(lock).toBeGreaterThan(-1)
    expect(statusRead).toBeGreaterThan(-1)
    expect(lock).toBeLessThan(statusRead)
  })

  /*
   * The refusal itself has moved into app.require_write since the original
   * assertion was written, which is a better place for it: one sentence, one
   * writer, every caller. So the invariant splits in two -- conversion still
   * ASKS, and the helper still refuses in the words src/lib/supabase/errors.ts
   * maps. Either half breaking leaves a restricted agency with a raw error.
   */
  it('keeps lead conversion asking the billing and role questions', async () => {
    const body = await definitionOf(CONVERT_WORKER)
    expect(body).toContain('billing_require_write')
    expect(body).toContain('has_min_role')
  })

  it('keeps the restricted-agency refusal in the words the client maps', async () => {
    const body = await definitionOf('app.require_write(uuid)')
    expect(body).toContain('no active subscription, so its records are read-only')
  })

  it('keeps every lead-conversion overload closed to anon', async () => {
    const rows = await db.sql<{ sig: string; anon: boolean }>(
      `select p.oid::regprocedure::text as sig,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'convert_booking_lead'
        order by 1`,
    )
    expect(rows.length).toBe(3)
    expect(rows.every((row) => row.anon === false)).toBe(true)
  })

  it('keeps closure request from touching an unsent restore notice (20261110100900)', async () => {
    const body = await definitionOf('public.organization_request_closure(uuid)')
    expect(body).not.toContain('closure_restore')
    expect(body).not.toContain('closure_restored_at')
  })
})
