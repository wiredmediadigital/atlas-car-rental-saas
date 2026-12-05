// @vitest-environment node
/**
 * WP5A consolidated remediation — pricing inheritance, the submission the
 * booking wizard actually makes, and up-front estimated distance billing
 * (20261203100200, 20261203100300).
 *
 * WHY THIS FILE EXISTS, beyond the arithmetic. The owner could not confirm a
 * reservation, and the arithmetic was never the problem: every figure in
 * `flexible-rental-pricing.test.ts` was right, and the booking still failed.
 * What was missing was a test of the PAYLOAD — the row the browser actually
 * writes — which is where the fault was. So the cases here build the insert
 * the wizard builds, as a real member of the agency through row level
 * security, rather than reaching past it with the owner's connection.
 *
 * THE TWO FAULTS REPRODUCED. Both came from the wizard holding five pricing
 * figures with two different latches between them:
 *
 *   * switching from a vehicle hired by the day to one hired on a starting
 *     charge left the first vehicle's day rate in the payload, which the shape
 *     constraint refuses — with no field on the screen to correct, because a
 *     starting-charge hire does not show a day-rate box;
 *
 *   * switching between two vehicles on the SAME model reloaded nothing, and
 *     booked the second vehicle at the first one's rates, with no error at
 *     all. That one is worse.
 *
 * THE REFERENCE FIGURES are the ones the work package states, including its
 * tax, so that a change to the arithmetic has to argue with the business
 * requirement rather than with a number somebody once observed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  inheritedPricingTerms,
  normalisePricingTerms,
  pricingTermsDiffer,
  requiresEstimatedDistance,
} from '../../src/features/rentals/vehicle-pricing'
import type { RentalPricingModel } from '../../src/types/database'

import {
  TestDatabase,
  addMember,
  isWithdrawnPricingModel,
  signUp,
  withHistoricalPricing,
} from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let customerId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2042, 0, 1, 9, 0, 0)

function nextPeriod(days: number) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

interface Terms {
  model: RentalPricingModel
  dailyRateMinor?: number
  baseChargeMinor?: number
  distanceRateMinor?: number
  includedDistance?: number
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

/**
 * A vehicle, seeded the way one on a withdrawn arrangement would exist.
 *
 * `20261205100100` refuses a NEW starting-charge vehicle. These tests cover
 * what an agency can still do with an agreement already written in one, so the
 * two such models are seeded past the guard rather than pretended into
 * existence through a workflow that would now refuse them.
 */
