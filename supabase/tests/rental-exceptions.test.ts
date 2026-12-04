// @vitest-environment node
/**
 * WP9 — Rental Exceptions (20261203101000, 20261203101100).
 *
 * TWO OPERATIONS, AND ONE ACCOUNTING RULE THAT MAKES THE SECOND SAFE.
 *
 * A no-show is not a cancellation. The product could cancel a booking and
 * charge a cancellation fee, and an agency whose policy prices the two
 * differently had to record one as the other and remember the difference.
 *
 * A corrected return reading is the harder one, and the obvious
 * implementation is the wrong one: updating the reading and recomputing the
 * charge silently replaces a figure the customer may already have been
 * invoiced for, and destroys the evidence of what was first recorded. So the
 * cases below assert what is PRESERVED as much as what changes.
 *
 * AND THE RULE. `app.recalculate_rental_totals` classifies any negative line
 * that is not a distance settlement as a DISCOUNT. A reading corrected
 * downwards is negative. Booking it as an ordinary adjustment would report it
 * as a discount the agency granted — the exact defect WP5A fixed for
 * reconciliations, reintroduced under another name. One of the cases below
 * exists solely to catch that.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2046, 0, 1, 9, 0, 0)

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

/** A reservation nobody has collected yet. */
async function reservation(): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,3,0,0,
             'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  return row!.id
}

/**
 * A finished hire charged by the day AND by the kilometre, with its return
 * reading already recorded. The shape the correction exists for.
 */
async function finishedHire(options: { pickup?: number; ret?: number } = {}): Promise<string> {
  const period = nextPeriod()
  const pickup = options.pickup ?? 42_000
  const ret = options.ret ?? 42_070

  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
        pricing_model, distance_rate_minor, distance_unit, pickup_odometer)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','active',2400,3,0,0,
             'daily_distance'::public.rental_pricing_model,195,'km',$6)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, pickup],
  )
  const rentalId = row!.id

  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','3 days of hire',3,2400,7200,'USD',true,$3)`,
    [organizationId, rentalId, seq],
  )

  // The return itself, which posts the distance charge through the product's
  // own trigger rather than by hand.
  await db.sql(
    `update public.rentals set returned_at = now(), return_odometer = $1 where id = $2`,
    [ret, rentalId],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
  await db.sql(`update public.rentals set status = 'completed' where id = $1`, [rentalId])

  return rentalId
}

async function totals(rentalId: string) {
  const [row] = await db.sql<{
    total_minor: number
    extras_minor: number
    discount_minor: number
    return_odometer: number
  }>(
    `select total_minor::int as total_minor, extras_minor::int as extras_minor,
            discount_minor::int as discount_minor, return_odometer
       from public.rentals where id = $1`,
    [rentalId],
  )
  return row!
}

async function distanceLines(rentalId: string) {
  return db.sql<{ distance_role: string; amount_minor: number; description: string }>(
    `select distance_role::text as distance_role, amount_minor::int as amount_minor, description
       from public.rental_line_items
      where rental_id = $1 and kind = 'distance'
      order by sort_order, created_at`,
    [rentalId],
  )
}

async function correct(
  rentalId: string,
  odometer: number,
  reason = 'The desk read the trip meter, not the odometer.',
  key: string | null = null,
  as = ownerId,
) {
  return db.asUser(as, async (session) => {
    const [row] = await session.sql<{
      id: string
      previous_odometer: number
      corrected_odometer: number
      amount_minor: number
      difference: number
    }>(
      `select id, previous_odometer, corrected_odometer, amount_minor::int as amount_minor,
              difference
         from public.rental_correct_return_odometer($1, $2, $3, $4::uuid)`,
      [rentalId, odometer, reason, key],
    )
    return row!
  })
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp9-owner@example.test',
    fullName: 'Esme Exception',
    organizationName: 'WP9 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, {
    email: 'wp9-staff@example.test',
    fullName: 'Dana Desk',
  })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  await subscribe(organizationId)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Noor','Haddad') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
     values ($1,'Mazda','Mazda3','WP9-0001','USD',2400,42000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
})

