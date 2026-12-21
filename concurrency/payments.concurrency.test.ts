/**
 * Money, under genuine concurrency, against a real PostgreSQL.
 *
 * Directive §23 requires "real PostgreSQL with independent sessions" and
 * refuses PGlite, mocks and source inspection as substitutes. `supabase/tests/`
 * is PGlite and single-connection: its lock tests can only assert that a
 * `select … for update` appears in a function body. They cannot watch two
 * sessions contend, so they cannot tell a lock that works from one that is
 * merely written down.
 *
 * These can. Every wait here is on an observed condition in `pg_stat_activity`,
 * never a sleep — a test that sleeps long enough to be reliable is slow, and
 * one that sleeps briefly passes for the wrong reason on a fast machine.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let fixture: Fixture
let setup: Session

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'pay')
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('the harness itself', () => {
  it('replayed the whole migration chain into a real PostgreSQL', async () => {
    const [row] = await setup.query<{ v: string }>('select version() as v')
    expect(row!.v).toMatch(/PostgreSQL 17/)
    expect(world.migrationsApplied).toBeGreaterThan(150)
  })

  it('produced the objects these tests are about', async () => {
    const [fn] = await setup.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'public' and p.proname = 'rental_record_payment'`,
    )
    expect(fn!.n).toBe(1)

    // The idempotency guarantee is an index, not a convention. If it is not
    // here, every result below would be measuring nothing.
    const [idx] = await setup.query<{ def: string }>(
      `select indexdef as def from pg_indexes
        where schemaname = 'public' and indexname = 'payments_idempotency_key_idx'`,
    )
    expect(idx?.def).toContain('organization_id')
    expect(idx?.def).toContain('idempotency_key')
    expect(idx?.def).toMatch(/WHERE .*idempotency_key IS NOT NULL/i)
  })

  it('hands out genuinely independent sessions', async () => {
    const a = await world.open()
    const b = await world.open()
    expect(a.pid).not.toBe(b.pid)
    await a.end()
    await b.end()
  })
})

describe('two sessions sending the same payment at once', () => {
  it('records it once, and tells both callers the same payment', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const key = '11111111-1111-4111-8111-111111111111'
    const call = (s: Session) =>
      s.query<{ id: string }>(
        `select id from public.rental_record_payment(
           $1::uuid, 2500, 'inbound'::public.payment_direction,
           'rental_charge'::public.payment_purpose, 'card'::public.payment_method,
           now(), null, null, $2::uuid)`,
        [fixture.rentalId, key],
      )

    // Genuinely simultaneous: neither awaited before the other is issued.
    const [first, second] = await Promise.all([call(a), call(b)])

    const [count] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.payments where idempotency_key = $1::uuid`,
      [key],
    )
    expect(count!.n, 'exactly one payment row exists').toBe(1)
    expect(first[0]?.id, 'both callers were told about the same payment').toBe(second[0]?.id)

    await a.end()
    await b.end()
  })

  it('counted the money once, not twice', async () => {
    const [rental] = await setup.query<{ paid: string }>(
      `select amount_paid_minor::text as paid from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(rental!.paid).toBe('2500')
  })
})

describe('concurrent deposit collections keep the derived held balance authoritative', () => {
  it('synchronizes both committed deposit rows without a lost update', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const collect = (session: Session, amount: number) =>
      session.query(
        `select public.rental_record_payment(
           $1::uuid, $2, 'inbound'::public.payment_direction,
           'deposit'::public.payment_purpose, 'cash'::public.payment_method,
           now(), null, null, null)`,
        [fixture.rentalId, amount],
      )

    await Promise.all([collect(a, 1000), collect(b, 2000)])

    const [position] = await setup.query<{ held: string; collected: string; payments: number }>(
      `select r.deposit_held_minor::text as held,
              coalesce(sum(p.amount_minor) filter (
                where p.purpose = 'deposit' and p.direction = 'inbound' and p.voided_at is null
              ), 0)::text as collected,
              count(p.id) filter (where p.purpose = 'deposit')::int as payments
         from public.rentals r
         left join public.payments p on p.rental_id = r.id
        where r.id = $1
        group by r.deposit_held_minor`,
      [fixture.rentalId],
    )
    expect(position!.held).toBe('3000')
    expect(position!.collected).toBe('3000')
    expect(position!.payments).toBe(2)

    await a.end()
    await b.end()
  })

  it('rejects authenticated direct balance and lifecycle writes atomically', async () => {
    const actor = await world.open()
    await actor.asUser(fixture.ownerId)

    const [beforeDirectUpdate] = await setup.query<{ held: string }>(
      `select deposit_held_minor::text as held from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    await actor.query(`select set_config('app.payment_sync', 'on', false)`)
    await actor.query(`update public.rentals set deposit_held_minor = 12345 where id = $1`, [
      fixture.rentalId,
    ])
    await actor.query(`select set_config('app.payment_sync', '', false)`)
    const [afterDirectUpdate] = await setup.query<{ held: string }>(
      `select deposit_held_minor::text as held from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(afterDirectUpdate!.held).toBe(beforeDirectUpdate!.held)

    await expect(
      actor.query(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
            picked_up_at, pickup_odometer, daily_rate_minor)
         values ($1, $2, $3, now() + interval '20 years',
                 now() + interval '20 years' + interval '1 day',
                 'USD', 'active', now() + interval '20 years', 50000, 5000)`,
        [fixture.organizationId, fixture.vehicleId, fixture.customerId],
      ),
    ).rejects.toThrow(/lifecycle facts must be recorded through the authorized rental operation/i)

    await expect(
      actor.query(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
            pickup_condition_notes, daily_rate_minor)
         values ($1, $2, $3, now() + interval '22 years',
                 now() + interval '22 years' + interval '1 day',
                 'USD', 'reserved', 'direct handover fact', 5000)`,
        [fixture.organizationId, fixture.vehicleId, fixture.customerId],
      ),
    ).rejects.toThrow(/lifecycle facts must be recorded through the authorized rental operation/i)

    const [activeRows] = await setup.query<{ n: number }>(
      `select count(*)::int as n
         from public.rentals
        where organization_id = $1 and status = 'active'
          and starts_at >= now() + interval '19 years'`,
      [fixture.organizationId],
    )
    expect(activeRows!.n).toBe(0)
    await actor.end()
  })

  it('keeps direct deposit and lifecycle writes tenant-scoped', async () => {
    const [outsider] = await setup.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('wave1-deposit-outsider@concurrency.invalid', '{"full_name":"Outsider"}'::jsonb)
       returning id`,
    )
    const actor = await world.open()
    await actor.asUser(outsider!.id)

    const [beforeUpdate] = await setup.query<{ held: string }>(
      `select deposit_held_minor::text as held from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    await actor.query(`update public.rentals set deposit_held_minor = 9876 where id = $1`, [
      fixture.rentalId,
    ])
    const [afterUpdate] = await setup.query<{ held: string }>(
      `select deposit_held_minor::text as held from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(afterUpdate!.held).toBe(beforeUpdate!.held)

    await expect(
      actor.query(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
            picked_up_at, pickup_odometer, daily_rate_minor)
         values ($1, $2, $3, now() + interval '21 years',
                 now() + interval '21 years' + interval '1 day',
                 'USD', 'active', now() + interval '21 years', 50000, 5000)`,
        [fixture.organizationId, fixture.vehicleId, fixture.customerId],
      ),
    ).rejects.toThrow()
    const [activeRows] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.rentals
        where organization_id = $1 and status = 'active'
          and starts_at >= now() + interval '20 years'`,
      [fixture.organizationId],
    )
    expect(activeRows!.n).toBe(0)
    await actor.end()
  })

  it('refuses lifecycle-owned metadata on direct authenticated and service-role inserts', async () => {
    const authenticated = await world.open()
    const service = await world.open()
    await authenticated.asUser(fixture.ownerId)
    await service.asService()
    const lifecycleFacts = [
      ['confirmed_at', 'now()'],
      ['no_show_at', 'now()'],
      ['original_ends_at', "now() + interval '2 days'"],
      ['extension_count', '1'],
      ['cancellation_reason', "'direct cancellation'"],
      ['pickup_recorded_by', `'${fixture.ownerId}'::uuid`],
      ['return_recorded_by', `'${fixture.ownerId}'::uuid`],
      ['cancelled_by', `'${fixture.ownerId}'::uuid`],
    ] as const

    for (const writer of [authenticated, service]) {
      for (const [column, value] of lifecycleFacts) {
        await expect(
          writer.query(
            `insert into public.rentals
               (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
                status, ${column}, daily_rate_minor)
             values ($1, $2, $3, now() + interval '23 years',
                     now() + interval '23 years' + interval '1 day',
                     'USD', 'reserved', ${value}, 5000)`,
            [fixture.organizationId, fixture.vehicleId, fixture.customerId],
          ),
        ).rejects.toThrow(
          /rental lifecycle facts must be recorded through the authorized rental operation/i,
        )
      }
    }

    const [rows] = await setup.query<{ n: number }>(
      `select count(*)::int as n
         from public.rentals
        where organization_id = $1 and starts_at >= now() + interval '22 years'`,
      [fixture.organizationId],
    )
    expect(rows!.n).toBe(0)
    await authenticated.end()
    await service.end()
  })

  it('keeps lifecycle actor attribution bound to authorized operations on UPDATE', async () => {
    const actor = await world.open()
    await actor.asUser(fixture.ownerId)
    await expect(
      actor.query(
        `update public.rentals
            set pickup_recorded_by = $2,
                return_recorded_by = $2,
                cancelled_by = $2
          where id = $1`,
        [fixture.rentalId, fixture.ownerId],
      ),
    ).rejects.toThrow(/cancellation actor.*set by the action/i)

    const [rental] = await setup.query<{
      pickup_recorded_by: string | null
      return_recorded_by: string | null
      cancelled_by: string | null
    }>(
      `select pickup_recorded_by, return_recorded_by, cancelled_by
         from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(rental).toEqual({
      pickup_recorded_by: null,
      return_recorded_by: null,
      cancelled_by: null,
    })
    await actor.end()
  })
})

describe('the row lock that serialises payments on one rental', () => {
  it('makes the second session wait rather than interleave', async () => {
    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await a.query(
      `select public.rental_record_payment(
         $1::uuid, 1000, 'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose, 'cash'::public.payment_method,
         now(), null, null, null)`,
      [fixture.rentalId],
    )

    // B is issued without awaiting, so it is in flight while we watch it.
    const bDone = b
      .query('begin')
      .then(() =>
        b.query(
          `select public.rental_record_payment(
             $1::uuid, 400, 'inbound'::public.payment_direction,
             'rental_charge'::public.payment_purpose, 'cash'::public.payment_method,
             now(), null, null, null)`,
          [fixture.rentalId],
        ),
      )
      .then(() => b.query('commit'))
      .then(() => 'committed')

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B is waiting on a lock, not racing through').toBe('Lock')

    await a.query('commit')
    expect(await bDone).toBe('committed')

    const [rental] = await setup.query<{ paid: string }>(
      `select amount_paid_minor::text as paid from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    // 2500 from the idempotent pair, then 1000 and 400 in sequence.
    expect(rental!.paid).toBe('3900')

    await a.end()
    await b.end()
    await watcher.end()
  })
})

describe('a failed payment leaves nothing behind', () => {
  it('rolls the rental total back with the transaction', async () => {
    const a = await world.open()
    await a.asUser(fixture.ownerId)

    const [before] = await setup.query<{ paid: string }>(
      `select amount_paid_minor::text as paid from public.rentals where id = $1`,
      [fixture.rentalId],
    )

    await a.query('begin')
    await a.query(
      `select public.rental_record_payment(
         $1::uuid, 777, 'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose, 'cash'::public.payment_method,
         now(), null, null, null)`,
      [fixture.rentalId],
    )
    const [during] = await a.query<{ paid: string }>(
      `select amount_paid_minor::text as paid from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(during!.paid).not.toBe(before!.paid)

    await a.query('rollback')

    const [after] = await setup.query<{ paid: string }>(
      `select amount_paid_minor::text as paid from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(after!.paid, 'the rollback took the money with it').toBe(before!.paid)

    const [orphans] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.payments
        where rental_id = $1 and amount_minor = 777`,
      [fixture.rentalId],
    )
    expect(orphans!.n, 'no payment row survived the rollback').toBe(0)

    await a.end()
  })
})

describe('staff authorization holds under a real role', () => {
  it('refuses a payment from an unauthenticated session', async () => {
    const anon = await world.open()
    await anon.reset()
    await anon.client.query('set role anon')
    await expect(
      anon.query(
        `select public.rental_record_payment(
           $1::uuid, 100, 'inbound'::public.payment_direction,
           'rental_charge'::public.payment_purpose, 'cash'::public.payment_method,
           now(), null, null, null)`,
        [fixture.rentalId],
      ),
    ).rejects.toThrow()
    await anon.end()
  })
})