async function makeVehicle(t: Terms, odometer = 54_500): Promise<string> {
  seq += 1
  const insert = async () => {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor, included_distance)
     values ($1,'Mazda','Mazda3',$2,'USD',$3,$4,$5::public.rental_pricing_model,$6,$7,$8)
     returning id`,
      [
        organizationId,
        `WP5A-R${String(seq).padStart(4, '0')}`,
        odometer,
        t.dailyRateMinor ?? 0,
        t.model,
        t.baseChargeMinor ?? 0,
        t.distanceRateMinor ?? 0,
        t.includedDistance ?? 0,
      ],
    )
    return row!.id
  }
  return isWithdrawnPricingModel(t.model) ? withHistoricalPricing(db, insert) : insert()
}

/**
 * The insert the booking wizard builds, as the desk, through RLS.
 *
 * `terms` goes through the same normalisation the browser applies, so what
 * this writes is what the screen submits — the point being that the test and
 * the product share the function rather than agreeing by coincidence.
 */
async function book(args: {
  vehicleId: string
  terms: Terms
  days: number
  taxRateBps?: number
  estimatedDistance?: number | null
  asUserId?: string
}): Promise<string> {
  const normalised = normalisePricingTerms({
    pricingModel: args.terms.model,
    dailyRateMinor: args.terms.dailyRateMinor ?? 0,
    baseChargeMinor: args.terms.baseChargeMinor ?? 0,
    distanceRateMinor: args.terms.distanceRateMinor ?? 0,
    includedDistance: args.terms.includedDistance ?? 0,
  })
  const period = nextPeriod(args.days)

  const insert = async () =>
    db.asUser(args.asUserId ?? ownerId, async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          daily_rate_minor, billable_days, deposit_minor, tax_rate_bps, tax_label,
          pricing_model, base_charge_minor, distance_rate_minor, included_distance,
          distance_unit, estimated_distance, status)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',$6,$7,0,$8,'VAT',
               $9::public.rental_pricing_model,$10,$11,$12,'km',$13,'draft')
       returning id`,
        [
          organizationId,
          args.vehicleId,
          customerId,
          period.startsAt,
          period.endsAt,
          normalised.dailyRateMinor,
          args.days,
          args.taxRateBps ?? 0,
          normalised.pricingModel,
          normalised.baseChargeMinor,
          normalised.distanceRateMinor,
          normalised.includedDistance,
          args.estimatedDistance === undefined ? null : args.estimatedDistance,
        ],
      )
      return row!.id
    })
  const rentalId = isWithdrawnPricingModel(normalised.pricingModel)
    ? await withHistoricalPricing(db, insert)
    : await insert()

  // The hire charge, exactly as the wizard posts it: days at a rate, or one
  // starting charge written with a quantity of 1.
  const usesBase =
    normalised.pricingModel === 'base_distance' || normalised.pricingModel === 'base_included'
  const amount = usesBase ? normalised.baseChargeMinor : normalised.dailyRateMinor * args.days
  if (amount > 0) {
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity,
          unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental',$3,$4,$5,$6,'USD',true,0)`,
      [
        organizationId,
        rentalId,
        usesBase ? 'Starting charge' : `${args.days} days of hire`,
        usesBase ? 1 : args.days,
        usesBase ? amount : normalised.dailyRateMinor,
        amount,
      ],
    )
  }

  // The primary driver, without which a reservation cannot be confirmed.
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1,$2,$3,'primary')`,
    [organizationId, rentalId, customerId],
  )

  // And the estimate, for a hire that bills it. The same call the atomic
  // creation path makes.
  await db.sql(`select app.post_rental_estimated_distance_charge($1)`, [rentalId])

  return rentalId
}

interface Money {
  subtotal_minor: string
  extras_minor: string
  discount_minor: string
  tax_minor: string
  total_minor: string
  amount_paid_minor: string
  balance_due_minor: string
  payment_status: string
  status: string
}

async function money(rentalId: string): Promise<Money> {
  const [row] = await db.sql<Money>(
    `select subtotal_minor, extras_minor, discount_minor, tax_minor, total_minor,
            amount_paid_minor, balance_due_minor, payment_status, status
       from public.rentals where id = $1`,
    [rentalId],
  )
  return row!
}

function totalOf(m: Money): number {
  return Number(m.total_minor)
}

/** Hands the vehicle over and takes it back, through the lifecycle functions. */
async function hire(rentalId: string, out: number, back: number): Promise<void> {
  await db.sql(`select public.rental_confirm($1)`, [rentalId])
  await db.sql(`select public.rental_check_out($1, $2)`, [rentalId, out])
  await db.sql(`select public.rental_check_in($1, $2)`, [rentalId, back])
}

async function pay(rentalId: string, amountMinor: number): Promise<void> {
  await db.sql(
    `insert into public.payments
       (organization_id, rental_id, customer_id, direction, method, amount_minor,
        currency, purpose, paid_at)
     values ($1,$2,$3,'inbound','cash',$4,'USD','rental_charge',now())`,
    [organizationId, rentalId, customerId, amountMinor],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'wp5a-owner@agency.test',
    fullName: 'WP5A Owner',
    organizationName: 'WP5A Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  await subscribe(organizationId)

  const manager = await signUp(db, { email: 'wp5a-manager@agency.test', fullName: 'Manager' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'wp5a-staff@agency.test', fullName: 'Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Mark','John') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 300_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------

describe('the booking that could not be saved', () => {
  it('accepts a starting-charge hire whose form still held the last vehicle a day rate', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_distance',
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
    })

    // The wizard's own normalisation clears the stale figure before it is sent.
    const id = await book({
      vehicleId,
      terms: {
        model: 'base_distance',
        dailyRateMinor: 2400,
        baseChargeMinor: 2500,
        distanceRateMinor: 109,
      },
      days: 2,
    })

    const [row] = await db.sql<{ daily_rate_minor: string; base_charge_minor: string }>(
      `select daily_rate_minor, base_charge_minor from public.rentals where id = $1`,
      [id],
    )
    expect(Number(row!.daily_rate_minor)).toBe(0)
    expect(Number(row!.base_charge_minor)).toBe(2500)
  })

  it('clears it in the database too, for a client that never read the browser code', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_included',
      baseChargeMinor: 5000,
      distanceRateMinor: 75,
      includedDistance: 100,
    })
    const period = nextPeriod(2)

    // Sent raw, as a hand-written request would send it.
    const id = await db.asUser(ownerId, async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
            daily_rate_minor, billable_days, deposit_minor, tax_rate_bps,
            pricing_model, base_charge_minor, distance_rate_minor, included_distance, status)
         values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',2400,2,0,0,
                 'base_included',5000,75,100,'draft')
         returning id`,
        [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
      )
      return row!.id
    })

    const [row] = await db.sql<{ daily_rate_minor: string }>(
      `select daily_rate_minor from public.rentals where id = $1`,
      [id],
    )
    expect(Number(row!.daily_rate_minor)).toBe(0)
  })
})

