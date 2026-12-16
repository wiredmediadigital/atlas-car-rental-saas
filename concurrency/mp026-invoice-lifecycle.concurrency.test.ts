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
  it('refuses aggregate-only historical full credit and replacement atomically on PostgreSQL', async () => {
    const rentalId = await addRental(setup, fixture, '24')
    await addCharge(setup, fixture.organizationId, rentalId, 15_000)
    const [current] = await setup.query<{
      id: string
      subtotal_minor: number
      tax_minor: number
      total_minor: number
      currency: string
    }>(
      `select id, subtotal_minor::int, tax_minor::int, total_minor::int, currency
         from public.rental_invoice_issue($1::uuid, null)`,
      [rentalId],
    )
    await addCharge(setup, fixture.organizationId, rentalId, 1_000)
    await setup.query(`update public.rentals set deposit_minor = 5000 where id = $1`, [rentalId])
    await setup.asUser(fixture.ownerId)
    await setup.query(`select public.rental_record_payment($1, 2000, 'inbound', 'rental_charge')`, [
      rentalId,
    ])
    await setup.query(`select public.rental_record_payment($1, 5000, 'inbound', 'deposit')`, [
      rentalId,
    ])
    await setup.reset()
    const [historical] = await setup.query<{ id: string }>(
      `insert into public.rental_invoices (
         organization_id, rental_id, kind, status, version, document_number, snapshot,
         currency, subtotal_minor, tax_minor, total_minor, tax_rate_bps, tax_label,
         issued_at, issued_by, created_by
       ) values (
         $1, $2, 'invoice', 'issued', 99, $3, '{}'::jsonb,
         $4, 15_000, 3_000, 18_000, 2000, 'VAT', now(), $5, $5
       ) returning id`,
      [
        fixture.organizationId,
        rentalId,
        `H-${rentalId.slice(0, 8)}`,
        current!.currency,
        fixture.ownerId,
      ],
    )
    const before = await setup.query<{ documents: string; payments: string }>(
      `select (select count(*)::text from public.rental_invoices where rental_id = $1) documents,
              (select count(*)::text from public.payments where rental_id = $1) payments`,
      [rentalId],
    )
    const beforePayments = await setup.query(
      `select id, amount_minor::text, direction::text, purpose::text,
              settles_line_item_id, deposit_transfer_id
         from public.payments where rental_id = $1 order by id`,
      [rentalId],
    )

    const owner = await world.open()
    await owner.asUser(fixture.ownerId)
    await expect(
      owner.query(`select app.invoice_credit_plan($1::uuid, null, null)`, [historical!.id]),
    ).rejects.toThrow(/original frozen tax components/i)
    await expect(
      owner.query(
        `select id from public.rental_credit_note_issue($1::uuid, 'Unsupported historical full credit', null, gen_random_uuid())`,
        [historical!.id],
      ),
    ).rejects.toThrow(/original frozen tax components/i)
    const [replacementPreview] = await owner.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    await expect(
      owner.query(
        `select id from public.rental_invoice_reissue_confirm($1::uuid,'Unsupported historical replacement',gen_random_uuid(),$2::uuid)`,
        [rentalId, replacementPreview!.preview.quote_id],
      ),
    ).rejects.toThrow(/original frozen tax components/i)
    await owner.end()

    const after = await setup.query<{ documents: string; payments: string }>(
      `select (select count(*)::text from public.rental_invoices where rental_id = $1) documents,
              (select count(*)::text from public.payments where rental_id = $1) payments`,
      [rentalId],
    )
    expect(after).toEqual(before)
    const paymentAttribution = () =>
      setup.query<{
        id: string
        amount_minor: string
        direction: string
        purpose: string
        settles_line_item_id: string | null
        deposit_transfer_id: string | null
      }>(
        `select id, amount_minor::text, direction::text, purpose::text,
                settles_line_item_id, deposit_transfer_id
           from public.payments where rental_id = $1 order by id`,
        [rentalId],
      )
    const preservedPayments = await paymentAttribution()
    expect(preservedPayments).toHaveLength(2)
    expect(preservedPayments).toEqual(beforePayments)
    expect(preservedPayments.map((payment) => payment.purpose).sort()).toEqual([
      'deposit',
      'rental_charge',
    ])
    const credits = await setup.query(
      `select id from public.rental_invoices where credits_invoice_id = $1`,
      [historical!.id],
    )
    expect(credits).toHaveLength(0)
  })

  it('serializes competing credit requests and never over-credits', async () => {
    const { invoiceId } = await invoicedRental('31', 10_000)
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const results = await Promise.allSettled([
      a.query(
        `select id from public.rental_credit_note_issue($1::uuid, 'Correction A', 7000, $2::uuid)`,
        [invoiceId, '02600000-0000-4000-8000-000000000031'],
      ),
      b.query(
        `select id from public.rental_credit_note_issue($1::uuid, 'Correction B', 7000, $2::uuid)`,
        [invoiceId, '02600000-0000-4000-8000-000000000032'],
      ),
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

  it('consumes one invoice replacement preview once across concurrent sessions', async () => {
    const { rentalId, invoiceId } = await invoicedRental('25', 10_000)
    await addCharge(setup, fixture.organizationId, rentalId, 2_000)
    const previewSession = await world.open()
    await previewSession.asUser(fixture.ownerId)
    const [preview] = await previewSession.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    await previewSession.end()
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)
    const results = await Promise.allSettled([
      a.query(
        `select id from public.rental_invoice_reissue_confirm($1::uuid,'R4 amendment',gen_random_uuid(),$2::uuid)`,
        [rentalId, preview!.preview.quote_id],
      ),
      b.query(
        `select id from public.rental_invoice_reissue_confirm($1::uuid,'R4 amendment',gen_random_uuid(),$2::uuid)`,
        [rentalId, preview!.preview.quote_id],
      ),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const [docs] = await setup.query<{ invoices: number; credits: number; live: number }>(
      `select count(*) filter(where kind='invoice')::int invoices,
              count(*) filter(where kind='credit_note')::int credits,
              count(*) filter(where kind='invoice' and status='issued' and not exists(select 1 from public.rental_invoices c where c.credits_invoice_id=rental_invoices.id and c.status='issued'))::int live
         from public.rental_invoices where rental_id=$1`,
      [rentalId],
    )
    expect(docs).toEqual({ invoices: 2, credits: 1, live: 1 })
    const [old] = await setup.query<{ id: string; status: string }>(
      `select id,status from public.rental_invoices where id=$1`,
      [invoiceId],
    )
    expect(old).toEqual({ id: invoiceId, status: 'issued' })
    await a.end()
    await b.end()
  })

  it('commits one frozen extension quote across concurrent submissions', async () => {
    const rentalId = await addRental(setup, fixture, '26')
    await addCharge(setup, fixture.organizationId, rentalId, 15_000)
    const [period] = await setup.query<{ ends_at: string }>(
      `select ends_at::text from public.rentals where id=$1`,
      [rentalId],
    )
    const proposedEnd = new Date(Date.parse(period!.ends_at) + 24 * 60 * 60 * 1000).toISOString()
    const quoteSession = await world.open()
    await quoteSession.asUser(fixture.ownerId)
    const [quote] = await quoteSession.query<{
      preview: { quote_id: string; revised_total_minor: number }
    }>(`select public.rental_extension_preview($1::uuid,$2::timestamptz,5000,'R4 quote') preview`, [
      rentalId,
      proposedEnd,
    ])
    expect(quote!.preview.revised_total_minor).toBe(20_000)
    await quoteSession.end()
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)
    const results = await Promise.allSettled([
      a.query(`select (r).id from (select public.rental_extension_confirm($1::uuid) r) x`, [
        quote!.preview.quote_id,
      ]),
      b.query(`select (r).id from (select public.rental_extension_confirm($1::uuid) r) x`, [
        quote!.preview.quote_id,
      ]),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const [after] = await setup.query<{
      extension_count: number
      total_minor: number
      ends_at: string
    }>(`select extension_count,total_minor::int,ends_at::text from public.rentals where id=$1`, [
      rentalId,
    ])
    expect(after!.extension_count).toBe(1)
    expect(after!.total_minor).toBe(20_000)
    expect(new Date(after!.ends_at).toISOString()).toBe(proposedEnd)
    await a.end()
    await b.end()
  })
})
