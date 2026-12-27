// @vitest-environment node
/**
 * WP5A — flexible rental pricing and usage-based billing
 * (20261202100000, 20261202100100).
 *
 * Two things are established here that nothing else can establish.
 *
 * THE TWIN. `public.rental_distance_charge_minor` decides what a rental's
 * distance costs, and `distanceChargeMinor()` in the browser shows the customer
 * the same figure before they sign. Two implementations of one piece of
 * arithmetic is how a screen and the books start disagreeing, so they are
 * driven over the same matrix of inputs here and required to agree exactly —
 * the discipline `billableDays()` and `public.rental_billable_days()` already
 * keep.
 *
 * THE CHARGE IS NOT THE CLIENT'S TO WRITE. A new charge kind inherits the
 * existing kind-agnostic policies, which means that without a guard any staff
 * member could post a distance charge of any amount through PostgREST. The
 * refusals below are what make "worked out from the odometer" a fact rather
 * than a description.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  billableDistance,
  distanceAllowance,
  distanceChargeMinor,
} from '../../src/features/rentals/distance-pricing'
import type { RentalPricingModel } from '../../src/types/database'

import {
  TestDatabase,
  checkOutAtAgreedStart,
  isWithdrawnPricingModel,
  signUp,
  withHistoricalPricing,
  withHistoricalDistanceUnit,
} from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string

let otherOwnerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2039, 0, 1, 9, 0, 0)

function nextPeriod(days = 2) {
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

/**
 * Seeds a vehicle the way a contract signed before the withdrawal exists.
 *
 * `20261205100100` refuses a NEW vehicle on a starting-charge model. The two
 * such models cannot be configured any more and these tests do not pretend
 * otherwise — they cover what an agency can still DO with an agreement already
 * written in one, which is everything.
 */
async function makeVehicle(t: Terms, orgId = organizationId): Promise<string> {
  seq += 1
  const insert = async () => {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor, included_distance)
     values ($1,'Ford','Transit',$2,'USD',10000,$3,$4::public.rental_pricing_model,$5,$6,$7)
     returning id`,
      [
        orgId,
        `WP5A-${String(seq).padStart(4, '0')}`,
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

async function makeRental(
  vehicleId: string,
  t: Terms,
  options: {
    days?: number
    estimate?: number | null
    orgId?: string
    customer?: string
    status?: string
    depositMinor?: number
  } = {},
): Promise<string> {
  const {
    days = 2,
    estimate = null,
    orgId = organizationId,
    customer = customerId,
    status = 'reserved',
    depositMinor = 0,
  } = options
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [orgId, depositMinor],
  )
  const period = nextPeriod(days)
  seq += 1
  const insert = async () => {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
        pricing_model, base_charge_minor, distance_rate_minor, included_distance,
        distance_unit, estimated_distance)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',$13::public.rental_status,
             $6,$7,0,$14,$8::public.rental_pricing_model,$9,$10,$11,'km',$12)
     returning id`,
      [
        orgId,
        vehicleId,
        customer,
        period.startsAt,
        period.endsAt,
        t.dailyRateMinor ?? 0,
        days,
        t.model,
        t.baseChargeMinor ?? 0,
        t.distanceRateMinor ?? 0,
        t.includedDistance ?? 0,
        estimate,
        status,
        depositMinor,
      ],
    )
    return row!.id
  }
  return isWithdrawnPricingModel(t.model) ? withHistoricalPricing(db, insert) : insert()
}

/** Takes the vehicle out and brings it back, as a real signed-in member. */
async function driveIt(rentalId: string, from: number, to: number, userId = ownerId) {
  await db.asUser(userId, async (s) => {
    await checkOutAtAgreedStart(s, rentalId, from)
    await s.sql(`select public.rental_check_in($1, $2, null, null, null)`, [rentalId, to])
  })
}

