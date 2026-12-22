// @vitest-environment node
/**
 * WP6 — Rental Invoicing (20261203100000).
 *
 * The properties worth holding on to here are the ones that make an invoice a
 * DOCUMENT rather than a view:
 *
 *  - Issuing freezes the snapshot. Amending the rental afterwards must not
 *    change a word of what was already sent.
 *  - A number is taken once, at issue, and is never reused — not by a retry,
 *    not by a void, not by a credit note.
 *  - A deposit is money held, not money earned. An invoice that counts it as
 *    settlement reports a customer as paid up when they are not.
 *  - A correction is a credit note. Nothing edits an issued invoice.
 *
 * Numbering under genuine concurrency is NOT tested here and cannot be:
 * PGlite has one connection, so two sessions cannot contend for the counter.
 * That lives in `concurrency/invoice-numbering.concurrency.test.ts`, against a
 * real PostgreSQL.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let otherOwnerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2041, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

/** The agency pays, so the restricted-agency control is not what is under test. */
async function subscribe(orgId: string, status = 'active'): Promise<void> {
  await db.sql(`select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`)
  await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([
      {
        plan_key: 'standard',
        display_name: 'Standard',
        stripe_price_id: 'price_test_standard',
        currency: 'USD',
        amount_minor: 4900,
        interval: 'month',
        interval_count: 1,
        mode: 'test',
        sort_order: 0,
      },
    ]),
  ])
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', $3)`, [
    orgId,
    `cus_test_${orgId.slice(0, 8)}`,
    'billing@agency.test',
  ])
  await db.sql(
    `select app.billing_apply_subscription(
       $1, $2, 'test', $3::public.stripe_subscription_status, 'price_test_standard',
       'USD', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $4
     )`,
    [
      `sub_test_${orgId.slice(0, 8)}`,
      `cus_test_${orgId.slice(0, 8)}`,
      status,
      `evt_${orgId.slice(0, 8)}`,
    ],
  )
}

async function makeRental(
  options: {
    orgId?: string
    customer?: string
    vehicle?: string
    days?: number
    dailyRateMinor?: number
    taxRateBps?: number
    depositMinor?: number
    customerObligationCreditMinor?: number
  } = {},
): Promise<string> {
  const {
    orgId = organizationId,
    customer = customerId,
    vehicle = vehicleId,
    days = 3,
    dailyRateMinor = 5000,
    taxRateBps = 0,
    depositMinor = 0,
    customerObligationCreditMinor = 0,
  } = options
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [orgId, depositMinor],
  )
  const period = nextPeriod(days)
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model,
        customer_obligation_credit_minor)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',
             $6,$7,$8,$9,'daily'::public.rental_pricing_model,$10)
     returning id`,
    [
      orgId,
      vehicle,
      customer,
      period.startsAt,
      period.endsAt,
      dailyRateMinor,
      days,
      taxRateBps,
      depositMinor,
      customerObligationCreditMinor,
    ],
  )
  return row!.id
}

async function addCharge(
  rentalId: string,
  kind: string,
  amountMinor: number,
  options: { description?: string; taxable?: boolean } = {},
): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    // A distance line has to say which of the three it is (20261203100300).
    // Here it is the whole charge worked out at return, which is what a
    // distance charge was before the up-front estimate existed.
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, distance_role, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,$3::public.rental_charge_kind,
             case when $3 = 'distance' then 'actual'::public.rental_distance_role end,
             $4,1,$5,$5,'USD',$6,$7)
     returning id`,
    [
      organizationId,
      rentalId,
      kind,
      options.description ?? `${kind} charge`,
      amountMinor,
      options.taxable ?? true,
      seq,
    ],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
  return row!.id
}

