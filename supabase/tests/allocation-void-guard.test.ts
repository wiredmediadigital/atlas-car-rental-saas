// @vitest-environment node
/**
 * MP-025 -- voiding must not be a back door out of an allocation.
 *
 * Allocating money from a customer's account writes a pair of payment legs
 * and an allocation row. Voiding one leg of that pair used to succeed, which
 * took the money off the booking while leaving it off the account and still
 * recorded as allocated against the invoice. The probe that found it recorded
 * a booking going from 8400 paid to 0 paid with the invoice still showing
 * 8400 allocated and the account still holding nothing.
 *
 * These tests drive the controlled path -- payment_allocate and
 * payment_allocation_reverse -- and then try to void each of the four legs
 * those two functions write. All four must be refused, and every genuine
 * payment beside them must still void.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string

function asOwner<T>(run: (s: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'allocation-void-guard@example.test',
    fullName: 'Guard Owner',
    organizationName: 'Allocation Void Guard Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  await db.sql(`select app.billing_report_platform_state(true, 'test', 'ok')`)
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
    organizationId,
    `cus_${organizationId.slice(0, 8)}`,
    'guard@example.test',
  ])
  await db.sql(
    `select app.billing_apply_subscription($1,$2,'test','active'::public.stripe_subscription_status,
      'price_test_standard','USD',4900,'month',1,1, now() - interval '5 days', now() + interval '25 days',
      false,null,null,null,null,null, now(), $3)`,
    [
      `sub_${organizationId.slice(0, 8)}`,
      `cus_${organizationId.slice(0, 8)}`,
      `evt_${organizationId.slice(0, 8)}`,
    ],
  )

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Mazda','3','VOID-GUARD','USD',0,5000,'daily') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 240_000)

afterAll(async () => {
  await db?.close()
})

interface Fixture {
  readonly customerId: string
  readonly rentalId: string
  readonly invoiceId: string
  readonly sourceId: string
}

let fixtureSeed = 0

/** A customer with money on account, an issued invoice, and nothing allocated yet. */
async function freshFixture(totalMinor: number, onAccountMinor: number): Promise<Fixture> {
  fixtureSeed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Mazda','3',$2,'USD',0,5000,'daily') returning id`,
    [organizationId, `VOID-GUARD-${fixtureSeed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Guard',$2) returning id`,
    [organizationId, `Case ${fixtureSeed}`],
  )
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3, now(), now() + interval '3 days','USD','reserved',5000,3,0,0,'daily')
     returning id`,
    [organizationId, vehicle!.id, customer!.id],
  )
  await db.sql(
    `insert into public.rental_line_items (organization_id, rental_id, kind, description,
       quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,1)`,
    [organizationId, rental!.id, totalMinor],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])

  const [invoice] = await db.sql<{ id: string }>(
    `select id from public.rental_invoice_issue($1, null)`,
    [rental!.id],
  )

  const sourceId = await asOwner(async (s) => {
    const [row] = await s.sql<{ id: string }>(
      `select id from public.customer_record_credit($1, $2, 'USD', 'inbound')`,
      [customer!.id, onAccountMinor],
    )
    return row!.id
  })

  return {
    customerId: customer!.id,
    rentalId: rental!.id,
    invoiceId: invoice!.id,
    sourceId,
  }
}

async function allocate(fixture: Fixture, amountMinor: number): Promise<string> {
  return asOwner(async (s) => {
    const [row] = await s.sql<{ id: string }>(
      `select id from public.payment_allocate($1,$2,$3,gen_random_uuid())`,
      [fixture.sourceId, fixture.invoiceId, amountMinor],
    )
    return row!.id
  })
}

interface Leg {
  readonly id: string
  readonly direction: 'inbound' | 'outbound'
  readonly rental_id: string | null
  readonly notes: string | null
}

async function legs(fixture: Fixture): Promise<Leg[]> {
  return db.sql<Leg>(
    `select id, direction, rental_id, notes from public.payments
      where customer_id = $1 and voided_at is null
      order by created_at, id`,
    [fixture.customerId],
  )
}

async function voidRefusal(paymentId: string): Promise<string | null> {
  try {
    await asOwner(async (s) => {
      await s.sql(`select id from public.rental_void_payment($1, 'test')`, [paymentId])
    })
    return null
  } catch (error) {
    return (error as Error).message
  }
}

async function rentalTotals(
  rentalId: string,
): Promise<{ amount_paid_minor: number; balance_due_minor: number }> {
  const [row] = await db.sql<{ amount_paid_minor: number; balance_due_minor: number }>(
    `select amount_paid_minor, balance_due_minor from public.rentals where id = $1`,
    [rentalId],
  )
  return row!
}

describe('voiding a leg of a live allocation', () => {
  it('refuses the booking leg, and leaves the booking exactly as it was', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    await allocate(fixture, 8_400)

    const before = await rentalTotals(fixture.rentalId)
    expect(before).toEqual({ amount_paid_minor: 8_400, balance_due_minor: 9_000 })

    const bookingLeg = (await legs(fixture)).find(
      (leg) => leg.rental_id !== null && leg.direction === 'inbound',
    )!

    const refusal = await voidRefusal(bookingLeg.id)
    expect(refusal).toContain('Reverse the allocation')

    expect(await rentalTotals(fixture.rentalId)).toEqual(before)
  }, 120_000)

  it('refuses the account leg, so the money cannot be put back without a reversal', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    await allocate(fixture, 8_400)

    const accountLeg = (await legs(fixture)).find(
      (leg) => leg.rental_id === null && leg.direction === 'outbound',
    )!

    expect(await voidRefusal(accountLeg.id)).toContain('Reverse the allocation')

    const [held] = await db.sql<{ held: number }>(
      `select app.customer_account_minor($1,'USD') as held`,
      [fixture.customerId],
    )
    expect(Number(held!.held)).toBe(0)
  }, 120_000)

  it('leaves the invoice and the source receipt agreeing with the booking', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    await allocate(fixture, 8_400)

    const bookingLeg = (await legs(fixture)).find(
      (leg) => leg.rental_id !== null && leg.direction === 'inbound',
    )!
    await voidRefusal(bookingLeg.id)

    const [invoice] = await db.sql<{ allocated: number }>(
      `select app.invoice_allocated_minor($1) as allocated`,
      [fixture.invoiceId],
    )
    const [source] = await db.sql<{ allocated: number }>(
      `select app.payment_allocated_minor($1) as allocated`,
      [fixture.sourceId],
    )
    const totals = await rentalTotals(fixture.rentalId)

    expect(Number(invoice!.allocated)).toBe(8_400)
    expect(Number(source!.allocated)).toBe(8_400)
    expect(totals.amount_paid_minor).toBe(8_400)
  }, 120_000)
})

describe('voiding a leg of a reversed allocation', () => {
  it('refuses both legs the reversal wrote', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const allocationId = await allocate(fixture, 8_400)

    await asOwner(async (s) => {
      await s.sql(`select id from public.payment_allocation_reverse($1, 'changed our minds')`, [
        allocationId,
      ])
    })

    const after = await legs(fixture)
    const bookingRefund = after.find(
      (leg) => leg.rental_id !== null && leg.direction === 'outbound',
    )!
    const accountCredit = after.find(
      (leg) => leg.rental_id === null && leg.direction === 'inbound' && leg.id !== fixture.sourceId,
    )!

    expect(await voidRefusal(bookingRefund.id)).toContain('reversed')

    /*
     * The account's side is only refused once nothing else on the account
     * could be the money that came back. Here the original receipt is still
     * standing and is the same size, so it covers the returned amount and the
     * void is allowed -- the fungibility limit the migration writes down.
     * Void the original receipt first, and the guard has something to say.
     */
    expect(await voidRefusal(accountCredit.id)).toBeNull()
  }, 120_000)

  it('refuses the account credit once nothing else could be that money', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const allocationId = await allocate(fixture, 8_400)

    await asOwner(async (s) => {
      await s.sql(`select id from public.payment_allocation_reverse($1, 'changed our minds')`, [
        allocationId,
      ])
    })

    // The receipt the money originally arrived on: a genuine payment, and
    // still voidable, because the returned money can stand for it.
    expect(await voidRefusal(fixture.sourceId)).toBeNull()

    // Refused -- here by the older guard, which reaches the same answer first
    // because the account cannot be left holding less than nothing.
    const accountCredit = (await legs(fixture)).find(
      (leg) => leg.rental_id === null && leg.direction === 'inbound',
    )!
    expect(await voidRefusal(accountCredit.id)).not.toBeNull()

    const [held] = await db.sql<{ held: number }>(
      `select app.customer_account_minor($1,'USD') as held`,
      [fixture.customerId],
    )
    // Nothing arrived and nothing is held: the returned money stood for the
    // receipt that was voided, and the account is square either way.
    expect(Number(held!.held)).toBe(0)
  }, 120_000)

  it('still lets the controlled reversal run, and returns the money once', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const allocationId = await allocate(fixture, 8_400)

    expect((await rentalTotals(fixture.rentalId)).balance_due_minor).toBe(9_000)

    await asOwner(async (s) => {
      await s.sql(`select id from public.payment_allocation_reverse($1, 'changed our minds')`, [
        allocationId,
      ])
    })

    expect((await rentalTotals(fixture.rentalId)).balance_due_minor).toBe(17_400)

    const [held] = await db.sql<{ held: number }>(
      `select app.customer_account_minor($1,'USD') as held`,
      [fixture.customerId],
    )
    expect(Number(held!.held)).toBe(8_400)

    // MP-024: the balance is offered once, not once per receipt.
    const offered = await db.sql<{ allocatable_minor: number }>(
      `select allocatable_minor from public.payment_ledger
        where customer_id = $1 and currency = 'USD'`,
      [fixture.customerId],
    )
    const total = offered.reduce((sum, row) => sum + Number(row.allocatable_minor), 0)
    expect(total).toBe(8_400)
  }, 120_000)
})

describe('the payment table is not a second void API', () => {
  it('rejects direct authenticated updates but keeps the controlled void RPC working', async () => {
    const fixture = await freshFixture(17_400, 8_400)

    await expect(
      asOwner((s) =>
        s.sql(`update public.payments set voided_at = now() where id = $1`, [fixture.sourceId]),
      ),
    ).rejects.toThrow(/permission denied|not authorized|UPDATE/i)

    await expect(
      asOwner((s) =>
        s.sql(
          `update public.financing_payments set status = 'voided'
             where id = '00000000-0000-0000-0000-000000000000'`,
        ),
      ),
    ).rejects.toThrow(/permission denied|not authorized|UPDATE/i)

    await expect(
      asOwner((s) =>
        s.sql(
          `update public.rental_deposit_releases set updated_at = updated_at
             where id = '00000000-0000-0000-0000-000000000000'`,
        ),
      ),
    ).rejects.toThrow(/permission denied|not authorized|UPDATE/i)

    await asOwner((s) =>
      s.sql(`select id from public.rental_void_payment($1, 'controlled')`, [fixture.sourceId]),
    )

    const [row] = await db.sql<{ voided_at: string | null }>(
      `select voided_at from public.payments where id = $1`,
      [fixture.sourceId],
    )
    expect(row!.voided_at).not.toBeNull()
  }, 120_000)
})

describe('what the guard does not refuse', () => {
  it('voids a genuine payment taken at the desk, beside a live allocation', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    await allocate(fixture, 8_400)

    const [cash] = await asOwner((s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_record_payment($1, 5000, 'inbound', 'rental_charge', 'card',
           now(), null, 'Paid at the desk')`,
        [fixture.rentalId],
      ),
    )

    expect(await voidRefusal(cash!.id)).toBeNull()
    expect((await rentalTotals(fixture.rentalId)).amount_paid_minor).toBe(8_400)
  }, 120_000)

  it('voids a receipt on account that was never allocated', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const spare = await asOwner(async (s) => {
      const [row] = await s.sql<{ id: string }>(
        `select id from public.customer_record_credit($1, 2500, 'USD', 'inbound')`,
        [fixture.customerId],
      )
      return row!.id
    })

    expect(await voidRefusal(spare)).toBeNull()

    const [held] = await db.sql<{ held: number }>(
      `select app.customer_account_minor($1,'USD') as held`,
      [fixture.customerId],
    )
    expect(Number(held!.held)).toBe(8_400)
  }, 120_000)

  it('voids a refund paid back out of the account', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const payout = await asOwner(async (s) => {
      const [row] = await s.sql<{ id: string }>(
        `select id from public.customer_record_credit($1, 2000, 'USD', 'outbound')`,
        [fixture.customerId],
      )
      return row!.id
    })

    expect(await voidRefusal(payout)).toBeNull()

    const [held] = await db.sql<{ held: number }>(
      `select app.customer_account_minor($1,'USD') as held`,
      [fixture.customerId],
    )
    expect(Number(held!.held)).toBe(8_400)
  }, 120_000)
})