async function distanceLines(rentalId: string) {
  return db.sql<{
    amount_minor: string
    quantity: string
    unit_amount_minor: string
    description: string
    is_taxable: boolean
  }>(
    `select amount_minor, quantity, unit_amount_minor, description, is_taxable
       from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
    [rentalId],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp5a-owner@example.test',
    fullName: 'Wyn Pricing',
    organizationName: 'WP5A Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'wp5a-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP5A Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Dana','Okafor') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 120_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------

describe('the database and the browser agree on what distance costs', () => {
  const MODELS: RentalPricingModel[] = [
    'daily',
    'base_distance',
    'daily_distance',
    'daily_included',
    'base_included',
  ]

  it('over every model, distance, allowance, duration and rate', async () => {
    /*
     * The matrix is deliberately awkward: distances either side of an
     * allowance boundary, a zero, a duration of one and of several, and rates
     * whose products are easy to get wrong in floating point.
     */
    const distances = [0, 1, 99, 100, 101, 199, 200, 201, 399, 400, 401, 550, 1000]
    const allowances = [0, 100, 200]
    const durations = [1, 2, 5]
    const rates = [0, 35, 75, 109, 129]

    let compared = 0
    for (const model of MODELS) {
      for (const distance of distances) {
        for (const allowance of allowances) {
          for (const days of durations) {
            for (const rate of rates) {
              const [row] = await db.sql<{ charge: string; billable: number; allowed: number }>(
                `select public.rental_distance_charge_minor(
                          $1::public.rental_pricing_model, $2, $3, $4, $5) as charge,
                        public.rental_billable_distance(
                          $1::public.rental_pricing_model, $2, $3, $4) as billable,
                        public.rental_distance_allowance(
                          $1::public.rental_pricing_model, $3, $4) as allowed`,
                [model, distance, allowance, days, rate],
              )

              expect({
                model,
                distance,
                allowance,
                days,
                rate,
                charge: Number(row!.charge),
                billable: Number(row!.billable),
                allowed: Number(row!.allowed),
              }).toEqual({
                model,
                distance,
                allowance,
                days,
                rate,
                charge: distanceChargeMinor(model, distance, allowance, days, rate),
                billable: billableDistance(model, distance, allowance, days),
                allowed: distanceAllowance(model, allowance, days),
              })
              compared += 1
            }
          }
        }
      }
    }

    // A guard against the matrix silently collapsing to nothing.
    expect(compared).toBe(
      MODELS.length * distances.length * allowances.length * durations.length * rates.length,
    )
  }, 120_000)
})

describe('posting the actual usage charge', () => {
  it('charges nothing for distance on the existing daily model', async () => {
    const vehicle = await makeVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    const rental = await makeRental(vehicle, { model: 'daily', dailyRateMinor: 7_500 })
    await driveIt(rental, 10_000, 10_300)

    expect(await distanceLines(rental)).toHaveLength(0)
  })

  it('charges every unit where there is no allowance', async () => {
    const t: Terms = { model: 'base_distance', baseChargeMinor: 2_500, distanceRateMinor: 109 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 10_000, 10_150)

    const [line] = await distanceLines(rental)
    expect(Number(line!.amount_minor)).toBe(16_350)
    expect(Number(line!.quantity)).toBe(150)
    expect(Number(line!.unit_amount_minor)).toBe(109)
  })

  it('charges only the excess where there is one', async () => {
    const t: Terms = {
      model: 'daily_included',
      dailyRateMinor: 7_500,
      includedDistance: 200,
      distanceRateMinor: 35,
    }
    const rental = await makeRental(await makeVehicle(t), t, { days: 2 })
    await driveIt(rental, 10_000, 10_550)

    const [line] = await distanceLines(rental)
    expect(Number(line!.amount_minor)).toBe(5_250)
  })

  it('posts no line at all when the hire stayed inside its allowance', async () => {
    // Not a line reading zero. A zero charge on a contract invites the question
    // of what it is for, and the answer is nothing.
    const t: Terms = {
      model: 'daily_included',
      dailyRateMinor: 7_500,
      includedDistance: 200,
      distanceRateMinor: 35,
    }
    const rental = await makeRental(await makeVehicle(t), t, { days: 2 })
    await driveIt(rental, 10_000, 10_400)

    expect(await distanceLines(rental)).toHaveLength(0)
  })

  it('accepts a rental that was driven nowhere', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 2_500, distanceRateMinor: 109 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 10_000, 10_000)

    expect(await distanceLines(rental)).toHaveLength(0)
    const [rentalRow] = await db.sql<{ status: string; return_odometer: number }>(
      `select status, return_odometer from public.rentals where id = $1`,
      [rental],
    )
    expect(rentalRow!.return_odometer).toBe(10_000)
  })

  it('lands the charge in extras, leaving the hire subtotal alone', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 2_500, distanceRateMinor: 109 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t, { days: 2 })
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency, sort_order)
       values ($1,$2,'base_rental','2 day hire',2,2500,5000,'USD',0)`,
      [organizationId, rental],
    )
    await driveIt(rental, 10_000, 10_150)

    const [row] = await db.sql<{
      subtotal_minor: string
      extras_minor: string
      total_minor: string
    }>(`select subtotal_minor, extras_minor, total_minor from public.rentals where id = $1`, [
      rental,
    ])
    expect(Number(row!.subtotal_minor)).toBe(5_000)
    expect(Number(row!.extras_minor)).toBe(16_350)
    expect(Number(row!.total_minor)).toBe(21_350)
  })

  it('is taxed like any other rental charge', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t)
    await db.sql(`update public.rentals set tax_rate_bps = 2000 where id = $1`, [rental])
    await driveIt(rental, 10_000, 10_100)

    const [row] = await db.sql<{ tax_minor: string; total_minor: string }>(
      `select tax_minor, total_minor from public.rentals where id = $1`,
      [rental],
    )
    // 100 units at 100 minor is 10000; 20% of that is 2000.
    expect(Number(row!.tax_minor)).toBe(2_000)
    expect(Number(row!.total_minor)).toBe(12_000)
  })

  it('refuses a return reading below the hand-over reading, and posts nothing', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await db.asUser(ownerId, async (s) => {
      await checkOutAtAgreedStart(s, rental, 20000)
      await s.expectRejection(
        () => s.sql(`select public.rental_check_in($1, 19999, null, null, null)`, [rental]),
        /below the reading at hand-over/i,
      )
    })

    expect(await distanceLines(rental)).toHaveLength(0)
  })
})

