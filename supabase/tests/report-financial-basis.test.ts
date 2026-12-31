// @vitest-environment node
/**
 * RD-4 — what the period reports are a report OF.
 *
 * Two figures on the Business tab are different KINDS of figure and were
 * easy to read as one. "Rental cash received" is payments taken, net of
 * refunds. "Owed by customers" is charges raised and not paid. One is a
 * period flow, the other a position; neither is the other's accrual.
 *
 * These tests fix the basis of each in the database rather than in a label,
 * because a label can be changed without anybody noticing the figure beneath
 * it did not move.
 *
 * ON INTERNAL TRANSFERS. Moving money between a booking and the customer's
 * account writes two payment rows that cancel out. The invariant proved here
 * is the one that must hold under any remediation: NET rental cash does not
 * move when money is only shuffled between a customer's own records. The
 * GROSS lines -- `rental_charges_in_minor` and `rental_refunds_out_minor` --
 * do currently each rise by the transferred amount, which is a reported
 * defect (see the RD-4 report); this file deliberately does not assert that
 * behaviour, because asserting it would make the defect permanent.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let ownerId: string
let vehicleId: string
let customerId: string

const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2039, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const start = new Date(cursor)
  const end = new Date(cursor + days * DAY)
  cursor += (days + 5) * DAY
  return { startsAt: start.toISOString(), endsAt: end.toISOString() }
}

async function booking(totalMinor: number, status = 'reserved'): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', $6, 10000, 3)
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

/** The whole of time, so no test depends on which window a fixture landed in. */
const business = () =>
  db.asUser(ownerId, (session) =>
    session.sql<{
      currency: string
      rental_revenue_minor: number
      rental_charges_in_minor: number
      deposit_in_minor: number
    }>(
      `select currency, rental_revenue_minor, rental_charges_in_minor, deposit_in_minor
         from public.report_business_summary($1, '2026-01-01'::date, '2027-06-01'::date)`,
      [organizationId],
    ),
  )

const netCash = async () => {
  const rows = await business()
  return Number(rows.find((row) => row.currency === 'EUR')?.rental_revenue_minor ?? 0)
}

const position = () =>
  db.asUser(ownerId, (session) =>
    session.sql<{
      currency: string
      outstanding_minor: number
      outstanding_rental_count: number
      deposits_held_minor: number
    }>(
      `select currency, outstanding_minor, outstanding_rental_count, deposits_held_minor
         from public.report_position_summary($1)`,
      [organizationId],
    ),
  )

const owed = async () => {
  const rows = await position()
  const row = rows.find((candidate) => candidate.currency === 'EUR')
  return {
    minor: Number(row?.outstanding_minor ?? 0),
    count: Number(row?.outstanding_rental_count ?? 0),
  }
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@report-basis.test',
    organizationName: 'Report Basis Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  ownerId = owner.userId
  organizationId = owner.organizationId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                                  daily_rate_minor)
     values ($1, 'Renault', 'Clio', 'BASIS-1', 'EUR', 10000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Tomás', 'Ferreira') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 600_000)

afterAll(async () => db?.close())

describe('what is owed is charges raised, not cash', () => {
  it('counts nothing against a draft quotation', async () => {
    await booking(40_000, 'draft')

    expect(await owed()).toEqual({ minor: 0, count: 0 })
  })

  it('counts a confirmed reservation that has not been paid', async () => {
    await booking(30_000, 'reserved')

    expect(await owed()).toEqual({ minor: 30_000, count: 1 })
  })

  it('counts nothing against a cancelled booking', async () => {
    const id = await booking(50_000, 'reserved')
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_cancel($1, 'Called off', 0)`, [id]),
    )

    // A cancelled booking's balance is not a receivable. The reservation
    // above is still owed; the cancelled one adds nothing.
    expect(await owed()).toEqual({ minor: 30_000, count: 1 })
  })

  /*
   * The two figures move independently, which is the whole point of
   * reporting them apart. Taking the money does not change what was charged;
   * it changes what is still owed and what has been received.
   */
  it('moves cash and what is owed in opposite directions when a payment is taken', async () => {
    const cashBefore = await netCash()
    const owedBefore = await owed()

    const id = await booking(20_000, 'reserved')
    await db.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'rental_charge')`, [id])

    expect(await netCash()).toBe(cashBefore + 20_000)
    expect((await owed()).minor).toBe(owedBefore.minor)
  })
})

describe('a deposit is the customer’s money and is never rental cash', () => {
  it('reports a deposit apart from the cash received for the hire', async () => {
    const cashBefore = await netCash()

    const id = await booking(10_000, 'reserved')
    await db.sql(`select public.rental_record_payment($1, 7500, 'inbound', 'deposit')`, [id])

    const rows = await business()
    const row = rows.find((candidate) => candidate.currency === 'EUR')

    expect(await netCash()).toBe(cashBefore)
    expect(Number(row!.deposit_in_minor)).toBeGreaterThanOrEqual(7_500)
  })
})

describe('an internal transfer is not takings', () => {
  /*
   * The invariant that must hold however the gross lines are eventually
   * corrected: shuffling a customer's own money between a booking and their
   * account is not the agency receiving anything.
   */
  it('leaves net rental cash exactly where it was', async () => {
    const id = await booking(30_000, 'reserved')
    await db.sql(`select public.rental_record_payment($1, 30000, 'inbound', 'rental_charge')`, [id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_cancel($1, 'Called off', 5000)`, [id]),
    )

    const before = await netCash()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_move_to_account($1, 25000)`, [id]),
    )

    expect(await netCash()).toBe(before)
  })

  it('leaves it where it was when the money comes back off the account', async () => {
    const id = await booking(12_000, 'reserved')
    const before = await netCash()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.customer_apply_credit($1, $2, 12000)`, [customerId, id]),
    )

    expect(await netCash()).toBe(before)
  })
})

describe('a voided payment counts nowhere', () => {
  it('takes a voided receipt back out of the cash figure', async () => {
    const id = await booking(15_000, 'reserved')
    const [payment] = await db.sql<{ id: string }>(
      `select (public.rental_record_payment($1, 15000, 'inbound', 'rental_charge')).id as id`,
      [id],
    )

    const withPayment = await netCash()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_void_payment($1, 'Recorded against the wrong booking')`, [
        payment!.id,
      ]),
    )

    expect(await netCash()).toBe(withPayment - 15_000)
  })
})
