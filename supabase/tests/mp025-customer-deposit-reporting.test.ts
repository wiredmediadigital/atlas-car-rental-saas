// @vitest-environment node
/**
 * MP-025 — the customer summary must reconcile with the WP5 rental position.
 *
 * These fixtures are disposable. Owner records are never used or rewritten.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string
let vehicleId: string
let otherCustomerId: string

let cursor = Date.UTC(2046, 0, 1, 9, 0, 0)
const DAY = 24 * 60 * 60 * 1000

function period() {
  const startsAt = new Date(cursor)
  cursor += 5 * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

async function makeVehicle(currency: string, suffix: string): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'MP025', 'Fixture', $2, $3, 5000)
     returning id`,
    [organizationId, `MP025-${suffix}`, currency],
  )
  return row!.id
}

async function makeCustomer(firstName: string, lastName: string): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, $2, $3) returning id`,
    [organizationId, firstName, lastName],
  )
  return row!.id
}

async function makeRental(
  customer: string,
  vehicle: string,
  currency: string,
  depositMinor: number,
  status = 'reserved',
): Promise<string> {
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [organizationId, depositMinor],
  )
  const p = period()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7::public.rental_status,
             $8, 0, 5000)
     returning id`,
    [organizationId, vehicle, customer, p.startsAt, p.endsAt, currency, status, depositMinor],
  )
  return row!.id
}

async function collect(rentalId: string, amountMinor: number) {
  await db.asUser(ownerId, (session) =>
    session.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
      rentalId,
      amountMinor,
    ]),
  )
}

/**
 * RC-UAT-008: a deposit refund is authorized first, then recorded against that
 * authorization. What this file reports on is the held position afterwards,
 * which is the same either way -- but there is no unauthorized route to it.
 */
async function refund(rentalId: string, amountMinor: number) {
  const [release] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
      [rentalId, amountMinor],
    ),
  )
  await db.asUser(ownerId, (session) =>
    session.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
  )
}

async function addRentalCharge(rentalId: string, amountMinor: number, currency = 'USD') {
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1, $2, 'base_rental', 'MP-025 rental charge', 1, $3, $3, $4, false, 1)`,
    [organizationId, rentalId, amountMinor, currency],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
}

async function rentalBalances(rentalId: string) {
  const [row] = await db.sql<{
    total_minor: number
    amount_paid_minor: number
    balance_due_minor: number
  }>(
    `select total_minor, amount_paid_minor, balance_due_minor
       from public.rentals where id = $1`,
    [rentalId],
  )
  return {
    totalMinor: Number(row!.total_minor),
    paidMinor: Number(row!.amount_paid_minor),
    balanceDueMinor: Number(row!.balance_due_minor),
  }
}

async function summary(customer: string) {
  return db.asUser(ownerId, (session) =>
    session.sql<{ currency: string; deposits_held_minor: number }>(
      `select currency, deposits_held_minor
       from public.customer_financial_summary($1)
       order by currency`,
      [customer],
    ),
  )
}

async function heldUsd(customer: string): Promise<number> {
  const rows = await summary(customer)
  return Number(rows.find((row) => row.currency === 'USD')?.deposits_held_minor ?? 0)
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'mp025-owner@test.invalid',
    fullName: 'MP025 Owner',
    organizationName: 'MP025 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Deposit', 'Customer') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const otherOwner = await signUp(db, {
    email: 'mp025-other@test.invalid',
    fullName: 'Other Owner',
    organizationName: 'Other Agency',
    currency: 'USD',
  })
  const [otherCustomer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Other', 'Customer') returning id`,
    [otherOwner.organizationId],
  )
  otherCustomerId = otherCustomer!.id

  vehicleId = await makeVehicle('USD', 'USD')
})

afterAll(async () => {
  await db?.close()
})