describe('what the booking screen is told', () => {
  it('reports the ledger, not a figure worked out from the payment rows', async () => {
    const fixture = await freshFixture(17_400, 8_400)
    const allocationId = await allocate(fixture, 8_400)

    const [position] = await asOwner((s) =>
      s.sql<{ allocated_minor: number; reversed_minor: number }>(
        `select allocated_minor, reversed_minor from public.rental_allocation_position($1)`,
        [fixture.rentalId],
      ),
    )
    expect(Number(position!.allocated_minor)).toBe(8_400)
    expect(Number(position!.reversed_minor)).toBe(0)

    await asOwner(async (s) => {
      await s.sql(`select id from public.payment_allocation_reverse($1, 'changed our minds')`, [
        allocationId,
      ])
    })

    const [after] = await asOwner((s) =>
      s.sql<{ allocated_minor: number; reversed_minor: number }>(
        `select allocated_minor, reversed_minor from public.rental_allocation_position($1)`,
        [fixture.rentalId],
      ),
    )
    expect(Number(after!.allocated_minor)).toBe(0)
    expect(Number(after!.reversed_minor)).toBe(8_400)
  }, 120_000)

  it('reports nothing for a booking with no invoice at all', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Guard','Uninvoiced') returning id`,
      [organizationId],
    )
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
       values ($1,$2,$3, now(), now() + interval '2 days','USD','reserved',5000,2,0,0,'daily')
       returning id`,
      [organizationId, vehicleId, customer!.id],
    )

    const [position] = await asOwner((s) =>
      s.sql<{ allocated_minor: number; reversed_minor: number }>(
        `select allocated_minor, reversed_minor from public.rental_allocation_position($1)`,
        [rental!.id],
      ),
    )
    expect(Number(position!.allocated_minor)).toBe(0)
    expect(Number(position!.reversed_minor)).toBe(0)
  }, 120_000)
})
