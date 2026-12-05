// @vitest-environment node
/**
 * MP-022 — the money a payment says is unassigned, and the money the account
 * actually holds.
 *
 * WHAT THE OWNER SAW. A $24.00 payment listed as unassigned, an Assign button
 * offering it, a booking with $252.00 outstanding, and a refusal: "Some of the
 * values entered are not valid. Check the highlighted fields." No field was at
 * fault. The same thing happened against a second, freshly invoiced booking.
 *
 * WHY. Two different questions were both being answered "how much of this
 * payment is available":
 *
 *   * `payment_ledger.unallocated_minor` is `amount_minor` minus what
 *     `payment_allocations` records against it. That is a property of the
 *     PAYMENT.
 *   * `payment_allocate` spends the CUSTOMER'S ACCOUNT, through
 *     `customer_apply_credit`, which reads `customer_account_balance` — the net
 *     of every off-booking payment in that currency.
 *
 * Money leaves the account by paths that write no allocation row: applying the
 * credit to a booking (which posts its own outbound leg), paying it back out,
 * moving it to another booking. After any of those the payment still reads
 * "fully unassigned" while the account holds nothing. The list offers it, the
 * dialog offers a ceiling, and the database refuses — correctly, and silently.
 *
 * These tests fix both halves: the ledger must not offer money the account no
 * longer holds, and the refusals must arrive as sentences somebody can act on.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string

/*
 * A CUSTOMER PER TEST. The thing under test is a balance, and a balance is a
 * property of the customer, not of the payment. Sharing one customer across
 * these tests would let an arrangement made by one of them decide the answer
 * in another -- which is exactly the confusion MP-022 is about.
 */
let customerId: string
let people = 0

async function freshCustomer(): Promise<string> {
  people += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Mary',$2) returning id`,
    [organizationId, `Jane ${people}`],
  )
  customerId = row!.id
  return customerId
}

const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2043, 0, 1, 9, 0, 0)
let seq = 0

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

async function invoicedRental(amountMinor: number) {
  const period = nextPeriod()
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,3,0,0,
             'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,$4)`,
    [organizationId, rental!.id, amountMinor, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])
  const [invoice] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rental!.id],
  )
  return { rentalId: rental!.id, invoiceId: invoice!.id }
}

/** Money onto the account, through the path the desk actually uses. */
async function receiveOnAccount(amountMinor: number): Promise<string> {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.customer_record_credit($1, $2, 'USD', 'inbound')`,
      [customerId, amountMinor],
    )
    return row!.id
  })
}

/** Money back out of the account — a refund, writing no allocation row. */
async function payOutOfAccount(amountMinor: number): Promise<void> {
  await asOwner(async (session) => {
    await session.sql(`select id from public.customer_record_credit($1, $2, 'USD', 'outbound')`, [
      customerId,
      amountMinor,
    ])
  })
}

async function ledger(paymentId: string) {
  return asOwner(async (session) => {
    const [row] = await session.sql<{
      unallocated_minor: number
      allocatable_minor: number
      is_allocatable: boolean
      allocation_status: string
    }>(
      `select unallocated_minor, allocatable_minor, is_allocatable, allocation_status
         from public.payment_ledger where id = $1`,
      [paymentId],
    )
    return row!
  })
}

async function accountMinor(): Promise<number> {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ held: number }>(
      `select app.customer_account_minor($1, 'USD') as held`,
      [customerId],
    )
    return Number(row!.held)
  })
}

async function allocate(paymentId: string, invoiceId: string, amountMinor: number) {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.payment_allocate($1, $2, $3, gen_random_uuid())`,
      [paymentId, invoiceId, amountMinor],
    )
    return row!.id
  })
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'mp022-owner@example.test',
    fullName: 'Ada Allocate',
    organizationName: 'MP-022 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  await subscribe(organizationId)

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model)
     values ($1,'Mazda','Mazda3','MP022-1','USD',0,5000,'daily') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 240_000)

afterAll(async () => {
  await db?.close()
})

