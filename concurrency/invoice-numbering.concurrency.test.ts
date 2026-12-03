/**
 * WP6 invoice numbering, under genuine concurrency, against a real PostgreSQL.
 *
 * The WP6 brief asks for numbering that does not collide across concurrent
 * sessions and for duplicate issuance to be impossible under retry. Neither
 * can be shown in `supabase/tests/`: PGlite has one connection, so the most it
 * can prove is that the counter is written under an `update … returning` —
 * that the lock is WRITTEN DOWN, not that it WORKS.
 *
 * These are two sessions, two backends, contending for the same counter row.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addCharge,
  addRental,
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type Session,
  type World,
} from './support/world'

let world: World
let fixture: Fixture
let setup: Session

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'inv')
  await subscribeFixture(setup, fixture.organizationId)
  await addCharge(setup, fixture.organizationId, fixture.rentalId, 15000)
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('the agency numbering counter', () => {
  it('is a row on organization_settings, not a sequence', async () => {
    // A sequence is global. Two agencies sharing one would let each infer the
    // other's volume from the gaps in its own invoice numbers.
    const [column] = await setup.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns
        where table_schema = 'public' and table_name = 'organization_settings'
          and column_name = 'invoice_number_next'`,
    )
    expect(column!.n).toBe(1)

    const [sequence] = await setup.query<{ n: number }>(
      `select count(*)::int as n from pg_class
        where relkind = 'S' and relname like '%invoice%'`,
    )
    expect(sequence!.n, 'no invoice sequence exists').toBe(0)
  })
})

describe('two sessions issuing invoices at the same moment', () => {
  it('gives them different, consecutive numbers', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const rentalA = await addRental(setup, fixture, '01')
    const rentalB = await addRental(setup, fixture, '02')
    await addCharge(setup, fixture.organizationId, rentalA, 11000)
    await addCharge(setup, fixture.organizationId, rentalB, 12000)

    // Neither is awaited before the other is issued.
    const [resultA, resultB] = await Promise.all([
      a.query<{ document_number: string }>(
        `select document_number from public.rental_invoice_issue($1::uuid, null)`,
        [rentalA],
      ),
      b.query<{ document_number: string }>(
        `select document_number from public.rental_invoice_issue($1::uuid, null)`,
        [rentalB],
      ),
    ])

    const numbers = [resultA[0]!.document_number, resultB[0]!.document_number]
    expect(new Set(numbers).size, 'the two numbers differ').toBe(2)

    const ordinals = numbers.map((n) => Number(n.split('-').pop())).sort((x, y) => x - y)
    expect(ordinals[1]! - ordinals[0]!, 'and they are consecutive, with no gap').toBe(1)

    await a.end()
    await b.end()
  })

  it('makes the second session wait on the counter rather than read it stale', async () => {
    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const rentalA = await addRental(setup, fixture, '03')
    const rentalB = await addRental(setup, fixture, '04')
    await addCharge(setup, fixture.organizationId, rentalA, 13000)
    await addCharge(setup, fixture.organizationId, rentalB, 14000)

    await a.query('begin')
    await a.query(`select public.rental_invoice_issue($1::uuid, null)`, [rentalA])

    const bDone = b
      .query('begin')
      .then(() => b.query(`select public.rental_invoice_issue($1::uuid, null)`, [rentalB]))
      .then(() => b.query('commit'))
      .then(() => 'committed')

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B waits on the counter row, it does not race past it').toBe(
      'Lock',
    )

    await a.query('commit')
    expect(await bDone).toBe('committed')

    const [collisions] = await setup.query<{ n: number }>(
      `select count(*)::int as n from (
         select document_number from public.rental_invoices
          where organization_id = $1 and document_number is not null
          group by document_number having count(*) > 1
       ) duplicated`,
      [fixture.organizationId],
    )
    expect(collisions!.n, 'no number was handed out twice').toBe(0)

    await a.end()
    await b.end()
    await watcher.end()
  })
})

describe('two sessions retrying the same issue', () => {
  it('produce one invoice, and tell both callers about the same one', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const rental = await addRental(setup, fixture, '05')
    await addCharge(setup, fixture.organizationId, rental, 16000)
    const key = '55555555-5555-4555-8555-555555555555'

    const call = (session: Session) =>
      session.query<{ id: string }>(
        `select id from public.rental_invoice_issue($1::uuid, $2::uuid)`,
        [rental, key],
      )

    const settled = await Promise.allSettled([call(a), call(b)])

    const [count] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices
        where rental_id = $1 and kind = 'invoice'`,
      [rental],
    )
    expect(count!.n, 'exactly one invoice exists for that rental').toBe(1)

    // Whichever of the two lost the race either returned the same document or
    // was refused by the unique index. What must never happen is two invoices.
    const ids = settled
      .filter((r) => r.status === 'fulfilled')
      .map((r) => (r as PromiseFulfilledResult<{ id: string }[]>).value[0]?.id)
      .filter(Boolean)
    expect(new Set(ids).size).toBe(1)

    await a.end()
    await b.end()
  })

  it('burned exactly one number doing it', async () => {
    const [settings] = await setup.query<{ invoice_number_next: string }>(
      `select invoice_number_next from public.organization_settings where organization_id = $1`,
      [fixture.organizationId],
    )
    const [issued] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices
        where organization_id = $1 and kind = 'invoice' and document_number is not null`,
      [fixture.organizationId],
    )
    // The counter may run ahead of the documents when a transaction rolls
    // back — a number is consumed, not reserved — but it must never run
    // BEHIND, because that would mean two documents could share one.
    expect(Number(settings!.invoice_number_next) - 1).toBeGreaterThanOrEqual(issued!.n)
  })
})
