// @vitest-environment node
/**
 * WP5A — the public booking page, for all five pricing models
 * (20261203100500).
 *
 * `vehicles_public_booking_daily_only` kept every usage-priced vehicle off the
 * public page because the page could only quote a day rate and a total, which
 * is a false statement about a van hired on a starting charge. Removing the
 * containment is the easy half. These are the three things that had to be true
 * first, and each was wrong:
 *
 *   * the quote was `daily_rate_minor * days` for every vehicle, which is
 *     ZERO for a vehicle whose day rate is zero because it is hired on a
 *     starting charge — a free hire, published;
 *
 *   * the conversion built the rental the same way AND never set
 *     `pricing_model`, so a distance-priced request became a daily contract
 *     with no distance rate and the agency's usage revenue disappeared;
 *
 *   * a daily-rate-plus-distance hire now bills an estimate with the
 *     contract, and a lead carried none, so the conversion could not be
 *     confirmed and there was nothing on the lead to supply.
 *
 * THE VISITOR STATES NO PRICE, and that is asserted here rather than assumed:
 * the function takes no amount of any kind, and the one figure a stranger
 * supplies is a bounded distance.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'
import path from 'node:path'

import {
  MIGRATIONS_DIR,
  TestDatabase,
  isWithdrawnPricingModel,
  signUp,
  withHistoricalPricing,
} from './support/harness'

import type { RentalPricingModel } from '../../src/types/database'

let db: TestDatabase
let organizationId: string
let ownerId: string
let seq = 0
let contactSeq = 0
const leadContacts = new Map<string, { email: string; phoneE164: string }>()

interface Terms {
  model: RentalPricingModel
  dailyRateMinor?: number
  baseChargeMinor?: number
  distanceRateMinor?: number
  includedDistance?: number
}

async function subscribe(): Promise<void> {
  const tag = organizationId.slice(0, 8)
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
    organizationId,
    `cus_test_${tag}`,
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
    [`sub_test_${tag}`, `cus_test_${tag}`, `evt_${tag}`],
  )
}

/**
 * A published vehicle, including on an arrangement that has been withdrawn.
 *
 * The booking page can quote a starting-charge hire and may still publish one
 * that exists (`vehicles_published_needs_a_price` asks for a price in the
 * field the page quotes from, not for a daily rate). What it cannot do is
 * create a new one, so those are seeded past the withdrawal guard.
 */