describe('the account is what gets spent, so the account is what is offered', () => {
  it('reports the account balance as a figure the ledger can use', async () => {
    await freshCustomer()
    await receiveOnAccount(10_000)
    expect(await accountMinor()).toBe(10_000)
    await payOutOfAccount(4_000)
    expect(await accountMinor()).toBe(6_000)
  })

  it('answers nought for an account that nets to nothing, rather than no row at all', async () => {
    await freshCustomer()
    await receiveOnAccount(6_000)
    await payOutOfAccount(6_000)

    /*
     * `customer_account_balance` reports no row for a currency that nets to
     * nothing, which is right for a statement and wrong for arithmetic: read
     * into a variable it leaves null, and a ceiling cannot be computed from
     * null. This is the scalar the ledger uses.
     */
    expect(await accountMinor()).toBe(0)
  })

  it('answers nought for an account that has never held anything', async () => {
    await freshCustomer()
    expect(await accountMinor()).toBe(0)
  })
})

describe('the case the owner reported, reproduced', () => {
  it('offers nothing of a payment whose money has already left the account', async () => {
    await freshCustomer()

    // $24.00 arrives on the account, belonging to no booking.
    const payment = await receiveOnAccount(2_400)

    // And is paid back out. No allocation row exists, because none was made.
    await payOutOfAccount(2_400)

    const row = await ledger(payment)

    // The old reading, still true and still reported: nothing was ALLOCATED.
    expect(row.unallocated_minor).toBe(2_400)

    // The reading the Assign button needs: there is nothing left to assign.
    expect(row.allocatable_minor).toBe(0)
    expect(row.is_allocatable).toBe(false)
    expect(row.allocation_status).toBe('spent_elsewhere')
  })

  it('refuses the allocation in words the desk can act on', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    await payOutOfAccount(2_400)
    const { invoiceId } = await invoicedRental(26_400)

    await expect(allocate(payment, invoiceId, 2_400)).rejects.toThrow(
      /nothing is held on this customer's account in USD/i,
    )
  })

  it('refuses a figure larger than the account still holds, and says the figure', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    await payOutOfAccount(1_000)
    const { invoiceId } = await invoicedRental(26_400)

    await expect(allocate(payment, invoiceId, 2_400)).rejects.toThrow(
      /only 1400 is held on this customer's account/i,
    )
  })

  it('leaves nothing behind when it refuses', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    await payOutOfAccount(2_400)
    const { invoiceId, rentalId } = await invoicedRental(26_400)

    await expect(allocate(payment, invoiceId, 2_400)).rejects.toThrow()

    const [counts] = await db.sql<{ allocations: number; payments: number }>(
      `select
         (select count(*) from public.payment_allocations where payment_id = $1) as allocations,
         (select count(*) from public.payments where rental_id = $2) as payments`,
      [payment, rentalId],
    )
    expect(Number(counts!.allocations)).toBe(0)
    expect(Number(counts!.payments)).toBe(0)
  })
})

