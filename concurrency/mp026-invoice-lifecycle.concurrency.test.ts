/** MP-026 invoice credit/Void races against independent PostgreSQL sessions. */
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
  fixture = await seedFixture(setup, 'mp026')
  await subscribeFixture(setup, fixture.organizationId)
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

async function invoicedRental(label: string, amountMinor: number) {
  const rentalId = await addRental(setup, fixture, label)
  await addCharge(setup, fixture.organizationId, rentalId, amountMinor)
  const [invoice] = await setup.query<{ id: string }>(
    `select id from public.rental_invoice_issue($1::uuid, null)`,
    [rentalId],
  )
  return { rentalId, invoiceId: invoice!.id }
}

describe('MP-026 credit and Void concurrency', () => {
  it('serializes competing credit requests and never over-credits', async () => {
    const { invoiceId } = await invoicedRental('31', 10_000)
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const results = await Promise.allSettled([
      a.query(`select id from public.rental_credit_note_issue($1::uuid, 'Correction A', 7000, $2::uuid)`, [
        invoiceId,
        '02600000-0000-4000-8000-000000000031',
      ]),
      b.query(`select id from public.rental_credit_note_issue($1::uuid, 'Correction B', 7000, $2::uuid)`, [
        invoiceId,
        '02600000-0000-4000-8000-000000000032',
      ]),
    ])

    const [credited] = await setup.query<{ total: string }>(
      `select coalesce(sum(total_minor), 0)::text as total
         from public.rental_invoices where credits_invoice_id = $1 and status = 'issued'`,
      [invoiceId],
    )
    expect(Number(credited!.total)).toBeLessThanOrEqual(10_000)
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)

    await a.end()
    await b.end()
  })

  it('rejects Void after a concurrent credit commits', async () => {
    const { invoiceId } = await invoicedRental('04', 10_000)
    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await a.query(
      `select id from public.rental_credit_note_issue($1::uuid, 'Replacement', 10000, null)`,
      [invoiceId],
    )
    const voidResult = b
      .query(`select id from public.rental_invoice_void($1::uuid, 'Wrong document')`, [invoiceId])
      .then(() => null)
      .catch((error: Error) => error)
    await world.waitUntilBlocked(watcher, b.pid)
    await a.query('commit')

    const error = await voidResult
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toMatch(/credit note against it|fully credited/i)

    await a.end()
    await b.end()
    await watcher.end()
  })

  it('rejects Void after a concurrent rental payment commits', async () => {
    const { rentalId, invoiceId } = await invoicedRental('05', 10_000)
    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    await a.query('begin')
    await a.query(
      `select id from public.rental_record_payment(
         $1::uuid, 10000, 'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose, 'cash'::public.payment_method,
         now(), null, null, $2::uuid)`,
      [rentalId, '02600000-0000-4000-8000-000000000033'],
    )
    const voidResult = b
      .query(`select id from public.rental_invoice_void($1::uuid, 'Wrong document')`, [invoiceId])
      .then(() => null)
      .catch((error: Error) => error)
    await world.waitUntilBlocked(watcher, b.pid)
    await a.query('commit')

    const error = await voidResult
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toMatch(/partially or fully paid/i)

    await a.end()
    await b.end()
    await watcher.end()
  })
})