async function publishedVehicle(t: Terms): Promise<string> {
  seq += 1
  const insert = async () => {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor,
        included_distance, public_booking_enabled)
     values ($1,'Ford','Transit',$2,'USD',10000,$3,$4::public.rental_pricing_model,$5,$6,$7,true)
     returning id`,
      [
        organizationId,
        `PUB-${String(seq).padStart(4, '0')}`,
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

interface Lead {
  lead_id: string
  reference: string
  /** False when this call was answered with an earlier, identical request. */
  created: boolean
}

async function request(
  vehicleId: string,
  options: { days?: number; estimate?: number | null } = {},
): Promise<Lead> {
  const days = options.days ?? 2
  const from = new Date(Date.UTC(2044, 0, 10, 9, 0, 0))
  const to = new Date(from.getTime() + days * 24 * 60 * 60 * 1000)
  let contact = leadContacts.get(vehicleId)
  if (!contact) {
    contactSeq += 1
    const suffix = String(contactSeq).padStart(4, '0')
    contact = { email: `mark-${suffix}@example.test`, phoneE164: `+1202555${suffix}` }
    leadContacts.set(vehicleId, contact)
  }
  const [row] = await db.sql<Lead>(
    `select * from app.public_booking_create_lead(
       $1, $2, $3::timestamptz, $4::timestamptz, 'Mark John', $5,
       '2025550100', null, $6, 'US', $7)`,
    [
      organizationId,
      vehicleId,
      from.toISOString(),
      to.toISOString(),
      contact.email,
      options.estimate === undefined ? null : options.estimate,
      contact.phoneE164,
    ],
  )
  return row!
}

async function leadRow(leadId: string) {
  const [row] = await db.sql<{
    quoted_total_minor: string
    pricing_model: string
    daily_rate_minor: string
    base_charge_minor: string
    distance_rate_minor: string
    included_distance: number
    estimated_distance: number | null
    billable_days: number
  }>(
    `select quoted_total_minor, pricing_model, daily_rate_minor, base_charge_minor,
            distance_rate_minor, included_distance, estimated_distance, billable_days
       from public.booking_leads where id = $1`,
    [leadId],
  )
  return row!
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'booking-owner@agency.test',
    fullName: 'Booking Owner',
    organizationName: 'Booking Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  await subscribe()
  await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
    organizationId,
  ])
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('the containment', () => {
  /*
   * THE DEPLOY ORDER IS IN THE MIGRATIONS, not in a runbook somebody has to
   * follow. The schema that teaches the database the other four models and the
   * drop that lets one of them onto a public page are deliberately two
   * migrations, so that a usage-priced vehicle cannot become publishable in
   * the window between the schema landing and the Edge Function being
   * deployed. A deploy order that depends on nobody touching a switch for ten
   * minutes is not an order, and this is what stops the two being merged back
   * together by somebody tidying up.
   */
  it('is lifted by its own migration, not by the one that prepares the schema', () => {
    const read = (file: string) => readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')

    const prepare = read('20261203100500_public_booking_all_models.sql')
    const lift = read('20261203100600_public_booking_containment_lifted.sql')

    expect(prepare).not.toMatch(/drop constraint if exists vehicles_public_booking_daily_only/)
    expect(lift).toMatch(/drop constraint if exists vehicles_public_booking_daily_only/)

    // And the preparation migration refuses to run if somebody puts the drop
    // back into it, so this is not the only thing holding the order.
    expect(prepare).toMatch(/the containment was lifted by the preparation migration/)
  })

  it('is gone once both have run: a usage-priced vehicle may be published', async () => {
    const id = await publishedVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    const [row] = await db.sql<{ public_booking_enabled: boolean }>(
      `select public_booking_enabled from public.vehicles where id = $1`,
      [id],
    )
    expect(row!.public_booking_enabled).toBe(true)
  })
})

describe('what a request is quoted', () => {
  it('Model A — two days at $75 is $150', async () => {
    const id = await publishedVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    const lead = await leadRow((await request(id, { days: 2 })).lead_id)
    expect(Number(lead.quoted_total_minor)).toBe(15_000)
  })

  it('Model B — the starting charge, not nothing', async () => {
    const id = await publishedVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    const lead = await leadRow((await request(id, { days: 2 })).lead_id)
    // The old arithmetic was daily_rate_minor * days, and this vehicle's day
    // rate is zero because the shape constraint requires it. It quoted a free
    // hire, on a public page.
    expect(Number(lead.quoted_total_minor)).toBe(2_500)
  })

  it('Model B — and not a second starting charge for a longer hire', async () => {
    const id = await publishedVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    const short = await leadRow((await request(id, { days: 1 })).lead_id)
    const long = await leadRow((await request(id, { days: 9 })).lead_id)
    expect(Number(long.quoted_total_minor)).toBe(Number(short.quoted_total_minor))
  })

  it('Model C — the hire and the estimate together', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const lead = await leadRow((await request(id, { days: 3, estimate: 40 })).lead_id)
    // 3 × $24 plus 40 × $1.95. Before tax, as every quote on this page is.
    expect(Number(lead.quoted_total_minor)).toBe(15_000)
    expect(lead.estimated_distance).toBe(40)
  })

  it('Model D — the hire; the excess cannot be known yet', async () => {
    const id = await publishedVehicle({
      model: 'daily_included',
      dailyRateMinor: 7_500,
      distanceRateMinor: 35,
      includedDistance: 200,
    })
    const lead = await leadRow((await request(id, { days: 2 })).lead_id)
    expect(Number(lead.quoted_total_minor)).toBe(15_000)
    expect(lead.included_distance).toBe(200)
  })

  it('Model E — the starting charge; the excess cannot be known yet', async () => {
    const id = await publishedVehicle({
      model: 'base_included',
      baseChargeMinor: 5_000,
      distanceRateMinor: 75,
      includedDistance: 100,
    })
    const lead = await leadRow((await request(id, { days: 4 })).lead_id)
    expect(Number(lead.quoted_total_minor)).toBe(5_000)
  })

  it('snapshots the whole price list, not one figure of it', async () => {
    const id = await publishedVehicle({
      model: 'base_included',
      baseChargeMinor: 5_000,
      distanceRateMinor: 75,
      includedDistance: 100,
    })
    const lead = await leadRow((await request(id)).lead_id)
    expect(lead.pricing_model).toBe('base_included')
    expect(Number(lead.base_charge_minor)).toBe(5_000)
    expect(Number(lead.distance_rate_minor)).toBe(75)
    expect(lead.included_distance).toBe(100)
  })
})

describe('the one figure a stranger supplies', () => {
  it('is required where the hire bills it', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const message = await db.expectRejection(() => request(id, { estimate: null }))
    expect(message).toMatch(/needs an estimated distance/i)
  })

  it('accepts a deliberate zero', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const lead = await leadRow((await request(id, { days: 2, estimate: 0 })).lead_id)
    expect(lead.estimated_distance).toBe(0)
    expect(Number(lead.quoted_total_minor)).toBe(4_800)
  })

  it('refuses a distance nobody drives', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const message = await db.expectRejection(() => request(id, { estimate: 5_000_000 }))
    expect(message).toMatch(/not a distance anybody drives/i)
  })

  it('is ignored where it would mean nothing', async () => {
    const id = await publishedVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    const lead = await leadRow((await request(id, { estimate: 500 })).lead_id)
    // The hire charges distance from the odometer. An estimate recorded here
    // would read on the contract as something the customer committed to.
    expect(lead.estimated_distance).toBeNull()
  })

  it('is a distance, and there is still no price parameter anywhere', async () => {
    const [row] = await db.sql<{ args: string }>(
      `select pg_get_function_arguments(p.oid) as args
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'public_booking_create_lead'`,
    )
    expect(row!.args).not.toMatch(/minor|price|total|rate|amount/i)
    expect(row!.args).toMatch(/p_estimated_distance integer/)
  })

  it('cannot be executed by a stranger, or by a signed-in member', async () => {
    for (const role of ['anon', 'authenticated']) {
      const [row] = await db.sql<{ allowed: boolean }>(
        `select has_function_privilege($1, p.oid, 'EXECUTE') as allowed
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app' and p.proname = 'public_booking_create_lead'`,
        [role],
      )
      expect(row!.allowed, role).toBe(false)
    }
  })
})

