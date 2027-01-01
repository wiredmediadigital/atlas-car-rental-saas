// @vitest-environment node
/**
 * RD-4, D-RD4-1 — an internal transfer is classified structurally, and the
 * classification cannot be forged.
 *
 * The defect this closes: moving money between a booking and the same
 * customer's account wrote two rental_charge payments that cancelled out.
 * Net cash was right; both GROSS lines rose by the transferred amount, and
 * the payment count rose by two, because nothing in the data said which rows
 * were two halves of one movement.
 *
 * The classification is a shared `account_transfer_id` on both halves. It is
 * writable by an ordinary client — which is what lets both functions keep
 * invoker rights and the RLS that goes with them — and it is SELF-VALIDATING:
 * a deferred constraint refuses the commit unless the id names exactly two
 * balanced halves. An id that does not is not a classification, it is a
 * refused transaction.
 *
 * So the tests come in two halves of their own: that the reports now tell the
 * difference, and that nobody can tell them a lie.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let ownerId: string
let vehicleId: string
let customerId: string
let otherOrganizationId: string
let otherCustomerId: string

const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2043, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const start = new Date(cursor)
  const end = new Date(cursor + days * DAY)
  cursor += (days + 5) * DAY
  return { startsAt: start.toISOString(), endsAt: end.toISOString() }
}

async function booking(totalMinor: number, org = organizationId, customer = customerId) {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved', 10000, 3)
     returning id`,
    [org, vehicleId, customer, period.startsAt, period.endsAt],
  )
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency)
     values ($1, $2, 'base_rental', '3 day hire', 1, $3, $3, 'EUR')`,
    [org, row!.id, totalMinor],
  )
  return row!.id
}

interface Figures {
  net: number
  chargesIn: number
  refundsOut: number
  count: number
}

const figures = async (): Promise<Figures> => {
  const rows = await db.asUser(ownerId, (session) =>
    session.sql<{
      currency: string
      rental_revenue_minor: number
      rental_charges_in_minor: number
      rental_refunds_out_minor: number
      rental_payment_count: number
    }>(
      `select currency, rental_revenue_minor, rental_charges_in_minor,
              rental_refunds_out_minor, rental_payment_count
         from public.report_business_summary($1, '2026-01-01'::date, '2027-06-01'::date)`,
      [organizationId],
    ),
  )
  const row = rows.find((candidate) => candidate.currency === 'EUR')
  return {
    net: Number(row?.rental_revenue_minor ?? 0),
    chargesIn: Number(row?.rental_charges_in_minor ?? 0),
    refundsOut: Number(row?.rental_refunds_out_minor ?? 0),
    count: Number(row?.rental_payment_count ?? 0),
  }
}

const onAccount = async (customer = customerId) => {
  const [row] = await db.asUser(ownerId, (session) =>
    session.sql<{ on_account_minor: number }>(
      `select on_account_minor from public.customer_account_balance($1) where currency = 'EUR'`,
      [customer],
    ),
  )
  return Number(row?.on_account_minor ?? 0)
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@transfer-classification.test',
    organizationName: 'Transfer Classification Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  ownerId = owner.userId
  organizationId = owner.organizationId

  const other = await signUp(db, {
    email: 'other@transfer-classification.test',
    organizationName: 'Other Agency',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!other.organizationId) throw new Error('Second agency not created')
  otherOrganizationId = other.organizationId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                                  daily_rate_minor)
     values ($1, 'Opel', 'Corsa', 'XFER-1', 'EUR', 10000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Inês', 'Carvalho') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [otherCustomer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Somebody', 'Else') returning id`,
    [otherOrganizationId],
  )
  otherCustomerId = otherCustomer!.id
}, 600_000)

afterAll(async () => db?.close())

describe('moving money onto a customer’s account is not takings', () => {
  it('changes no figure on the business report at all', async () => {
    const id = await booking(30_000)
    await db.sql(`select public.rental_record_payment($1, 30000, 'inbound', 'rental_charge')`, [id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_cancel($1, 'called off', 5000)`, [id]),
    )

    const before = await figures()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_move_to_account($1, 25000)`, [id]),
    )

    const after = await figures()

    // The whole of the defect, in four assertions.
    expect(after.net).toBe(before.net)
    expect(after.chargesIn).toBe(before.chargesIn)
    expect(after.refundsOut).toBe(before.refundsOut)
    expect(after.count).toBe(before.count)
  })

  it('still puts the money on the customer’s account', async () => {
    expect(await onAccount()).toBe(25_000)
  })

  it('marks both halves with one id, and nothing else', async () => {
    const rows = await db.sql<{ n: string; ids: string }>(
      `select count(*)::text n, count(distinct account_transfer_id)::text ids
         from public.payments
        where customer_id = $1 and account_transfer_id is not null`,
      [customerId],
    )
    expect(Number(rows[0]!.n)).toBe(2)
    expect(Number(rows[0]!.ids)).toBe(1)
  })

  it('shows the pair in the ledger, marked, rather than hiding it', async () => {
    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{ direction: string; account_transfer_id: string | null }>(
        `select direction, account_transfer_id from public.customer_payment_ledger
          where customer_id = $1 and account_transfer_id is not null order by direction`,
        [customerId],
      ),
    )

    // Traceable, and structurally identifiable without reading a note.
    expect(rows.map((row) => row.direction)).toEqual(['inbound', 'outbound'])
    expect(rows[0]!.account_transfer_id).toBe(rows[1]!.account_transfer_id)
  })
})

describe('spending that money on another booking is not takings either', () => {
  it('changes no figure on the business report', async () => {
    const id = await booking(40_000)
    const before = await figures()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.customer_apply_credit($1, $2, 25000)`, [customerId, id]),
    )

    const after = await figures()

    expect(after.net).toBe(before.net)
    expect(after.chargesIn).toBe(before.chargesIn)
    expect(after.refundsOut).toBe(before.refundsOut)
    expect(after.count).toBe(before.count)
  })

  it('still reduces what that booking is owed, and empties the account', async () => {
    expect(await onAccount()).toBe(0)

    const [row] = await db.sql<{ amount_paid_minor: number }>(
      `select amount_paid_minor from public.rentals
        where customer_id = $1 order by created_at desc limit 1`,
      [customerId],
    )
    expect(Number(row!.amount_paid_minor)).toBe(25_000)
  })
})

describe('what external money still does', () => {
  it('a real payment still counts as money received', async () => {
    const id = await booking(20_000)
    const before = await figures()

    await db.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'rental_charge')`, [id])

    const after = await figures()
    expect(after.chargesIn).toBe(before.chargesIn + 20_000)
    expect(after.net).toBe(before.net + 20_000)
    expect(after.count).toBe(before.count + 1)
  })

  it('a real refund still counts as money refunded', async () => {
    const id = await booking(10_000)
    /*
     * PAID 14,000 AGAINST A 10,000 CONTRACT, so 4,000 is genuinely owed back.
     *
     * This fixture used to pay exactly 10,000 and then refund 4,000, which the
     * database accepted for three weeks because 20270217100000 had deleted the
     * customer-credit ceiling without anyone noticing. 20270219100000 restored
     * it, and this fixture stopped being a state the product permits.
     *
     * The test is about REPORTING -- that external money going out is counted
     * as external money going out -- so the overpayment changes nothing it
     * asserts. It only makes the refund one the desk could actually record.
     */
    await db.sql(`select public.rental_record_payment($1, 14000, 'inbound', 'rental_charge')`, [id])
    const before = await figures()

    await db.sql(`select public.rental_record_payment($1, 4000, 'outbound', 'rental_charge')`, [id])

    const after = await figures()
    expect(after.refundsOut).toBe(before.refundsOut + 4_000)
    expect(after.net).toBe(before.net - 4_000)
  })

  it('a deposit is still a deposit, and is not swept into a transfer', async () => {
    const id = await booking(10_000)
    await db.sql(`select public.rental_record_payment($1, 6000, 'inbound', 'deposit')`, [id])

    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.payments
        where purpose = 'deposit' and account_transfer_id is not null`,
    )
    expect(Number(row!.n)).toBe(0)
  })

  it('a voided transfer half keeps its marker and its reason', async () => {
    const [leg] = await db.sql<{ id: string }>(
      `select id from public.payments
        where customer_id = $1 and account_transfer_id is not null and rental_id is not null
        limit 1`,
      [customerId],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_void_payment($1, 'Recorded in error')`, [leg!.id]),
    )

    const [row] = await db.sql<{
      voided_at: string | null
      void_reason: string | null
      account_transfer_id: string | null
    }>(`select voided_at, void_reason, account_transfer_id from public.payments where id = $1`, [
      leg!.id,
    ])
    expect(row!.voided_at).not.toBeNull()
    expect(row!.void_reason).toBe('Recorded in error')
    expect(row!.account_transfer_id).not.toBeNull()
  })
})