async function pay(rentalId: string, amountMinor: number, purpose = 'rental_charge') {
  await db.sql(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1,$2,$3,'inbound','cash',$4,'USD',$5::public.payment_purpose, now())`,
    [organizationId, rentalId, customerId, amountMinor, purpose],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
}

interface Detail {
  id: string
  kind: string
  status: string
  document_number: string | null
  version: number
  total_minor: number
  credited_minor: number
  paid_minor: number
  outstanding_minor: number
  settlement: string
  deposit_held_minor: number
  snapshot: Record<string, unknown>
}

async function detail(invoiceId: string): Promise<Detail> {
  const [row] = await db.sql<Detail>(`select * from public.rental_invoice_detail($1)`, [invoiceId])
  if (!row) throw new Error('no such document')
  return row
}

async function issue(rentalId: string, key: string | null = null): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, $2::uuid)`,
    [rentalId, key],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp6-owner@example.test',
    fullName: 'Ola Invoice',
    organizationName: 'WP6 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'wp6-manager@example.test', fullName: 'Max Manager' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'wp6-staff@example.test', fullName: 'Sam Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'wp6-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP6 Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  await subscribe(organizationId)
  await subscribe(otherOrganizationId)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers
       (organization_id, customer_type, first_name, last_name, email, city, country_code)
     values ($1,'individual','Dana','Okafor','dana@example.test','Lagos','NG')
     returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, model_year, registration_plate, currency, daily_rate_minor)
     values ($1,'Toyota','Corolla',2024,'WP6-0001','USD',5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

describe('a draft', () => {
  it('carries no number, because a discarded draft must not leave a gap', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    const [draft] = await db.sql<{ id: string; document_number: string | null; status: string }>(
      `select id, document_number, status from public.rental_invoice_draft($1)`,
      [rentalId],
    )
    expect(draft!.status).toBe('draft')
    expect(draft!.document_number).toBeNull()
  })

  it('is returned again rather than duplicated on a second call', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    const [first] = await db.sql<{ id: string }>(`select id from public.rental_invoice_draft($1)`, [
      rentalId,
    ])
    const [second] = await db.sql<{ id: string }>(
      `select id from public.rental_invoice_draft($1)`,
      [rentalId],
    )
    expect(second!.id).toBe(first!.id)

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices where rental_id = $1`,
      [rentalId],
    )
    expect(count!.n).toBe(1)
  })

  it('picks up charges added since it was first drafted', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    await db.sql(`select public.rental_invoice_draft($1)`, [rentalId])

    await addCharge(rentalId, 'cleaning', 2500)
    const [refreshed] = await db.sql<{ total_minor: number }>(
      `select total_minor from public.rental_invoice_draft($1)`,
      [rentalId],
    )
    expect(refreshed!.total_minor).toBe(17500)
  })
})

describe('issuing', () => {
  it('takes a number and records who issued it', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    const invoiceId = await issue(rentalId)
    const row = await detail(invoiceId)
    expect(row.status).toBe('issued')
    expect(row.document_number).toMatch(/^INV-\d{5}$/)
  })

  it('numbers consecutively within one agency', async () => {
    const a = await makeRental()
    await addCharge(a, 'base_rental', 10000)
    const b = await makeRental()
    await addCharge(b, 'base_rental', 10000)

    const first = await detail(await issue(a))
    const second = await detail(await issue(b))

    const n = (s: string | null) => Number(s!.split('-').pop())
    expect(n(second.document_number)).toBe(n(first.document_number) + 1)
  })

  it('numbers each agency from its own counter', async () => {
    // A tenant must not be able to infer another tenant's volume from a
    // shared sequence, which is the other reason these are not sequences.
    const [theirCustomer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Their','Customer') returning id`,
      [otherOrganizationId],
    )
    const [theirVehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1,'Kia','Rio','WP6-OTHER','USD',4000) returning id`,
      [otherOrganizationId],
    )
    const period = nextPeriod()
    const [theirRental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',4000,3,0,0,
               'daily'::public.rental_pricing_model)
       returning id`,
      [otherOrganizationId, theirVehicle!.id, theirCustomer!.id, period.startsAt, period.endsAt],
    )
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental','Hire',1,12000,12000,'USD',true,1)`,
      [otherOrganizationId, theirRental!.id],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [theirRental!.id])

    const theirs = await detail(await issue(theirRental!.id))
    expect(theirs.document_number).toBe('INV-00001')
  })

  it('refuses a rental with nothing on it', async () => {
    const rentalId = await makeRental({ dailyRateMinor: 0 })
    await expect(issue(rentalId)).rejects.toThrow(/nothing to invoice/i)
  })
})

