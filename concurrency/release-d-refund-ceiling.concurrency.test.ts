/**
 * The customer-credit refund ceiling, under genuine concurrency, against a
 * real PostgreSQL.
 *
 * WHY THIS FILE EXISTS. The ceiling was lost for three weeks, to a function
 * replacement, and `supabase/tests/rental-refund-credit-ceiling.test.ts` now
 * holds its behaviour. What that file cannot hold is the race: PGlite has one
 * connection, so the most it can prove is that `for update` was written down
 * above the ceiling. Whether the lock actually serialises two refunds is a
 * question only a real engine can answer.
 *
 * THE FAILURE IT GUARDS AGAINST. A contract owes the customer 5,000 after a
 * concession. Two operators refund 3,000 each, at the same moment. Both read
 * "5,000 available", both pass the ceiling, and 6,000 leaves the business
 * against 5,000 of credit -- the contract showing a negative balance nobody
 * authorised, and no single request having broken any rule.
 *
 * This is the same shape as the allocation race in
 * `payment-allocation.concurrency.test.ts`, one layer down: there the
 * contended row is the payment, here it is the rental whose balance the
 * ceiling is computed from.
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

/**
 * A contract charged in full, paid in full, then given a standalone
 * concession -- the one state in which the two refund ceilings disagree.
 *
 * Returns the rental, which owes the customer exactly `concessionMinor`.
 */
async function contractOwing(
  label: string,
  totalMinor: number,
  concessionMinor: number,
): Promise<string> {
  const rentalId = await addRental(setup, fixture, label)
  await addCharge(setup, fixture.organizationId, rentalId, totalMinor)

  await setup.reset()
  await setup.asUser(fixture.ownerId)
  const [invoice] = await setup.query<{ id: string }>(
    `select id from public.rental_invoice_issue($1::uuid, null)`,
    [rentalId],
  )
  await setup.reset()

  await setup.query(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1, $2, $3, 'inbound', 'cash', $4, 'USD', 'rental_charge', now())`,
    [fixture.organizationId, rentalId, fixture.customerId, totalMinor],
  )
  await setup.query(`select app.recalculate_rental_totals($1)`, [rentalId])

  await setup.query(`select public.rental_credit_note_issue($1::uuid, $2, $3, null)`, [
    invoice!.id,
    'Standalone concession',
    concessionMinor,
  ])

  const [row] = await setup.query<{ balance_due_minor: string }>(
    `select balance_due_minor::text from public.rentals where id = $1`,
    [rentalId],
  )
  if (row!.balance_due_minor !== String(-concessionMinor)) {
    throw new Error(
      `Fixture did not produce the expected credit: balance_due_minor is ${row!.balance_due_minor}`,
    )
  }
  return rentalId
}

function refund(session: Session, rentalId: string, amountMinor: number) {
  return session.query(
    `select public.rental_record_payment(
       $1::uuid, $2::bigint, 'outbound', 'rental_charge', 'cash', now(), null, 'Refund', null
     )`,
    [rentalId, amountMinor],
  )
}

async function paidOut(rentalId: string): Promise<string> {
  await setup.reset()
  const [row] = await setup.query<{ total: string }>(
    `select coalesce(sum(amount_minor), 0)::text as total
       from public.payments
      where rental_id = $1 and direction = 'outbound' and voided_at is null`,
    [rentalId],
  )
  return row!.total
}

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'refund-ceiling')
  await subscribeFixture(setup, fixture.organizationId)
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('two refunds against the same customer credit', () => {
  it('does not let them collectively exceed it', async () => {
    const rentalId = await contractOwing('11', 15000, 5000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    // Neither is awaited before the other is issued. 3,000 + 3,000 against
    // 5,000 of credit: whichever order they land in, the second one is over.
    const settled = await Promise.allSettled([refund(a, rentalId, 3000), refund(b, rentalId, 3000)])

    const succeeded = settled.filter((result) => result.status === 'fulfilled')
    const refused = settled.filter((result) => result.status === 'rejected')

    expect(succeeded.length, 'exactly one refund was paid').toBe(1)
    expect(refused.length).toBe(1)
    expect(
      String((refused[0] as PromiseRejectedResult).reason),
      'and the other was refused by the ceiling, not by a deadlock or a constraint',
    ).toMatch(/is available as customer credit/i)

    expect(await paidOut(rentalId), 'the business paid out 3,000, not 6,000').toBe('3000')

    await a.end()
    await b.end()
  })

  /*
   * The mechanism, separately from the outcome. A second refund must WAIT on
   * the rental row rather than read a balance the first one is in the middle
   * of changing -- that is what `select ... for update` at the top of
   * rental_record_payment is for, and it is the difference between a ceiling
   * and a suggestion.
   */
  it('makes the second session wait on the rental rather than read it stale', async () => {
    const rentalId = await contractOwing('12', 15000, 5000)

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await refund(a, rentalId, 4000)

    const bDone = b
      .query('begin')
      .then(() => refund(b, rentalId, 4000))
      .then(() => b.query('commit'))
      .then(() => 'committed')
      .catch((error: unknown) => String(error))

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B waits on the rental row, it does not race past it').toBe(
      'Lock',
    )

    await a.query('commit')

    // A left 1,000 of credit behind. B asked for 4,000 and measured against
    // what A committed, not against what B first read.
    expect(await bDone).toMatch(/only 1000 is available as customer credit/i)
    expect(await paidOut(rentalId)).toBe('4000')

    await a.end()
    await b.end()
    await watcher.end()
  })

  /*
   * The exemption has to survive concurrency too. An allocation reversal sets
   * a transaction-local flag; if that flag leaked across sessions -- if it
   * were set at any wider scope -- a reversal in one connection would disarm
   * the ceiling for every other refund happening at the same moment.
   */
  it('does not let one session’s allocation reversal disarm another session’s ceiling', async () => {
    const reversalRental = await addRental(setup, fixture, '13')
    await addCharge(setup, fixture.organizationId, reversalRental, 15000)
    await setup.reset()
    await setup.asUser(fixture.ownerId)
    const [invoice] = await setup.query<{ id: string }>(
      `select id from public.rental_invoice_issue($1::uuid, null)`,
      [reversalRental],
    )
    const [source] = await setup.query<{ id: string }>(
      `select id from public.customer_record_credit($1::uuid, 5000, 'USD', 'inbound')`,
      [fixture.customerId],
    )
    const [allocation] = await setup.query<{ id: string }>(
      `select id from public.payment_allocate($1::uuid, $2::uuid, 5000, gen_random_uuid())`,
      [source!.id, invoice!.id],
    )
    await setup.reset()

    const guarded = await contractOwing('14', 15000, 5000)

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const settled = await Promise.allSettled([
      a.query(`select id from public.payment_allocation_reverse($1::uuid, 'changed our minds')`, [
        allocation!.id,
      ]),
      refund(b, guarded, 5001),
    ])

    expect(settled[0].status, 'the legitimate reversal still goes through').toBe('fulfilled')
    expect(settled[1].status, 'and the over-credit refund beside it does not').toBe('rejected')
    expect(String((settled[1] as PromiseRejectedResult).reason)).toMatch(
      /only 5000 is available as customer credit/i,
    )

    await a.end()
    await b.end()
  })
})
