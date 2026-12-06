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

async function makeRental(
  customer: string,
  vehicle: string,
  currency: string,
  depositMinor: number,
  status = 'reserved',
): Promise<string> {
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

async function refund(rentalId: string, amountMinor: number) {
  await db.asUser(ownerId, (session) =>
    session.sql(`select public.rental_record_payment($1, $2, 'outbound', 'deposit')`, [
      rentalId,
      amountMinor,
    ]),
  )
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

  it('denies a cross-tenant summary lookup', async () => {
    await expect(summary(otherCustomerId)).rejects.toThrow(/customer not found/i)
  })
})
