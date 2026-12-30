/**
 * RC-UAT-008 under genuine concurrency, against a real PostgreSQL.
 *
 * The owner's rule is that deposit money leaves only against an authorization,
 * and that an authorization cannot be consumed twice. The second half of that
 * is a claim about locking, and `supabase/tests/` cannot test it: PGlite is a
 * single connection, so it can only read the `select … for update` in the
 * function body and take its word for it.
 *
 * These watch two sessions contend for one approval. Every wait is on an
 * observed condition in `pg_stat_activity`, never a sleep.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let fixture: Fixture
let setup: Session

/** A rental of its own, so one test's deposit cannot pay for another's. */
async function freshRental(label: string, depositMinor: number): Promise<string> {
  await setup.reset()
  const [rental] = await setup.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'USD', 'reserved', $6, 0, 5000)
     returning id`,
    [
      fixture.organizationId,
      fixture.vehicleId,
      fixture.customerId,
      `2029-07-${label}T09:00:00Z`,
      `2029-07-${label}T18:00:00Z`,
      depositMinor,
    ],
  )
  await setup.asUser(fixture.ownerId)
  await setup.query(
    `select public.rental_record_payment(
       $1::uuid, $2, 'inbound'::public.payment_direction,
       'deposit'::public.payment_purpose, 'cash'::public.payment_method, now(), null, null, null)`,
    [rental!.id, depositMinor],
  )
  return rental!.id
}

async function authorize(rentalId: string, amount: number): Promise<string> {
  await setup.asUser(fixture.ownerId)
  const [row] = await setup.query<{ id: string }>(
    `select id from public.rental_authorize_deposit_release($1::uuid, $2, 'Agreed at return')`,
    [rentalId, amount],
  )
  return row!.id
}

async function figures(rentalId: string) {
  await setup.reset()
  const [row] = await setup.query<{
    held_minor: string
    refunded_minor: string
    release_pending_minor: string
    collected_minor: string
  }>(
    `select held_minor::text, refunded_minor::text, release_pending_minor::text,
            collected_minor::text
       from app.rental_deposit_position($1::uuid)`,
    [rentalId],
  )
  return {
    held: Number(row!.held_minor),
    refunded: Number(row!.refunded_minor),
    pending: Number(row!.release_pending_minor),
    collected: Number(row!.collected_minor),
  }
}

const settle = (session: Session, releaseId: string, amount: number | null) =>
  session.query(
    `select public.rental_settle_deposit_release(
       $1::uuid, 'cash'::public.payment_method, now(), null, null, $2::bigint)`,
    [releaseId, amount],
  )

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'deposit-refund-auth')
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('the harness itself', () => {
  it('replayed the whole migration chain into a real PostgreSQL', async () => {
    await setup.reset()
    const [row] = await setup.query<{ v: string }>('select version() as v')
    expect(row!.v).toMatch(/PostgreSQL 17/)
    expect(world.migrationsApplied).toBeGreaterThan(250)
  })

  it('produced exactly one settlement function, taking an amount', async () => {
    const [row] = await setup.query<{ n: number; args: string }>(
      `select count(*)::int as n,
              string_agg(pg_get_function_identity_arguments(p.oid), ' | ') as args
         from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'public' and p.proname = 'rental_settle_deposit_release'`,
    )
    expect(row!.n).toBe(1)
    expect(row!.args).toContain('bigint')
  })

  it('attached the refund authorization guard to the payments table', async () => {
    const [row] = await setup.query<{ exists: boolean }>(
      `select exists (
         select 1 from pg_trigger
          where tgname = 'payments_guard_deposit_refund_reserved'
            and tgrelid = 'public.payments'::regclass
            and not tgisinternal
       ) as exists`,
    )
    expect(row!.exists).toBe(true)
  })
})

describe('two sessions paying the same authorization at once', () => {
  it('draws it once, and the loser is refused rather than queued behind it', async () => {
    const rental = await freshRental('01', 50_000)
    const release = await authorize(rental, 50_000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    // Genuinely simultaneous: neither awaited before the other is issued.
    const results = await Promise.allSettled([
      settle(a, release, 50_000),
      settle(b, release, 50_000),
    ])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled, 'exactly one settlement succeeded').toHaveLength(1)
    expect(rejected, 'the other was refused, not silently repeated').toHaveLength(1)
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toMatch(/already been paid/i)

    const money = await figures(rental)
    expect(money.refunded, 'the customer was paid once').toBe(50_000)
    expect(money.held).toBe(0)
    expect(money.pending).toBe(0)

    await a.end()
    await b.end()
  })

  it('wrote exactly one refund payment against that authorization', async () => {
    await setup.reset()
    const [row] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.payments
        where deposit_release_id is not null and voided_at is null
          and direction = 'outbound' and purpose = 'deposit'`,
    )
    expect(row!.n).toBe(1)
  })
})

