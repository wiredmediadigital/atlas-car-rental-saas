// @vitest-environment node
/**
 * MP-024 — the same $84.00, offered twice.
 *
 * WHAT THE OWNER SAW. A credit of $84.00 moved onto TEST JOHN's account,
 * allocated to a booking, then reversed. Afterwards **Money -> Payments ->
 * Still to assign** listed the $84.00 twice — once at the time of the
 * transfer, once at the time of the reversal — and both offered Assign. The
 * screen claimed $168.00 of assignable funds against an account holding
 * $84.00.
 *
 * WHY. MP-022 gave `payment_ledger` an `allocatable_minor` computed PER ROW as
 * the lower of that row's unallocated amount and the customer's account
 * balance. For one unassigned receipt that is right. For two receipts drawing
 * on one pool it reports the pool twice, because each row is asked "how much
 * could you spend" in isolation and each one truthfully answers "all of it".
 *
 * A reversal is recorded as a compensating pair of payment legs rather than by
 * deleting anything, so every allocate-and-reverse cycle ADDS an off-booking
 * inbound row. The overstatement therefore grows with use: one cycle shows the
 * pool twice, two cycles three times.
 *
 * WHAT THESE TESTS HOLD. One invariant, stated once and applied everywhere:
 *
 *   the sum of `allocatable_minor` over a customer and currency
 *   equals that customer's account balance in that currency.
 *
 * Nothing is deleted or hidden to achieve it. Every receipt keeps its row, its
 * amount, its `unallocated_minor` and its history; what changes is which row
 * carries the claim on the shared balance.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let people = 0

async function freshCustomer(name = 'John'): Promise<string> {
  people += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Test',$2) returning id`,
    [organizationId, `${name} ${people}`],
  )
  customerId = row!.id
  return customerId
}

const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2044, 0, 1, 9, 0, 0)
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

async function invoicedRental(amountMinor: number, currency = 'USD') {
  const period = nextPeriod()
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,$6,'reserved',5000,3,0,0,
             'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, currency],
  )
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,$4,true,$5)`,
    [organizationId, rental!.id, amountMinor, currency, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])
  const [invoice] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rental!.id],
  )
  return { rentalId: rental!.id, invoiceId: invoice!.id }
}

async function receiveOnAccount(amountMinor: number, currency = 'USD'): Promise<string> {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.customer_record_credit($1, $2, $3, 'inbound')`,
      [customerId, amountMinor, currency],
    )
    return row!.id
  })
}

async function payOutOfAccount(amountMinor: number, currency = 'USD'): Promise<void> {
  await asOwner(async (session) => {
    await session.sql(`select id from public.customer_record_credit($1, $2, $3, 'outbound')`, [
      customerId,
      amountMinor,
      currency,
    ])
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

async function reverse(allocationId: string, reason = 'Applied to wrong booking') {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ id: string }>(
      `select id from public.payment_allocation_reverse($1, $2)`,
      [allocationId, reason],
    )
    return row!.id
  })
}

interface LedgerRow {
  readonly id: string
  readonly direction: string
  readonly amount_minor: number
  readonly unallocated_minor: number
  readonly allocatable_minor: number
  readonly is_allocatable: boolean
  readonly allocation_status: string
}

/** Every off-booking row for this customer, oldest first — what the list shows. */
async function rows(currency = 'USD'): Promise<LedgerRow[]> {
  return asOwner(async (session) =>
    session.sql<LedgerRow>(
      `select id, direction, amount_minor, unallocated_minor, allocatable_minor,
              is_allocatable, allocation_status
         from public.payment_ledger
        where customer_id = $1 and currency = $2 and rental_id is null
          and voided_at is null
        order by created_at, id`,
      [customerId, currency],
    ),
  )
}

/**
 * The off-booking rows that are money COMING IN. A reversal writes a
 * compensating pair -- an outbound leg off the account and an inbound leg back
 * onto it -- so the off-booking rows grow by two per cycle while the receipts
 * grow by one.
 */
async function receipts(currency = 'USD'): Promise<LedgerRow[]> {
  return (await rows(currency)).filter((row) => row.direction === 'inbound')
}

/** What "Still to assign" actually lists: the working filter, verbatim. */
async function stillToAssign(currency = 'USD'): Promise<LedgerRow[]> {
  return asOwner(async (session) =>
    session.sql<LedgerRow>(
      `select id, direction, amount_minor, unallocated_minor, allocatable_minor,
              is_allocatable, allocation_status
         from public.payment_ledger
        where customer_id = $1 and currency = $2 and voided_at is null
          and allocation_status in ('unallocated','part_allocated')
        order by created_at, id`,
      [customerId, currency],
    ),
  )
}