afterAll(async () => {
  await db?.close()
})

describe('a customer who never arrived', () => {
  it('records the fact where no client can write it', async () => {
    const [row] = await db.sql<{ updatable: boolean }>(
      `select has_column_privilege(
                'authenticated','public.rentals','no_show_at','update'
              ) as updatable`,
    )
    // The column is outside the column-level update grant, so the function is
    // the only way a booking can be marked. A fact a client could write is a
    // fact nobody can rely on.
    expect(row!.updatable).toBe(false)
  })

  it('keeps the fee, closes the booking, and marks it as a no-show', async () => {
    const rentalId = await reservation()

    await asOwner((session) =>
      session.sql(`select id from public.rental_record_no_show($1, 4500, 'Waited until 18:00.')`, [
        rentalId,
      ]),
    )

    const [rental] = await db.sql<{
      status: string
      total_minor: number
      no_show_at: string | null
    }>(
      `select status, total_minor::int as total_minor, no_show_at
         from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.status).toBe('cancelled')
    expect(rental!.no_show_at).not.toBeNull()

    /*
     * THE FEE SURVIVES THE CANCELLATION, and this assertion is the one that
     * matters. The first version of this operation posted a `no_show_fee`
     * line and then cancelled — and `app.settle_cancelled_rental` reverses
     * every other line on a cancelled booking, so the fee was refunded in the
     * same transaction that charged it. The money looked right for exactly
     * one statement.
     */
    expect(rental!.total_minor).toBe(4_500)
  })

  it('records the reason on the cancellation', async () => {
    const rentalId = await reservation()
    await asOwner((session) =>
      session.sql(`select id from public.rental_record_no_show($1, 0, 'Phone unanswered.')`, [
        rentalId,
      ]),
    )

    const [rental] = await db.sql<{ cancellation_reason: string | null }>(
      `select cancellation_reason from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.cancellation_reason).toMatch(/No-show/i)
    expect(rental!.cancellation_reason).toMatch(/Phone unanswered/i)
  })

  it('charges nothing when the agency’s policy charges nothing', async () => {
    const rentalId = await reservation()
    await asOwner((session) =>
      session.sql(`select id from public.rental_record_no_show($1, 0, null)`, [rentalId]),
    )

    const [rental] = await db.sql<{
      status: string
      total_minor: number
      no_show_at: string | null
    }>(
      `select status, total_minor::int as total_minor, no_show_at
         from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.status).toBe('cancelled')
    expect(rental!.total_minor).toBe(0)
    // A fee of nothing is still a no-show. The fact and the money are
    // separate records, which is why one can be nought and the other true.
    expect(rental!.no_show_at).not.toBeNull()
  })

  it('answers a retry with what the first attempt did, and charges no second fee', async () => {
    const rentalId = await reservation()
    const call = () =>
      asOwner((session) =>
        session.sql(
          `select status from public.rental_record_no_show($1, 4500, 'Did not arrive.')`,
          [rentalId],
        ),
      )

    await call()
    const [again] = (await call()) as Array<{ status: string }>
    expect(again!.status).toBe('cancelled')

    const [rental] = await db.sql<{ total_minor: number }>(
      `select total_minor::int as total_minor from public.rentals where id = $1`,
      [rentalId],
    )
    // Charged once, not twice. The retry is answered from `no_show_at`
    // rather than refused by the status check it would now fail.
    expect(rental!.total_minor).toBe(4_500)
  })

  it('refuses a hire that is already under way', async () => {
    // Cancelled rather than active or completed: both of those are guarded
    // transitions of their own, and what this case is about is the no-show
    // refusing a booking that has moved on, not how it got there.
    const rentalId = await reservation()
    await asOwner((session) =>
      session.sql(`select id from public.rental_cancel($1, 'Changed their mind.', 0)`, [rentalId]),
    )

    await expect(
      asOwner((session) =>
        session.sql(`select id from public.rental_record_no_show($1, 4500, 'x')`, [rentalId]),
      ),
    ).rejects.toThrow(/Only a reservation/i)
  })

  it('is not a front-desk decision', async () => {
    const rentalId = await reservation()

    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select id from public.rental_record_no_show($1, 4500, 'x')`, [rentalId]),
      ),
    ).rejects.toThrow(/manager/i)
  })
})

