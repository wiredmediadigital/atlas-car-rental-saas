// @vitest-environment node
/**
 * WP7 — the three reading views (20261203100700).
 *
 * WHAT THESE TESTS ARE REALLY FOR
 *
 * The work package asks for a payment ledger and an allocation ledger, and
 * then asks, in the same breath, that they not become competing financial
 * records. Those two requirements pull against each other: the easy way to
 * build a fast agency-level money list is a table somebody maintains, and the
 * day it drifts from `payments` the agency has two answers to one question.
 *
 * So the assertions below are not only "does the view show the right figure".
 * They are:
 *
 *   * the derived figures agree with the functions the WRITE path uses
 *     (`payment_reconciliation`, `rental_invoice_detail`), rather than with a
 *     number this file worked out for itself;
 *   * allocating money changes no total anywhere — the same money is not
 *     recognised twice because it was written down in a second place;
 *   * `is_allocatable` agrees with what `payment_allocate` actually accepts,
 *     checked by calling the real function for each shape it refuses. A
 *     mirror that nobody holds up to the original is a copy waiting to drift.
 *
 * And the boring, necessary ones: another agency sees nothing, `anon` is
 * granted nothing, and all three views really are views.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let otherOwnerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2043, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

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

interface RentalOptions {
  status?: string
  customer?: string
  endsDaysAgo?: number
  returnedDaysAgo?: number
  organization?: string
  vehicle?: string
}

async function makeRental(options: RentalOptions = {}): Promise<string> {
  const { status = 'reserved', customer = customerId } = options
  const period = nextPeriod()
  const startsAt =
    options.endsDaysAgo === undefined
      ? period.startsAt
      : new Date(Date.now() - (options.endsDaysAgo + 3) * DAY).toISOString()
  const endsAt =
    options.endsDaysAgo === undefined
      ? period.endsAt
      : new Date(Date.now() - options.endsDaysAgo * DAY).toISOString()
  const returnedAt =
    options.returnedDaysAgo === undefined
      ? null
      : new Date(Date.now() - options.returnedDaysAgo * DAY).toISOString()

  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model,
        returned_at)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',$6::public.rental_status,
             5000,3,0,0,'daily'::public.rental_pricing_model,$7::timestamptz)
     returning id`,
    [
      options.organization ?? organizationId,
      options.vehicle ?? vehicleId,
      customer,
      startsAt,
      endsAt,
      status,
      returnedAt,
    ],
  )
  return row!.id
}

async function addCharge(rentalId: string, amountMinor: number, orgId = organizationId) {
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,$4)`,
    [orgId, rentalId, amountMinor, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
}

async function invoicedRental(amountMinor: number, options: RentalOptions = {}) {
  const rentalId = await makeRental(options)
  await addCharge(rentalId, amountMinor, options.organization ?? organizationId)
  const [row] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rentalId],
  )
  return { rentalId, invoiceId: row!.id }
}

/** Money received that belongs to no booking yet. */
async function receive(amountMinor: number, orgId = organizationId, customer = customerId) {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1, null, $2, 'inbound', 'bank_transfer', $3, 'USD', 'rental_charge', now())
     returning id`,
    [orgId, customer, amountMinor],
  )
  return row!.id
}

async function allocate(paymentId: string, invoiceId: string, amountMinor: number) {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.payment_allocate($1, $2, $3, null)`,
      [paymentId, invoiceId, amountMinor],
    )
    return row!.id
  })
}

interface LedgerRow {
  customer_name: string | null
  rental_reference: string | null
  allocated_minor: number
  unallocated_minor: number
  is_allocatable: boolean
  allocation_status: string
}

/** One payment as the agency reads it, through row level security. */
async function ledger(paymentId: string): Promise<LedgerRow> {
  return asOwner(async (session) => {
    const [row] = await session.sql<LedgerRow>(
      `select customer_name, rental_reference, allocated_minor::int as allocated_minor,
              unallocated_minor::int as unallocated_minor, is_allocatable, allocation_status
         from public.payment_ledger where id = $1`,
      [paymentId],
    )
    return row!
  })
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp7-views-owner@example.test',
    fullName: 'Remi Reconcile',
    organizationName: 'WP7 Views Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, {
    email: 'wp7-views-staff@example.test',
    fullName: 'Dana Desk',
  })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'wp7-views-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP7 Views Other Agency',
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

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1,'Skoda','Octavia','WP7V-0001','USD',5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
})

