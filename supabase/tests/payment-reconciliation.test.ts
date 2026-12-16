// @vitest-environment node
/**
 * WP7 — Payment Reconciliation (20261203100100).
 *
 * Three things are established here.
 *
 * MP-004: `customer_apply_credit` and `rental_move_to_account` failed closed
 * on their own balance caps, so a retry of a request that had succeeded was
 * reported as a failure — and the obvious next action, trying again or doing
 * it by hand, applied the credit twice. The fix is a key checked BEFORE the
 * caps, so the tests below are about the retry, not the happy path.
 *
 * One live invoice per rental: a WP6 defect this suite found. Issuing froze
 * the rental's whole position each time, so a second invoice RESTATED the
 * first rather than supplementing it, and a rental charged 8,000 could carry
 * two valid invoices totalling 12,000.
 *
 * Allocation: which invoice a customer's account money was for. It is for a
 * customer paying one sum against several rentals — the money moves through
 * `customer_apply_credit`, so an invoice's paid figure still comes from its
 * rental and nothing is counted twice.
 *
 * Everything under test runs as a signed-in member, because the money path
 * reads the customer's account balance and that refuses non-members. Running
 * it as the ambient superuser would skip the check that makes the result
 * mean anything.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string
let otherCustomerId: string
let vehicleId: string

let otherOwnerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2042, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

/** The operations under test, as a real member of the agency. */
function asOwner<T>(run: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

async function subscribe(orgId: string): Promise<void> {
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
       $1, $2, 'test', 'active'::public.stripe_subscription_status, 'price_test_standard',
       'USD', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $3
     )`,
    [`sub_test_${orgId.slice(0, 8)}`, `cus_test_${orgId.slice(0, 8)}`, `evt_${orgId.slice(0, 8)}`],
  )
}

async function makeRental(options: { customer?: string } = {}): Promise<string> {
  const { customer = customerId } = options
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,3,0,0,
             'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customer, period.startsAt, period.endsAt],
  )
  return row!.id
}

async function addCharge(rentalId: string, amountMinor: number) {
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,$4)`,
    [organizationId, rentalId, amountMinor, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
}

/** A rental with charges and an issued invoice. */
async function invoicedRental(amountMinor: number, customer = customerId) {
  const rentalId = await makeRental({ customer })
  await addCharge(rentalId, amountMinor)
  const [row] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rentalId],
  )
  return { rentalId, invoiceId: row!.id }
}

/** Money received that belongs to no booking yet. */
async function receive(amountMinor: number, customer = customerId): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1, null, $2, 'inbound', 'bank_transfer', $3, 'USD', 'rental_charge', now())
     returning id`,
    [organizationId, customer, amountMinor],
  )
  return row!.id
}

async function allocate(paymentId: string, invoiceId: string, amountMinor: number, key?: string) {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.payment_allocate($1, $2, $3, $4::uuid)`,
      [paymentId, invoiceId, amountMinor, key ?? null],
    )
    return row!.id
  })
}

async function detail(invoiceId: string) {
  const [row] = await db.sql<{
    paid_minor: number
    outstanding_minor: number
    settlement: string
  }>(`select paid_minor, outstanding_minor, settlement from public.rental_invoice_detail($1)`, [
    invoiceId,
  ])
  return row!
}