describe('putting a return reading right', () => {
  it('keeps the original charge standing and posts the difference beside it', async () => {
    // 70 km recorded, 50 km actually driven.
    const rentalId = await finishedHire({ pickup: 42_000, ret: 42_070 })
    const before = await totals(rentalId)
    expect(before.total_minor).toBe(7_200 + 13_650)

    const correction = await correct(rentalId, 42_050)

    expect(correction.previous_odometer).toBe(42_070)
    expect(correction.corrected_odometer).toBe(42_050)
    expect(correction.difference).toBe(-20)
    // 20 km at 1.95.
    expect(correction.amount_minor).toBe(-3_900)

    const lines = await distanceLines(rentalId)
    const original = lines.find((row) => row.distance_role === 'actual')
    const posted = lines.find((row) => row.distance_role === 'correction')

    // The original is exactly what it was. An invoice may already state it.
    expect(original?.amount_minor).toBe(13_650)
    expect(posted?.amount_minor).toBe(-3_900)
    expect(posted?.description).toMatch(/42070.*42050/)

    const after = await totals(rentalId)
    expect(after.return_odometer).toBe(42_050)
    expect(after.total_minor).toBe(before.total_minor - 3_900)
  })

  it('does NOT report a downward correction as a discount', async () => {
    const rentalId = await finishedHire({ pickup: 50_000, ret: 50_100 })
    const before = await totals(rentalId)
    expect(before.discount_minor).toBe(0)

    await correct(rentalId, 50_060)

    const after = await totals(rentalId)

    // The whole point. A reading put right is not a concession anybody
    // granted, and reporting it as one overstates both the agency's list
    // price and the discount it is giving away.
    expect(after.discount_minor).toBe(0)
    expect(after.extras_minor).toBe(before.extras_minor - 7_800)
  })

  it('adds the difference when the reading was too low', async () => {
    const rentalId = await finishedHire({ pickup: 60_000, ret: 60_040 })
    const before = await totals(rentalId)

    const correction = await correct(rentalId, 60_070, 'Transposed digits.')

    expect(correction.amount_minor).toBe(5_850)
    const after = await totals(rentalId)
    expect(after.total_minor).toBe(before.total_minor + 5_850)
    expect(after.discount_minor).toBe(0)
  })

  it('preserves the evidence of what was recorded before', async () => {
    const rentalId = await finishedHire({ pickup: 70_000, ret: 70_090 })
    await correct(rentalId, 70_060, 'Misread by thirty.')

    const [row] = await db.sql<{
      previous_odometer: number
      corrected_odometer: number
      reason: string
      corrected_by: string | null
    }>(
      `select previous_odometer, corrected_odometer, reason, corrected_by
         from public.rental_odometer_corrections where rental_id = $1`,
      [rentalId],
    )
    expect(row!.previous_odometer).toBe(70_090)
    expect(row!.corrected_odometer).toBe(70_060)
    expect(row!.reason).toBe('Misread by thirty.')
    expect(row!.corrected_by).toBe(ownerId)
  })

  it('lets a reading be put right twice', async () => {
    const rentalId = await finishedHire({ pickup: 80_000, ret: 80_100 })

    await correct(rentalId, 80_080, 'First correction.')
    await correct(rentalId, 80_060, 'And again.')

    const corrections = await db.sql(
      `select 1 from public.rental_odometer_corrections where rental_id = $1`,
      [rentalId],
    )
    expect(corrections).toHaveLength(2)

    // The guarantee that was narrowed, not dropped: still one actual charge.
    const lines = await distanceLines(rentalId)
    expect(lines.filter((row) => row.distance_role === 'actual')).toHaveLength(1)
    expect(lines.filter((row) => row.distance_role === 'correction')).toHaveLength(2)

    const after = await totals(rentalId)
    expect(after.return_odometer).toBe(80_060)
    // 60 km at 1.95, however many steps it took to get there.
    const distance = lines.reduce((sum, row) => sum + row.amount_minor, 0)
    expect(distance).toBe(11_700)
  })

  it('answers a retry with the correction the first attempt made', async () => {
    const rentalId = await finishedHire({ pickup: 90_000, ret: 90_100 })
    const key = '22222222-3333-4444-5555-666666666666'

    const first = await correct(rentalId, 90_070, 'Misread.', key)
    const second = await correct(rentalId, 90_070, 'Misread.', key)

    expect(second.id).toBe(first.id)

    const lines = await distanceLines(rentalId)
    expect(lines.filter((row) => row.distance_role === 'correction')).toHaveLength(1)
  })

  it('refuses a reading below the one taken at hand-over', async () => {
    const rentalId = await finishedHire({ pickup: 100_000, ret: 100_100 })

    await expect(correct(rentalId, 99_000)).rejects.toThrow(/below the reading at hand-over/i)
  })

  it('refuses without a reason', async () => {
    const rentalId = await finishedHire({ pickup: 110_000, ret: 110_100 })

    await expect(correct(rentalId, 110_050, '   ')).rejects.toThrow(/has to say why/i)
  })

  it('refuses the reading already recorded', async () => {
    const rentalId = await finishedHire({ pickup: 120_000, ret: 120_100 })

    await expect(correct(rentalId, 120_100)).rejects.toThrow(/already recorded/i)
  })

  it('is a manager’s decision, not the front desk’s', async () => {
    const rentalId = await finishedHire({ pickup: 130_000, ret: 130_100 })

    await expect(correct(rentalId, 130_050, 'Misread.', null, staffId)).rejects.toThrow(/manager/i)
  })
})