afterAll(async () => {
  await db?.close()
})

describe('payment_ledger', () => {
  it('shows money on account as unallocated, with the customer it belongs to', async () => {
    const payment = await receive(30_000)
    const row = await ledger(payment)

    expect(row.customer_name).toBe('Noor Haddad')
    expect(row.rental_reference).toBeNull()
    expect(row.allocated_minor).toBe(0)
    expect(row.unallocated_minor).toBe(30_000)
    expect(row.is_allocatable).toBe(true)
    expect(row.allocation_status).toBe('unallocated')
  })

  it('follows the money as it is allocated, in whole and in part', async () => {
    const payment = await receive(30_000)
    const first = await invoicedRental(10_000)
    const second = await invoicedRental(20_000)

    await allocate(payment, first.invoiceId, 10_000)
    const part = await ledger(payment)
    expect(part.allocated_minor).toBe(10_000)
    expect(part.unallocated_minor).toBe(20_000)
    expect(part.allocation_status).toBe('part_allocated')

    await allocate(payment, second.invoiceId, 20_000)
    const whole = await ledger(payment)
    expect(whole.allocated_minor).toBe(30_000)
    expect(whole.unallocated_minor).toBe(0)
    expect(whole.allocation_status).toBe('allocated')
  })

  it('agrees with payment_reconciliation, which the write path uses', async () => {
    const payment = await receive(25_000)
    const invoice = await invoicedRental(15_000)
    await allocate(payment, invoice.invoiceId, 15_000)

    const [authority] = await db.sql<{
      allocated_minor: number
      unallocated_minor: number
      status: string
    }>(
      `select allocated_minor::int as allocated_minor, unallocated_minor::int as unallocated_minor,
              status from public.payment_reconciliation($1)`,
      [payment],
    )
    const view = await ledger(payment)

    expect(view.allocated_minor).toBe(Number(authority!.allocated_minor))
    expect(view.unallocated_minor).toBe(Number(authority!.unallocated_minor))
    expect(view.allocation_status).toBe(authority!.status)
  })

  it('marks a voided payment void rather than hiding it', async () => {
    const payment = await receive(12_000)
    await db.sql(
      `update public.payments set voided_at = now(), void_reason = 'Entered twice' where id = $1`,
      [payment],
    )

    const row = await ledger(payment)
    expect(row.allocation_status).toBe('void')
    expect(row.is_allocatable).toBe(false)
  })

  it('says which payments allocation is even for, and agrees with the function that decides', async () => {
    const invoice = await invoicedRental(50_000)

    // The four shapes `payment_allocate` refuses, each built the way the
    // product builds it.
    const voided = await receive(5_000)
    await db.sql(`update public.payments set voided_at = now(), void_reason = 'x' where id = $1`, [
      voided,
    ])

    const [deposit] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1, null, $2, 'inbound', 'cash', 5000, 'USD', 'deposit', now())
       returning id`,
      [organizationId, customerId],
    )

    const [refund] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1, null, $2, 'outbound', 'cash', 5000, 'USD', 'rental_charge', now())
       returning id`,
      [organizationId, customerId],
    )

    const onBooking = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select (public.rental_record_payment($1, 5000, 'inbound', 'rental_charge')).id as id`,
        [invoice.rentalId],
      )
      return row!.id
    })

    const refused = [voided, deposit!.id, refund!.id, onBooking]

    for (const paymentId of refused) {
      const row = await ledger(paymentId)
      expect(row.is_allocatable).toBe(false)

      // And the view is not merely asserting it: the real function refuses.
      await expect(allocate(paymentId, invoice.invoiceId, 1_000)).rejects.toThrow()
    }

    const accepted = await receive(5_000)
    expect((await ledger(accepted)).is_allocatable).toBe(true)
    await expect(allocate(accepted, invoice.invoiceId, 1_000)).resolves.toBeTruthy()
  })

  it('does not call a payment against a booking unallocated', async () => {
    const invoice = await invoicedRental(9_000)
    const payment = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select (public.rental_record_payment($1, 4000, 'inbound', 'rental_charge')).id as id`,
        [invoice.rentalId],
      )
      return row!.id
    })

    const row = await ledger(payment)
    expect(row.allocation_status).toBe('not_allocatable')
    expect(row.rental_reference).not.toBeNull()
  })
})