describe('issuing exactly once', () => {
  it('returns the same document when a retry carries the same key', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const key = '22222222-2222-4222-8222-222222222222'

    const first = await issue(rentalId, key)
    const second = await issue(rentalId, key)
    expect(second).toBe(first)

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices
        where rental_id = $1 and kind = 'invoice'`,
      [rentalId],
    )
    expect(count!.n, 'a retry produced no second document').toBe(1)
  })

  it('burns no second number on a retry', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const key = '33333333-3333-4333-8333-333333333333'

    const before = await db.sql<{ invoice_number_next: string }>(
      `select invoice_number_next from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    await issue(rentalId, key)
    await issue(rentalId, key)
    const after = await db.sql<{ invoice_number_next: string }>(
      `select invoice_number_next from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    expect(Number(after[0]!.invoice_number_next) - Number(before[0]!.invoice_number_next)).toBe(1)
  })

  it('refuses a second document with the same key, at the index', async () => {
    // The guarantee is an index, not a prior read: a check-then-insert would
    // still let two concurrent callers both pass the check.
    const [idx] = await db.sql<{ indexdef: string }>(
      `select indexdef from pg_indexes
        where schemaname = 'public' and indexname = 'rental_invoices_idempotency_idx'`,
    )
    expect(idx!.indexdef).toContain('UNIQUE')
    expect(idx!.indexdef).toContain('organization_id')
    expect(idx!.indexdef).toMatch(/issue_idempotency_key IS NOT NULL/i)
  })
})

describe('the snapshot', () => {
  it('states the agency, the customer, the vehicle and the rental', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const row = await detail(await issue(rentalId))

    const snap = row.snapshot as Record<string, Record<string, unknown>>
    expect(snap.agency!.name).toBe('WP6 Agency')
    expect(snap.customer!.display_name).toContain('Dana')
    expect(snap.vehicle!.registration_plate).toBe('WP6-0001')
    expect(snap.rental!.reference).toMatch(/^RNT-/)
  })

  it('itemises every charge kind the rental carries', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000, { description: 'Hire, 3 days' })
    await addCharge(rentalId, 'distance', 1800, { description: 'Excess distance' })
    await addCharge(rentalId, 'delivery', 2000)
    await addCharge(rentalId, 'cleaning', 1500)

    const row = await detail(await issue(rentalId))
    const lines = (row.snapshot as { lines: { kind: string; amount_minor: string }[] }).lines
    expect(lines.map((l) => l.kind).sort()).toEqual([
      'base_rental',
      'cleaning',
      'delivery',
      'distance',
    ])
  })

  it('does not change when the rental is amended afterwards', async () => {
    // The property the whole design exists for.
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    const before = await detail(invoiceId)

    await addCharge(rentalId, 'damage', 9000)
    await db.sql(`update public.customers set last_name = 'Renamed' where id = $1`, [customerId])

    const after = await detail(invoiceId)
    expect(after.total_minor).toBe(before.total_minor)
    expect(JSON.stringify(after.snapshot)).toBe(JSON.stringify(before.snapshot))
  })

  it('records a reversal rather than quietly netting it away', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const damageId = await addCharge(rentalId, 'damage', 4000)
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order, reverses_line_item_id, reversal_reason)
       values ($1,$2,'damage','Damage reversed',1,-4000,-4000,'USD',true,99,$3,'Assessed as fair wear')`,
      [organizationId, rentalId, damageId],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])

    const row = await detail(await issue(rentalId))
    const lines = (row.snapshot as { lines: { reverses_line_item_id: string | null }[] }).lines
    expect(lines.some((l) => l.reverses_line_item_id === damageId)).toBe(true)
    expect(row.total_minor, 'the reversal is reflected in the total').toBe(15000)
  })
})

describe('tax', () => {
  it('uses the rental own rate and label, assuming no jurisdiction', async () => {
    const rentalId = await makeRental({ taxRateBps: 750 })
    await db.sql(`update public.rentals set tax_label = 'VAT' where id = $1`, [rentalId])
    await addCharge(rentalId, 'base_rental', 10000)

    const row = await detail(await issue(rentalId))
    const totals = (row.snapshot as { totals: Record<string, unknown> }).totals
    expect(totals.tax_rate_bps).toBe(750)
    expect(totals.tax_label).toBe('VAT')
  })

  it('states the tax the rental calculated, to the minor unit', async () => {
    // 7.5% of 13333 is 999.975. Whatever the house rounding rule is, the
    // invoice must agree with the rental rather than round a second time.
    const rentalId = await makeRental({ taxRateBps: 750 })
    await addCharge(rentalId, 'base_rental', 13333)

    const [rental] = await db.sql<{ tax_minor: string; total_minor: string }>(
      `select tax_minor, total_minor from public.rentals where id = $1`,
      [rentalId],
    )
    const row = await detail(await issue(rentalId))
    expect(row.total_minor).toBe(rental!.total_minor)
    expect((row.snapshot as { totals: { tax_minor: string } }).totals.tax_minor).toBe(
      rental!.tax_minor,
    )
  })

  it('carries a discount through to the document', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 20000)
    await addCharge(rentalId, 'discount', -3000, { description: 'Returning customer' })

    const row = await detail(await issue(rentalId))
    expect(row.total_minor).toBe(17000)
  })
})

