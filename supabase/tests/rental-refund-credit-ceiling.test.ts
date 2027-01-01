// @vitest-environment node
/**
 * The customer-credit ceiling on an outbound rental charge.
 *
 * An outbound rental charge is a refund, and two different questions bound it:
 *
 *   "Did that much money ever come in?"   -> the received-payments ceiling
 *   "Do we still owe it?"                 -> the customer-credit ceiling
 *
 * Only the first survived the function replacement in 20270217100000. The
 * second was restored by 20270219100000, and this file is the behaviour that
 * says so -- `rental-invoicing.test.ts` holds the single case that caught the
 * loss, and this file holds the boundary either side of it.
 *
 * WHY IT MATTERS. A contract charged 15,000 and paid 15,000 owes the customer
 * nothing. Give it a 5,000 concession and it owes exactly 5,000. With only the
 * received-payments ceiling in place the database would let the desk pay out
 * 15,000 -- ten thousand of somebody else's money, on a contract that shows it
 * as a negative balance afterwards.
 *
 * ON CONCURRENCY. PGlite has one connection, so two sessions cannot race for
 * the same credit here. What is asserted below is the property that makes the
 * race safe: the rental row is taken `for update` before the ceiling is read,
 * so a second refund waits for the first to commit and then measures against
 * the balance the first one left. The race itself is
 * `concurrency/release-d-refund-ceiling.concurrency.test.ts`, against real
 * PostgreSQL.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string

let seed = 0

interface Contract {
  readonly rentalId: string
  readonly invoiceId: string
}

function asOwner<T>(fn: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, fn)
}

/**
 * A contract charged `totalMinor`, invoiced, paid in full, and then given a
 * standalone concession of `concessionMinor`.
 *
 * Paid in full first, deliberately: it is the state in which the two ceilings
 * disagree, and the only one where the missing guard is visible.
 */
async function settledContract(totalMinor: number, concessionMinor: number): Promise<Contract> {
  seed += 1
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3, now() + ($4 || ' days')::interval, now() + (($4::int + 3) || ' days')::interval,
             'USD','reserved',5000,3,0,0,'daily')
     returning id`,
    [organizationId, vehicleId, customerId, String(seed * 10)],
  )
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,1)`,
    [organizationId, rental!.id, totalMinor],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])

  const [invoice] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rental!.id],
  )

  await db.sql(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1,$2,$3,'inbound','cash',$4,'USD','rental_charge', now())`,
    [organizationId, rental!.id, customerId, totalMinor],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])

  if (concessionMinor > 0) {
    await db.sql(`select public.rental_credit_note_issue($1, $2, $3, null)`, [
      invoice!.id,
      'Standalone concession',
      concessionMinor,
    ])
  }

  return { rentalId: rental!.id, invoiceId: invoice!.id }
}

function refund(rentalId: string, amountMinor: number) {
  return asOwner((session) =>
    session.sql(
      `select public.rental_record_payment(
         $1, $2, 'outbound', 'rental_charge', 'cash', now(), null, 'Refund', null
       )`,
      [rentalId, amountMinor],
    ),
  )
}

async function balanceDue(rentalId: string): Promise<number> {
  const [row] = await db.sql<{ balance_due_minor: number }>(
    `select balance_due_minor from public.rentals where id = $1`,
    [rentalId],
  )
  return Number(row!.balance_due_minor)
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'refund-ceiling-owner@example.test',
    fullName: 'Ola Ceiling',
    organizationName: 'Refund Ceiling Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model)
     values ($1,'Mazda','3','CEIL-0001','USD',0,5000,'daily') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Dana','Okafor') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------
describe('a refund against customer credit', () => {
  it('is allowed below the credit that exists', async () => {
    const contract = await settledContract(15000, 5000)
    expect(await balanceDue(contract.rentalId)).toBe(-5000)

    await refund(contract.rentalId, 4999)

    expect(await balanceDue(contract.rentalId)).toBe(-1)
  })

  it('is allowed for exactly the credit that exists, to the last minor unit', async () => {
    const contract = await settledContract(15000, 5000)

    await refund(contract.rentalId, 5000)

    // Settled: the concession has been paid out and nothing is owed either way.
    expect(await balanceDue(contract.rentalId)).toBe(0)
  })

  /*
   * The boundary the whole guard exists for. 5,001 against 5,000 of credit is
   * one minor unit of money the agency does not owe, and the received-payments
   * ceiling -- 15,000 on this contract -- says nothing about it.
   */
  it('is refused one minor unit above the credit, and changes nothing', async () => {
    const contract = await settledContract(15000, 5000)

    const message = await db.expectRejection(
      () => refund(contract.rentalId, 5001),
      /only 5000 is available as customer credit/i,
    )
    expect(message).toMatch(/customer credit/i)

    expect(await balanceDue(contract.rentalId)).toBe(-5000)
    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.payments
        where rental_id = $1 and direction = 'outbound'`,
      [contract.rentalId],
    )
    expect(Number(count!.n)).toBe(0)
  })

  /*
   * A contract paid exactly, with no concession, owes nothing. The money came
   * in, so the received-payments ceiling allows a refund; the customer-credit
   * ceiling is the only thing that does not. Refunding here is what a credit
   * note is for -- it is refused rather than quietly recorded as a negative
   * balance nobody authorised.
   */
  it('is refused where no credit exists at all', async () => {
    const contract = await settledContract(15000, 0)
    expect(await balanceDue(contract.rentalId)).toBe(0)

    await db.expectRejection(
      () => refund(contract.rentalId, 1),
      /only 0 is available as customer credit/i,
    )

    expect(await balanceDue(contract.rentalId)).toBe(0)
  })

  /*
   * Each refund measures against the balance the previous one left, not
   * against the concession as first issued. Three 2,000s against 5,000 of
   * credit is 6,000, and the third one is where that becomes true.
   */
  it('lets partial refunds consume the credit, and stops at the point they exhaust it', async () => {
    const contract = await settledContract(15000, 5000)

    await refund(contract.rentalId, 2000)
    expect(await balanceDue(contract.rentalId)).toBe(-3000)

    await refund(contract.rentalId, 2000)
    expect(await balanceDue(contract.rentalId)).toBe(-1000)

    await db.expectRejection(
      () => refund(contract.rentalId, 2000),
      /only 1000 is available as customer credit/i,
    )
    expect(await balanceDue(contract.rentalId)).toBe(-1000)

    // The remainder is still payable, which is the point of refusing the rest.
    await refund(contract.rentalId, 1000)
    expect(await balanceDue(contract.rentalId)).toBe(0)
  })
})