describe('allocation_ledger', () => {
  it('carries the invoice, the booking and the customer onto the decision', async () => {
    const payment = await receive(20_000)
    const { rentalId, invoiceId } = await invoicedRental(20_000)
    const allocationId = await allocate(payment, invoiceId, 20_000)

    const row = await asOwner(async (session) => {
      const [found] = await session.sql<{
        invoice_number: string | null
        rental_reference: string | null
        customer_name: string | null
        amount_minor: number
        is_reversal: boolean
        is_effective: boolean
        reversed_at: string | null
      }>(
        `select invoice_number, rental_reference, customer_name, amount_minor::int as amount_minor,
                is_reversal, is_effective, reversed_at
           from public.allocation_ledger where id = $1`,
        [allocationId],
      )
      return found!
    })

    const [rental] = await db.sql<{ reference: string }>(
      `select reference from public.rentals where id = $1`,
      [rentalId],
    )

    expect(row.invoice_number).not.toBeNull()
    expect(row.rental_reference).toBe(rental!.reference)
    expect(row.customer_name).toBe('Noor Haddad')
    expect(row.amount_minor).toBe(20_000)
    expect(row.is_reversal).toBe(false)
    expect(row.is_effective).toBe(true)
    expect(row.reversed_at).toBeNull()
  })

  it('keeps a reversed decision legible, and nets the pair to nothing', async () => {
    const payment = await receive(18_000)
    const { invoiceId } = await invoicedRental(18_000)
    const allocationId = await allocate(payment, invoiceId, 18_000)

    const reversalId = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select id from public.payment_allocation_reverse($1, 'Applied to the wrong invoice')`,
        [allocationId],
      )
      return row!.id
    })

    const rows = await asOwner(async (session) =>
      session.sql<{
        id: string
        amount_minor: number
        is_reversal: boolean
        is_effective: boolean
        reversal_reason: string | null
        reversed_by_allocation_id: string | null
      }>(
        `select id, amount_minor::int as amount_minor, is_reversal, is_effective,
                reversal_reason, reversed_by_allocation_id
           from public.allocation_ledger where invoice_id = $1 order by created_at`,
        [invoiceId],
      ),
    )

    expect(rows).toHaveLength(2)

    const original = rows.find((row) => row.id === allocationId)!
    const reversal = rows.find((row) => row.id === reversalId)!

    // The original still says what was decided; it simply no longer stands.
    expect(original.amount_minor).toBe(18_000)
    expect(original.is_effective).toBe(false)
    expect(original.reversed_by_allocation_id).toBe(reversalId)

    expect(reversal.is_reversal).toBe(true)
    expect(reversal.amount_minor).toBe(-18_000)
    expect(reversal.reversal_reason).toBe('Applied to the wrong invoice')

    expect(original.amount_minor + reversal.amount_minor).toBe(0)
  })
})

describe('outstanding_balances', () => {
  it('lists a booking that still owes money, with the live invoice', async () => {
    const { rentalId, invoiceId } = await invoicedRental(40_000)

    const row = await asOwner(async (session) => {
      const [found] = await session.sql<{
        balance_due_minor: number
        invoice_id: string | null
        invoice_number: string | null
        is_finished: boolean
        days_outstanding: number
      }>(
        `select balance_due_minor::int as balance_due_minor, invoice_id, invoice_number,
                is_finished, days_outstanding
           from public.outstanding_balances where rental_id = $1`,
        [rentalId],
      )
      return found!
    })

    expect(row.balance_due_minor).toBe(40_000)
    expect(row.invoice_id).toBe(invoiceId)
    expect(row.invoice_number).not.toBeNull()
    expect(row.is_finished).toBe(false)
    expect(row.days_outstanding).toBeGreaterThanOrEqual(0)
  })

  it('keeps a COMPLETED booking that still owes money — the case most likely to go uncollected', async () => {
    const rentalId = await makeRental({
      status: 'completed',
      endsDaysAgo: 30,
      returnedDaysAgo: 28,
    })
    await addCharge(rentalId, 22_000)

    const row = await asOwner(async (session) => {
      const [found] = await session.sql<{
        is_finished: boolean
        days_outstanding: number
        balance_due_minor: number
      }>(
        `select is_finished, days_outstanding, balance_due_minor::int as balance_due_minor
           from public.outstanding_balances where rental_id = $1`,
        [rentalId],
      )
      return found!
    })

    expect(row.is_finished).toBe(true)
    expect(row.balance_due_minor).toBe(22_000)
    // Outstanding since it came back, not since it was due to come back.
    expect(row.days_outstanding).toBe(28)
  })

  it('drops a booking once it is settled', async () => {
    const { rentalId } = await invoicedRental(7_000)
    await asOwner((session) =>
      session.sql(`select public.rental_record_payment($1, 7000, 'inbound', 'rental_charge')`, [
        rentalId,
      ]),
    )

    const rows = await asOwner((session) =>
      session.sql(`select 1 from public.outstanding_balances where rental_id = $1`, [rentalId]),
    )
    expect(rows).toHaveLength(0)
  })

  it('never reports a booking that has not ended yet as days overdue', async () => {
    const period = nextPeriod()
    const [row] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3, now() + interval '2 days', now() + interval '6 days','USD','reserved',
               5000,3,0,0,'daily'::public.rental_pricing_model)
       returning id`,
      [organizationId, vehicleId, customerId],
    )
    void period
    await addCharge(row!.id, 15_000)

    const found = await asOwner(async (session) => {
      const [outstanding] = await session.sql<{ days_outstanding: number }>(
        `select days_outstanding from public.outstanding_balances where rental_id = $1`,
        [row!.id],
      )
      return outstanding!
    })

    expect(found.days_outstanding).toBe(0)
  })
})