describe('what the ledger says while the money is genuinely there', () => {
  it('offers the whole of it, and the status the list reads', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(5_000)
    const row = await ledger(payment)
    expect(row.unallocated_minor).toBe(5_000)
    expect(row.allocatable_minor).toBe(5_000)
    expect(row.is_allocatable).toBe(true)
    expect(row.allocation_status).toBe('unallocated')
  })

  it('caps the offer at the account when the account holds less than the payment', async () => {
    await freshCustomer()

    /*
     * Two payments, one pool, and $40.00 of the $60.00 paid back out.
     *
     * THIS TEST SAID SOMETHING ELSE WHEN MP-022 SHIPPED. It asserted 2000 on
     * BOTH rows, and called that "the honest answer for a shared balance --
     * the first allocation to use it lowers it for the other". It is not
     * honest, and MP-024 is what that cost: a list whose rows each name the
     * whole balance reads as a list of separate monies, and the owner was
     * shown $168.00 of assignable funds against an account holding $84.00.
     *
     * One balance, claimed once. The earliest receipt takes what the balance
     * can give it; the next finds nothing left. Between them they offer
     * exactly what is there.
     */
    const first = await receiveOnAccount(3_000)
    const second = await receiveOnAccount(3_000)
    await payOutOfAccount(4_000)

    expect(await accountMinor()).toBe(2_000)
    expect((await ledger(first)).allocatable_minor).toBe(2_000)
    expect((await ledger(second)).allocatable_minor).toBe(0)

    // Neither row lost what it is worth, only its claim on the balance.
    expect((await ledger(second)).unallocated_minor).toBe(3_000)
    expect((await ledger(second)).allocation_status).toBe('counted_elsewhere')
  })

  it('allocates, and the money is gone from the account afterwards', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    const { invoiceId } = await invoicedRental(26_400)

    await allocate(payment, invoiceId, 2_400)

    expect(await accountMinor()).toBe(0)
    expect((await ledger(payment)).allocatable_minor).toBe(0)

    const [invoice] = await db.sql<{ paid_minor: number; outstanding_minor: number }>(
      `select paid_minor, outstanding_minor from public.rental_invoice_detail($1)`,
      [invoiceId],
    )
    expect(Number(invoice!.paid_minor)).toBe(2_400)
    expect(Number(invoice!.outstanding_minor)).toBe(24_000)
  })

  it('a partial allocation leaves the rest on the account and offerable', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(5_000)
    const { invoiceId } = await invoicedRental(26_400)

    await allocate(payment, invoiceId, 2_000)

    expect(await accountMinor()).toBe(3_000)
    expect((await ledger(payment)).allocatable_minor).toBe(3_000)
  })

  it('a reversal puts the money back on the account and offers it again', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    const { invoiceId } = await invoicedRental(26_400)

    const allocationId = await allocate(payment, invoiceId, 2_400)
    expect(await accountMinor()).toBe(0)

    await asOwner(async (session) => {
      await session.sql(`select id from public.payment_allocation_reverse($1, $2)`, [
        allocationId,
        'Assigned to the wrong booking.',
      ])
    })

    expect(await accountMinor()).toBe(2_400)
    expect((await ledger(payment)).allocatable_minor).toBe(2_400)
  })
})

describe('what was already true and must stay true', () => {
  it('a deposit is still not allocatable, and the list still says so', async () => {
    await freshCustomer()
    const period = nextPeriod()
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,3,0,20000,
               'daily'::public.rental_pricing_model)
       returning id`,
      [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
    )
    const [deposit] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1,$2,$3,'inbound','cash',20000,'USD','deposit', now())
       returning id`,
      [organizationId, rental!.id, customerId],
    )
    const row = await ledger(deposit!.id)
    expect(row.is_allocatable).toBe(false)
    expect(row.allocatable_minor).toBe(0)
    expect(row.allocation_status).toBe('not_allocatable')
  })

  it('a payment already against a booking is still not allocatable', async () => {
    await freshCustomer()
    const { rentalId } = await invoicedRental(10_000)
    const [onBooking] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, method, amount_minor,
          currency, purpose, paid_at)
       values ($1,$2,$3,'inbound','cash',1000,'USD','rental_charge', now())
       returning id`,
      [organizationId, rentalId, customerId],
    )
    const row = await ledger(onBooking!.id)
    expect(row.is_allocatable).toBe(false)
    expect(row.allocatable_minor).toBe(0)
    expect(row.allocation_status).toBe('not_allocatable')
  })

  it('a voided payment is still not allocatable', async () => {
    await freshCustomer()
    const payment = await receiveOnAccount(2_400)
    await db.sql(
      `update public.payments set voided_at = now(), void_reason = 'Taken in error' where id = $1`,
      [payment],
    )
    const row = await ledger(payment)
    expect(row.is_allocatable).toBe(false)
    expect(row.allocatable_minor).toBe(0)
    expect(row.allocation_status).toBe('void')
  })
})