async function accountMinor(currency = 'USD'): Promise<number> {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ held: number }>(
      `select app.customer_account_minor($1, $2) as held`,
      [customerId, currency],
    )
    return Number(row!.held)
  })
}

/**
 * The invariant, in one place. Every test that changes money asserts it,
 * because an assignable figure that does not add up to the balance is the
 * defect whatever shape it takes.
 */
async function expectReconciled(currency = 'USD'): Promise<number> {
  const held = await accountMinor(currency)
  const offered = (await rows(currency)).reduce(
    (sum, row) => sum + Number(row.allocatable_minor),
    0,
  )
  expect(offered).toBe(held)
  return held
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'mp024-owner@example.test',
    fullName: 'Ada Reconcile',
    organizationName: 'MP-024 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  await subscribe(organizationId)

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model)
     values ($1,'Mazda','Mazda3','MP024-1','USD',0,5000,'daily') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 240_000)

afterAll(async () => {
  await db?.close()
})

describe("the owner's sequence, reproduced", () => {
  it('offers $84.00 once after an allocation is reversed, not twice', async () => {
    await freshCustomer()

    // The credit from the shortened booking lands on the account.
    await receiveOnAccount(8_400)
    const { invoiceId } = await invoicedRental(17_400)

    const first = (await stillToAssign())[0]!
    expect(first.allocatable_minor).toBe(8_400)

    // Allocated, then reversed — both of which the owner confirmed work.
    const allocationId = await allocate(first.id, invoiceId, 8_400)
    await reverse(allocationId)

    // The account is back to $84.00. That much was always right.
    expect(await accountMinor()).toBe(8_400)

    /*
     * The reversal wrote a second off-booking inbound leg rather than deleting
     * anything, so there are now two rows. Both must still exist -- the audit
     * trail is the point of recording it that way -- but between them they may
     * only claim $84.00.
     */
    const all = await receipts()
    expect(all.length).toBe(2)

    const offered = await stillToAssign()
    expect(offered.length).toBe(1)
    expect(offered[0]!.allocatable_minor).toBe(8_400)

    await expectReconciled()
  })

  it('does not inflate further with each additional cycle', async () => {
    await freshCustomer()
    await receiveOnAccount(8_400)
    const { invoiceId } = await invoicedRental(17_400)

    for (let cycle = 0; cycle < 3; cycle += 1) {
      const next = (await stillToAssign())[0]!
      expect(next.allocatable_minor).toBe(8_400)
      await reverse(await allocate(next.id, invoiceId, 8_400))

      // The row count grows, because nothing is deleted. The money does not.
      expect(await expectReconciled()).toBe(8_400)
      expect((await stillToAssign()).length).toBe(1)
    }

    expect((await receipts()).length).toBe(4)
  })
})