describe('converting a request into a contract', () => {
  async function convert(leadId: string): Promise<string> {
    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{ rental_id: string }>(
        `select rental_id from public.convert_booking_lead($1, '{}'::jsonb)`,
        [leadId],
      ),
    )
    return row!.rental_id
  }

  async function rental(rentalId: string) {
    const [row] = await db.sql<{
      pricing_model: string
      daily_rate_minor: string
      base_charge_minor: string
      distance_rate_minor: string
      included_distance: number
      estimated_distance: number | null
      distance_billing: string
      total_minor: string
    }>(
      `select pricing_model, daily_rate_minor, base_charge_minor, distance_rate_minor,
              included_distance, estimated_distance, distance_billing, total_minor
         from public.rentals where id = $1`,
      [rentalId],
    )
    return row!
  }

  it('Model B — a starting charge, charged once', async () => {
    const id = await publishedVehicle({
      model: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    const r = await rental(await convert((await request(id, { days: 4 })).lead_id))

    expect(r.pricing_model).toBe('base_distance')
    expect(Number(r.base_charge_minor)).toBe(2_500)
    expect(Number(r.distance_rate_minor)).toBe(109)
    expect(Number(r.daily_rate_minor)).toBe(0)
    // Not four days of nothing: the old conversion wrote `0 × 4` and called it
    // a four day hire.
    expect(Number(r.total_minor)).toBe(2_500)
  })

  it('Model C — the estimate travels, and is billed', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const r = await rental(await convert((await request(id, { days: 3, estimate: 40 })).lead_id))

    expect(r.pricing_model).toBe('daily_distance')
    expect(r.estimated_distance).toBe(40)
    expect(r.distance_billing).toBe('upfront_estimate')
    // $72 of hire and $78 of estimated distance. The agency's tax is zero in
    // this fixture, so the total is the subtotal.
    expect(Number(r.total_minor)).toBe(15_000)
  })

  it('Model C — the estimate is posted as its own line', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const rentalId = await convert((await request(id, { days: 3, estimate: 40 })).lead_id)
    const rows = await db.sql<{ distance_role: string; amount_minor: string }>(
      `select distance_role, amount_minor from public.rental_line_items
        where rental_id = $1 and kind = 'distance'`,
      [rentalId],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]!.distance_role).toBe('estimate')
    expect(Number(rows[0]!.amount_minor)).toBe(7_800)
  })

  it('Model D — the allowance travels', async () => {
    const id = await publishedVehicle({
      model: 'daily_included',
      dailyRateMinor: 7_500,
      distanceRateMinor: 35,
      includedDistance: 200,
    })
    const r = await rental(await convert((await request(id, { days: 2 })).lead_id))

    expect(r.pricing_model).toBe('daily_included')
    expect(r.included_distance).toBe(200)
    expect(Number(r.distance_rate_minor)).toBe(35)
    expect(r.distance_billing).toBe('on_return')
    expect(Number(r.total_minor)).toBe(15_000)
  })

  it('Model A — unchanged, which is the point', async () => {
    const id = await publishedVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    const r = await rental(await convert((await request(id, { days: 2 })).lead_id))

    expect(r.pricing_model).toBe('daily')
    expect(Number(r.daily_rate_minor)).toBe(7_500)
    expect(Number(r.distance_rate_minor)).toBe(0)
    expect(Number(r.total_minor)).toBe(15_000)
  })
})