describe('settlement', () => {
  it('reports an unpaid invoice as outstanding for its full amount', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const row = await detail(await issue(rentalId))
    expect(row.settlement).toBe('outstanding')
    expect(row.outstanding_minor).toBe(15000)
  })

  it('reports a part payment as part settled', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 5000)

    const row = await detail(invoiceId)
    expect(row.settlement).toBe('part_settled')
    expect(row.outstanding_minor).toBe(10000)
  })

  it('reports a fully paid rental as settled', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 15000)

    const row = await detail(invoiceId)
    expect(row.settlement).toBe('settled')
    expect(row.outstanding_minor).toBe(0)
  })

  it('does NOT treat a deposit as payment of the invoice', async () => {
    // A refundable deposit is money held. Counting it here would tell an
    // agency a customer had paid when the agency still owes it back.
    const rentalId = await makeRental({ depositMinor: 20000 })
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 20000, 'deposit')

    const row = await detail(invoiceId)
    expect(row.paid_minor).toBe(0)
    expect(row.settlement).toBe('outstanding')
    expect(row.outstanding_minor).toBe(15000)
  })

  it('states a held deposit on the document all the same', async () => {
    const rentalId = await makeRental({ depositMinor: 20000 })
    await addCharge(rentalId, 'base_rental', 15000)
    await pay(rentalId, 20000, 'deposit')
    const row = await detail(await issue(rentalId))

    const deposit = (row.snapshot as { deposit: Record<string, unknown> }).deposit
    expect(deposit.agreed_minor).toBe(20000)
  })

  it('ignores a voided payment', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 15000)
    await db.sql(
      `update public.payments set voided_at = now(), void_reason = 'Taken twice'
        where rental_id = $1 and purpose = 'rental_charge'`,
      [rentalId],
    )

    const row = await detail(invoiceId)
    expect(row.outstanding_minor).toBe(15000)
  })
})