describe('two partial refunds racing for one authorization', () => {
  it('cannot together draw more than was approved', async () => {
    /*
     * $500 held, $500 approved, and two sessions each returning $300. Without
     * the re-read under the lock both would see nothing drawn, both would
     * commit, and $600 would leave a $500 approval.
     */
    const rental = await freshRental('02', 50_000)
    const release = await authorize(rental, 50_000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const results = await Promise.allSettled([
      settle(a, release, 30_000),
      settle(b, release, 30_000),
    ])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(String(rejected.reason)).toMatch(/still outstanding/i)

    const money = await figures(rental)
    expect(money.refunded).toBe(30_000)
    expect(money.held).toBe(20_000)
    expect(money.pending, 'the rest of the approval still stands').toBe(20_000)

    await a.end()
    await b.end()
  })

  it('serializes two that both fit, with no lost draw', async () => {
    const rental = await freshRental('03', 50_000)
    const release = await authorize(rental, 50_000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await Promise.all([settle(a, release, 20_000), settle(b, release, 20_000)])

    const money = await figures(rental)
    expect(money.refunded, 'both draws landed and neither was lost').toBe(40_000)
    expect(money.held).toBe(10_000)
    expect(money.pending).toBe(10_000)

    await setup.reset()
    const [row] = await setup.query<{ settled_minor: string }>(
      `select settled_minor::text from public.rental_deposit_releases where id = $1`,
      [release],
    )
    expect(Number(row!.settled_minor)).toBe(40_000)

    await a.end()
    await b.end()
  })
})

describe('a retried refund is the same refund', () => {
  it('draws the authorization once for one idempotency key', async () => {
    const rental = await freshRental('04', 50_000)
    const release = await authorize(rental, 50_000)
    const key = '33333333-3333-4333-8333-333333333333'

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const call = (session: Session) =>
      session.query(
        `select public.rental_settle_deposit_release(
           $1::uuid, 'cash'::public.payment_method, now(), null, $2::uuid, 20000)`,
        [release, key],
      )

    await Promise.allSettled([call(a), call(b)])

    const money = await figures(rental)
    expect(money.refunded, 'one key, one refund').toBe(20_000)
    expect(money.held).toBe(30_000)
    expect(money.pending).toBe(30_000)

    await setup.reset()
    const [row] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.payments where idempotency_key = $1::uuid`,
      [key],
    )
    expect(row!.n).toBe(1)

    await a.end()
    await b.end()
  })
})

describe('an unauthorized refund is refused while an authorization is being paid', () => {
  it('blocks on the rental lock and is then refused on what it finds', async () => {
    const rental = await freshRental('05', 50_000)
    const release = await authorize(rental, 50_000)

    const payer = await world.open()
    const other = await world.open()
    const watcher = await world.open()
    await payer.asUser(fixture.ownerId)
    await other.asUser(fixture.ownerId)

    /*
     * The payer returns PART of the approval, deliberately. A full settlement
     * would empty the held balance, and the racing call would then be refused
     * by rental_record_payment's own held-balance ceiling before the
     * authorization guard ever ran -- a pass for the wrong reason.
     */
    await payer.query('begin')
    await settle(payer, release, 20_000)

    // The unauthorized route takes the same rental lock, so it waits.
    const racing = other.query(
      `select public.rental_record_payment(
         $1::uuid, 10000, 'outbound'::public.payment_direction,
         'deposit'::public.payment_purpose, 'cash'::public.payment_method,
         now(), null, null, null)`,
      [rental],
    )

    const blocked = await world.waitUntilBlocked(watcher, other.pid)
    expect(blocked.wait_event_type).toBe('Lock')

    await payer.query('commit')

    await expect(racing).rejects.toThrow(/authorized/i)

    const money = await figures(rental)
    expect(money.refunded, 'the authorized payment, and nothing else').toBe(20_000)
    expect(money.held).toBe(30_000)
    expect(money.pending, 'the rest of the approval is untouched').toBe(30_000)

    await payer.end()
    await other.end()
    await watcher.end()
  })
})

describe('the money reconciles across every rental this file touched', () => {
  it('holds exactly what it collected less what it refunded and applied', async () => {
    await setup.reset()
    const rows = await setup.query<{ bad: number }>(
      `select count(*)::int as bad
         from public.rentals r
         cross join lateral app.rental_deposit_position(r.id) p
        where r.organization_id = $1
          and p.held_minor <> p.collected_minor - p.refunded_minor - p.applied_minor`,
      [fixture.organizationId],
    )
    expect(rows[0]!.bad).toBe(0)
  })

  it('leaves no authorization drawn beyond what it approved', async () => {
    await setup.reset()
    const [row] = await setup.query<{ bad: number }>(
      `select count(*)::int as bad from public.rental_deposit_releases
        where settled_minor < 0 or settled_minor > amount_minor`,
    )
    expect(row!.bad).toBe(0)
  })

  it('leaves no refund payment without an authorization behind it, since the rule began', async () => {
    await setup.reset()
    const [row] = await setup.query<{ bad: number }>(
      `select count(*)::int as bad from public.payments
        where direction = 'outbound' and purpose = 'deposit'
          and deposit_transfer_id is null
          and deposit_release_id is null
          and voided_at is null`,
    )
    expect(row!.bad).toBe(0)
  })
})