// -----------------------------------------------------------------------------
describe('the one exemption', () => {
  /*
   * An allocation reversal moves money that is already on the contract back to
   * the customer account. It disburses nothing, so the credit ceiling does not
   * apply to it -- and it would otherwise be refused outright, because money
   * allocated to an unpaid invoice leaves no customer credit behind.
   *
   * It is exempted by a transaction-local session setting that
   * payment_allocation_reverse is the only writer of, and
   * rental_record_payment the only reader of. That pairing is asserted
   * structurally in function-replacement-guards.test.ts; this is the behaviour.
   */
  it('lets a legitimate internal allocation reversal through', async () => {
    seed += 1
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3, now() + ($4 || ' days')::interval, now() + (($4::int + 3) || ' days')::interval,
               'USD','reserved',5000,3,0,0,'daily')
       returning id`,
      [organizationId, vehicleId, customerId, String(seed * 10)],
    )
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental','Hire',1,15000,15000,'USD',true,1)`,
      [organizationId, rental!.id],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])
    const [invoice] = await db.sql<{ id: string }>(
      `select id from public.rental_invoice_issue($1, null)`,
      [rental!.id],
    )

    const sourceId = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select id from public.customer_record_credit($1, 5000, 'USD', 'inbound')`,
        [customerId],
      )
      return row!.id
    })
    const allocationId = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select id from public.payment_allocate($1,$2,5000,gen_random_uuid())`,
        [sourceId, invoice!.id],
      )
      return row!.id
    })

    // 15,000 owed, 5,000 allocated: the contract is in debit, so there is no
    // customer credit at all and a plain refund of 5,000 is refused.
    expect(await balanceDue(rental!.id)).toBe(10000)
    await db.expectRejection(
      () => refund(rental!.id, 5000),
      /only 0 is available as customer credit/i,
    )

    // The same 5,000, moved by the reversal rather than paid out, is allowed.
    await asOwner((session) =>
      session.sql(`select id from public.payment_allocation_reverse($1, 'changed our minds')`, [
        allocationId,
      ]),
    )

    expect(await balanceDue(rental!.id)).toBe(15000)
  })

  /*
   * And the exemption closes behind it. A transaction-local setting does not
   * survive the statement that set it, so the next ordinary refund is bounded
   * again -- if it leaked, every refund after any reversal would be unguarded.
   */
  it('does not leave the exemption standing for the next refund', async () => {
    const contract = await settledContract(15000, 5000)

    await db.expectRejection(
      () => refund(contract.rentalId, 5001),
      /only 5000 is available as customer credit/i,
    )
  })
})

// -----------------------------------------------------------------------------
describe('what makes the concurrent case safe', () => {
  /*
   * Not a race -- PGlite cannot run one. This is the reason the race has an
   * answer: the row is taken `for update` at the top of the function, before
   * any ceiling is computed, so two refunds against the same contract are
   * serialised and the second reads the balance the first committed.
   *
   * Asserted against the catalogue rather than the file, because the file is
   * not what runs.
   */
  it('takes the rental row for update before it reads any ceiling', async () => {
    const [row] = await db.sql<{ def: string }>(
      `select pg_get_functiondef(
         'public.rental_record_payment(uuid,bigint,public.payment_direction,public.payment_purpose,public.payment_method,timestamptz,text,text,uuid,uuid)'::regprocedure
       ) as def`,
    )
    const body = row!.def

    const lock = body.indexOf('for update')
    const ceiling = body.indexOf('is available as customer credit')

    expect(lock).toBeGreaterThan(-1)
    expect(ceiling).toBeGreaterThan(-1)
    expect(lock).toBeLessThan(ceiling)
  })
})