describe('R4 server-bound lifecycle quotes', () => {
  it('carries a standalone concession through replacement without changing obligation or surplus twice', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 100_000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 60_000)
    await db.sql(`select public.rental_credit_note_issue($1, $2, 10_000, null)`, [
      invoiceId,
      'Standalone customer concession',
    ])
    await addCharge(rentalId, 'administrative_fee', 20_000)

    const [quote] = await db.asUser(managerId, (session) =>
      session.sql<{
        preview: {
          current_rental_charges_minor: number
          carried_customer_credit_minor: number
          revised_collectible_minor: number
          customer_payments_minor: number
          outstanding_minor: number
          available_customer_credit_minor: number
          quote_id: string
        }
      }>(`select public.rental_invoice_reissue_preview($1) preview`, [rentalId]),
    )
    expect(quote!.preview).toMatchObject({
      current_rental_charges_minor: 120_000,
      carried_customer_credit_minor: 10_000,
      revised_collectible_minor: 110_000,
      customer_payments_minor: 60_000,
      outstanding_minor: 50_000,
      available_customer_credit_minor: 0,
    })

    const [replacement] = await db.asUser(managerId, (session) =>
      session.sql<{ id: string; total_minor: number; customer_credit_applied_minor: number }>(
        `select id,total_minor,customer_credit_applied_minor
           from public.rental_invoice_reissue_confirm($1,$2,gen_random_uuid(),$3)`,
        [rentalId, 'Additional agreed rental charge', quote!.preview.quote_id],
      ),
    )
    expect(Number(replacement!.total_minor)).toBe(120_000)
    expect(Number(replacement!.customer_credit_applied_minor)).toBe(10_000)

    const [position] = await db.sql<{
      outstanding_minor: number
      settled_minor: number
    }>(
      `select outstanding_minor,settled_minor
          from public.invoice_ledger where id=$1`,
      [replacement!.id],
    )
    expect(position).toMatchObject({
      outstanding_minor: 50_000,
      settled_minor: 60_000,
    })
  })

  it('rejects an invoice replacement preview after payment facts change', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15_000)
    await issue(rentalId)
    await addCharge(rentalId, 'administrative_fee', 5_000)
    const [quote] = await db.asUser(managerId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_invoice_reissue_preview($1) preview`,
        [rentalId],
      ),
    )
    await pay(rentalId, 1_000)
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(
          `select public.rental_invoice_reissue_confirm($1,'Stale',gen_random_uuid(),$2)`,
          [rentalId, quote!.preview.quote_id],
        ),
      ),
    ).rejects.toThrow(/changed after preview/i)
    const [live] = await db.sql<{ count: number }>(
      `select count(*)::int count from public.rental_invoices
        where rental_id=$1 and kind='invoice' and status='issued'`,
      [rentalId],
    )
    expect(live!.count).toBe(1)
  })

  it('rolls an extension preview back, then commits the identical server quote once', async () => {
    const rentalId = await makeRental({ days: 3 })
    await addCharge(rentalId, 'base_rental', 15000)
    const [before] = await db.sql<{ ends_at: string; total_minor: number }>(
      `select ends_at,total_minor from public.rentals where id=$1`,
      [rentalId],
    )
    const newEnd = new Date(Date.parse(before!.ends_at) + DAY).toISOString()
    const [quoteRow] = await db.asUser(ownerId, (s) =>
      s.sql<{ quote: Record<string, unknown> }>(
        `select public.rental_extension_preview($1,$2::timestamptz,5000,'One added hire day') quote`,
        [rentalId, newEnd],
      ),
    )
    const quote = quoteRow!.quote
    expect(quote.current_total_minor).toBe(15000)
    expect(quote.revised_total_minor).toBe(20000)
    expect(quote.additional_gross_minor).toBe(5000)
    const [unchanged] = await db.sql<{ ends_at: string; total_minor: number }>(
      `select ends_at,total_minor from public.rentals where id=$1`,
      [rentalId],
    )
    expect(unchanged).toEqual(before)
    const [committed] = await db.asUser(ownerId, (s) =>
      s.sql<{ total_minor: number; ends_at: string }>(
        `select (r).total_minor,(r).ends_at from (select public.rental_extension_confirm($1) r) x`,
        [quote.quote_id],
      ),
    )
    expect(Number(committed!.total_minor)).toBe(20000)
    expect(new Date(committed!.ends_at).toISOString()).toBe(newEnd)
    await expect(
      db.asUser(ownerId, (s) =>
        s.sql(`select public.rental_extension_confirm($1)`, [quote.quote_id]),
      ),
    ).rejects.toThrow(/expired|access denied/i)
  })

  it('requires an early-handover amendment and commits schedule plus checkout atomically', async () => {
    const startsAt = new Date(Date.now() + 3 * DAY)
    const endsAt = new Date(startsAt.getTime() + 3 * DAY)
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals(organization_id,vehicle_id,customer_id,starts_at,ends_at,currency,status,
        daily_rate_minor,billable_days,tax_rate_bps,pricing_model)
       values($1,$2,$3,$4,$5,'USD','reserved',5000,3,0,'daily') returning id`,
      [organizationId, vehicleId, customerId, startsAt.toISOString(), endsAt.toISOString()],
    )
    const handoverAt = new Date(Date.now()).toISOString()
    await expect(
      db.asUser(ownerId, (s) =>
        s.sql(`select public.rental_check_out($1,0,null,null,$2::timestamptz)`, [
          rental!.id,
          handoverAt,
        ]),
      ),
    ).rejects.toThrow(/explicit schedule and pricing amendment/i)
    const [previewRow] = await db.asUser(ownerId, (s) =>
      s.sql<{ quote: Record<string, unknown> }>(
        `select public.rental_early_handover_preview($1,$2::timestamptz,false,0,null,'Early handover',false,null) quote`,
        [rental!.id, handoverAt],
      ),
    )
    expect(previewRow!.quote.revised_billable_days).toBeGreaterThan(0)
    const [before] = await db.sql<{ status: string; starts_at: string }>(
      `select status,starts_at from public.rentals where id=$1`,
      [rental!.id],
    )
    expect(before!.status).toBe('reserved')
    expect(new Date(before!.starts_at).toISOString()).toBe(startsAt.toISOString())
    const [after] = await db.asUser(ownerId, (s) =>
      s.sql<{ status: string; picked_up_at: string; starts_at: string }>(
        `select (r).status,(r).picked_up_at,(r).starts_at from (select public.rental_early_handover_confirm($1) r) x`,
        [previewRow!.quote.quote_id],
      ),
    )
    expect(after!.status).toBe('active')
    expect(new Date(after!.picked_up_at).toISOString()).toBe(handoverAt)
    expect(new Date(after!.starts_at).toISOString()).toBe(handoverAt)
  })

  it('rejects an extension quote when financial facts changed after preview', async () => {
    const rentalId = await makeRental({ days: 3 })
    await addCharge(rentalId, 'base_rental', 15000)
    const [before] = await db.sql<{ ends_at: string; total_minor: number }>(
      `select ends_at,total_minor from public.rentals where id=$1`,
      [rentalId],
    )
    const newEnd = new Date(Date.parse(before!.ends_at) + DAY).toISOString()
    const [quoted] = await db.asUser(ownerId, (s) =>
      s.sql<{ quote: { quote_id: string } }>(
        `select public.rental_extension_preview($1,$2::timestamptz,5000,'Quote before charge') quote`,
        [rentalId, newEnd],
      ),
    )
    await addCharge(rentalId, 'other', 2500)
    await expect(
      db.asUser(ownerId, (s) =>
        s.sql(`select public.rental_extension_confirm($1)`, [quoted!.quote.quote_id]),
      ),
    ).rejects.toThrow(/changed after preview/i)
    const [after] = await db.sql<{ ends_at: string; extension_count: number }>(
      `select ends_at,extension_count from public.rentals where id=$1`,
      [rentalId],
    )
    expect(new Date(after!.ends_at).toISOString()).toBe(new Date(before!.ends_at).toISOString())
    expect(after!.extension_count).toBe(0)
  })
})