async function reconciliation(paymentId: string) {
  const [row] = await db.sql<{
    allocated_minor: number
    unallocated_minor: number
    status: string
  }>(`select allocated_minor, unallocated_minor, status from public.payment_reconciliation($1)`, [
    paymentId,
  ])
  return row!
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp7-owner@example.test',
    fullName: 'Remi Reconcile',
    organizationName: 'WP7 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'wp7-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP7 Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  await subscribe(organizationId)
  await subscribe(otherOrganizationId)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Noor','Haddad') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [another] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Sam','Other') returning id`,
    [organizationId],
  )
  otherCustomerId = another!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1,'Skoda','Octavia','WP7-0001','USD',5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

describe('MP-004 — a retry must not be told the money is short', () => {
  it('returns the same payment when customer_apply_credit is retried', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 10000)
    await receive(4000)
    const key = '66666666-6666-4666-8666-666666666666'

    const [first, second] = await asOwner(async (session) => {
      const [a] = await session.sql<{ id: string }>(
        `select id from public.customer_apply_credit($1, $2, 4000, $3::uuid)`,
        [customerId, rentalId, key],
      )
      const [b] = await session.sql<{ id: string }>(
        `select id from public.customer_apply_credit($1, $2, 4000, $3::uuid)`,
        [customerId, rentalId, key],
      )
      return [a, b]
    })

    expect(second!.id, 'the retry was told about the first attempt').toBe(first!.id)
  })

  it('applies the credit once, however many times it is sent', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 10000)
    await receive(3000)
    const key = '77777777-7777-4777-8777-777777777777'

    await asOwner(async (session) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await session.sql(`select public.customer_apply_credit($1, $2, 3000, $3::uuid)`, [
          customerId,
          rentalId,
          key,
        ])
      }
    })

    const [rental] = await db.sql<{ amount_paid_minor: number }>(
      `select amount_paid_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.amount_paid_minor).toBe(3000)
  })

  it('still refuses a genuinely new request that exceeds the balance', async () => {
    // The key must not have turned the cap off for everybody else.
    const rentalId = await makeRental()
    await addCharge(rentalId, 10000)

    await asOwner(async (session) => {
      await expect(
        session.sql(`select public.customer_apply_credit($1, $2, 900000, null)`, [
          customerId,
          rentalId,
        ]),
      ).rejects.toThrow(/held on this customer/i)
    })
  })

  it('returns the same payment when rental_move_to_account is retried', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 5000)
    await db.sql(
      `select public.rental_record_payment($1, 9000, 'inbound', 'rental_charge', 'cash',
         now(), null, null, null)`,
      [rentalId],
    )
    const key = '88888888-8888-4888-8888-888888888888'

    const [first, second] = await asOwner(async (session) => {
      const [a] = await session.sql<{ id: string }>(
        `select id from public.rental_move_to_account($1, 4000, $2::uuid)`,
        [rentalId, key],
      )
      const [b] = await session.sql<{ id: string }>(
        `select id from public.rental_move_to_account($1, 4000, $2::uuid)`,
        [rentalId, key],
      )
      return [a, b]
    })
    expect(second!.id).toBe(first!.id)
  })

  it('moves the money once, however many times it is sent', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 5000)
    await db.sql(
      `select public.rental_record_payment($1, 9000, 'inbound', 'rental_charge', 'cash',
         now(), null, null, null)`,
      [rentalId],
    )
    const key = '99999999-9999-4999-8999-999999999999'

    await asOwner(async (session) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await session.sql(`select public.rental_move_to_account($1, 4000, $2::uuid)`, [
          rentalId,
          key,
        ])
      }
    })

    const [rental] = await db.sql<{ amount_paid_minor: number }>(
      `select amount_paid_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.amount_paid_minor, 'only one move came off the booking').toBe(5000)
  })
})

describe('one live invoice per rental', () => {
  it('refuses a second invoice while the first still stands', async () => {
    /*
     * The WP6 defect this suite found. Issuing freezes the rental's WHOLE
     * position, so a second invoice restates the first rather than adding to
     * it — leaving a rental charged 8,000 carrying two valid invoices for
     * 12,000 between them.
     */
    const { rentalId } = await invoicedRental(4000)
    await addCharge(rentalId, 4000)

    await expect(
      db.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId]),
    ).rejects.toThrow(/an invoice already exists for this rental/i)
  })

  it('allows a new one once the first is voided', async () => {
    const { rentalId, invoiceId } = await invoicedRental(4000)
    await db.sql(`select public.rental_invoice_void($1, 'Issued too early')`, [invoiceId])
    await addCharge(rentalId, 4000)

    const [row] = await db.sql<{ document_number: string }>(
      `select document_number from public.rental_invoice_issue($1, null)`,
      [rentalId],
    )
    expect(row!.document_number).toMatch(/^INV-/)
  })

  it('carries a full standalone concession into a newly issued invoice once', async () => {
    const { rentalId, invoiceId } = await invoicedRental(4000)
    await db.sql(`select public.rental_credit_note_issue($1, 'Repriced', null, null)`, [invoiceId])
    await addCharge(rentalId, 4000)

    const [replacement] = await db.sql<{
      document_number: string
      total_minor: number
      customer_credit_applied_minor: number
    }>(
      `select document_number,total_minor,customer_credit_applied_minor
         from public.rental_invoice_issue($1, null)`,
      [rentalId],
    )
    expect(replacement!.document_number).toMatch(/^INV-/)
    expect(Number(replacement!.total_minor)).toBe(8000)
    expect(Number(replacement!.customer_credit_applied_minor)).toBe(4000)
    const docs = await db.sql<{ kind: string; status: string }>(
      `select kind, status from public.rental_invoices where rental_id = $1 order by created_at`,
      [rentalId],
    )
    expect(docs).toHaveLength(3)
    expect(docs.filter((row) => row.kind === 'invoice' && row.status === 'issued')).toHaveLength(2)
  })

  it('still refuses when the first is only part credited', async () => {
    const { rentalId, invoiceId } = await invoicedRental(4000)
    await db.sql(`select public.rental_credit_note_issue($1, 'Goodwill', 1000, null)`, [invoiceId])
    await addCharge(rentalId, 4000)

    await expect(
      db.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId]),
    ).rejects.toThrow(/an invoice already exists for this rental/i)
  })

  it('lets a retry through, because that document is its own', async () => {
    // Checked after the idempotency key, deliberately: a retry must not be
    // refused by the invoice its own first attempt created.
    const rentalId = await makeRental()
    await addCharge(rentalId, 4000)
    const key = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

    const [first] = await db.sql<{ id: string }>(
      `select id from public.rental_invoice_issue($1, $2::uuid)`,
      [rentalId, key],
    )
    const [second] = await db.sql<{ id: string }>(
      `select id from public.rental_invoice_issue($1, $2::uuid)`,
      [rentalId, key],
    )
    expect(second!.id).toBe(first!.id)
  })
})

describe('allocating account money to an invoice', () => {
  it('moves it onto the invoice rental, so the invoice reads as paid', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(6000)

    await allocate(paymentId, invoiceId, 6000)

    const row = await detail(invoiceId)
    expect(row.paid_minor).toBe(6000)
    expect(row.outstanding_minor).toBe(4000)
  })

  it('reports what is still unallocated', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(6000)
    await allocate(paymentId, invoiceId, 2500)

    const row = await reconciliation(paymentId)
    expect(row.allocated_minor).toBe(2500)
    expect(row.unallocated_minor).toBe(3500)
    expect(row.status).toBe('part_allocated')
  })

  it('splits one payment across two customers rentals', async () => {
    // The case allocation exists for: one sum, several bookings.
    const first = await invoicedRental(4000)
    const second = await invoicedRental(4000)
    const paymentId = await receive(8000)

    await allocate(paymentId, first.invoiceId, 4000)
    await allocate(paymentId, second.invoiceId, 4000)

    expect((await detail(first.invoiceId)).settlement).toBe('settled')
    expect((await detail(second.invoiceId)).settlement).toBe('settled')
    expect((await reconciliation(paymentId)).status).toBe('allocated')
  })

  it('refuses to allocate more of a payment than there is', async () => {
    const { invoiceId } = await invoicedRental(50000)
    const paymentId = await receive(4000)

    await allocate(paymentId, invoiceId, 3000)
    await expect(allocate(paymentId, invoiceId, 2000)).rejects.toThrow(/still unallocated/i)
  })

  it('refuses to allocate more than the invoice is owed', async () => {
    const { invoiceId } = await invoicedRental(3000)
    const paymentId = await receive(9000)

    await expect(allocate(paymentId, invoiceId, 9000)).rejects.toThrow(/still owing/i)
  })

  it('counts a credit note against what the invoice is owed', async () => {
    const { invoiceId } = await invoicedRental(10000)
    await db.sql(`select public.rental_credit_note_issue($1, 'Goodwill', 4000, null)`, [invoiceId])
    const paymentId = await receive(10000)

    await expect(allocate(paymentId, invoiceId, 7000)).rejects.toThrow(/still owing/i)
    // 10000 less the 4000 credited leaves 6000, which is allowed.
    await allocate(paymentId, invoiceId, 6000)
  })

  it('refuses a payment from a different customer', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000, otherCustomerId)

    await expect(allocate(paymentId, invoiceId, 5000)).rejects.toThrow(/different customer/i)
  })

  it('refuses a payment already attached to a booking', async () => {
    const { rentalId, invoiceId } = await invoicedRental(10000)
    const [attached] = await db.sql<{ id: string }>(
      `select id from public.rental_record_payment($1, 1000, 'inbound', 'rental_charge',
         'cash', now(), null, null, null)`,
      [rentalId],
    )

    await expect(allocate(attached!.id, invoiceId, 1000)).rejects.toThrow(
      /already against a booking/i,
    )
  })

  it('refuses a deposit, which is money held rather than earned', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const [deposit] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1, null, $2, 'inbound', 'cash', 5000, 'USD', 'deposit', now())
       returning id`,
      [organizationId, customerId],
    )

    await expect(allocate(deposit!.id, invoiceId, 5000)).rejects.toThrow(
      /deposit is not settlement/i,
    )
  })

  it('refuses a voided payment', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    await db.sql(
      `update public.payments set voided_at = now(), void_reason = 'Taken twice' where id = $1`,
      [paymentId],
    )

    await expect(allocate(paymentId, invoiceId, 5000)).rejects.toThrow(/voided payment/i)
  })

  it('refuses a draft invoice', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 10000)
    const [draft] = await db.sql<{ id: string }>(`select id from public.rental_invoice_draft($1)`, [
      rentalId,
    ])
    const paymentId = await receive(5000)

    await expect(allocate(paymentId, draft!.id, 5000)).rejects.toThrow(/only an issued invoice/i)
  })

  it('refuses to pay a credit note', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const [note] = await db.sql<{ id: string }>(
      `select id from public.rental_credit_note_issue($1, 'Goodwill', 1000, null)`,
      [invoiceId],
    )
    const paymentId = await receive(1000)

    await expect(allocate(paymentId, note!.id, 1000)).rejects.toThrow(/credit note is not paid/i)
  })

  it('refuses an invoice belonging to another agency', async () => {
    const { invoiceId } = await invoicedRental(10000)

    const [theirCustomer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Their','Customer') returning id`,
      [otherOrganizationId],
    )
    const [theirPayment] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1, null, $2, 'inbound', 'cash', 5000, 'USD', 'rental_charge', now())
       returning id`,
      [otherOrganizationId, theirCustomer!.id],
    )

    /*
     * Refused as "not found", which is stronger than the cross-agency check
     * that would have caught it: row level security does not show this
     * member another agency's payment at all, so the function never reaches
     * the comparison. The check stays in the function for a caller that is
     * not behind RLS, such as a future service-role path.
     */
    await expect(allocate(theirPayment!.id, invoiceId, 5000)).rejects.toThrow(/not found/i)
  })

  it('is idempotent on a retry, and moves the money once', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const key = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

    const first = await allocate(paymentId, invoiceId, 5000, key)
    const second = await allocate(paymentId, invoiceId, 5000, key)
    expect(second).toBe(first)

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.payment_allocations where payment_id = $1`,
      [paymentId],
    )
    expect(count!.n).toBe(1)
    expect((await detail(invoiceId)).paid_minor, 'the money moved once').toBe(5000)
  })
})