describe('the booking that saved at the wrong price', () => {
  it('is what the inheritance function prevents: two vehicles, one model, different rates', () => {
    const first = inheritedPricingTerms({
      pricing_model: 'daily_distance',
      daily_rate_minor: 2400,
      base_charge_minor: 0,
      distance_rate_minor: 190,
      included_distance: 0,
      currency: 'USD',
    })
    const second = inheritedPricingTerms({
      pricing_model: 'daily_distance',
      daily_rate_minor: 5000,
      base_charge_minor: 0,
      distance_rate_minor: 300,
      included_distance: 0,
      currency: 'USD',
    })

    // The old reload fired only when the MODEL changed, so these two were
    // indistinguishable to it and the second vehicle kept the first's rates.
    expect(first.pricingModel).toBe(second.pricingModel)
    expect(pricingTermsDiffer(first, second)).toBe(true)
  })

  it('refuses a rate the desk invented, where the row is written', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    const period = nextPeriod(2)

    const message = await db.expectRejection(() =>
      db.asUser(staffId, (session) =>
        session.sql(
          `insert into public.rentals
             (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
              daily_rate_minor, billable_days, deposit_minor, tax_rate_bps, pricing_model, status)
           values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',1,2,0,0,'daily','draft')`,
          [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
        ),
      ),
    )
    expect(message).toMatch(/only a manager may agree that/i)
  })

  it('lets a manager agree one, which is what negotiating is', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    const id = await book({
      vehicleId,
      terms: { model: 'daily', dailyRateMinor: 6000 },
      days: 2,
      asUserId: managerId,
    })
    const [row] = await db.sql<{ daily_rate_minor: string }>(
      `select daily_rate_minor from public.rentals where id = $1`,
      [id],
    )
    expect(Number(row!.daily_rate_minor)).toBe(6000)
  })

  it('leaves the vehicle alone when a rental is negotiated', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    await book({
      vehicleId,
      terms: { model: 'daily', dailyRateMinor: 6000 },
      days: 2,
      asUserId: managerId,
    })
    const [row] = await db.sql<{ daily_rate_minor: string }>(
      `select daily_rate_minor from public.vehicles where id = $1`,
      [vehicleId],
    )
    expect(Number(row!.daily_rate_minor)).toBe(7500)
  })

  it('still lets the desk book at the vehicle own price list', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    const id = await book({
      vehicleId,
      terms: { model: 'daily', dailyRateMinor: 7500 },
      days: 2,
      asUserId: staffId,
    })
    expect(id).toBeTruthy()
  })
})

// -----------------------------------------------------------------------------
// The work package's own reference figures.
// -----------------------------------------------------------------------------

describe('the five models, at the figures the work package states', () => {
  it('Model A — $75 a day for 2 days is $150, whatever the odometer says', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    const id = await book({ vehicleId, terms: { model: 'daily', dailyRateMinor: 7500 }, days: 2 })
    expect(totalOf(await money(id))).toBe(15_000)

    await hire(id, 54_500, 56_000)
    expect(totalOf(await money(id))).toBe(15_000)
  })

  it('Model B — a $25 starting charge and 150 km at $1.09 is $188.50', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_distance',
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
    })
    const id = await book({
      vehicleId,
      terms: { model: 'base_distance', baseChargeMinor: 2500, distanceRateMinor: 109 },
      days: 2,
    })
    expect(totalOf(await money(id))).toBe(2_500)

    await hire(id, 54_500, 54_650)
    expect(totalOf(await money(id))).toBe(18_850)
  })

  it('Model B — a second day does not repeat the starting charge', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_distance',
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
    })
    const oneDay = await book({
      vehicleId,
      terms: { model: 'base_distance', baseChargeMinor: 2500, distanceRateMinor: 109 },
      days: 1,
    })
    const fourDays = await book({
      vehicleId,
      terms: { model: 'base_distance', baseChargeMinor: 2500, distanceRateMinor: 109 },
      days: 4,
    })
    expect(totalOf(await money(oneDay))).toBe(totalOf(await money(fourDays)))
  })

  it('Model D — 550 km against 400 included, excess at $0.35, is $202.50', async () => {
    const vehicleId = await makeVehicle({
      model: 'daily_included',
      dailyRateMinor: 7500,
      distanceRateMinor: 35,
      includedDistance: 200,
    })
    const id = await book({
      vehicleId,
      terms: {
        model: 'daily_included',
        dailyRateMinor: 7500,
        distanceRateMinor: 35,
        includedDistance: 200,
      },
      days: 2,
    })
    await hire(id, 54_500, 55_050)
    expect(totalOf(await money(id))).toBe(20_250)
  })

  it('Model D — the allowance boundary at 399, 400 and 401', async () => {
    const make = async () => {
      const vehicleId = await makeVehicle({
        model: 'daily_included',
        dailyRateMinor: 7500,
        distanceRateMinor: 35,
        includedDistance: 200,
      })
      return book({
        vehicleId,
        terms: {
          model: 'daily_included',
          dailyRateMinor: 7500,
          distanceRateMinor: 35,
          includedDistance: 200,
        },
        days: 2,
      })
    }

    const under = await make()
    await hire(under, 54_500, 54_899)
    expect(totalOf(await money(under))).toBe(15_000)

    const exact = await make()
    await hire(exact, 54_500, 54_900)
    expect(totalOf(await money(exact))).toBe(15_000)

    const over = await make()
    await hire(over, 54_500, 54_901)
    expect(totalOf(await money(over))).toBe(15_035)
  })

  it('Model E — $50 to take it, 100 km included, 180 driven at $0.75 is $110', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_included',
      baseChargeMinor: 5000,
      distanceRateMinor: 75,
      includedDistance: 100,
    })
    const id = await book({
      vehicleId,
      terms: {
        model: 'base_included',
        baseChargeMinor: 5000,
        distanceRateMinor: 75,
        includedDistance: 100,
      },
      days: 2,
    })
    await hire(id, 54_500, 54_680)
    expect(totalOf(await money(id))).toBe(11_000)
  })

  it('Model E — more days buy neither a second starting charge nor more allowance', async () => {
    const terms: Terms = {
      model: 'base_included',
      baseChargeMinor: 5000,
      distanceRateMinor: 75,
      includedDistance: 100,
    }
    // A vehicle each: the odometer of one vehicle only ever goes forward, and
    // the point here is the two hires, not the mileage.
    const short = await book({ vehicleId: await makeVehicle(terms), terms, days: 2 })
    const long = await book({ vehicleId: await makeVehicle(terms), terms, days: 9 })
    await hire(short, 54_500, 54_680)
    await hire(long, 54_500, 54_680)
    expect(totalOf(await money(long))).toBe(totalOf(await money(short)))
  })
})