describe('a request sent twice', () => {
  /*
   * 20261113100800 answers an identical repeat with the first request's
   * reference rather than refusing it, and reports `created: false` so the
   * renter is not emailed twice. That behaviour lives in a REDEFINITION of
   * this function, not in the migration that first created it — rebuilding
   * from the original file would have silently dropped it, and every double
   * click would have produced a second lead, a second acknowledgement and a
   * second notification. These are here because that nearly happened.
   */
  it('is answered with the first one, and reports that it created nothing', async () => {
    const id = await publishedVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    const first = await request(id, { days: 2 })
    const again = await request(id, { days: 2 })

    expect(first.created).toBe(true)
    expect(again.created).toBe(false)
    expect(again.lead_id).toBe(first.lead_id)
    expect(again.reference).toBe(first.reference)
  })

  it('still takes the lock that makes a double click take turns', async () => {
    const [row] = await db.sql<{ src: string }>(
      `select pg_get_functiondef(p.oid) as src from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'public_booking_create_lead'`,
    )
    expect(row!.src).toMatch(/pg_advisory_xact_lock/)
    expect(row!.src).toMatch(/booking_lead_duplicate/)
  })

  it('is a new request when the estimated distance changed', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const first = await request(id, { days: 2, estimate: 40 })
    const corrected = await request(id, { days: 2, estimate: 400 })

    // Somebody who sends the form again with a corrected distance is saying
    // something new. Answering them with the old reference would keep the old
    // figure on a quote they had just corrected.
    expect(corrected.created).toBe(true)
    expect(corrected.lead_id).not.toBe(first.lead_id)

    const quoted = await leadRow(corrected.lead_id)
    expect(Number(quoted.quoted_total_minor)).toBe(4_800 + 400 * 195)
  })

  it('is still the same request when the estimate did not change', async () => {
    const id = await publishedVehicle({
      model: 'daily_distance',
      dailyRateMinor: 2_400,
      distanceRateMinor: 195,
    })
    const first = await request(id, { days: 2, estimate: 40 })
    const again = await request(id, { days: 2, estimate: 40 })
    expect(again.created).toBe(false)
    expect(again.lead_id).toBe(first.lead_id)
  })
})