describe('exactly once', () => {
  it('leaves one charge when the same return is recorded twice', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await db.asUser(ownerId, async (s) => {
      await checkOutAtAgreedStart(s, rental, 30000)
      await s.sql(`select public.rental_check_in($1, 30150, null, null, null)`, [rental])
      await s.sql(`select public.rental_check_in($1, 30150, null, null, null)`, [rental])
    })

    const lines = await distanceLines(rental)
    expect(lines).toHaveLength(1)
    expect(Number(lines[0]!.amount_minor)).toBe(15_000)
  })

  it('refuses a second unreversed distance charge even to the table owner', async () => {
    /*
     * The index, not the trigger, is the guarantee. A future caller, a retry,
     * a privileged script: none of them can produce a second charge.
     */
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 40_000, 40_100)

    await db.expectRejection(
      () =>
        db.sql(
          `insert into public.rental_line_items
             (organization_id, rental_id, kind, distance_role, description, quantity,
              unit_amount_minor, amount_minor, currency, sort_order)
           values ($1,$2,'distance','actual'::public.rental_distance_role,'a second one',
                   100,100,10000,'USD',101)`,
          [organizationId, rental],
        ),
      // 20261203100300 split the index by role, so that an estimate and the
      // settlement that follows it can both exist. The guarantee this test
      // was written for is unchanged: one of each, and no more.
      /rental_line_items_one_distance_line_per_role|duplicate key/i,
    )
  })
})