// -----------------------------------------------------------------------------
// Model C, the model the work package changed.
// -----------------------------------------------------------------------------

const MODEL_C: Terms = { model: 'daily_distance', dailyRateMinor: 2400, distanceRateMinor: 195 }

async function modelCRental(estimate: number | null = 40): Promise<string> {
  const vehicleId = await makeVehicle(MODEL_C)
  return book({
    vehicleId,
    terms: MODEL_C,
    days: 3,
    taxRateBps: 2000,
    estimatedDistance: estimate,
  })
}

describe('Model C — the estimate is billed with the contract', () => {
  it('asks for an estimate, and only here', () => {
    expect(requiresEstimatedDistance('daily_distance')).toBe(true)
    for (const model of ['daily', 'base_distance', 'daily_included', 'base_included'] as const) {
      expect(requiresEstimatedDistance(model)).toBe(false)
    }
  })

  it('charges 3 days at $24 plus 40 km at $1.95, with 20% VAT, for $180', async () => {
    const id = await modelCRental(40)
    const m = await money(id)
    expect(Number(m.subtotal_minor)).toBe(7_200)
    expect(Number(m.extras_minor)).toBe(7_800)
    expect(Number(m.tax_minor)).toBe(3_000)
    expect(Number(m.total_minor)).toBe(18_000)
  })

  it('counts the estimate once, and settles to nothing when it is paid', async () => {
    const id = await modelCRental(40)
    await pay(id, 18_000)
    const m = await money(id)
    expect(Number(m.amount_paid_minor)).toBe(18_000)
    expect(Number(m.balance_due_minor)).toBe(0)
    expect(m.payment_status).toBe('paid')
  })

  it('refuses to be confirmed with no estimate at all', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const period = nextPeriod(3)
    const id = await db.asUser(ownerId, async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
            daily_rate_minor, billable_days, deposit_minor, tax_rate_bps,
            pricing_model, distance_rate_minor, status)
         values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',2400,3,0,2000,
                 'daily_distance',195,'draft')
         returning id`,
        [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
      )
      return row!.id
    })

    const message = await db.expectRejection(() =>
      db.sql(`select app.post_rental_estimated_distance_charge($1)`, [id]),
    )
    expect(message).toMatch(/needs an estimate/i)
  })

  it('accepts a deliberate zero, and posts no line for nothing', async () => {
    const id = await modelCRental(0)
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_line_items
        where rental_id = $1 and kind = 'distance'`,
      [id],
    )
    expect(row!.n).toBe(0)
    expect(totalOf(await money(id))).toBe(8_640)
  })

  it('marks the rental as billing its estimate up front', async () => {
    const id = await modelCRental(40)
    const [row] = await db.sql<{ distance_billing: string }>(
      `select distance_billing from public.rentals where id = $1`,
      [id],
    )
    expect(row!.distance_billing).toBe('upfront_estimate')
  })

  it('leaves the other four models charging distance at return', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_distance',
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
    })
    const id = await book({
      vehicleId,
      terms: { model: 'base_distance', baseChargeMinor: 2500, distanceRateMinor: 109 },
      days: 2,
      estimatedDistance: 150,
    })
    const [row] = await db.sql<{ distance_billing: string }>(
      `select distance_billing from public.rentals where id = $1`,
      [id],
    )
    expect(row!.distance_billing).toBe('on_return')

    // And the estimate is not billed: the total is the starting charge alone.
    expect(totalOf(await money(id))).toBe(2_500)
  })
})