describe('what the correction tells the rest of the product', () => {
  it('leaves WP6 reporting the invoice as no longer stating the position', async () => {
    const rentalId = await finishedHire({ pickup: 140_000, ret: 140_100 })

    await db.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId])

    const current = await asOwner(async (session) => {
      const [row] = await session.sql<{ state: string }>(
        `select state from public.rental_invoice_position($1)`,
        [rentalId],
      )
      return row!
    })
    expect(current.state).toBe('current')

    await correct(rentalId, 140_060, 'Misread by forty.')

    const after = await asOwner(async (session) => {
      const [row] = await session.sql<{ state: string; difference_minor: number }>(
        `select state, difference_minor::int as difference_minor
           from public.rental_invoice_position($1)`,
        [rentalId],
      )
      return row!
    })

    // The document is frozen and the rental has moved. That is exactly what
    // WP6's notice exists to say, and the correction is one of the three
    // things that causes it.
    expect(after.state).toBe('overstated')
    expect(after.difference_minor).toBe(-7_800)
  })
})

describe('the boundaries this must not move', () => {
  it('grants anon nothing, and lets no client write a correction by hand', async () => {
    const [row] = await db.sql<{
      anon_exec: boolean
      anon_read: boolean
      client_write: boolean
    }>(
      `select
         has_function_privilege(
           'anon','public.rental_correct_return_odometer(uuid, integer, text, uuid)','execute'
         ) as anon_exec,
         has_table_privilege('anon','public.rental_odometer_corrections','select') as anon_read,
         has_table_privilege(
           'authenticated','public.rental_odometer_corrections','insert'
         ) as client_write`,
    )
    expect(row!.anon_exec).toBe(false)
    expect(row!.anon_read).toBe(false)
    expect(row!.client_write).toBe(false)
  })

  it('keeps the account purge emptying what WP9 added', async () => {
    const [row] = await db.sql<{ listed: boolean }>(
      `select 'rental_odometer_corrections' = any(app.organization_purge_tables()) as listed`,
    )
    expect(row!.listed).toBe(true)
  })
})