describe('tenant isolation', () => {
  it('refuses a vehicle belonging to another agency', async () => {
    const stranger = await signUp(db, {
      email: 'other-agency@elsewhere.test',
      fullName: 'Other Owner',
      organizationName: 'Elsewhere Rentals',
      currency: 'USD',
    })
    const [theirs] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, odometer,
          daily_rate_minor, pricing_model, public_booking_enabled)
       values ($1,'Ford','Transit','OTHER-1','USD',10000,7500,'daily',true)
       returning id`,
      [stranger.organizationId!],
    )

    // Asked for against THIS agency's page. One lookup answers all of "is it
    // theirs, is it opted in, is it archived, does it exist", and the single
    // message covers them so a refusal cannot be used to probe which.
    const message = await db.expectRejection(() => request(theirs!.id))
    expect(message).toMatch(/no longer available to request/i)
  })

  it('refuses a request against an agency that is not publishing', async () => {
    const id = await publishedVehicle({ model: 'daily', dailyRateMinor: 7_500 })
    await db.sql(`update public.organizations set public_booking_enabled = false where id = $1`, [
      organizationId,
    ])
    const message = await db.expectRejection(() => request(id))
    expect(message).toMatch(/not accepting booking requests/i)
    await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
      organizationId,
    ])
  })
})

describe('requests recorded before the page knew the other four models', () => {
  it('read as a daily hire with no estimate, and still convert', async () => {
    const id = await publishedVehicle({ model: 'daily', dailyRateMinor: 7_500 })

    // Written as the old function wrote one: the four new columns absent, so
    // their defaults apply. This is what every row already in the table looks
    // like.
    const [lead] = await db.sql<{ id: string }>(
      `insert into public.booking_leads
         (organization_id, vehicle_id, starts_at, ends_at, full_name, email,
          currency, daily_rate_minor, billable_days, quoted_total_minor)
       values ($1,$2,'2044-02-01T09:00:00Z'::timestamptz,'2044-02-03T09:00:00Z'::timestamptz,
               'Old Request','old@example.test','USD',7500,2,15000)
       returning id`,
      [organizationId, id],
    )

    const row = await leadRow(lead!.id)
    expect(row.pricing_model).toBe('daily')
    expect(row.estimated_distance).toBeNull()
    expect(Number(row.base_charge_minor)).toBe(0)

    // Historical requests without a validated telephone remain convertible
    // when staff explicitly reuses an existing agency customer. They cannot
    // create a new customer from an unvalidated legacy phone value.
    // A customer the agency already had before the phone identity rule, seeded
    // the way history left one rather than created through a current path.
    const [existingCustomer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name, email)
       values ($1, 'Old', 'Request', 'old@example.test') returning id`,
      [organizationId],
    )
    const [converted] = await db.asUser(ownerId, (session) =>
      session.sql<{ rental_id: string }>(
        `select rental_id from public.convert_booking_lead($1, '{}'::jsonb, null::uuid[], $2::uuid, null::text)`,
        [lead!.id, existingCustomer!.id],
      ),
    )
    const [rental] = await db.sql<{ pricing_model: string; total_minor: string }>(
      `select pricing_model, total_minor from public.rentals where id = $1`,
      [converted!.rental_id],
    )
    expect(rental!.pricing_model).toBe('daily')
    expect(Number(rental!.total_minor)).toBe(15_000)
  })
})