describe('projections, not ledgers', () => {
  it('allocating recognises no new money anywhere', async () => {
    const payment = await receive(30_000)
    const { rentalId, invoiceId } = await invoicedRental(30_000)

    const before = await db.sql<{ total_minor: number; paid: number }>(
      `select total_minor::int as total_minor, amount_paid_minor::int as paid
         from public.rentals where id = $1`,
      [rentalId],
    )

    await allocate(payment, invoiceId, 30_000)

    const after = await db.sql<{ total_minor: number; paid: number }>(
      `select total_minor::int as total_minor, amount_paid_minor::int as paid
         from public.rentals where id = $1`,
      [rentalId],
    )

    // The charge is unchanged — an allocation records a decision, it does not
    // bill anybody.
    expect(after[0]!.total_minor).toBe(before[0]!.total_minor)

    // The money did move onto the booking, once: through customer_apply_credit,
    // the one path that knows what a booking may take.
    expect(after[0]!.paid).toBe(before[0]!.paid + 30_000)

    // And the invoice's settled figure still comes from the rental, not from
    // the allocation row — which is what stops it being counted twice.
    const [invoice] = await db.sql<{ paid_minor: number }>(
      `select paid_minor::int as paid_minor from public.rental_invoice_detail($1)`,
      [invoiceId],
    )
    expect(Number(invoice!.paid_minor)).toBe(30_000)
  })

  it('stores nothing: all three are views', async () => {
    const rows = await db.sql<{ relname: string; relkind: string }>(
      `select relname, relkind::text as relkind
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname in ('payment_ledger','allocation_ledger','outstanding_balances')`,
    )
    expect(rows).toHaveLength(3)
    for (const row of rows) expect(row.relkind).toBe('v')
  })
})

describe('tenancy and grants', () => {
  it('shows another agency none of it', async () => {
    const payment = await receive(11_000)
    const { rentalId, invoiceId } = await invoicedRental(11_000)
    await allocate(payment, invoiceId, 11_000)

    await db.asUser(otherOwnerId, async (session) => {
      expect(
        await session.sql(`select 1 from public.payment_ledger where id = $1`, [payment]),
      ).toHaveLength(0)
      expect(
        await session.sql(`select 1 from public.allocation_ledger where invoice_id = $1`, [
          invoiceId,
        ]),
      ).toHaveLength(0)
      expect(
        await session.sql(`select 1 from public.outstanding_balances where rental_id = $1`, [
          rentalId,
        ]),
      ).toHaveLength(0)
    })
  })

  it('lets the front desk read the agency money it is trusted with', async () => {
    const payment = await receive(6_000)

    await db.asUser(staffId, async (session) => {
      const rows = await session.sql(`select 1 from public.payment_ledger where id = $1`, [payment])
      expect(rows).toHaveLength(1)
    })
  })

  it('grants anon nothing on any of the three', async () => {
    for (const view of ['payment_ledger', 'allocation_ledger', 'outstanding_balances']) {
      const [row] = await db.sql<{ granted: boolean }>(
        `select has_table_privilege('anon', $1, 'select') as granted`,
        [`public.${view}`],
      )
      expect(row!.granted).toBe(false)
    }
  })
})