describe('Model C — what the odometer settles', () => {
  /** Drives `distance` km and returns the money afterwards. */
  async function driven(distance: number, estimate = 40): Promise<Money> {
    const id = await modelCRental(estimate)
    await hire(id, 54_500, 54_500 + distance)
    return money(id)
  }

  const CASES: ReadonlyArray<readonly [number, number]> = [
    [0, 8_640],
    [30, 15_660],
    [40, 18_000],
    [50, 20_340],
    [70, 25_020],
    [100, 32_040],
  ]

  for (const [distance, total] of CASES) {
    it(`${distance} km against a 40 km estimate comes to ${total / 100}`, async () => {
      const m = await driven(distance)
      expect(totalOf(m)).toBe(total)
    })
  }

  it('posts no adjustment at all when the odometer agrees with the estimate', async () => {
    const id = await modelCRental(40)
    await hire(id, 54_500, 54_540)
    const rows = await db.sql<{ distance_role: string }>(
      `select distance_role from public.rental_line_items
        where rental_id = $1 and kind = 'distance' order by distance_role`,
      [id],
    )
    expect(rows.map((row) => row.distance_role)).toEqual(['estimate'])
  })

  it('never charges the actual distance on top of the estimate', async () => {
    const id = await modelCRental(40)
    await hire(id, 54_500, 54_570)
    const [row] = await db.sql<{ total: string }>(
      `select coalesce(sum(amount_minor), 0)::text as total
         from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
      [id],
    )
    // 70 km at $1.95 is $136.50, not $78.00 + $136.50.
    expect(Number(row!.total)).toBe(13_650)
  })

  it('records the settlement as its own auditable line, not a rewrite of the estimate', async () => {
    const id = await modelCRental(40)
    await hire(id, 54_500, 54_570)
    const rows = await db.sql<{ distance_role: string; amount_minor: string; quantity: string }>(
      `select distance_role, amount_minor, quantity from public.rental_line_items
        where rental_id = $1 and kind = 'distance' order by sort_order`,
      [id],
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]!.distance_role).toBe('estimate')
    expect(Number(rows[0]!.amount_minor)).toBe(7_800)
    expect(rows[1]!.distance_role).toBe('reconciliation')
    expect(Number(rows[1]!.amount_minor)).toBe(5_850)
    expect(Number(rows[1]!.quantity)).toBe(30)
  })

  it('records a reduction when less was driven than estimated', async () => {
    const id = await modelCRental(40)
    await hire(id, 54_500, 54_530)
    const [row] = await db.sql<{ amount_minor: string }>(
      `select amount_minor from public.rental_line_items
        where rental_id = $1 and distance_role = 'reconciliation'`,
      [id],
    )
    expect(Number(row!.amount_minor)).toBe(-1_950)
  })
})

describe('Model C — the money after the vehicle is back', () => {
  const PAYMENTS: ReadonlyArray<readonly [number, number]> = [
    [0, 25_020],
    [10_000, 15_020],
    [18_000, 7_020],
    [25_020, 0],
    [30_000, -4_980],
  ]

  for (const [paid, owing] of PAYMENTS) {
    it(`paid ${paid / 100} against a final ${250.2}, the balance is ${owing / 100}`, async () => {
      const id = await modelCRental(40)
      if (paid > 0) await pay(id, paid)
      await hire(id, 54_500, 54_570)
      const m = await money(id)
      expect(totalOf(m)).toBe(25_020)
      expect(Number(m.balance_due_minor)).toBe(owing)
    })
  }

  it('completes the rental whatever is outstanding, and keeps the balance visible', async () => {
    const id = await modelCRental(40)
    await pay(id, 18_000)
    await hire(id, 54_500, 54_570)
    await db.sql(`select public.rental_complete($1)`, [id])

    const m = await money(id)
    expect(m.status).toBe('completed')
    expect(m.payment_status).toBe('partially_paid')
    expect(Number(m.total_minor)).toBe(25_020)
    expect(Number(m.amount_paid_minor)).toBe(18_000)
    expect(Number(m.balance_due_minor)).toBe(7_020)
  })

  it('lets the outstanding money be collected after the rental is finished', async () => {
    const id = await modelCRental(40)
    await pay(id, 18_000)
    await hire(id, 54_500, 54_570)
    await db.sql(`select public.rental_complete($1)`, [id])
    await pay(id, 7_020)

    const m = await money(id)
    expect(Number(m.balance_due_minor)).toBe(0)
    expect(m.payment_status).toBe('paid')
    expect(m.status).toBe('completed')
  })
})

describe('the preview the check-in screen shows', () => {
  it('says what recording a reading would do, before it is recorded', async () => {
    const id = await modelCRental(40)
    await pay(id, 18_000)
    await db.sql(`select public.rental_confirm($1)`, [id])
    await db.sql(`select public.rental_check_out($1, 54500)`, [id])

    const [preview] = await db.asUser(ownerId, (session) =>
      session.sql<Record<string, string>>(
        `select * from public.rental_distance_reconciliation($1, 54570)`,
        [id],
      ),
    )

    expect(Number(preview!.actual_distance)).toBe(70)
    expect(Number(preview!.distance_difference)).toBe(30)
    expect(Number(preview!.estimated_charge_minor)).toBe(7_800)
    expect(Number(preview!.actual_charge_minor)).toBe(13_650)
    expect(Number(preview!.adjustment_minor)).toBe(5_850)
    expect(Number(preview!.tax_adjustment_minor)).toBe(1_170)
    expect(Number(preview!.total_adjustment_minor)).toBe(7_020)
    expect(Number(preview!.total_before_minor)).toBe(18_000)
    expect(Number(preview!.total_after_minor)).toBe(25_020)
    expect(Number(preview!.payments_minor)).toBe(18_000)
    expect(Number(preview!.balance_after_minor)).toBe(7_020)
  })

  it('agrees with what actually happens, at every distance', async () => {
    for (const distance of [0, 30, 40, 50, 70, 100]) {
      const id = await modelCRental(40)
      await db.sql(`select public.rental_confirm($1)`, [id])
      await db.sql(`select public.rental_check_out($1, 54500)`, [id])

      const [preview] = await db.sql<Record<string, string>>(
        `select * from public.rental_distance_reconciliation($1, $2)`,
        [id, 54_500 + distance],
      )
      await db.sql(`select public.rental_check_in($1, $2)`, [id, 54_500 + distance])

      expect(Number(preview!.total_after_minor), `${distance} km`).toBe(totalOf(await money(id)))
    }
  })

  it('is refused to a stranger, like everything else about a rental', async () => {
    const id = await modelCRental(40)
    const outsider = await signUp(db, {
      email: `wp5a-outsider-${seq}@other.test`,
      fullName: 'Outsider',
      organizationName: 'Another Agency',
    })
    const message = await db.expectRejection(() =>
      db.asUser(outsider.userId, (session) =>
        session.sql(`select * from public.rental_distance_reconciliation($1, 54570)`, [id]),
      ),
    )
    expect(message).toMatch(/Rental not found/i)
  })
})

describe('rentals agreed before the policy changed', () => {
  it('still charge the whole of their distance at return', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const period = nextPeriod(3)

    // Written as a historical row is: the policy stated, no estimate billed.
    const id = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          daily_rate_minor, billable_days, deposit_minor, tax_rate_bps,
          pricing_model, distance_rate_minor, estimated_distance, distance_billing, status)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',2400,3,0,2000,
               'daily_distance',195,40,'on_return','draft')
       returning id`,
      [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
    )
    const rentalId = id[0]!.id

    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity,
          unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental','3 days of hire',3,2400,7200,'USD',true,0)`,
      [organizationId, rentalId],
    )
    await db.sql(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1,$2,$3,'primary')`,
      [organizationId, rentalId, customerId],
    )

    // Nothing was billed up front, even though an estimate is recorded.
    expect(totalOf(await money(rentalId))).toBe(8_640)

    await hire(rentalId, 54_500, 54_570)

    const rows = await db.sql<{ distance_role: string; amount_minor: string }>(
      `select distance_role, amount_minor from public.rental_line_items
        where rental_id = $1 and kind = 'distance'`,
      [rentalId],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]!.distance_role).toBe('actual')
    expect(Number(rows[0]!.amount_minor)).toBe(13_650)
    // $72 hire + $136.50 distance + 20% = $250.20, the same final figure — by
    // a different route, and with nothing owed until the vehicle came back.
    expect(totalOf(await money(rentalId))).toBe(25_020)
  })

  it('cannot have their agreed policy rewritten afterwards', async () => {
    const id = await modelCRental(40)
    const message = await db.expectRejection(() =>
      db.asUser(ownerId, (session) =>
        session.sql(`update public.rentals set distance_billing = 'on_return' where id = $1`, [id]),
      ),
    )
    // Refused at the grant, before any policy is consulted: `authenticated`
    // holds UPDATE on the rental's columns one at a time, and the agreed
    // billing policy is not among them.
    expect(message).toMatch(/permission denied for table rentals/i)
  })
})

describe('the distance ledger', () => {
  it('cannot be written by hand, estimate or settlement', async () => {
    const id = await modelCRental(40)
    for (const role of ['estimate', 'reconciliation', 'actual']) {
      const message = await db.expectRejection(() =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `insert into public.rental_line_items
               (organization_id, rental_id, kind, distance_role, description, quantity,
                unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
             values ($1,$2,'distance',$3::public.rental_distance_role,'By hand',1,100,100,'USD',true,100)`,
            [organizationId, id, role],
          ),
        ),
      )
      expect(message).toMatch(/worked out from the odometer/i)
    }
  })

  it('holds one estimate and one settlement, and no more', async () => {
    const id = await modelCRental(40)
    await hire(id, 54_500, 54_570)

    // Posted as the table owner, which is the only writer there is. The index
    // is what makes "once" structural rather than a promise the trigger keeps.
    const message = await db.expectRejection(() =>
      db.sql(
        `insert into public.rental_line_items
           (organization_id, rental_id, kind, distance_role, description, quantity,
            unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
         values ($1,$2,'distance','reconciliation','Again',1,195,195,'USD',true,100)`,
        [organizationId, id],
      ),
    )
    expect(message).toMatch(/rental_line_items_one_distance_line_per_role/i)
  })

  it('refuses a distance line that will not say what it is', async () => {
    const id = await modelCRental(40)
    const message = await db.expectRejection(() =>
      db.sql(
        `insert into public.rental_line_items
           (organization_id, rental_id, kind, description, quantity,
            unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
         values ($1,$2,'distance','Nameless',1,195,195,'USD',true,100)`,
        [organizationId, id],
      ),
    )
    expect(message).toMatch(/distance_role_shape/i)
  })

  it('refuses a role on a charge that is not a distance charge', async () => {
    const id = await modelCRental(40)
    const message = await db.expectRejection(() =>
      db.sql(
        `insert into public.rental_line_items
           (organization_id, rental_id, kind, distance_role, description, quantity,
            unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
         values ($1,$2,'cleaning','actual'::public.rental_distance_role,'Valet',1,500,500,'USD',true,10)`,
        [organizationId, id],
      ),
    )
    expect(message).toMatch(/distance_role_shape/i)
  })
})

describe('a reservation is created in one piece', () => {
  /** The call the booking wizard makes, as the desk. */
  function create(
    args: {
      vehicleId: string
      days: number
      taxRateBps?: number
      estimatedDistance?: number | null
      extras?: unknown[]
      confirm?: boolean
      key?: string | null
      asUserId?: string
      terms: Terms
      primaryDriverId?: string
    },
    period = nextPeriod(args.days),
  ) {
    const normalised = normalisePricingTerms({
      pricingModel: args.terms.model,
      dailyRateMinor: args.terms.dailyRateMinor ?? 0,
      baseChargeMinor: args.terms.baseChargeMinor ?? 0,
      distanceRateMinor: args.terms.distanceRateMinor ?? 0,
      includedDistance: args.terms.includedDistance ?? 0,
    })
    return db.asUser(args.asUserId ?? ownerId, (session) =>
      session.sql<{ id: string; reference: string; status: string; total_minor: string }>(
        `select id, reference, status, total_minor from public.rental_create(
           p_vehicle_id => $1, p_customer_id => $2, p_primary_driver_id => $3,
           p_starts_at => $4::timestamptz, p_ends_at => $5::timestamptz,
           p_billable_days => $6, p_tax_rate_bps => $7,
           p_pricing_model => $8::public.rental_pricing_model,
           p_daily_rate_minor => $9, p_base_charge_minor => $10,
           p_distance_rate_minor => $11, p_included_distance => $12,
           p_estimated_distance => $13, p_extras => $14::jsonb,
           p_confirm => $15, p_idempotency_key => $16::uuid)`,
        [
          args.vehicleId,
          customerId,
          args.primaryDriverId ?? customerId,
          period.startsAt,
          period.endsAt,
          args.days,
          args.taxRateBps ?? 0,
          normalised.pricingModel,
          normalised.dailyRateMinor,
          normalised.baseChargeMinor,
          normalised.distanceRateMinor,
          normalised.includedDistance,
          args.estimatedDistance === undefined ? null : args.estimatedDistance,
          JSON.stringify(args.extras ?? []),
          args.confirm ?? false,
          args.key ?? null,
        ],
      ),
    )
  }

  it('works the hire charge out itself, from the agreed terms', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const [row] = await create({
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: 40,
    })
    expect(Number(row!.total_minor)).toBe(18_000)
  })

  it('writes one starting charge, not one a day', async () => {
    const terms: Terms = {
      model: 'base_distance',
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
    }
    const [row] = await create({ vehicleId: await makeVehicle(terms), terms, days: 4 })
    expect(Number(row!.total_minor)).toBe(2_500)
  })

  it('confirms in the same transaction, holding the vehicle', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const [row] = await create({
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: 40,
      confirm: true,
    })
    expect(row!.status).toBe('reserved')
  })

  it('leaves nothing behind when it fails', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const before = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rentals where organization_id = $1`,
      [organizationId],
    )

    // A driver who belongs to another agency: refused in the middle, after the
    // rental row has already been written.
    const stranger = await signUp(db, {
      email: `wp5a-stranger-${seq}@elsewhere.test`,
      fullName: 'Stranger',
      organizationName: 'Elsewhere Rentals',
    })
    const [other] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Else','Where') returning id`,
      [stranger.organizationId!],
    )

    await db.expectRejection(() =>
      create({
        vehicleId,
        terms: MODEL_C,
        days: 3,
        taxRateBps: 2000,
        estimatedDistance: 40,
        primaryDriverId: other!.id,
      }),
    )

    const after = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rentals where organization_id = $1`,
      [organizationId],
    )
    // No half-made rental holding a vehicle nobody booked.
    expect(after[0]!.n).toBe(before[0]!.n)
  })

  it('answers a retry with the booking the first attempt made', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const key = '11111111-2222-3333-4444-555555555555'
    const period = nextPeriod(3)
    const args = {
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: 40,
      confirm: true,
      key,
    }

    const [first] = await create(args, period)
    const [again] = await create(args, period)

    expect(again!.id).toBe(first!.id)

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rentals where vehicle_id = $1`,
      [vehicleId],
    )
    expect(count!.n).toBe(1)
  })

  it('does not post the estimated distance twice on a retry', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const key = '66666666-7777-8888-9999-aaaaaaaaaaaa'
    const period = nextPeriod(3)
    const args = {
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: 40,
      key,
    }
    const [first] = await create(args, period)
    await create(args, period)

    const [row] = await db.sql<{ n: number; total: string }>(
      `select count(*)::int as n, coalesce(sum(amount_minor),0)::text as total
         from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
      [first!.id],
    )
    expect(row!.n).toBe(1)
    expect(Number(row!.total)).toBe(7_800)
  })

  it('refuses to be told what the hire or the distance comes to', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    for (const kind of ['base_rental', 'distance']) {
      const message = await db.expectRejection(() =>
        create({
          vehicleId,
          terms: MODEL_C,
          days: 3,
          taxRateBps: 2000,
          estimatedDistance: 40,
          extras: [{ kind, description: 'Mine', amount_minor: 99_999 }],
        }),
      )
      expect(message).toMatch(/worked out by Pevvy/i)
    }
  })

  it('posts the extras the desk did add', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const [row] = await create({
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: 40,
      extras: [
        { kind: 'child_seat', description: 'Child seat', quantity: 1, amount_minor: 1_000 },
        { kind: 'discount', description: 'Returning customer', quantity: 1, amount_minor: -500 },
      ],
    })
    // $150 of hire and distance, plus $10, less $5, plus 20% of $155.
    expect(Number(row!.total_minor)).toBe(18_600)
  })

  it('refuses a confirmation of a Model C hire with no estimate', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const message = await db.expectRejection(() =>
      create({
        vehicleId,
        terms: MODEL_C,
        days: 3,
        taxRateBps: 2000,
        estimatedDistance: null,
        confirm: true,
      }),
    )
    expect(message).toMatch(/needs an estimate before it can be confirmed/i)
  })

  it('lets that same hire be saved as a draft', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const [row] = await create({
      vehicleId,
      terms: MODEL_C,
      days: 3,
      taxRateBps: 2000,
      estimatedDistance: null,
    })
    expect(row!.status).toBe('draft')
  })

  it('still refuses a rate the desk invented', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7500 })
    const message = await db.expectRejection(() =>
      create({
        vehicleId,
        terms: { model: 'daily', dailyRateMinor: 1 },
        days: 2,
        asUserId: staffId,
      }),
    )
    expect(message).toMatch(/only a manager may agree that/i)
  })

  it('is refused to a stranger', async () => {
    const vehicleId = await makeVehicle(MODEL_C)
    const outsider = await signUp(db, {
      email: `wp5a-nobody-${seq}@nowhere.test`,
      fullName: 'Nobody',
      organizationName: 'Nowhere Rentals',
    })
    const message = await db.expectRejection(() =>
      create({
        vehicleId,
        terms: MODEL_C,
        days: 3,
        taxRateBps: 2000,
        estimatedDistance: 40,
        asUserId: outsider.userId,
      }),
    )
    expect(message).toMatch(/not in your fleet/i)
  })
})
