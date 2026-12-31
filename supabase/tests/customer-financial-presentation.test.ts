// @vitest-environment node
/**
 * RD-1, sections 5.4 and 5.5, proved at the authoritative read.
 *
 * Two claims the customer workspace makes about money, both of which are
 * easy to assert in a browser and worth proving underneath it:
 *
 *   1. An INTERNAL TRANSFER is not another external payment. Moving money
 *      from a booking onto the customer's account must not make the agency
 *      look like it received the same money twice.
 *   2. A DRAFT IS NOT A CHARGE. A quotation nobody has agreed to must not
 *      appear in what the customer owes or has paid.
 *
 * This file keeps its own agency and its own customer. An earlier version of
 * these tests was added to `customer-credit.test.ts`, which reuses one
 * customer across the whole file, and spending that shared balance broke a
 * later test there -- so the fixtures are isolated rather than borrowed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let ownerId: string
let vehicleId: string
let customerId: string

const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2038, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const start = new Date(periodCursor)
  const end = new Date(periodCursor + days * DAY)
  periodCursor += (days + 5) * DAY
  return { startsAt: start.toISOString(), endsAt: end.toISOString() }
}

async function booking(totalMinor: number, status = 'reserved'): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', $6,
             10000, 3)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, status],
  )
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency)
     values ($1, $2, 'base_rental', '3 day hire', 1, $3, $3, 'EUR')`,
    [organizationId, row!.id, totalMinor],
  )
  return row!.id
}

const summary = () =>
  db.asUser(ownerId, (session) =>
    session.sql<{
      currency: string
      rental_count: number
      charged_minor: number
      paid_minor: number
      outstanding_minor: number
    }>(`select * from public.customer_financial_summary($1)`, [customerId]),
  )

const euro = async () => {
  const rows = await summary()
  const row = rows.find((candidate) => candidate.currency === 'EUR')
  return {
    count: Number(row?.rental_count ?? 0),
    charged: Number(row?.charged_minor ?? 0),
    paid: Number(row?.paid_minor ?? 0),
    outstanding: Number(row?.outstanding_minor ?? 0),
  }
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@financial-presentation.test',
    organizationName: 'Presentation Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  ownerId = owner.userId
  organizationId = owner.organizationId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                                  daily_rate_minor)
     values ($1, 'Seat', 'Leon', 'PRESENT-1', 'EUR', 10000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Pilar', 'Moreno') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 600_000)

afterAll(async () => db?.close())

describe('a draft is not a charge', () => {
  it('leaves a draft out of what the customer owes', async () => {
    await booking(40_000, 'draft')

    const figures = await euro()
    expect(figures.count).toBe(0)
    expect(figures.charged).toBe(0)
    expect(figures.outstanding).toBe(0)
  })

  it('counts a confirmed reservation', async () => {
    await booking(30_000, 'reserved')

    const figures = await euro()
    expect(figures.count).toBe(1)
    expect(figures.charged).toBe(30_000)
    expect(figures.outstanding).toBe(30_000)
  })

  it('still ignores the draft once a real booking exists beside it', async () => {
    const figures = await euro()

    // One confirmed at 30,000 and one draft at 40,000. The draft is neither
    // counted nor charged, so 70,000 must never appear.
    expect(figures.charged).toBe(30_000)
  })
})

/*
 * Section 5.5. customer_financial_summary.paid_minor sums
 * rentals.amount_paid_minor -- a per-rental ledger figure rather than a tally
 * of payment rows -- so moving money onto the account takes it OFF the
 * booking rather than recording a second receipt. Reading that in the SQL is
 * not the same as proving it.
 */
describe('an internal transfer is not another external payment', () => {
  it('does not inflate what the agency has received', async () => {
    const id = await booking(30_000, 'reserved')
    await db.sql(`select public.rental_record_payment($1, 30000, 'inbound', 'rental_charge')`, [id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_cancel($1, 'called off', 5000)`, [id]),
    )

    const before = await euro()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_move_to_account($1, 25000)`, [id]),
    )

    const after = await euro()

    // The customer handed over 30,000 once. Moving 25,000 of it onto their
    // account must not make the agency look like it received 55,000.
    expect(after.paid).toBe(before.paid - 25_000)
  })

  it('is visible as a transfer rather than as a receipt', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.payments
        where customer_id = $1 and rental_id is null and direction = 'inbound'`,
      [customerId],
    )

    // It lands on the account, with no booking of its own -- which is what
    // lets the browser badge it as a transfer instead of a rental payment.
    expect(Number(row!.n)).toBeGreaterThan(0)
  })
})