describe('customer deposit reporting', () => {
  it('reports zero for a customer without deposits', async () => {
    expect(await summary(customerId)).toEqual([])
  })

  it('tracks collection and partial refund from the authoritative held position', async () => {
    const rental = await makeRental(customerId, vehicleId, 'USD', 20_000)
    await collect(rental, 20_000)
    expect(await summary(customerId)).toEqual([{ currency: 'USD', deposits_held_minor: 20_000 }])

    await refund(rental, 5_000)
    expect(await summary(customerId)).toEqual([{ currency: 'USD', deposits_held_minor: 15_000 }])
  })

  it('includes held deposits on completed rentals and keeps currencies separate', async () => {
    const completed = await makeRental(customerId, vehicleId, 'USD', 20_000, 'completed')
    await collect(completed, 20_000)

    const eurVehicle = await makeVehicle('EUR', 'EUR')
    const eurRental = await makeRental(customerId, eurVehicle, 'EUR', 30_000)
    await collect(eurRental, 30_000)

    expect(await summary(customerId)).toEqual([
      { currency: 'EUR', deposits_held_minor: 30_000 },
      { currency: 'USD', deposits_held_minor: 35_000 },
    ])
  })

  it('does not reduce held money for an unpaid authorized return', async () => {
    const rental = await makeRental(customerId, vehicleId, 'USD', 20_000)
    await collect(rental, 20_000)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_authorize_deposit_release($1, $2, 'MP025')`, [
        rental,
        5_000,
      ]),
    )

    expect(await summary(customerId)).toEqual([
      { currency: 'EUR', deposits_held_minor: 30_000 },
      { currency: 'USD', deposits_held_minor: 55_000 },
    ])
  })

  it('follows an applied deposit through a whole-transfer reversal', async () => {
    const before = await heldUsd(customerId)
    const rental = await makeRental(customerId, vehicleId, 'USD', 20_000)
    const [line] = await db.sql<{ id: string }>(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable)
       values ($1, $2, 'base_rental', 'MP025 applied charge', 1, 15000, 15000, false)
       returning id`,
      [organizationId, rental],
    )
    await collect(rental, 20_000)
    const afterCollection = await heldUsd(customerId)
    expect(afterCollection - before).toBe(20_000)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_apply_deposit($1, 5_000, $2, 'MP025 application', null)`, [
        rental,
        line!.id,
      ]),
    )
    expect(await heldUsd(customerId)).toBe(afterCollection - 5_000)

    const [transfer] = await db.sql<{ id: string }>(
      `select deposit_transfer_id as id
       from public.payments
       where rental_id = $1 and deposit_transfer_id is not null
       limit 1`,
      [rental],
    )
    expect(transfer?.id).toBeTruthy()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_reverse_deposit_application($1, 'MP025 reversal')`, [
        transfer!.id,
      ]),
    )
    expect(await heldUsd(customerId)).toBe(afterCollection)
  })

  it('settles two authorized refunds fully without changing rental settlement', async () => {
    const lifecycleCustomer = await makeCustomer('Authorized', 'Refunds')
    const rental = await makeRental(lifecycleCustomer, vehicleId, 'USD', 20_000)
    await addRentalCharge(rental, 27_000)
    await collect(rental, 20_000)

    const before = await rentalBalances(rental)
    expect(before).toEqual({ totalMinor: 27_000, paidMinor: 0, balanceDueMinor: 27_000 })

    const [first] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'MP025 first refund')`,
        [rental, 5_000],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select id from public.rental_settle_deposit_release($1)`, [first!.id]),
    )

    const afterFirst = await db.asUser(ownerId, (session) =>
      session.sql<{
        held_minor: number
        refunded_minor: number
        settlement: string
      }>(
        `select held_minor, refunded_minor, settlement
           from app.rental_deposit_position($1)`,
        [rental],
      ),
    )
    expect(afterFirst[0]).toMatchObject({
      held_minor: 15_000,
      refunded_minor: 5_000,
      settlement: 'partially_refunded',
    })
    expect(await rentalBalances(rental)).toEqual(before)

    const [second] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, $2, 'MP025 final refund')`,
        [rental, 15_000],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select id from public.rental_settle_deposit_release($1)`, [second!.id]),
    )

    const releases = await db.asUser(ownerId, (session) =>
      session.sql<{ settled_at: string | null; settled_payment_id: string | null }>(
        `select settled_at, settled_payment_id
           from public.rental_deposit_releases
          where rental_id = $1
          order by amount_minor`,
        [rental],
      ),
    )
    expect(releases).toHaveLength(2)
    expect(
      releases.every(
        (release) => release.settled_at !== null && release.settled_payment_id !== null,
      ),
    ).toBe(true)

    const [position] = await db.asUser(ownerId, (session) =>
      session.sql<{
        required_minor: number
        collected_minor: number
        refunded_minor: number
        held_minor: number
        settlement: string
      }>(
        `select required_minor, collected_minor, refunded_minor, held_minor, settlement
           from app.rental_deposit_position($1)`,
        [rental],
      ),
    )
    expect(position).toMatchObject({
      required_minor: 20_000,
      collected_minor: 20_000,
      refunded_minor: 20_000,
      held_minor: 0,
      settlement: 'fully_refunded',
    })
    expect(await rentalBalances(rental)).toEqual(before)
    expect(await summary(lifecycleCustomer)).toEqual([
      {
        currency: 'USD',
        deposits_held_minor: 0,
      },
    ])
  })

  it('denies a cross-tenant summary lookup', async () => {
    await expect(summary(otherCustomerId)).rejects.toThrow(/customer not found/i)
  })

  it('does not expose the financial summary to anonymous callers', async () => {
    await db.asAnon((session) =>
      session.expectRejection(
        () => session.sql(`select * from public.customer_financial_summary($1)`, [customerId]),
        /permission denied/i,
      ),
    )
  })
})