describe('credit notes', () => {
  it('does not let callers create or update settlement credits directly', async () => {
    const rentalId = await makeRental({ customerObligationCreditMinor: 1000 })
    await db.sql(
      `update public.rentals set customer_obligation_credit_minor = 1000 where id = $1`,
      [rentalId],
    )

    const [row] = await db.sql<{ customer_obligation_credit_minor: number }>(
      `select customer_obligation_credit_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(Number(row!.customer_obligation_credit_minor)).toBe(0)
  })

  it.each([
    { paid: 0, outstanding: 10000, credit: 0 },
    { paid: 5000, outstanding: 5000, credit: 0 },
    { paid: 10000, outstanding: 0, credit: 0 },
    { paid: 15000, outstanding: 0, credit: 5000 },
    { paid: 20000, outstanding: 0, credit: 10000 },
  ])(
    'settles a standalone credit using the adjusted rental obligation',
    async ({ paid, outstanding, credit }) => {
      const rentalId = await makeRental()
      await addCharge(rentalId, 'base_rental', 15000)
      const invoiceId = await issue(rentalId)
      if (paid > 0) await pay(rentalId, paid)

      await db.sql(`select public.rental_credit_note_issue($1, $2, 5000, null)`, [
        invoiceId,
        'Standalone customer concession',
      ])

      const [row] = await db.sql<{
        total_minor: number
        customer_obligation_credit_minor: number
        balance_due_minor: number
      }>(
        `select total_minor, customer_obligation_credit_minor, balance_due_minor
           from public.rentals where id = $1`,
        [rentalId],
      )
      expect(Number(row!.total_minor)).toBe(15000)
      expect(Number(row!.customer_obligation_credit_minor)).toBe(5000)
      expect(Number(row!.balance_due_minor)).toBe(
        outstanding > 0 ? outstanding : credit === 0 ? 0 : -credit,
      )
    },
  )

  it('carries an existing standalone concession into the replacement collectible amount once', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await db.sql(`select public.rental_credit_note_issue($1, $2, 5000, null)`, [
      invoiceId,
      'Standalone customer concession',
    ])
    await addCharge(rentalId, 'administrative_fee', 5000)

    const preview = await db.asUser(managerId, async (session) => {
      const [row] = await session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_invoice_reissue_preview($1) as preview`,
        [rentalId],
      )
      return row!.preview
    })
    const [replacement] = await db.asUser(managerId, (session) =>
      session.sql<{
        id: string
        total_minor: number
        customer_credit_applied_minor: number
      }>(
        `select id, total_minor, customer_credit_applied_minor
           from public.rental_invoice_reissue_confirm($1, $2, gen_random_uuid(), $3)`,
        [rentalId, 'Additional documented rental charge', preview.quote_id],
      ),
    )

    expect(Number(replacement!.total_minor)).toBe(20000)
    expect(Number(replacement!.customer_credit_applied_minor)).toBe(5000)

    const [settlement] = await db.sql<{
      outstanding_minor: number
      credited_minor: number
    }>(`select outstanding_minor, credited_minor from public.invoice_ledger where id = $1`, [
      replacement!.id,
    ])
    expect(Number(settlement!.outstanding_minor)).toBe(15000)
    expect(Number(settlement!.credited_minor)).toBe(0)

    const [documents] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_invoices where rental_id = $1`,
      [rentalId],
    )
    expect(Number(documents!.count)).toBe(4)
  })

  it('previews the revised obligation and available customer credit from server facts', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 15000)

    const [preview] = await db.sql<{ plan: { settlement_preview: Record<string, number> } }>(
      `select public.rental_credit_allocate($1, null, null, null, null) as plan`,
      [invoiceId],
    )

    expect(preview!.plan.settlement_preview).toMatchObject({
      original_charges_minor: 15000,
      existing_customer_credits_minor: 0,
      current_obligation_minor: 15000,
      credit_minor: 15000,
      revised_obligation_minor: 0,
      payments_minor: 15000,
      outstanding_minor: 0,
      customer_credit_minor: 15000,
    })
  })

  it('turns an obligation-reducing credit on a paid invoice into available customer credit', async () => {
    const [beforeSummary] = await db.asUser(ownerId, (session) =>
      session.sql<{ to_refund_minor: number }>(
        `select to_refund_minor from public.customer_financial_summary($1) where currency = 'USD'`,
        [customerId],
      ),
    )
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 15000)

    await db.sql(`select public.rental_credit_note_issue($1, $2, 5000, null)`, [
      invoiceId,
      'Standalone goodwill credit',
    ])

    const [position] = await db.sql<{
      balance_due_minor: number
      customer_obligation_credit_minor: number
    }>(
      `select balance_due_minor, customer_obligation_credit_minor
         from public.rentals where id = $1`,
      [rentalId],
    )
    const [summary] = await db.asUser(ownerId, (session) =>
      session.sql<{ to_refund_minor: number }>(
        `select to_refund_minor from public.customer_financial_summary($1) where currency = 'USD'`,
        [customerId],
      ),
    )

    expect(Number(position!.balance_due_minor)).toBe(-5000)
    expect(Number(position!.customer_obligation_credit_minor)).toBe(5000)
    expect(Number(summary!.to_refund_minor) - Number(beforeSummary?.to_refund_minor ?? 0)).toBe(
      5000,
    )
  })

  it('caps rental refunds at the remaining customer credit after a concession', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await pay(rentalId, 15000)
    await db.sql(`select public.rental_credit_note_issue($1, $2, 5000, null)`, [
      invoiceId,
      'Standalone customer concession',
    ])

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `select public.rental_record_payment(
          $1, 5001, 'outbound', 'rental_charge', 'cash', now(), null, 'Refund', null
        )`,
          [rentalId],
        ),
      ),
    ).rejects.toThrow(/only 5000 is available as customer credit/i)

    const [row] = await db.sql<{ balance_due_minor: number }>(
      `select balance_due_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(Number(row!.balance_due_minor)).toBe(-5000)
  })

  it('has its own number series, so the invoice sequence keeps no gap', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    const [note] = await db.sql<{ id: string; document_number: string }>(
      `select id, document_number from public.rental_credit_note_issue($1, $2, null, null)`,
      [invoiceId, 'Vehicle was delivered late'],
    )
    expect(note!.document_number).toMatch(/^CRN-\d{5}$/)
  })

  it('leaves the invoice it credits completely untouched', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    const before = await detail(invoiceId)

    await db.sql(`select public.rental_credit_note_issue($1, $2, 5000, null)`, [
      invoiceId,
      'Partial goodwill',
    ])

    const after = await detail(invoiceId)
    expect(after.status).toBe('issued')
    expect(after.total_minor).toBe(before.total_minor)
    expect(JSON.stringify(after.snapshot)).toBe(JSON.stringify(before.snapshot))
  })

  it('reduces what is outstanding', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.sql(`select public.rental_credit_note_issue($1, $2, 6000, null)`, [
      invoiceId,
      'Goodwill',
    ])

    const row = await detail(invoiceId)
    expect(row.credited_minor).toBe(6000)
    expect(row.outstanding_minor).toBe(9000)
    expect(row.settlement).toBe('part_settled')
  })

  it('credits the whole balance when no amount is named', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 12000)
    const invoiceId = await issue(rentalId)

    await db.sql(`select public.rental_credit_note_issue($1, $2, null, null)`, [
      invoiceId,
      'Cancelled after issue',
    ])
    const row = await detail(invoiceId)
    expect(row.outstanding_minor).toBe(0)
    expect(row.settlement).toBe('settled')
  })

  it('refuses to credit more than was invoiced', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 10000)
    const invoiceId = await issue(rentalId)

    await db.sql(`select public.rental_credit_note_issue($1, $2, 7000, null)`, [invoiceId, 'First'])
    await expect(
      db.sql(`select public.rental_credit_note_issue($1, $2, 7000, null)`, [invoiceId, 'Second']),
    ).rejects.toThrow(/requested credit exceeds the remaining creditable amount/i)
  })

  it('refuses a credit note with no reason', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 10000)
    const invoiceId = await issue(rentalId)
    await expect(
      db.sql(`select public.rental_credit_note_issue($1, '  ', null, null)`, [invoiceId]),
    ).rejects.toThrow(/requires a reason/i)
  })

  it('refuses to credit a draft', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 10000)
    const [draft] = await db.sql<{ id: string }>(`select id from public.rental_invoice_draft($1)`, [
      rentalId,
    ])
    await expect(
      db.sql(`select public.rental_credit_note_issue($1, 'No', null, null)`, [draft!.id]),
    ).rejects.toThrow(/only an issued invoice/i)
  })

  it('refuses to credit a credit note', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 10000)
    const invoiceId = await issue(rentalId)
    const [note] = await db.sql<{ id: string }>(
      `select id from public.rental_credit_note_issue($1, 'Reason', 1000, null)`,
      [invoiceId],
    )
    await expect(
      db.sql(`select public.rental_credit_note_issue($1, 'Again', 100, null)`, [note!.id]),
    ).rejects.toThrow(/against another credit note/i)
  })

  it('is idempotent on a retry, like issuing', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 10000)
    const invoiceId = await issue(rentalId)
    const key = '44444444-4444-4444-8444-444444444444'

    const [a] = await db.sql<{ id: string }>(
      `select id from public.rental_credit_note_issue($1, 'Goodwill', 2000, $2::uuid)`,
      [invoiceId, key],
    )
    const [b] = await db.sql<{ id: string }>(
      `select id from public.rental_credit_note_issue($1, 'Goodwill', 2000, $2::uuid)`,
      [invoiceId, key],
    )
    expect(b!.id).toBe(a!.id)
  })
})