describe('what must keep working', () => {
  it('shows a single available payment in full', async () => {
    await freshCustomer()
    const id = await receiveOnAccount(5_000)

    const offered = await stillToAssign()
    expect(offered.length).toBe(1)
    expect(offered[0]!.id).toBe(id)
    expect(offered[0]!.allocatable_minor).toBe(5_000)
    await expectReconciled()
  })

  it('shows two genuine receipts separately, and does not collapse them', async () => {
    await freshCustomer()
    await receiveOnAccount(5_000)
    await receiveOnAccount(3_000)

    const offered = await stillToAssign()
    expect(offered.length).toBe(2)
    expect(offered.map((row) => Number(row.allocatable_minor))).toEqual([5_000, 3_000])
    expect(await expectReconciled()).toBe(8_000)
  })

  it('leaves the remainder on the later receipt after a full allocation of the first', async () => {
    await freshCustomer()
    const first = await receiveOnAccount(5_000)
    await receiveOnAccount(3_000)
    const { invoiceId } = await invoicedRental(20_000)

    await allocate(first, invoiceId, 5_000)

    expect(await expectReconciled()).toBe(3_000)
    const offered = await stillToAssign()
    expect(offered.length).toBe(1)
    expect(offered[0]!.allocatable_minor).toBe(3_000)
  })

  it('shows the correct remainder after a partial allocation', async () => {
    await freshCustomer()
    const id = await receiveOnAccount(5_000)
    const { invoiceId } = await invoicedRental(20_000)

    await allocate(id, invoiceId, 2_000)

    const [row] = await rows()
    expect(row!.unallocated_minor).toBe(3_000)
    expect(row!.allocatable_minor).toBe(3_000)
    expect(row!.allocation_status).toBe('part_allocated')
    expect(await expectReconciled()).toBe(3_000)
  })

  it('reduces what is offered when money is refunded off the account', async () => {
    await freshCustomer()
    await receiveOnAccount(5_000)
    await receiveOnAccount(3_000)

    // $30.00 paid back out. Two receipts totalling $80.00 now draw on $50.00.
    await payOutOfAccount(3_000)

    expect(await expectReconciled()).toBe(5_000)
    const offered = await stillToAssign()
    expect(offered.reduce((sum, row) => sum + Number(row.allocatable_minor), 0)).toBe(5_000)

    // And no row claims more than it is itself worth.
    for (const row of offered) {
      expect(Number(row.allocatable_minor)).toBeLessThanOrEqual(Number(row.unallocated_minor))
    }
  })

  it('offers nothing at all on an account that nets to nought', async () => {
    await freshCustomer()
    await receiveOnAccount(5_000)
    await payOutOfAccount(5_000)

    expect(await expectReconciled()).toBe(0)
    expect(await stillToAssign()).toHaveLength(0)
    expect((await receipts()).every((row) => !row.is_allocatable)).toBe(true)
  })

  it('keeps currencies apart', async () => {
    await freshCustomer()
    await receiveOnAccount(5_000, 'USD')
    await receiveOnAccount(7_000, 'EUR')

    expect(await expectReconciled('USD')).toBe(5_000)
    expect(await expectReconciled('EUR')).toBe(7_000)

    // Spending the euros must not change what the dollars offer.
    await payOutOfAccount(7_000, 'EUR')
    expect(await expectReconciled('USD')).toBe(5_000)
    expect(await expectReconciled('EUR')).toBe(0)
  })

  it('keeps customers apart', async () => {
    const first = await freshCustomer('Alpha')
    await receiveOnAccount(5_000)
    const second = await freshCustomer('Beta')
    await receiveOnAccount(9_000)

    expect(await expectReconciled()).toBe(9_000)

    customerId = first
    expect(await expectReconciled()).toBe(5_000)
    customerId = second
  })
})

describe('what is on the row that stops carrying the balance', () => {
  it('keeps its amount, its history and its place in the list', async () => {
    await freshCustomer()
    const original = await receiveOnAccount(8_400)
    const { invoiceId } = await invoicedRental(17_400)
    await reverse(await allocate(original, invoiceId, 8_400))

    const all = await receipts()
    const quiet = all.find((row) => Number(row.allocatable_minor) === 0)
    expect(quiet).toBeDefined()

    // Nothing was deleted and nothing was zeroed but the claim on the pool.
    expect(Number(quiet!.amount_minor)).toBe(8_400)
    expect(Number(quiet!.unallocated_minor)).toBe(8_400)
    expect(quiet!.is_allocatable).toBe(false)

    // And it says why, rather than leaving an operator to guess.
    expect(quiet!.allocation_status).toBe('counted_elsewhere')
  })

  it('still appears in the full payment history', async () => {
    await freshCustomer()
    const original = await receiveOnAccount(8_400)
    const { invoiceId } = await invoicedRental(17_400)
    const allocationId = await allocate(original, invoiceId, 8_400)
    await reverse(allocationId, 'Applied to wrong booking')

    const all = await receipts()
    expect(all.length).toBe(2)

    // The allocation and its reversal are both still on the record.
    const history = await asOwner(async (session) =>
      session.sql<{ amount_minor: number; reversal_reason: string | null }>(
        `select amount_minor, reversal_reason from public.payment_allocations
          where payment_id = $1 order by created_at`,
        [original],
      ),
    )
    expect(history.length).toBe(2)
    expect(Number(history[0]!.amount_minor)).toBe(8_400)
    expect(Number(history[1]!.amount_minor)).toBe(-8_400)
    expect(history[1]!.reversal_reason).toBe('Applied to wrong booking')
  })
})

describe('the database still refuses what it always refused', () => {
  it('will not spend more than the account holds, whichever row is used', async () => {
    await freshCustomer()
    const original = await receiveOnAccount(8_400)
    const { invoiceId } = await invoicedRental(17_400)
    await reverse(await allocate(original, invoiceId, 8_400))

    // Both rows exist and both read $84.00 unallocated. Allocating from each
    // in turn must not spend $168.00.
    const all = await receipts()
    expect(all.length).toBe(2)

    await allocate(all[0]!.id, invoiceId, 8_400)
    await expect(allocate(all[1]!.id, invoiceId, 8_400)).rejects.toThrow(
      /nothing is held on this customer's account/i,
    )

    expect(await expectReconciled()).toBe(0)
  })
})
