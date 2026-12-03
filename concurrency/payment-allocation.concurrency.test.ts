/**
 * WP7 allocation, under genuine concurrency, against a real PostgreSQL.
 *
 * The brief asks for deterministic locking where several financial records
 * are involved, and for double allocation to be impossible. Neither can be
 * shown in `supabase/tests/`: PGlite has one connection, so the most it can
 * prove is that a `for update` was written down.
 *
 * The failure this guards against is specific and quiet. Two operators each
 * allocate the last of a customer's account money to a different invoice.
 * Both read "4,000 unallocated", both pass the cap, and the agency ends up
 * having spent 8,000 it never received — with two invoices reporting
 * themselves settled.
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

/** An issued invoice on a rental of its own. */
async function invoicedRental(label: string, amountMinor: number): Promise<string> {
  const rentalId = await addRental(setup, fixture, label)
  await addCharge(setup, fixture.organizationId, rentalId, amountMinor)
  await setup.reset()
  await setup.asUser(fixture.ownerId)
  const [row] = await setup.query<{ id: string }>(
    `select id from public.rental_invoice_issue($1::uuid, null)`,
    [rentalId],
  )
  await setup.reset()
  return row!.id
}

/** Money received that belongs to no booking yet. */
async function receive(amountMinor: number): Promise<string> {
  await setup.reset()
  const [row] = await setup.query<{ id: string }>(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1, null, $2, 'inbound', 'bank_transfer', $3, 'USD', 'rental_charge', now())
     returning id`,
    [fixture.organizationId, fixture.customerId, amountMinor],
  )
  return row!.id
}

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'alloc')
  await subscribeFixture(setup, fixture.organizationId)
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('two sessions allocating the same money at once', () => {
  it('does not let both spend it', async () => {
    const first = await invoicedRental('11', 4000)
    const second = await invoicedRental('12', 4000)
    const paymentId = await receive(4000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    // Neither is awaited before the other is issued.
    const settled = await Promise.allSettled([
      a.query(`select id from public.payment_allocate($1::uuid, $2::uuid, 4000, null)`, [
        paymentId,
        first,
      ]),
      b.query(`select id from public.payment_allocate($1::uuid, $2::uuid, 4000, null)`, [
        paymentId,
        second,
      ]),
    ])

    const succeeded = settled.filter((result) => result.status === 'fulfilled').length
    expect(succeeded, 'exactly one of them got the money').toBe(1)

    const [allocated] = await setup.query<{ total: string }>(
      `select coalesce(sum(amount_minor), 0)::text as total
         from public.payment_allocations where payment_id = $1`,
      [paymentId],
    )
    expect(allocated!.total, 'and the payment was not spent twice').toBe('4000')

    await a.end()
    await b.end()
  })

  it('makes the second session wait on the payment rather than read it stale', async () => {
    const invoice = await invoicedRental('13', 9000)
    const paymentId = await receive(9000)

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await a.query(`select public.payment_allocate($1::uuid, $2::uuid, 5000, null)`, [
      paymentId,
      invoice,
    ])

    const bDone = b
      .query('begin')
      .then(() =>
        b.query(`select public.payment_allocate($1::uuid, $2::uuid, 4000, null)`, [
          paymentId,
          invoice,
        ]),
      )
      .then(() => b.query('commit'))
      .then(() => 'committed')

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B waits on the payment row, it does not race past it').toBe(
      'Lock',
    )

    await a.query('commit')
    expect(await bDone).toBe('committed')

    const [allocated] = await setup.query<{ total: string }>(
      `select coalesce(sum(amount_minor), 0)::text as total
         from public.payment_allocations where payment_id = $1`,
      [paymentId],
    )
    expect(allocated!.total, 'the two allocations add up, neither overwrote the other').toBe('9000')

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('never lets the allocated total exceed the payment', async () => {
    // The invariant stated directly, over everything this file has done.
    const [row] = await setup.query<{ n: number }>(
      `select count(*)::int as n
         from (
           select a.payment_id, sum(a.amount_minor) as allocated, max(p.amount_minor) as received
             from public.payment_allocations a
             join public.payments p on p.id = a.payment_id
            group by a.payment_id
           having sum(a.amount_minor) > max(p.amount_minor)
         ) overspent`,
    )
    expect(row!.n).toBe(0)
  })
})

describe('two sessions issuing an invoice for one rental', () => {
  it('produce one invoice, not two standing for the same charges', async () => {
    const rentalId = await addRental(setup, fixture, '14')
    await addCharge(setup, fixture.organizationId, rentalId, 7000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const settled = await Promise.allSettled([
      a.query(`select id from public.rental_invoice_issue($1::uuid, null)`, [rentalId]),
      b.query(`select id from public.rental_invoice_issue($1::uuid, null)`, [rentalId]),
    ])

    expect(
      settled.filter((result) => result.status === 'fulfilled').length,
      'only one of them issued',
    ).toBe(1)

    const [count] = await setup.query<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )
    expect(count!.n).toBe(1)

    await a.end()
    await b.end()
  })
})