/*
 * The half that matters most. The marker is writable by a client, so the
 * question is not whether it can be written but whether writing it can ever
 * say something untrue.
 */
describe('nobody can forge a classification', () => {
  const mark = (session: TestDatabase, paymentId: string, transferId: string) =>
    session.sql(`update public.payments set account_transfer_id = $2 where id = $1`, [
      paymentId,
      transferId,
    ])

  /*
   * The first line of defence is older than this work and is not weakened by
   * it: 20261206100100 took UPDATE on payments away from `authenticated`, so
   * that table UPDATE could not become a second void API. The marker travels
   * in on the INSERT precisely so that boundary did not have to move.
   */
  it('gives a signed-in user no way to write the marker onto an existing payment', async () => {
    const id = await booking(9_000)
    const [payment] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 9000, 'inbound', 'rental_charge')).id as id`,
      [id],
    )

    await db.asUser(ownerId, (session) =>
      session.expectRejection(
        () => mark(session, payment!.id, '33333333-3333-4333-8333-333333333333'),
        /permission denied/i,
      ),
    )
  })

  /*
   * The service role keeps its UPDATE, as the trusted maintenance boundary.
   * It is not exempt from the guard, which is where the rules live.
   */
  it('refuses the service role a payment recorded in an earlier transaction', async () => {
    const id = await booking(9_000)
    const [payment] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 9000, 'inbound', 'rental_charge')).id as id`,
      [id],
    )

    await db.asServiceRole(ownerId, (session) =>
      session.expectRejection(
        () => mark(session, payment!.id, '33333333-3333-4333-8333-333333333334'),
        /transaction that recorded it/i,
      ),
    )
  })

  it('refuses the service role a change to a marker already set', async () => {
    const [leg] = await db.sql<{ id: string }>(
      `select id from public.payments where customer_id = $1 and account_transfer_id is not null
        limit 1`,
      [customerId],
    )

    await db.asServiceRole(ownerId, (session) =>
      session.expectRejection(
        () => mark(session, leg!.id, '55555555-5555-4555-8555-555555555555'),
        /not by editing the record/i,
      ),
    )
  })

  it('refuses to put the marker on a deposit when the payment is recorded', async () => {
    const id = await booking(9_000)

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_record_payment($1, 9000, 'inbound', 'deposit', 'cash',
                       null, null, null, null, $2)`,
            [id, '44444444-4444-4444-8444-444444444444'],
          ),
        ),
      /rental-charge payment/i,
    )
  })

  /*
   * And the shape rule, which is about the data rather than about who is
   * asking — so not even the owner of the table can assert something untrue.
   */
  it('refuses a lone half at commit', async () => {
    const id = await booking(9_000)
    /*
     * A refund needs something to refund AND something still owed: the
     * contract is overpaid, so 9,000 is customer credit rather than money the
     * agency has earned. The original comment here said only the first half of
     * that, because the ceiling that enforces the second had been deleted by
     * the migration this suite was written alongside.
     */
    await db.sql(`select public.rental_record_payment($1, 18000, 'inbound', 'rental_charge')`, [id])
    const [payment] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 9000, 'outbound', 'rental_charge')).id as id`,
      [id],
    )

    await db.expectRejection(async () => {
      await db.sql('begin')
      await mark(db, payment!.id, '11111111-1111-4111-8111-111111111111')
      await db.sql('commit')
    }, /two balanced halves/i)
    await db.sql('rollback')

    const [row] = await db.sql<{ account_transfer_id: string | null }>(
      `select account_transfer_id from public.payments where id = $1`,
      [payment!.id],
    )
    expect(row!.account_transfer_id).toBeNull()
  })

  it('refuses two halves that do not balance', async () => {
    const id = await booking(9_000)
    // Overpaid, so the 5,000 refund below comes out of customer credit.
    await db.sql(`select public.rental_record_payment($1, 14000, 'inbound', 'rental_charge')`, [id])
    const [out] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 5000, 'outbound', 'rental_charge')).id as id`,
      [id],
    )
    const [inbound] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 7000, 'inbound', 'rental_charge')).id as id`,
      [id],
    )

    await db.expectRejection(async () => {
      await db.sql('begin')
      await mark(db, out!.id, '22222222-2222-4222-8222-222222222222')
      await mark(db, inbound!.id, '22222222-2222-4222-8222-222222222222')
      await db.sql('commit')
    }, /two balanced halves/i)
    await db.sql('rollback')
  })

  it('refuses a pair that crosses a currency boundary', async () => {
    const id = await booking(9_000)
    // Overpaid, so the 9,000 refund below comes out of customer credit.
    await db.sql(`select public.rental_record_payment($1, 18000, 'inbound', 'rental_charge')`, [id])
    const [out] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 9000, 'outbound', 'rental_charge')).id as id`,
      [id],
    )
    const [inbound] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, null, $2, 'inbound', 'rental_charge', 'other', 9000, 'USD', now())
       returning id`,
      [organizationId, customerId],
    )

    await db.expectRejection(async () => {
      await db.sql('begin')
      await mark(db, out!.id, '66666666-6666-4666-8666-666666666666')
      await mark(db, inbound!.id, '66666666-6666-4666-8666-666666666666')
      await db.sql('commit')
    }, /one currency|two balanced halves/i)
    await db.sql('rollback')
  })

  it('refuses a pair that crosses an agency boundary', async () => {
    const [mine] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, null, $2, 'outbound', 'rental_charge', 'other', 1500, 'EUR', now())
       returning id`,
      [organizationId, customerId],
    )
    const [theirs] = await db.sql<{ id: string }>(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, null, $2, 'inbound', 'rental_charge', 'other', 1500, 'EUR', now())
       returning id`,
      [otherOrganizationId, otherCustomerId],
    )

    await db.expectRejection(async () => {
      await db.sql('begin')
      await mark(db, mine!.id, '77777777-7777-4777-8777-777777777777')
      await mark(db, theirs!.id, '77777777-7777-4777-8777-777777777777')
      await db.sql('commit')
    }, /one agency|one customer|two balanced halves/i)
    await db.sql('rollback')
  })
})

describe('the database can say that every marker it holds is honest', () => {
  it('has no unbalanced pair anywhere', async () => {
    const rows = await db.sql<{ account_transfer_id: string }>(
      `select account_transfer_id from public.payments
        where account_transfer_id is not null
        group by account_transfer_id
       having count(*) <> 2
           or count(distinct currency) <> 1
           or count(distinct customer_id) <> 1
           or count(distinct organization_id) <> 1
           or coalesce(sum(amount_minor) filter (where direction = 'inbound'), 0)
              <> coalesce(sum(amount_minor) filter (where direction = 'outbound'), 0)`,
    )
    expect(rows).toEqual([])
  })

  it('never carries both markers on one row', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.payments
        where account_transfer_id is not null and deposit_transfer_id is not null`,
    )
    expect(Number(row!.n)).toBe(0)
  })
})