describe('nobody writes a distance charge by hand', () => {
  it('refuses an insert, an edit and a delete from a signed-in member', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 50_000, 50_100)
    const [existing] = await db.sql<{ id: string }>(
      `select id from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
      [rental],
    )

    await db.asUser(ownerId, async (s) => {
      await s.expectRejection(
        () =>
          s.sql(
            `insert into public.rental_line_items
               (organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency, sort_order)
             values ($1,$2,'distance','made up',1,1,100000,'USD',9)`,
            [organizationId, rental],
          ),
        /worked out from the odometer/i,
      )
      await s.expectRejection(
        () =>
          s.sql(`update public.rental_line_items set amount_minor = 1 where id = $1`, [
            existing!.id,
          ]),
        /worked out from the odometer/i,
      )
      await s.expectRejection(
        () => s.sql(`delete from public.rental_line_items where id = $1`, [existing!.id]),
        /worked out from the odometer/i,
      )
    })

    const [after] = await db.sql<{ amount_minor: string }>(
      `select amount_minor from public.rental_line_items where id = $1`,
      [existing!.id],
    )
    expect(Number(after!.amount_minor)).toBe(10_000)
  })

  it('still lets a manager reverse one, because correcting is not inventing', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 60_000, 60_100)

    await db.asUser(ownerId, async (s) => {
      await s.sql(`select public.rental_reverse_charge($1, 'The odometer was misread.')`, [
        (
          await db.sql<{ id: string }>(
            `select id from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
            [rental],
          )
        )[0]!.id,
      ])
    })

    const [row] = await db.sql<{ extras_minor: string }>(
      `select extras_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(Number(row!.extras_minor)).toBe(0)
  })
})

describe('the agreed pricing snapshot', () => {
  it('does not move when the vehicle price list changes afterwards', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t)
    await db.asUser(ownerId, (s) => checkOutAtAgreedStart(s, rental, 70000))

    await db.sql(`update public.vehicles set distance_rate_minor = 500 where id = $1`, [vehicle])

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_check_in($1, 70100, null, null, null)`, [rental]),
    )

    const [line] = await distanceLines(rental)
    expect(Number(line!.amount_minor)).toBe(10_000)
  })

  it('cannot be rewritten by a signed-in member, who holds no UPDATE at all', async () => {
    /*
     * Two defences, and this asserts the outer one honestly rather than
     * claiming credit for the inner.
     *
     * `authenticated` is granted SELECT, INSERT and DELETE on public.rentals
     * and NOT update, so a member cannot restate an agreed rate by any route;
     * every mutation goes through a SECURITY DEFINER function. The refusal
     * below is the grant, not the new trigger.
     */
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await db.asUser(ownerId, (s) => checkOutAtAgreedStart(s, rental, 80000))

    await db.asUser(ownerId, (s) =>
      s.expectRejection(
        () => s.sql(`update public.rentals set distance_rate_minor = 1 where id = $1`, [rental]),
        /permission denied for table rentals/i,
      ),
    )

    const grants = await db.sql<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'rentals' and grantee = 'authenticated'`,
    )
    expect(grants.map((g) => g.privilege_type).sort()).toEqual(['DELETE', 'INSERT', 'SELECT'])
  })

  it('and is refused to a privileged writer that is not the table owner', async () => {
    /*
     * The inner defence, which is the one this work package adds. service_role
     * DOES hold UPDATE and bypasses row level security, so without the guard
     * an Edge Function or a stray script could silently restate what a
     * customer agreed. The owner-run RPCs still pass, which is how repricing
     * and extension continue to work.
     */
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await db.asUser(ownerId, (s) => checkOutAtAgreedStart(s, rental, 85000))

    await db.asServiceRole(ownerId, (s) =>
      s.expectRejection(
        () => s.sql(`update public.rentals set distance_rate_minor = 1 where id = $1`, [rental]),
        /pricing agreed on this contract cannot be changed/i,
      ),
    )

    const [row] = await db.sql<{ distance_rate_minor: string }>(
      `select distance_rate_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(Number(row!.distance_rate_minor)).toBe(100)
  })

  it('leaves a draft rental freely editable, because terms are still being agreed', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t, { status: 'draft' })

    await db.asServiceRole(ownerId, (s) =>
      s.sql(`update public.rentals set distance_rate_minor = 150 where id = $1`, [rental]),
    )

    const [row] = await db.sql<{ distance_rate_minor: string }>(
      `select distance_rate_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(Number(row!.distance_rate_minor)).toBe(150)
  })

  it('keeps the unit the rental agreed, not the one Settings holds today', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)

    // The agency already has a vehicle carrying an odometer, so 20270125100000
    // refuses this change through the product. The divergence it creates is
    // historical, still real, and still has to keep working - which is what
    // this test is about and why the window is suspended rather than the
    // assertion weakened.
    await withHistoricalDistanceUnit(db, organizationId, 'mi', async () => {
      const [settings] = await db.sql<{ distance_unit: string }>(
        `select distance_unit from public.organization_settings where organization_id = $1`,
        [organizationId],
      )
      expect(settings!.distance_unit).toBe('mi')

      const [row] = await db.sql<{ distance_unit: string }>(
        `select distance_unit from public.rentals where id = $1`,
        [rental],
      )
      expect(row!.distance_unit).toBe('km')
    })
  })
})

describe('the vehicle price list refuses a configuration that means nothing', () => {
  it.each([
    [
      'a daily vehicle carrying a distance rate',
      { model: 'daily', dailyRateMinor: 7_500, distanceRateMinor: 109 },
    ],
    [
      'a daily vehicle carrying an allowance',
      { model: 'daily', dailyRateMinor: 7_500, includedDistance: 200 },
    ],
    [
      'a starting-charge vehicle also charging a daily rate',
      {
        model: 'base_distance',
        dailyRateMinor: 7_500,
        baseChargeMinor: 2_500,
        distanceRateMinor: 109,
      },
    ],
    [
      'a daily-plus-distance vehicle carrying a starting charge',
      {
        model: 'daily_distance',
        dailyRateMinor: 2_500,
        baseChargeMinor: 2_500,
        distanceRateMinor: 109,
      },
    ],
  ])('refuses %s', async (_label, t) => {
    await db.expectRejection(() => makeVehicle(t as Terms), /vehicles_pricing_model_shape/i)
  })

  it('refuses a negative rate or allowance', async () => {
    await db.expectRejection(
      () => makeVehicle({ model: 'base_distance', baseChargeMinor: 100, distanceRateMinor: -1 }),
      /check constraint/i,
    )
    await db.expectRejection(
      () =>
        makeVehicle({
          model: 'base_included',
          baseChargeMinor: 100,
          distanceRateMinor: 1,
          includedDistance: -5,
        }),
      /check constraint/i,
    )
  })

  it('leaves every existing vehicle on the daily model', async () => {
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.vehicles where pricing_model <> 'daily'
         and distance_rate_minor = 0 and base_charge_minor = 0`,
    )
    expect(row!.n).toBe(0)
  })
})

