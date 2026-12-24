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

async function earlyHandoverRental(
  label: string,
  startsAt: Date,
  endsAt: Date,
  vehicleId?: string,
) {
  await setup.reset()
  let assignedVehicleId = vehicleId
  if (!assignedVehicleId) {
    const [vehicle] = await setup.query<{ id: string }>(
      `insert into public.vehicles
         (organization_id,make,model,registration_plate,currency,daily_rate_minor)
       values ($1,'Harness','Early handover',$2,'USD',5000) returning id`,
      [fixture.organizationId, `R4-EH-${label}-${crypto.randomUUID().slice(0, 6)}`],
    )
    assignedVehicleId = vehicle!.id
  }
  const [rental] = await setup.query<{ id: string }>(
    `insert into public.rentals
       (organization_id,vehicle_id,customer_id,starts_at,ends_at,currency,status,
        daily_rate_minor,billable_days,tax_rate_bps)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,1,0)
     returning id`,
    [
      fixture.organizationId,
      assignedVehicleId,
      fixture.customerId,
      startsAt.toISOString(),
      endsAt.toISOString(),
    ],
  )
  return { rentalId: rental!.id, vehicleId: assignedVehicleId }
}

/**
 * Capture a raw RPC payload for inspection, when somebody asks for it.
 *
 * These payloads are genuinely useful to read by hand -- the null tax
 * collection behind UAT-01 is far easier to believe when you can see it -- but
 * writing them is instrumentation, not an assertion. An earlier draft wrote to
 * a hard-coded `E:/...` path, which worked on the machine it was written on and
 * failed the Linux CI runner with ENOENT, turning a passing scenario into a red
 * build for a reason that had nothing to do with the behaviour under test.
 *
 * So the directory is opt-in via PEVVY_CONCURRENCY_EVIDENCE, matching how the
 * PDF suites gate their artifacts, and a failure to write is never allowed to
 * fail the test.
 */
async function writeEvidence(name: string, payload: unknown): Promise<void> {
  const dir = process.env.PEVVY_CONCURRENCY_EVIDENCE
  if (!dir) return
  try {
    const [fs, path] = await Promise.all([import('node:fs'), import('node:path')])
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, name), JSON.stringify(payload, null, 2))
  } catch {
    // Instrumentation must never decide whether the scenario passed.
  }
}