describe('reversing an allocation', () => {
  it('is a new row, not a deletion, and takes the money back', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)

    await asOwner((session) =>
      session.sql(`select public.payment_allocation_reverse($1, 'Applied to the wrong invoice')`, [
        allocationId,
      ]),
    )

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.payment_allocations where payment_id = $1`,
      [paymentId],
    )
    expect(count!.n, 'the original is still there, with its reversal beside it').toBe(2)
    expect((await reconciliation(paymentId)).allocated_minor, 'and they net to nothing').toBe(0)
    expect((await detail(invoiceId)).paid_minor, 'the invoice is owed again').toBe(0)
  })

  it('frees the payment to be allocated elsewhere', async () => {
    const first = await invoicedRental(5000)
    const second = await invoicedRental(5000)
    const paymentId = await receive(5000)

    const allocationId = await allocate(paymentId, first.invoiceId, 5000)
    await asOwner((session) =>
      session.sql(`select public.payment_allocation_reverse($1, 'Wrong booking')`, [allocationId]),
    )
    await allocate(paymentId, second.invoiceId, 5000)

    expect((await detail(first.invoiceId)).paid_minor).toBe(0)
    expect((await detail(second.invoiceId)).paid_minor).toBe(5000)
  })

  it('requires a reason', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)

    await asOwner(async (session) => {
      await expect(
        session.sql(`select public.payment_allocation_reverse($1, '   ')`, [allocationId]),
      ).rejects.toThrow(/requires a reason/i)
    })
  })

  it('refuses to reverse the same allocation twice', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)
    await asOwner((session) =>
      session.sql(`select public.payment_allocation_reverse($1, 'First')`, [allocationId]),
    )

    await asOwner(async (session) => {
      await expect(
        session.sql(`select public.payment_allocation_reverse($1, 'Second')`, [allocationId]),
      ).rejects.toThrow()
    })
  })

  it('refuses to reverse a reversal', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)
    const [reversal] = await asOwner((session) =>
      session.sql<{ id: string }>(
        `select id from public.payment_allocation_reverse($1, 'Wrong booking')`,
        [allocationId],
      ),
    )

    await asOwner(async (session) => {
      await expect(
        session.sql(`select public.payment_allocation_reverse($1, 'Again')`, [reversal!.id]),
      ).rejects.toThrow(/cannot itself be reversed/i)
    })
  })
})

describe('an allocation is a record, not a draft', () => {
  it('cannot be edited', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)

    await expect(
      db.sql(`update public.payment_allocations set amount_minor = 1 where id = $1`, [
        allocationId,
      ]),
    ).rejects.toThrow(/reversed, never edited/i)
  })

  it('cannot be deleted', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    const allocationId = await allocate(paymentId, invoiceId, 5000)

    await expect(
      db.sql(`delete from public.payment_allocations where id = $1`, [allocationId]),
    ).rejects.toThrow(/reversed, never deleted/i)
  })
})

describe('who may allocate', () => {
  it('shows a member of another agency nothing', async () => {
    const { invoiceId } = await invoicedRental(10000)
    const paymentId = await receive(5000)
    await allocate(paymentId, invoiceId, 5000)

    await db.asUser(otherOwnerId, async (session) => {
      const rows = await session.sql(
        `select id from public.payment_allocations where payment_id = $1`,
        [paymentId],
      )
      expect(rows).toHaveLength(0)
    })
  })

  it('grants the anonymous role nothing', async () => {
    await db.asAnon(async (session) => {
      await expect(session.sql(`select id from public.payment_allocations`)).rejects.toThrow(
        /permission denied/i,
      )
    })
  })
})