describe('units, money and the rest of the books', () => {
  it('prices in miles exactly as it prices in kilometres, and never converts', async () => {
    /*
     * The unit is a label on a number nothing converts. An agency that works
     * in miles charges per mile at the same arithmetic; what must never
     * happen is a silent 1.609 appearing anywhere.
     */
    // The agency already has vehicles carrying odometers, so 20270125100000
    // refuses this change through the product. An agency that genuinely works
    // in miles set its unit before it had any reading; this reproduces that
    // state rather than weakening the arithmetic being asserted.
    await withHistoricalDistanceUnit(db, organizationId, 'mi', async () => {
      const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
      const vehicle = await makeVehicle(t)
      const period = nextPeriod(2)
      seq += 1
      const [row] = await db.sql<{ id: string }>(
        `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
          pricing_model, base_charge_minor, distance_rate_minor, included_distance, distance_unit)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',0,2,0,0,
               'daily_distance',0,100,0,'mi')
       returning id`,
        [organizationId, vehicle, customerId, period.startsAt, period.endsAt],
      )
      await driveIt(row!.id, 10_000, 10_150)

      const [line] = await distanceLines(row!.id)
      // 150 units at 100 minor. Identical to the kilometre case: no factor.
      expect(Number(line!.amount_minor)).toBe(15_000)
      expect(line!.description).toContain('mi')
      expect(line!.description).not.toContain('km')

      await db.sql(
        `update public.organization_settings set distance_unit = 'km' where organization_id = $1`,
        [organizationId],
      )
    })
  })

  it('keeps the balance and payment state right once the charge lands', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 2_500, distanceRateMinor: 100 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t, { days: 2 })
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency, sort_order)
       values ($1,$2,'base_rental','2 day hire',2,2500,5000,'USD',0)`,
      [organizationId, rental],
    )

    // The customer pays the hire in full before taking the vehicle.
    await db.asUser(ownerId, (s2) =>
      s2.sql(`select public.rental_record_payment($1, 5000, 'inbound', 'rental_charge')`, [rental]),
    )

    const [before] = await db.sql<{ balance_due_minor: string; payment_status: string }>(
      `select balance_due_minor, payment_status from public.rentals where id = $1`,
      [rental],
    )
    expect(Number(before!.balance_due_minor)).toBe(0)
    expect(before!.payment_status).toBe('paid')

    await driveIt(rental, 10_000, 10_100)

    const [after] = await db.sql<{
      total_minor: string
      amount_paid_minor: string
      balance_due_minor: string
      payment_status: string
    }>(
      `select total_minor, amount_paid_minor, balance_due_minor, payment_status
         from public.rentals where id = $1`,
      [rental],
    )
    // A fully paid hire goes back into debt by exactly the distance charge.
    expect(Number(after!.total_minor)).toBe(15_000)
    expect(Number(after!.amount_paid_minor)).toBe(5_000)
    expect(Number(after!.balance_due_minor)).toBe(10_000)
    expect(after!.payment_status).toBe('partially_paid')
  })

  it('does not touch the deposit when a distance charge lands', async () => {
    /*
     * A distance charge is a rental charge, not a deposit transaction. The
     * money held on the customer's behalf must not quietly settle it.
     */
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t, { depositMinor: 20_000 })
    await db.asUser(ownerId, (s2) =>
      s2.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'deposit')`, [rental]),
    )

    const [before] = await db.sql<{ deposit_held_minor: string }>(
      `select deposit_held_minor from public.rentals where id = $1`,
      [rental],
    )
    await driveIt(rental, 10_000, 10_100)
    const [after] = await db.sql<{ deposit_held_minor: string; balance_due_minor: string }>(
      `select deposit_held_minor, balance_due_minor from public.rentals where id = $1`,
      [rental],
    )

    expect(Number(after!.deposit_held_minor)).toBe(Number(before!.deposit_held_minor))
    expect(Number(after!.deposit_held_minor)).toBe(20_000)
    // The charge is owed, not taken from the deposit.
    expect(Number(after!.balance_due_minor)).toBe(10_000)
  })

  it('lets a manager apply held deposit money to it by hand', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const vehicle = await makeVehicle(t)
    const rental = await makeRental(vehicle, t, { depositMinor: 20_000 })
    await db.asUser(ownerId, (s2) =>
      s2.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'deposit')`, [rental]),
    )
    await driveIt(rental, 10_000, 10_100)

    const [charge] = await db.sql<{ id: string }>(
      `select id from public.rental_line_items where rental_id = $1 and kind = 'distance'`,
      [rental],
    )
    await db.asUser(ownerId, (s2) =>
      s2.sql(`select public.rental_apply_deposit($1, 10000, $2, 'Mileage', null)`, [
        rental,
        charge!.id,
      ]),
    )

    const [after] = await db.sql<{ deposit_held_minor: string; balance_due_minor: string }>(
      `select deposit_held_minor, balance_due_minor from public.rentals where id = $1`,
      [rental],
    )
    expect(Number(after!.deposit_held_minor)).toBe(10_000)
    expect(Number(after!.balance_due_minor)).toBe(0)
  })

  it('refuses the return, and posts nothing, when billing is restricted', async () => {
    /*
     * The billing gate is upstream of everything here: a restricted agency
     * cannot record a return at all, so it cannot acquire a usage charge
     * either. Asserted rather than assumed, because the charge is written by
     * a SECURITY DEFINER trigger and a definer path is exactly where a gate
     * gets bypassed by accident.
     *
     * "Configured with nothing bought" is the restricted state — the same
     * setup public-booking-reads.test.ts uses.
     */
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await db.asUser(ownerId, (s2) => checkOutAtAgreedStart(s2, rental, 95000))

    await db.sql(`select app.billing_report_platform_state(true, 'test', 'Configured.')`)
    await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
      JSON.stringify([
        {
          plan_key: 'pro_monthly',
          display_name: 'Pro',
          stripe_price_id: 'price_test_pro_monthly',
          currency: 'USD',
          amount_minor: 4900,
          interval: 'month',
          interval_count: 1,
          mode: 'test',
          sort_order: 0,
        },
      ]),
    ])

    const [state] = await db.sql<{ may_write: boolean }>(
      `select app.may_write($1::uuid) as may_write`,
      [organizationId],
    )
    expect(state!.may_write).toBe(false)

    await db.asUser(ownerId, (s2) =>
      s2.expectRejection(() =>
        s2.sql(`select public.rental_check_in($1, 95100, null, null, null)`, [rental]),
      ),
    )
    expect(await distanceLines(rental)).toHaveLength(0)

    // Put the agency back so later tests are unaffected.
    await db.sql(`select app.billing_replace_catalogue('[]'::jsonb)`)
    await db.sql(`select app.billing_report_platform_state(false, 'test', 'Not configured.')`)
  })
})

describe('tenant isolation', () => {
  it('shows a member of another agency no distance charges and no priced vehicles', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const rental = await makeRental(await makeVehicle(t), t)
    await driveIt(rental, 90_000, 90_100)

    await db.asUser(otherOwnerId, async (s) => {
      const [charges] = await s.sql<{ n: number }>(
        `select count(*)::int as n from public.rental_line_items where kind = 'distance'`,
      )
      expect(charges!.n).toBe(0)

      const [fleet] = await s.sql<{ n: number }>(
        `select count(*)::int as n from public.vehicle_fleet where organization_id = $1`,
        [organizationId],
      )
      expect(fleet!.n).toBe(0)
    })

    // And the other agency really does exist, so the zeros above mean something.
    expect(otherOrganizationId).toBeTruthy()
  })

  /*
   * These three used to name `public.vehicle_fleet_pricing`, a second
   * projection `20261202100100` added and nothing ever read.
   * `20261205100000` dropped it — two views over one table with different
   * pricing fields is the defect (MP-016), not the cure — and they now name
   * the one read model the application actually reads. What they assert is
   * unchanged: the pricing a fleet row carries is scoped to the agency
   * reading it, and `anon` has nothing.
   */
  it('gives anon nothing on the priced fleet view', async () => {
    const [row] = await db.sql<{ held: boolean }>(
      `select has_table_privilege('anon','public.vehicle_fleet','SELECT') as held`,
    )
    expect(row!.held).toBe(false)
  })

  it('gives authenticated select and nothing more', async () => {
    const rows = await db.sql<{ privilege: string; held: boolean }>(
      `select p as privilege,
              has_table_privilege('authenticated','public.vehicle_fleet', p) as held
         from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p`,
    )
    for (const row of rows) {
      expect({ privilege: row.privilege, held: row.held }).toEqual({
        privilege: row.privilege,
        held: row.privilege === 'SELECT',
      })
    }
  })
})

describe('pricing authorization and public booking containment', () => {
  it('corrects an agreed contract that contradicts itself', async () => {
    /*
     * The rental is written by the browser through PostgREST -- there is no
     * create RPC -- so without this a staff member could agree terms that say
     * `daily` while carrying a distance rate, and `rental_reprice` would then
     * read the half nobody meant.
     *
     * WP5A (20261203100200) CHANGED THE ANSWER FROM "NO" TO "NOT THAT".
     * Refusing was right while the only way to send a stray figure was to
     * state one on purpose. It was not right once the booking wizard was found
     * to be sending a figure nobody had stated -- a day rate left behind by a
     * vehicle the desk had moved on from -- because the desk then met a
     * refusal about figures that do not go together with no field on the
     * screen to correct. The contract is what the model says it is, so the
     * figures the model does not use are cleared on the way in. What this test
     * guarantees is unchanged and is asserted below: no rental is ever STORED
     * contradicting itself.
     */
    const period = nextPeriod(2)
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    const corrected = await db.sql<{
      distance_rate_minor: string
      included_distance: number
    }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
          pricing_model, base_charge_minor, distance_rate_minor, included_distance)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','draft',7500,2,0,0,
               'daily',0,9999,50)
       returning distance_rate_minor, included_distance`,
      [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
    )

    expect(Number(corrected[0]!.distance_rate_minor)).toBe(0)
    expect(corrected[0]!.included_distance).toBe(0)

    // And the constraint that used to answer this is still in force, for a
    // contradiction the normaliser cannot reach: an UPDATE, which it does not
    // touch, because a committed rental's terms are governed elsewhere.
    const [row] = await db.sql<{ id: string }>(
      `select id from public.rentals where vehicle_id = $1 limit 1`,
      [vehicleId],
    )
    await db.expectRejection(
      () => db.sql(`update public.rentals set distance_rate_minor = 9999 where id = $1`, [row!.id]),
      /rentals_pricing_model_shape/i,
    )
  })

  it('stamps the agency unit on a rental rather than believing the caller', async () => {
    const t: Terms = { model: 'daily_distance', dailyRateMinor: 0, distanceRateMinor: 100 }
    const period = nextPeriod(2)
    const vehicleId = await makeVehicle(t)
    const [row] = await db.sql<{ distance_unit: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
          pricing_model, base_charge_minor, distance_rate_minor, included_distance, distance_unit)
       values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','draft',0,2,0,0,
               'daily_distance',0,100,0,'mi')
       returning distance_unit`,
      [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
    )
    // The caller asked for miles. The agency works in kilometres.
    expect(row!.distance_unit).toBe('km')
  })

  it('does not zero a starting charge when the rental is repriced', async () => {
    /*
     * The defect this exists for. `rental_reprice` restated the hire as
     * daily_rate x days; a starting-charge vehicle has a daily rate of zero,
     * so a 2500 contract became free through an ordinary supported action.
     */
    const t: Terms = { model: 'base_distance', baseChargeMinor: 2_500, distanceRateMinor: 109 }
    const vehicleId = await makeVehicle(t)
    const rental = await makeRental(vehicleId, t, { status: 'draft' })
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency, sort_order)
       values ($1,$2,'base_rental','Starting charge',1,2500,2500,'USD',0)`,
      [organizationId, rental],
    )

    await db.asUser(ownerId, (s) => s.sql(`select public.rental_reprice($1)`, [rental]))

    const [row] = await db.sql<{
      subtotal_minor: string
      amount_minor: string
      quantity: string
      description: string
    }>(
      `select r.subtotal_minor, l.amount_minor, l.quantity, l.description
         from public.rentals r
         join public.rental_line_items l on l.rental_id = r.id and l.kind = 'base_rental'
        where r.id = $1`,
      [rental],
    )
    expect(Number(row!.subtotal_minor)).toBe(2_500)
    expect(Number(row!.quantity)).toBe(1)
    expect(row!.description).toBe('Starting charge')
  })

  it('still reprices a daily rental by the day', async () => {
    const t: Terms = { model: 'daily', dailyRateMinor: 7_500 }
    const vehicleId = await makeVehicle(t)
    const rental = await makeRental(vehicleId, t, { days: 2, status: 'draft' })
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency, sort_order)
       values ($1,$2,'base_rental','2 day hire',2,100,200,'USD',0)`,
      [organizationId, rental],
    )

    await db.asUser(ownerId, (s) => s.sql(`select public.rental_reprice($1)`, [rental]))

    const [row] = await db.sql<{ subtotal_minor: string; description: string }>(
      `select r.subtotal_minor, l.description
         from public.rentals r
         join public.rental_line_items l on l.rental_id = r.id and l.kind = 'base_rental'
        where r.id = $1`,
      [rental],
    )
    expect(Number(row!.subtotal_minor)).toBe(15_000)
    expect(row!.description).toBe('2 day hire')
  })

  /*
   * THE CONTAINMENT THESE TWO TESTS GUARDED IS GONE, deliberately, and they
   * are rewritten rather than deleted.
   *
   * `vehicles_public_booking_daily_only` kept every usage-priced vehicle off
   * the public booking page from 20261202100600, because the page quoted a
   * per-day rate and a total -- a false statement about a vehicle hired on a
   * starting charge. 20261203100500 taught the quote and the conversion all
   * five models, and 20261203100600 lifted the constraint once they had.
   *
   * What replaced the refusal is not "nothing". It is
   * `public-booking-pricing.test.ts`, which holds the quote, the conversion
   * and the estimated distance to the figures the work package states. A
   * deleted test leaves no trace of why the rule existed; this says where the
   * guarantee moved to.
   */
  it('now allows a usage-priced vehicle onto the booking page', async () => {
    const vehicleId = await makeVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [
      vehicleId,
    ])
    const [row] = await db.sql<{ public_booking_enabled: boolean }>(
      `select public_booking_enabled from public.vehicles where id = $1`,
      [vehicleId],
    )
    expect(row!.public_booking_enabled).toBe(true)
  })

  it('now allows a published vehicle to be switched onto a usage model', async () => {
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [
      vehicleId,
    ])

    /*
     * This used to require taking the car off the page first, repricing it,
     * and putting it back. The page can quote it either way now.
     *
     * The model here was `base_distance` until 2026-12-05, when starting
     * charges were withdrawn from new configuration (20261205100100). A
     * vehicle on the page may still be moved onto a usage arrangement, and a
     * usage arrangement is now a daily rate with distance charged on top —
     * which is what this asserts. The capability is the same one; only the
     * shape it is expressed in changed.
     */
    await db.sql(
      `update public.vehicles
          set pricing_model = 'daily_distance', distance_rate_minor = 109
        where id = $1`,
      [vehicleId],
    )
    const [row] = await db.sql<{ pricing_model: string; public_booking_enabled: boolean }>(
      `select pricing_model, public_booking_enabled from public.vehicles where id = $1`,
      [vehicleId],
    )
    expect(row!.pricing_model).toBe('daily_distance')
    expect(row!.public_booking_enabled).toBe(true)
  })

  it('still refuses a vehicle whose figures contradict its model', async () => {
    // The shape constraint is a different rule and is untouched by any of
    // this: it is what keeps a published price list meaning one thing.
    const vehicleId = await makeVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    await db.expectRejection(
      () =>
        db.sql(`update public.vehicles set distance_rate_minor = 109 where id = $1`, [vehicleId]),
      /vehicles_pricing_model_shape/i,
    )
  })
})