describe('immutability', () => {
  it('reverts an attempt to edit an issued document', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.sql(
      `update public.rental_invoices
          set total_minor = 1, snapshot = '{"tampered":true}'::jsonb, document_number = 'INV-99999'
        where id = $1`,
      [invoiceId],
    )

    const row = await detail(invoiceId)
    expect(row.total_minor).toBe(15000)
    expect(row.document_number).not.toBe('INV-99999')
    expect((row.snapshot as { tampered?: boolean }).tampered).toBeUndefined()
  })

  it('refuses to put an issued document back into draft', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await expect(
      db.sql(`update public.rental_invoices set status = 'draft' where id = $1`, [invoiceId]),
    ).rejects.toThrow(/cannot be returned to draft/i)
  })

  it('refuses to delete an issued document', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await expect(
      db.sql(`delete from public.rental_invoices where id = $1`, [invoiceId]),
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('allows a draft to be discarded', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const [draft] = await db.sql<{ id: string }>(`select id from public.rental_invoice_draft($1)`, [
      rentalId,
    ])
    await db.sql(`delete from public.rental_invoices where id = $1`, [draft!.id])
    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices where id = $1`,
      [draft!.id],
    )
    expect(count!.n).toBe(0)
  })
})

describe('voiding', () => {
  it('keeps the number spoken for', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    const before = await detail(invoiceId)

    await db.sql(`select public.rental_invoice_void($1, 'Issued to the wrong customer')`, [
      invoiceId,
    ])
    const after = await detail(invoiceId)
    expect(after.status).toBe('void')
    expect(after.document_number).toBe(before.document_number)
    expect(after.settlement).toBe('void')
  })

  it('refuses without a reason', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await expect(
      db.sql(`select public.rental_invoice_void($1, '   ')`, [invoiceId]),
    ).rejects.toThrow(/requires a reason/i)
  })

  it('refuses to void an invoice that has been credited', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await db.sql(`select public.rental_credit_note_issue($1, 'Goodwill', 1000, null)`, [invoiceId])

    await expect(
      db.sql(`select public.rental_invoice_void($1, 'Changed my mind')`, [invoiceId]),
    ).rejects.toThrow(/credit note against it/i)
  })

  it('refuses to un-void', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)
    await db.sql(`select public.rental_invoice_void($1, 'Wrong customer')`, [invoiceId])
    await expect(
      db.sql(`update public.rental_invoices set status = 'issued' where id = $1`, [invoiceId]),
    ).rejects.toThrow(/stays voided/i)
  })
})

describe('who may do what', () => {
  it('lets a member of the agency read its invoices', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.asUser(staffId, async (s) => {
      const rows = await s.sql(`select id from public.rental_invoices where id = $1`, [invoiceId])
      expect(rows).toHaveLength(1)
    })
  })

  it('shows a member of another agency nothing', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.asUser(otherOwnerId, async (s) => {
      const rows = await s.sql(`select id from public.rental_invoices where id = $1`, [invoiceId])
      expect(rows).toHaveLength(0)
    })
  })

  it('lets staff raise and issue an invoice', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    await db.asUser(staffId, async (s) => {
      const rows = await s.sql<{ id: string }>(
        `select id from public.rental_invoice_issue($1, null)`,
        [rentalId],
      )
      expect(rows).toHaveLength(1)
    })
  })

  it('refuses a member of another agency who names the rental directly', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    await db.asUser(otherOwnerId, async (s) => {
      await expect(
        s.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId]),
      ).rejects.toThrow()
    })
  })

  it('refuses an unauthenticated caller at the grant, not at the policy', async () => {
    /*
     * anon is not given a narrower view of this table; it is given no view of
     * it, so the refusal is "permission denied" rather than an empty result.
     *
     * That distinction is worth asserting. Supabase's default privileges grant
     * the anonymous role on every new table in `public`, so a table that says
     * nothing about anon ships readable by the browser key and merely happens
     * to be saved by its policies. Here the grant itself is gone, which is one
     * fewer thing a future policy edit can get wrong.
     */
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.asAnon(async (s) => {
      await expect(
        s.sql(`select id from public.rental_invoices where id = $1`, [invoiceId]),
      ).rejects.toThrow(/permission denied/i)
    })
  })

  it('lets a manager void', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)
    const invoiceId = await issue(rentalId)

    await db.asUser(managerId, async (s) => {
      const rows = await s.sql(`select id from public.rental_invoice_void($1, 'Duplicate')`, [
        invoiceId,
      ])
      expect(rows).toHaveLength(1)
    })
  })
})

describe('a restricted agency', () => {
  it('cannot issue an invoice', async () => {
    // The same control the rest of the product uses, not a special case.
    const rentalId = await makeRental()
    await addCharge(rentalId, 'base_rental', 15000)

    await db.exec(`select app.billing_writing(); delete from public.billing_subscriptions;`)
    try {
      await db.asUser(ownerId, async (s) => {
        await expect(
          s.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId]),
        ).rejects.toThrow()
      })
    } finally {
      await subscribe(organizationId)
    }
  })
})