describe('MP-026 credit and Void concurrency', () => {
  it('reconciles a standalone concession across unpaid, part-paid, paid, and surplus settlements on PostgreSQL', async () => {
    const cases = [
      { label: '11', paid: 0, due: 9_000, credit: 0 },
      { label: '12', paid: 5_000, due: 4_000, credit: 0 },
      { label: '13', paid: 9_000, due: 0, credit: 0 },
      { label: '14', paid: 9_500, due: 0, credit: 500 },
      { label: '15', paid: 10_000, due: 0, credit: 1_000 },
      { label: '16', paid: 12_000, due: 0, credit: 3_000 },
    ]

    for (const [index, scenario] of cases.entries()) {
      const { rentalId, invoiceId } = await invoicedRental(scenario.label, 10_000)
      await setup.asUser(fixture.ownerId)
      if (scenario.paid > 0) {
        await setup.query(
          `select id from public.rental_record_payment(
             $1::uuid,$2::bigint,'inbound'::public.payment_direction,
             'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
             now(),null,'R4 settlement matrix',$3::uuid
           )`,
          [
            rentalId,
            scenario.paid,
            `02640000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
          ],
        )
      }
      await setup.query(
        `select id from public.rental_credit_note_issue(
           $1::uuid,'Standalone customer concession',1000,$2::uuid
         )`,
        [invoiceId, `02641000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`],
      )
      await setup.reset()

      const [rental] = await setup.query<{
        total_minor: string
        customer_obligation_credit_minor: string
        balance_due_minor: string
      }>(
        `select total_minor::text,customer_obligation_credit_minor::text,balance_due_minor::text
           from public.rentals where id=$1::uuid`,
        [rentalId],
      )
      const [invoice] = await setup.query<{
        outstanding_minor: string
        settled_minor: string
        credited_minor: string
      }>(
        `select outstanding_minor::text,settled_minor::text,credited_minor::text
           from public.invoice_ledger where id=$1::uuid`,
        [invoiceId],
      )

      expect(rental).toEqual({
        total_minor: '10000',
        customer_obligation_credit_minor: '1000',
        balance_due_minor: String(scenario.due > 0 ? scenario.due : -scenario.credit),
      })
      expect(invoice).toEqual({
        outstanding_minor: String(scenario.due),
        settled_minor: String(Math.min(scenario.paid, 9_000)),
        credited_minor: '1000',
      })
    }
  })

  it('carries one standalone concession through successive replacements without changing payments or deposit position on PostgreSQL', async () => {
    const { rentalId, invoiceId } = await invoicedRental('21', 100_000)
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,100000,'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'R4 replacement carry',$2::uuid
       )`,
      [rentalId, '02642000-0000-4000-8000-000000000001'],
    )
    await setup.query(
      `select id from public.rental_credit_note_issue(
         $1::uuid,'Standalone customer concession',10000,$2::uuid
       )`,
      [invoiceId, '02642000-0000-4000-8000-000000000002'],
    )
    await setup.reset()

    await addCharge(setup, fixture.organizationId, rentalId, 20_000)
    await setup.asUser(fixture.ownerId)
    const [firstQuote] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    const [firstReplacement] = await setup.query<{ id: string }>(
      `select id from public.rental_invoice_reissue_confirm(
         $1::uuid,'Additional agreed rental charge',gen_random_uuid(),$2::uuid
       )`,
      [rentalId, firstQuote!.preview.quote_id],
    )
    await setup.reset()

    await addCharge(setup, fixture.organizationId, rentalId, 10_000)
    await setup.asUser(fixture.ownerId)
    const [secondQuote] = await setup.query<{
      preview: {
        quote_id: string
        carried_customer_credit_minor: number
        revised_collectible_minor: number
      }
    }>(`select public.rental_invoice_reissue_preview($1::uuid) preview`, [rentalId])
    expect(secondQuote!.preview).toMatchObject({
      carried_customer_credit_minor: 10_000,
      revised_collectible_minor: 120_000,
    })
    const [secondReplacement] = await setup.query<{
      id: string
      total_minor: string
      customer_credit_applied_minor: string
    }>(
      `select id,total_minor::text,customer_credit_applied_minor::text
         from public.rental_invoice_reissue_confirm(
           $1::uuid,'Second agreed rental charge',gen_random_uuid(),$2::uuid
         )`,
      [rentalId, secondQuote!.preview.quote_id],
    )
    await setup.reset()

    const [rental] = await setup.query<{
      total_minor: string
      customer_obligation_credit_minor: string
      balance_due_minor: string
      amount_paid_minor: string
      deposit_held_minor: string
    }>(
      `select total_minor::text,customer_obligation_credit_minor::text,balance_due_minor::text,
              amount_paid_minor::text,deposit_held_minor::text
         from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const [liveInvoice] = await setup.query<{
      total_minor: string
      customer_credit_applied_minor: string
      outstanding_minor: string
      settled_minor: string
    }>(
      `select i.total_minor::text,i.customer_credit_applied_minor::text,
              l.outstanding_minor::text,l.settled_minor::text
         from public.rental_invoices i join public.invoice_ledger l on l.id=i.id
        where i.id=$1::uuid`,
      [secondReplacement!.id],
    )
    const [history] = await setup.query<{ invoices: number; credits: number; live: number }>(
      `select count(*) filter(where kind='invoice')::int invoices,
              count(*) filter(where kind='credit_note')::int credits,
              count(*) filter(where kind='invoice' and status='issued' and
                not exists(select 1 from public.rental_invoices c
                            where c.credits_invoice_id=rental_invoices.id and c.status='issued'))::int live
         from public.rental_invoices where rental_id=$1::uuid`,
      [rentalId],
    )
    const [paymentFacts] = await setup.query<{
      inbound_minor: string
      outbound_minor: string
      deposits: number
    }>(
      `select coalesce(sum(amount_minor) filter(where direction='inbound' and purpose='rental_charge'),0)::text inbound_minor,
              coalesce(sum(amount_minor) filter(where direction='outbound' and purpose='rental_charge'),0)::text outbound_minor,
              count(*) filter(where purpose='deposit')::int deposits
         from public.payments where rental_id=$1::uuid`,
      [rentalId],
    )

    expect(firstReplacement!.id).not.toBe(secondReplacement!.id)
    expect(secondReplacement).toMatchObject({
      total_minor: '130000',
      customer_credit_applied_minor: '10000',
    })
    expect(rental).toEqual({
      total_minor: '130000',
      customer_obligation_credit_minor: '10000',
      balance_due_minor: '20000',
      amount_paid_minor: '100000',
      deposit_held_minor: '0',
    })
    expect(liveInvoice).toEqual({
      total_minor: '130000',
      customer_credit_applied_minor: '10000',
      outstanding_minor: '20000',
      settled_minor: '100000',
    })
    expect(history).toEqual({ invoices: 3, credits: 3, live: 1 })
    expect(paymentFacts).toEqual({ inbound_minor: '100000', outbound_minor: '0', deposits: 0 })
  })

  it('limits a refund to the available surplus after a standalone credit on PostgreSQL', async () => {
    const { rentalId, invoiceId } = await invoicedRental('22', 10_000)
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,12000,'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'R4 concession refund cap',$2::uuid
       )`,
      [rentalId, '02643000-0000-4000-8000-000000000001'],
    )
    await setup.query(
      `select id from public.rental_credit_note_issue(
         $1::uuid,'Standalone customer concession',1000,$2::uuid
       )`,
      [invoiceId, '02643000-0000-4000-8000-000000000002'],
    )
    await expect(
      setup.query(
        `select id from public.rental_record_payment(
           $1::uuid,3001,'outbound'::public.payment_direction,
           'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
           now(),null,'Exceeds available surplus',$2::uuid
         )`,
        [rentalId, '02643000-0000-4000-8000-000000000003'],
      ),
    ).rejects.toThrow(/only 3000 is available as customer credit/i)
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,3000,'outbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'Refund available surplus',$2::uuid
       )`,
      [rentalId, '02643000-0000-4000-8000-000000000004'],
    )
    await setup.reset()
    const [position] = await setup.query<{
      balance_due_minor: string
      amount_paid_minor: string
      customer_obligation_credit_minor: string
    }>(
      `select balance_due_minor::text,amount_paid_minor::text,customer_obligation_credit_minor::text
         from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const [payments] = await setup.query<{ inbound_minor: string; outbound_minor: string }>(
      `select coalesce(sum(amount_minor) filter(where direction='inbound' and purpose='rental_charge'),0)::text inbound_minor,
              coalesce(sum(amount_minor) filter(where direction='outbound' and purpose='rental_charge'),0)::text outbound_minor
         from public.payments where rental_id=$1::uuid`,
      [rentalId],
    )
    expect(position).toEqual({
      balance_due_minor: '0',
      amount_paid_minor: '9000',
      customer_obligation_credit_minor: '1000',
    })
    expect(payments).toEqual({ inbound_minor: '12000', outbound_minor: '3000' })
  })

  it('preserves a reversed account-payment allocation through concession replacement on PostgreSQL', async () => {
    const { rentalId, invoiceId } = await invoicedRental('02', 10_000)
    const [payment] = await setup.query<{ id: string }>(
      `insert into public.payments
         (organization_id,rental_id,customer_id,direction,method,amount_minor,currency,purpose,paid_at)
       values ($1,null,$2,'inbound','bank_transfer',5000,'USD','rental_charge',now()) returning id`,
      [fixture.organizationId, fixture.customerId],
    )
    await setup.asUser(fixture.ownerId)
    const [allocation] = await setup.query<{ id: string }>(
      `select id from public.payment_allocate($1::uuid,$2::uuid,5000,gen_random_uuid())`,
      [payment!.id, invoiceId],
    )
    await setup.query(
      `select public.payment_allocation_reverse($1::uuid,'Return account payment to customer account')`,
      [allocation!.id],
    )
    await setup.query(
      `select id from public.rental_credit_note_issue(
         $1::uuid,'Standalone customer concession',1000,gen_random_uuid()
       )`,
      [invoiceId],
    )
    await setup.reset()
    await addCharge(setup, fixture.organizationId, rentalId, 2_000)
    await setup.asUser(fixture.ownerId)
    const [preview] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    const [replacement] = await setup.query<{ id: string }>(
      `select id from public.rental_invoice_reissue_confirm(
         $1::uuid,'Additional charge after allocation reversal',gen_random_uuid(),$2::uuid
       )`,
      [rentalId, preview!.preview.quote_id],
    )
    await setup.reset()
    const [allocationFacts] = await setup.query<{ rows: number; net_minor: string }>(
      `select count(*)::int rows,app.payment_allocated_minor($1::uuid)::text net_minor
         from public.payment_allocations where payment_id=$1::uuid`,
      [payment!.id],
    )
    const [invoice] = await setup.query<{
      total_minor: string
      customer_credit_applied_minor: string
      outstanding_minor: string
    }>(
      `select i.total_minor::text,i.customer_credit_applied_minor::text,l.outstanding_minor::text
         from public.rental_invoices i join public.invoice_ledger l on l.id=i.id where i.id=$1::uuid`,
      [replacement!.id],
    )
    expect(allocationFacts).toEqual({ rows: 2, net_minor: '0' })
    expect(invoice).toEqual({
      total_minor: '12000',
      customer_credit_applied_minor: '1000',
      outstanding_minor: '11000',
    })
  })

  it('does not recreate refunded surplus when a credited invoice is replaced on PostgreSQL', async () => {
    const { rentalId, invoiceId } = await invoicedRental('03', 10_000)
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,10000,'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'R4 partial refund replacement',$2::uuid
       )`,
      [rentalId, '02645000-0000-4000-8000-000000000001'],
    )
    await setup.query(
      `select id from public.rental_credit_note_issue(
         $1::uuid,'Standalone customer concession',1000,$2::uuid
       )`,
      [invoiceId, '02645000-0000-4000-8000-000000000002'],
    )
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,500,'outbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'Partial refund after standalone credit',null
       )`,
      [rentalId],
    )
    await setup.reset()
    await addCharge(setup, fixture.organizationId, rentalId, 2_000)
    await setup.asUser(fixture.ownerId)
    const [preview] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    const [replacement] = await setup.query<{ id: string }>(
      `select id from public.rental_invoice_reissue_confirm(
         $1::uuid,'New charge after partial refund',gen_random_uuid(),$2::uuid
       )`,
      [rentalId, preview!.preview.quote_id],
    )
    await setup.reset()
    const [rental] = await setup.query<{
      total_minor: string
      customer_obligation_credit_minor: string
      amount_paid_minor: string
      balance_due_minor: string
      deposit_held_minor: string
    }>(
      `select total_minor::text,customer_obligation_credit_minor::text,amount_paid_minor::text,
              balance_due_minor::text,deposit_held_minor::text from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const [invoice] = await setup.query<{
      total_minor: string
      customer_credit_applied_minor: string
      outstanding_minor: string
      settled_minor: string
    }>(
      `select i.total_minor::text,i.customer_credit_applied_minor::text,l.outstanding_minor::text,
              l.settled_minor::text from public.rental_invoices i
         join public.invoice_ledger l on l.id=i.id where i.id=$1::uuid`,
      [replacement!.id],
    )
    expect(rental).toEqual({
      total_minor: '12000',
      customer_obligation_credit_minor: '1000',
      amount_paid_minor: '9500',
      balance_due_minor: '1500',
      deposit_held_minor: '0',
    })
    expect(invoice).toEqual({
      total_minor: '12000',
      customer_credit_applied_minor: '1000',
      outstanding_minor: '1500',
      settled_minor: '9500',
    })
  })

  it('keeps a historical-unknown credit from creating retroactive customer entitlement on PostgreSQL', async () => {
    const { rentalId } = await invoicedRental('06', 10_000)
    await addCharge(setup, fixture.organizationId, rentalId, 2_000)
    await setup.asUser(fixture.ownerId)
    const [preview] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    await setup.query(
      `select id from public.rental_invoice_reissue_confirm(
         $1::uuid,'Synthetic historical credit classification fixture',gen_random_uuid(),$2::uuid
       )`,
      [rentalId, preview!.preview.quote_id],
    )
    await setup.reset()
    await setup.query(
      `update app.rental_credit_provenance
          set intent='historical_unknown',obligation_reduction_minor=0
        where rental_id=$1::uuid and intent='invoice_replacement'`,
      [rentalId],
    )
    const [rental] = await setup.query<{
      total_minor: string
      customer_obligation_credit_minor: string
      balance_due_minor: string
    }>(
      `select total_minor::text,customer_obligation_credit_minor::text,balance_due_minor::text
         from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const [provenance] = await setup.query<{
      intent: string
      obligation_reduction_minor: string
    }>(
      `select intent,obligation_reduction_minor::text from app.rental_credit_provenance
        where rental_id=$1::uuid`,
      [rentalId],
    )
    expect(rental).toEqual({
      total_minor: '12000',
      customer_obligation_credit_minor: '0',
      balance_due_minor: '12000',
    })
    expect(provenance).toEqual({ intent: 'historical_unknown', obligation_reduction_minor: '0' })
  })

  it('rejects an invoice replacement preview after rental payment changes on PostgreSQL', async () => {
    const { rentalId, invoiceId } = await invoicedRental('23', 10_000)
    await addCharge(setup, fixture.organizationId, rentalId, 2_000)
    await setup.asUser(fixture.ownerId)
    const [preview] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1::uuid) preview`,
      [rentalId],
    )
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,1000,'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'Payment after preview',$2::uuid
       )`,
      [rentalId, '02644000-0000-4000-8000-000000000001'],
    )
    await expect(
      setup.query(
        `select id from public.rental_invoice_reissue_confirm(
           $1::uuid,'Stale quote must be refreshed',gen_random_uuid(),$2::uuid
         )`,
        [rentalId, preview!.preview.quote_id],
      ),
    ).rejects.toThrow(/changed after preview/i)
    await setup.reset()
    const [docs] = await setup.query<{ invoices: number; credits: number; live: number }>(
      `select count(*) filter(where kind='invoice')::int invoices,
              count(*) filter(where kind='credit_note')::int credits,
              count(*) filter(where kind='invoice' and status='issued' and
                not exists(select 1 from public.rental_invoices c
                            where c.credits_invoice_id=rental_invoices.id and c.status='issued'))::int live
         from public.rental_invoices where rental_id=$1::uuid`,
      [rentalId],
    )
    expect(docs).toEqual({ invoices: 1, credits: 0, live: 1 })
    const [oldInvoice] = await setup.query<{ id: string; status: string }>(
      `select id,status from public.rental_invoices where id=$1::uuid`,
      [invoiceId],
    )
    expect(oldInvoice).toEqual({ id: invoiceId, status: 'issued' })
  })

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
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select public.rental_adjust_deposit_requirement($1::uuid, 5000, 'Concurrency fixture deposit', false)`,
      [rentalId],
    )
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
    // DR-D R4.3: the replacement refusal moved forward to the preview, which
    // now reaches the same planner asserted above. There is no confirmable
    // quote to obtain, and none is written.
    await expect(
      owner.query(`select public.rental_invoice_reissue_preview($1::uuid) preview`, [rentalId]),
    ).rejects.toThrow(/original frozen tax components/i)
    const [quotes] = await setup.query<{ count: string }>(
      `select count(*)::text as count from app.rental_invoice_reissue_quotes where rental_id = $1`,
      [rentalId],
    )
    expect(quotes!.count).toBe('0')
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

  it('refuses direct early check-out without a quoted schedule and pricing amendment', async () => {
    const rentalId = await addRental(setup, fixture, '29')
    await setup.asUser(fixture.ownerId)
    await expect(
      setup.query(
        `select public.rental_check_out($1::uuid,123456,null,'Unquoted early handover',now())`,
        [rentalId],
      ),
    ).rejects.toThrow(/explicit schedule and pricing amendment preview/i)
    await setup.reset()
    const [rental] = await setup.query<{ status: string; picked_up_at: string | null }>(
      `select status,picked_up_at from public.rentals where id=$1`,
      [rentalId],
    )
    expect(rental).toEqual({ status: 'reserved', picked_up_at: null })
  })

  it.each([
    { label: '17', reprice: false, baseDailyRateMinor: null, expectedTotal: 5_000 },
    { label: '18', reprice: true, baseDailyRateMinor: 5_000, expectedTotal: 10_000 },
    { label: '18a', reprice: true, baseDailyRateMinor: 7_250, expectedTotal: 14_500 },
  ])(
    'requires an explicit early-handover price choice and commits the matching total on PostgreSQL (reprice=$reprice)',
    async ({ label, reprice, baseDailyRateMinor, expectedTotal }) => {
      const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
      const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
      const { rentalId } = await earlyHandoverRental(label, scheduledStart, scheduledEnd)
      const handoverAt = new Date(Date.now() - 60 * 1000)
      await addCharge(setup, fixture.organizationId, rentalId, 5_000)

      await setup.asUser(fixture.ownerId)
      const [quote] = await setup.query<{
        preview: {
          quote_id: string
          reprice: boolean
          original_billable_days: number
          revised_billable_days: number
          original_total_minor: number
          revised_total_minor: number
          base_daily_rate_minor: number | null
          original_base_hire_minor: number
          revised_base_hire_minor: number
          original_settlement: { outstanding_minor: number }
          revised_settlement: { outstanding_minor: number }
          protection_accepted: boolean
        }
      }>(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,$3,5000,null,'Explicit early-handover pricing choice',false,$4
         ) preview`,
        [rentalId, handoverAt.toISOString(), reprice, baseDailyRateMinor],
      )
      expect(quote!.preview).toMatchObject({
        reprice,
        original_billable_days: 1,
        revised_billable_days: 2,
        original_total_minor: 5_000,
        revised_total_minor: expectedTotal,
        base_daily_rate_minor: baseDailyRateMinor,
        original_base_hire_minor: 5_000,
        revised_base_hire_minor: reprice ? expectedTotal : 5_000,
        original_settlement: { outstanding_minor: 5_000 },
        revised_settlement: { outstanding_minor: expectedTotal },
        protection_accepted: false,
      })
      const [unchanged] = await setup.query<{
        status: string
        starts_at: string
        total_minor: string
      }>(`select status,starts_at::text,total_minor::text from public.rentals where id=$1::uuid`, [
        rentalId,
      ])
      expect(unchanged!.status).toBe('reserved')
      expect(unchanged!.total_minor).toBe('5000')
      expect(new Date(unchanged!.starts_at).toISOString()).toBe(scheduledStart.toISOString())

      if (baseDailyRateMinor === 7_250) {
        // A catalogue edit after the quote cannot silently replace the rate
        // explicitly accepted by this quote.
        await setup.query(
          `update public.vehicles set daily_rate_minor=9900
            where id=(select vehicle_id from public.rentals where id=$1::uuid)`,
          [rentalId],
        )
      }

      await setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
        quote!.preview.quote_id,
      ])
      await setup.reset()
      const [committed] = await setup.query<{
        status: string
        starts_at: string
        picked_up_at: string
        billable_days: number
        total_minor: string
        daily_rate_minor: string
      }>(
        `select status,starts_at::text,picked_up_at::text,billable_days,total_minor::text,daily_rate_minor::text
           from public.rentals where id=$1::uuid`,
        [rentalId],
      )
      expect(committed).toMatchObject({
        status: 'active',
        billable_days: 2,
        total_minor: String(expectedTotal),
        daily_rate_minor: String(baseDailyRateMinor ?? 5_000),
      })
      expect(new Date(committed!.starts_at).toISOString()).toBe(handoverAt.toISOString())
      expect(new Date(committed!.picked_up_at).toISOString()).toBe(handoverAt.toISOString())
    },
  )

  it('rejects incomplete or out-of-range early-handover rates without persisting a quote on PostgreSQL', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const { rentalId } = await earlyHandoverRental('18b', scheduledStart, scheduledEnd)
    await setup.asUser(fixture.ownerId)

    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,false,5000,null,'Rate supplied for keep choice',false,$3::bigint
         )`,
        [rentalId, handoverAt.toISOString(), 5_000],
      ),
    ).rejects.toThrow(/choose to keep the agreed hire or enter a valid daily rate/i)

    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,true,5000,null,'Missing repricing amount',false,null
         )`,
        [rentalId, handoverAt.toISOString()],
      ),
    ).rejects.toThrow(/choose to keep the agreed hire or enter a valid daily rate/i)

    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,true,5000,null,'Negative repricing amount',false,-1
         )`,
        [rentalId, handoverAt.toISOString()],
      ),
    ).rejects.toThrow(/choose to keep the agreed hire or enter a valid daily rate/i)

    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,true,5000,null,'Out-of-range repricing amount',false,9223372036854775807
         )`,
        [rentalId, handoverAt.toISOString()],
      ),
    ).rejects.toThrow(/supported monetary range/i)

    await setup.reset()
    const [after] = await setup.query<{
      status: string
      total_minor: string
      starts_at: string
      quote_count: number
    }>(
      `select r.status,r.total_minor::text,r.starts_at::text,
              (select count(*)::int from app.rental_early_handover_quotes q where q.rental_id=r.id) quote_count
         from public.rentals r where r.id=$1::uuid`,
      [rentalId],
    )
    expect(after).toMatchObject({ status: 'reserved', total_minor: '0', quote_count: 0 })
    expect(new Date(after!.starts_at).toISOString()).toBe(scheduledStart.toISOString())
  })

  it('previews existing standalone credit and payment surplus before and after early handover on PostgreSQL', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const { rentalId } = await earlyHandoverRental('18c', scheduledStart, scheduledEnd)
    await addCharge(setup, fixture.organizationId, rentalId, 10_000)
    const [invoice] = await setup.query<{ id: string }>(
      `select id from public.rental_invoice_issue($1::uuid,null)`,
      [rentalId],
    )
    const paymentKey = crypto.randomUUID()
    const creditKey = crypto.randomUUID()
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select id from public.rental_record_payment(
         $1::uuid,10000,'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,'cash'::public.payment_method,
         now(),null,'Early-handover settlement preview',$2::uuid
       )`,
      [rentalId, paymentKey],
    )
    await setup.query(
      `select id from public.rental_credit_note_issue(
         $1::uuid,'Standalone customer concession',1000,$2::uuid
       )`,
      [invoice!.id, creditKey],
    )
    const [quote] = await setup.query<{
      preview: {
        quote_id: string
        original_settlement: Record<string, number>
        revised_settlement: Record<string, number>
        credit_note_tax_facts: unknown[]
      }
    }>(
      `select public.rental_early_handover_preview(
         $1::uuid,$2::timestamptz,false,5000,null,'Existing credit and payment surplus',false,null
       ) preview`,
      [rentalId, handoverAt.toISOString()],
    )
    expect(quote!.preview.original_settlement).toMatchObject({
      rental_charges_minor: 10_000,
      customer_credit_minor: 1_000,
      adjusted_obligation_minor: 9_000,
      payments_minor: 10_000,
      outstanding_minor: 0,
      available_customer_credit_minor: 1_000,
    })
    expect(quote!.preview.revised_settlement).toEqual(quote!.preview.original_settlement)
    expect(quote!.preview.credit_note_tax_facts).toHaveLength(1)
    await setup.asUser(fixture.ownerId)
    await setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
      quote!.preview.quote_id,
    ])
    const [after] = await setup.query<{
      status: string
      total_minor: string
      customer_obligation_credit_minor: string
      amount_paid_minor: string
      balance_due_minor: string
    }>(
      `select status,total_minor::text,customer_obligation_credit_minor::text,
              amount_paid_minor::text,balance_due_minor::text
         from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    expect(after).toEqual({
      status: 'active',
      total_minor: '10000',
      customer_obligation_credit_minor: '1000',
      amount_paid_minor: '10000',
      balance_due_minor: '-1000',
    })
  })

  it('binds early-handover quotes to the actor, expiration, and current rental facts on PostgreSQL', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const { rentalId } = await earlyHandoverRental('19', scheduledStart, scheduledEnd)
    await setup.asUser(fixture.ownerId)
    const [quote] = await setup.query<{ preview: { quote_id: string } }>(
      `select public.rental_early_handover_preview(
         $1::uuid,$2::timestamptz,false,5000,null,'Early-handover quote binding',false
       , null) preview`,
      [rentalId, handoverAt.toISOString()],
    )
    await setup.reset()

    const [stranger] = await setup.query<{ id: string }>(
      `insert into auth.users(email,raw_user_meta_data)
       values($1,'{"full_name":"Unrelated User"}'::jsonb) returning id`,
      [`r4-quote-stranger-${crypto.randomUUID()}@concurrency.invalid`],
    )
    const wrongActor = await world.open()
    await wrongActor.asUser(stranger!.id)
    await expect(
      wrongActor.query(`select public.rental_early_handover_confirm($1::uuid)`, [
        quote!.preview.quote_id,
      ]),
    ).rejects.toThrow(/expired or access denied/i)
    await wrongActor.end()

    await setup.query(
      `update app.rental_early_handover_quotes
          set created_at=clock_timestamp()-interval '16 minutes'
        where id=$1::uuid`,
      [quote!.preview.quote_id],
    )
    await setup.asUser(fixture.ownerId)
    await expect(
      setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
        quote!.preview.quote_id,
      ]),
    ).rejects.toThrow(/expired or access denied/i)
    await setup.reset()

    const [freshQuote] = await setup.asUser(fixture.ownerId).then(() =>
      setup.query<{ preview: { quote_id: string } }>(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,false,5000,null,'Stale early-handover quote',false
         , null) preview`,
        [rentalId, handoverAt.toISOString()],
      ),
    )
    await setup.reset()
    await addCharge(setup, fixture.organizationId, rentalId, 2_500)
    await setup.asUser(fixture.ownerId)
    await expect(
      setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
        freshQuote!.preview.quote_id,
      ]),
    ).rejects.toThrow(/changed after preview/i)
    await setup.reset()
    const [unchanged] = await setup.query<{
      status: string
      starts_at: string
      picked_up_at: string | null
    }>(`select status,starts_at::text,picked_up_at::text from public.rentals where id=$1::uuid`, [
      rentalId,
    ])
    expect(unchanged!.status).toBe('reserved')
    expect(new Date(unchanged!.starts_at).toISOString()).toBe(scheduledStart.toISOString())
    expect(unchanged!.picked_up_at).toBeNull()
  })

  it('rejects an early handover that conflicts with another reservation without partial changes on PostgreSQL', async () => {
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const { rentalId, vehicleId } = await earlyHandoverRental('20', scheduledStart, scheduledEnd)
    await earlyHandoverRental(
      '21',
      new Date(handoverAt.getTime() - 60 * 60 * 1000),
      new Date(handoverAt.getTime() + 60 * 60 * 1000),
      vehicleId,
    )
    await setup.asUser(fixture.ownerId)
    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,false,5000,null,'Conflicting early handover',false
         , null)`,
        [rentalId, handoverAt.toISOString()],
      ),
    ).rejects.toThrow(/vehicle is not available/i)
    await setup.reset()
    const [rental] = await setup.query<{
      status: string
      starts_at: string
      picked_up_at: string | null
    }>(`select status,starts_at::text,picked_up_at::text from public.rentals where id=$1::uuid`, [
      rentalId,
    ])
    expect(rental!.status).toBe('reserved')
    expect(new Date(rental!.starts_at).toISOString()).toBe(scheduledStart.toISOString())
    expect(rental!.picked_up_at).toBeNull()
  })

  it('reprices accepted full-duration protection while preserving per-rental and per-unit products on PostgreSQL', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const { rentalId } = await earlyHandoverRental('24', scheduledStart, scheduledEnd)
    const productDefinitions = [
      {
        key: 'protection',
        name: 'R4 full-duration protection',
        category: 'insurance',
        price: 2_500,
        basis: 'per_day',
        lifecycle: 'full_duration_protection',
      },
      {
        key: 'perRental',
        name: 'R4 per-rental service',
        category: 'other',
        price: 4_000,
        basis: 'per_rental',
        lifecycle: 'standard',
      },
      {
        key: 'perUnit',
        name: 'R4 per-unit equipment',
        category: 'other',
        price: 1_200,
        basis: 'per_unit',
        lifecycle: 'standard',
      },
    ] as const
    const products: Record<(typeof productDefinitions)[number]['key'], string> = {
      protection: '',
      perRental: '',
      perUnit: '',
    }

    await setup.asUser(fixture.ownerId)
    for (const product of productDefinitions) {
      const [created] = await setup.query<{ id: string }>(
        `select public.optional_product_create(
           $1::uuid,$2,null,$3::public.rental_charge_kind,$4::bigint,
           'USD'::public.currency_code,$5,$6,'{}'::uuid[]
         ) id`,
        [
          fixture.organizationId,
          product.name,
          product.category,
          product.price,
          product.basis,
          product.lifecycle,
        ],
      )
      products[product.key] = created!.id
    }
    await setup.reset()
    await addCharge(setup, fixture.organizationId, rentalId, 5_000)
    await setup.asUser(fixture.ownerId)
    for (const product of productDefinitions) {
      await setup.query(
        `select public.rental_add_optional_product(
           $1::uuid,$2::uuid,$3::integer,$4::bigint,'{}'::uuid[],gen_random_uuid()
         )`,
        [rentalId, products[product.key], product.key === 'perUnit' ? 2 : 1, product.price],
      )
    }
    const [preview] = await setup.query<{
      result: {
        quote_id: string
        original_billable_days: number
        revised_billable_days: number
        protection_accepted: boolean
      }
    }>(
      `select public.rental_early_handover_preview(
         $1::uuid,$2::timestamptz,false,5000,null,'Full-duration protection early handover',false
       , null) result`,
      [rentalId, handoverAt.toISOString()],
    )
    expect(preview!.result).toMatchObject({
      original_billable_days: 1,
      revised_billable_days: 2,
      protection_accepted: true,
    })
    await setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
      preview!.result.quote_id,
    ])
    await setup.reset()

    const activeProducts = await setup.query<{
      product_id: string
      pricing_basis: string
      lifecycle_class: string
      quantity: number
      amount_minor: string
      reversals: number
    }>(
      `select f.product_id,f.pricing_basis,f.lifecycle_class,f.quantity,l.amount_minor::text,
              (select count(*)::int from public.rental_line_items rev where rev.reverses_line_item_id=l.id) reversals
         from public.rental_line_item_optional_products f
         join public.rental_line_items l on l.id=f.line_item_id
        where f.rental_id=$1::uuid and not exists(
          select 1 from public.rental_line_items rev where rev.reverses_line_item_id=l.id
        ) order by f.pricing_basis`,
      [rentalId],
    )
    const [rental] = await setup.query<{ total_minor: string; status: string }>(
      `select total_minor::text,status from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const byProduct = new Map(activeProducts.map((row) => [row.product_id, row]))
    expect(byProduct.get(products.protection)).toMatchObject({
      pricing_basis: 'per_day',
      lifecycle_class: 'full_duration_protection',
      quantity: 2,
      amount_minor: '5000',
    })
    expect(byProduct.get(products.perRental)).toMatchObject({
      pricing_basis: 'per_rental',
      quantity: 1,
      amount_minor: '4000',
    })
    expect(byProduct.get(products.perUnit)).toMatchObject({
      pricing_basis: 'per_unit',
      quantity: 2,
      amount_minor: '2400',
    })
    expect(activeProducts).toHaveLength(3)
    expect(rental).toEqual({ total_minor: '16400', status: 'active' })

    const extensionEnd = new Date(scheduledEnd.getTime() + 24 * 60 * 60 * 1000)
    await setup.asUser(fixture.ownerId)
    const [extensionQuote] = await setup.query<{
      preview: {
        quote_id: string
        revised_total_minor: number
        additional_products: Array<{ pricing_basis: string; amount_minor: number }>
      }
    }>(
      `select public.rental_extension_preview($1::uuid,$2::timestamptz,5000,'Early-handover extension') preview`,
      [rentalId, extensionEnd.toISOString()],
    )
    expect(extensionQuote!.preview).toMatchObject({
      revised_total_minor: 23_900,
      additional_products: [{ pricing_basis: 'per_day', amount_minor: 2_500 }],
    })
    await setup.query(`select public.rental_extension_confirm($1::uuid)`, [
      extensionQuote!.preview.quote_id,
    ])
    await setup.reset()
    const [extended] = await setup.query<{ total_minor: string; billable_days: number }>(
      `select total_minor::text,billable_days from public.rentals where id=$1::uuid`,
      [rentalId],
    )
    const extendedProducts = await setup.query<{
      product_id: string
      amount_minor: string
    }>(
      `select f.product_id,sum(l.amount_minor)::text amount_minor
         from public.rental_line_item_optional_products f
         join public.rental_line_items l on l.id=f.line_item_id
        where f.rental_id=$1::uuid and not exists(
          select 1 from public.rental_line_items rev where rev.reverses_line_item_id=l.id
        ) group by f.product_id`,
      [rentalId],
    )
    const extendedAmounts = new Map(
      extendedProducts.map((row) => [row.product_id, row.amount_minor]),
    )
    expect(extended).toEqual({ total_minor: '23900', billable_days: 3 })
    expect(extendedAmounts.get(products.protection)).toBe('7500')
    expect(extendedAmounts.get(products.perRental)).toBe('4000')
    expect(extendedAmounts.get(products.perUnit)).toBe('2400')
  })

  it('blocks early handover during scheduled vehicle maintenance on PostgreSQL', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(scheduledStart.getTime() + 23 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)
    const { rentalId, vehicleId } = await earlyHandoverRental('25', scheduledStart, scheduledEnd)
    await setup.asUser(fixture.ownerId)
    await setup.query(
      `select public.maintenance_create(
         p_organization_id => $1::uuid,
         p_vehicle_id => $2::uuid,
         p_title => 'R4 early-handover maintenance conflict',
         p_category => 'vehicle_inspection'::public.maintenance_category,
         p_scheduled_start => $3::timestamptz,
         p_expected_completion => $4::timestamptz
       )`,
      [
        fixture.organizationId,
        vehicleId,
        new Date(handoverAt.getTime() - 60 * 60 * 1000).toISOString(),
        scheduledStart.toISOString(),
      ],
    )
    await expect(
      setup.query(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,false,5000,null,'Maintenance conflict',false
         , null)`,
        [rentalId, handoverAt.toISOString()],
      ),
    ).rejects.toThrow(/vehicle is not available/i)
    await setup.reset()
    const [rental] = await setup.query<{
      status: string
      starts_at: string
      picked_up_at: string | null
    }>(`select status,starts_at::text,picked_up_at::text from public.rentals where id=$1::uuid`, [
      rentalId,
    ])
    expect(rental!.status).toBe('reserved')
    expect(new Date(rental!.starts_at).toISOString()).toBe(scheduledStart.toISOString())
    expect(rental!.picked_up_at).toBeNull()
  })

  it('issues an early-handover agreement only when the accepted quote explicitly requests it', async () => {
    const scheduledStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const scheduledEnd = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    const handoverAt = new Date(Date.now() - 60 * 1000)

    for (const [label, issueAgreement] of [
      ['30', false],
      ['31', true],
    ] as const) {
      const { rentalId } = await earlyHandoverRental(label, scheduledStart, scheduledEnd)
      await setup.asUser(fixture.ownerId)
      await addCharge(setup, fixture.organizationId, rentalId, 5_000)
      await setup.asUser(fixture.ownerId)
      const [before] = await setup.query<{ count: number }>(
        `select count(*)::int as count from public.rental_contracts where rental_id=$1::uuid`,
        [rentalId],
      )
      const [quote] = await setup.query<{ preview: { quote_id: string } }>(
        `select public.rental_early_handover_preview(
           $1::uuid,$2::timestamptz,false,5000,null,'Agreement sequencing', $3
         , null) preview`,
        [rentalId, handoverAt.toISOString(), issueAgreement],
      )
      const [duringPreview] = await setup.query<{ count: number }>(
        `select count(*)::int as count from public.rental_contracts where rental_id=$1::uuid`,
        [rentalId],
      )
      expect(duringPreview!.count).toBe(before!.count)

      await setup.query(`select public.rental_early_handover_confirm($1::uuid)`, [
        quote!.preview.quote_id,
      ])
      await setup.reset()
      const contracts = await setup.query<{
        version: number
        snapshot: { pricing?: { total_minor?: number }; rental?: { starts_at?: string } }
      }>(
        `select version,snapshot from public.rental_contracts where rental_id=$1::uuid order by version`,
        [rentalId],
      )
      expect(contracts).toHaveLength(issueAgreement ? 1 : 0)
      if (issueAgreement) {
        expect(contracts[0]!.version).toBe(1)
        expect(contracts[0]!.snapshot.pricing?.total_minor).toBe(5_000)
      }
    }
  })

  it('commits a concurrent early-handover quote once and keeps the schedule atomic', async () => {
    const startsAtDate = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const endsAtDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    const endsAt = endsAtDate.toISOString()
    const { rentalId } = await earlyHandoverRental('28', startsAtDate, endsAtDate)
    const handoverAt = new Date(Date.now() - 60 * 1000).toISOString()
    const quoteSession = await world.open()
    await quoteSession.asUser(fixture.ownerId)
    const [quote] = await quoteSession.query<{ preview: { quote_id: string } }>(
      `select public.rental_early_handover_preview(
         $1::uuid,$2::timestamptz,false,123456,null,'Concurrent early handover',false
       , null) preview`,
      [rentalId, handoverAt],
    )
    await quoteSession.end()

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)
    const results = await Promise.allSettled([
      a.query(`select (r).id from (select public.rental_early_handover_confirm($1::uuid) r) x`, [
        quote!.preview.quote_id,
      ]),
      b.query(`select (r).id from (select public.rental_early_handover_confirm($1::uuid) r) x`, [
        quote!.preview.quote_id,
      ]),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const [after] = await setup.query<{
      starts_at: string
      ends_at: string
      picked_up_at: string | null
      status: string
    }>(
      `select starts_at::text,ends_at::text,picked_up_at::text,status from public.rentals where id=$1`,
      [rentalId],
    )
    expect(new Date(after!.starts_at).toISOString()).toBe(handoverAt)
    expect(new Date(after!.ends_at).toISOString()).toBe(endsAt)
    expect(after!.picked_up_at).not.toBeNull()
    expect(after!.status).not.toBe('reserved')
    await a.end()
    await b.end()
  })
  it('keeps the untaxed Airport Delivery through a mixed-tax amendment and extension', async () => {
    await setup.reset()
    const agency = await seedFixture(setup, 'uat45')
    await subscribeFixture(setup, agency.organizationId)
    await setup.asUser(agency.ownerId)
    const [tax] = await setup.query<{ vat: string; gst: string }>(
      `select public.organization_tax_create($1,'vat','VAT',200000,'VAT-UAT') vat,
              public.organization_tax_create($1,'gst','GST',130000,'GST-UAT') gst`,
      [agency.organizationId],
    )
    const { vat, gst } = tax!
    const day = 86_400_000
    const start = Date.now() + day / 2
    const [rental] = await setup.query<{ id: string }>(
      `select id from public.rental_create_taxed(
      $1,$2,$2,$3::timestamptz,$4::timestamptz,3,$5::uuid[],p_daily_rate_minor=>6500,p_confirm=>true)`,
      [
        agency.vehicleId,
        agency.customerId,
        new Date(start).toISOString(),
        new Date(start + 3 * day).toISOString(),
        [vat],
      ],
    )
    const id = rental!.id
    for (const [name, basis, price, quantity, taxes] of [
      ['Airport Delivery', 'per_rental', 5000, 1, []],
      ['Rear-facing Child Seat', 'per_unit', 1500, 2, [gst]],
      ['Additional Driver', 'per_rental', 3000, 1, [gst, vat]],
      ['Booster Seat', 'per_day', 500, 1, [vat]],
    ] as const) {
      const [product] = await setup.query<{ id: string }>(
        `select public.optional_product_create(
        $1,$2,null,'other',$3::bigint,'USD',$4,'standard',$5::uuid[]) id`,
        [agency.organizationId, name, price, basis, [...taxes]],
      )
      await setup.query(
        `select public.rental_add_optional_product($1,$2,$3,$4,
        array(select v.id from unnest($5::uuid[]) with ordinality t(id,n)
              join public.organization_tax_versions v on t.id=v.tax_id where v.effective_to is null order by t.n),
        gen_random_uuid())`,
        [id, product!.id, quantity, price, [...taxes]],
      )
    }
    await setup.query(`select id from public.rental_invoice_issue($1,null)`, [id])
    const [preview] = await setup.query<{
      q: {
        quote_id: string
        original_total_minor: number
        original_tax_minor: number
        revised_total_minor: number
        revised_tax_minor: number
        revised_tax_facts: { components: { display_name: string; tax_minor: number }[] }
        optional_products: { description: string; taxes: unknown; amount_minor: number }[]
      }
    }>(
      `select public.rental_early_handover_preview(
      $1,now()-interval '1 minute',false,54375,60::smallint,null,true,null) q`,
      [id],
    )
    await writeEvidence('real-preview.json', preview!.q)
    expect(preview!.q).toMatchObject({
      original_total_minor: 37580,
      revised_total_minor: 38180,
      financial_change_minor: 600,
      original_base_hire_minor: 19500,
      revised_base_hire_minor: 19500,
      original_subtotal_minor: 19500,
      revised_subtotal_minor: 19500,
      original_tax_minor: 5580,
      revised_tax_minor: 5680,
    })
    expect(preview!.q.revised_tax_facts.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ display_name: 'GST', tax_minor: 780 }),
        expect.objectContaining({ display_name: 'VAT', tax_minor: 4900 }),
      ]),
    )
    // Airport Delivery carries no tax rows, so the preview's per-product
    // aggregate is SQL NULL rather than an empty array. That null IS the
    // contract -- it is what the browser parser normalises, and what used to
    // reach `.map()` -- so it is asserted rather than tolerated.
    expect(preview!.q.optional_products).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          description: 'Airport Delivery',
          taxes: null,
          amount_minor: 5000,
        }),
      ]),
    )
    // The Booster Seat is the only per-day item, so it is the only line that
    // moves: three days at $5.00 becomes four at $20.00 while every per-rental
    // and per-unit line holds. Its description carries a "revised duration"
    // suffix, so it is found by prefix rather than by an exact string that
    // presentation wording could change underneath the test.
    const booster = preview!.q.optional_products.find((row) =>
      row.description.startsWith('Booster Seat'),
    )
    expect(booster?.amount_minor).toBe(2000)
    // `subtotal_minor` is the HIRE subtotal, not net charges: it reads 19500 on
    // both sides because the agreed hire price is preserved. An earlier draft of
    // this test read it as base-plus-products and expected 32000/32500, which the
    // RPC never promised. Net charges are therefore asserted where they are
    // genuinely expressed -- total less tax -- so the $320.00 -> $325.00 movement
    // in the UAT-01 scenario is still pinned, and only the Booster Seat (the one
    // per-day item) moves it.
    expect(preview!.q.original_total_minor - preview!.q.original_tax_minor).toBe(32000)
    expect(preview!.q.revised_total_minor - preview!.q.revised_tax_minor).toBe(32500)
    await setup.query(`select public.rental_early_handover_confirm($1)`, [preview!.q.quote_id])
    const [committed] = await setup.query(
      `select r.total_minor::int gross,r.tax_minor::int tax,r.billable_days,
      (c.snapshot->'pricing'->>'total_minor')::int agreement from public.rentals r join public.rental_contracts c on c.rental_id=r.id where r.id=$1`,
      [id],
    )
    expect(committed).toEqual({ gross: 38180, tax: 5680, billable_days: 4, agreement: 38180 })
    const [replace] = await setup.query<{ qid: string }>(
      `select public.rental_invoice_reissue_preview($1)->>'quote_id' qid`,
      [id],
    )
    const [issued] = await setup.query(
      `select total_minor::int gross from public.rental_invoice_reissue_confirm($1,'UAT additional day',gen_random_uuid(),$2)`,
      [id, replace!.qid],
    )
    expect(issued).toEqual({ gross: 38180 })
    const [extension] = await setup.query<{ q: { quote_id: string } }>(
      `select public.rental_extension_preview($1,$2,6500,'UAT extension') q`,
      [id, new Date(start + 4 * day).toISOString()],
    )
    await writeEvidence('real-extension.json', extension!.q)
    expect(extension!.q).toMatchObject({
      additional_products: [{ amount_minor: 500 }],
      revised_total_minor: 46580,
    })
    await setup.query(`select public.rental_extension_confirm($1)`, [extension!.q.quote_id])
    expect(
      await setup.query(
        `select total_minor::int gross,billable_days from public.rentals where id=$1`,
        [id],
      ),
    ).toEqual([{ gross: 46580, billable_days: 5 }])
    await setup.reset()
  })
})
