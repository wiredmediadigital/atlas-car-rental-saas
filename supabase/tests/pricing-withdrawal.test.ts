// @vitest-environment node
/**
 * Starting-charge pricing is withdrawn, and history is not.
 *
 * The owner withdrew the two pricing models where a hire is priced by a single
 * charge for taking the vehicle rather than by the day. A withdrawal is not a
 * migration: what exists keeps its agreed terms, and only what is NEW is
 * refused.
 *
 * That distinction is the whole substance of `20261205100100`, and it is the
 * one a guard is most likely to get wrong in either direction — refusing an
 * agency the ability to service a contract they already signed, or quietly
 * continuing to accept the architecture the owner decided against. Both
 * failures look identical from the application, which is why they are asserted
 * here against a database with the whole migration history replayed rather
 * than against the screen that is no longer able to produce either shape.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

let db: TestDatabase
let organizationId: string

async function failure(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  throw new Error('That was accepted, and should not have been.')
}

async function addVehicle(
  plate: string,
  pricing: {
    daily_rate_minor: number
    pricing_model: string
    base_charge_minor?: number
    distance_rate_minor?: number
    included_distance?: number
  },
): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor,
        included_distance)
     values ($1,'Mazda','Mazda3',$2,'USD',1000,$3,$4::public.rental_pricing_model,$5,$6,$7)
     returning id`,
    [
      organizationId,
      plate,
      pricing.daily_rate_minor,
      pricing.pricing_model,
      pricing.base_charge_minor ?? 0,
      pricing.distance_rate_minor ?? 0,
      pricing.included_distance ?? 0,
    ],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const [org] = await db.sql<{ id: string }>(
    `insert into public.organizations (name, slug, default_currency)
     values ('Withdrawal Agency','withdrawal-agency','USD') returning id`,
  )
  organizationId = org!.id
})

afterAll(async () => {
  await db?.close()
})

describe('what can no longer be created', () => {
  it('refuses a new vehicle priced by a starting charge', async () => {
    const message = await failure(() =>
      addVehicle('WDL-1', {
        daily_rate_minor: 0,
        pricing_model: 'base_distance',
        base_charge_minor: 12_000,
        distance_rate_minor: 109,
      }),
    )

    // The sentence matters as much as the refusal: `toAppError` matches on it
    // and puts it on the daily rate field, so somebody reaching this through
    // an import or a direct API call is told what to do instead.
    expect(message).toMatch(/Starting-charge pricing has been withdrawn/i)
    expect(message).toMatch(/per day/i)
  })

  it('refuses the second starting-charge model too', async () => {
    const message = await failure(() =>
      addVehicle('WDL-2', {
        daily_rate_minor: 0,
        pricing_model: 'base_included',
        base_charge_minor: 12_000,
        distance_rate_minor: 109,
        included_distance: 500,
      }),
    )
    expect(message).toMatch(/Starting-charge pricing has been withdrawn/i)
  })

  it('refuses moving an existing vehicle onto one', async () => {
    const id = await addVehicle('WDL-3', { daily_rate_minor: 3_000, pricing_model: 'daily' })

    const message = await failure(() =>
      db.sql(
        `update public.vehicles
            set pricing_model = 'base_distance'::public.rental_pricing_model,
                base_charge_minor = 12000, daily_rate_minor = 0, distance_rate_minor = 109
          where id = $1`,
        [id],
      ),
    )
    expect(message).toMatch(/Starting-charge pricing has been withdrawn/i)

    // And the vehicle is exactly as it was.
    const [row] = await db.sql<{ pricing_model: string; daily_rate_minor: number }>(
      `select pricing_model::text as pricing_model, daily_rate_minor::int as daily_rate_minor
         from public.vehicles where id = $1`,
      [id],
    )
    expect(row!.pricing_model).toBe('daily')
    expect(row!.daily_rate_minor).toBe(3000)
  })
})

describe('the three configurations that remain', () => {
  it.each([
    ['unlimited distance', { daily_rate_minor: 3_000, pricing_model: 'daily' }],
    [
      'every unit charged',
      { daily_rate_minor: 3_000, pricing_model: 'daily_distance', distance_rate_minor: 195 },
    ],
    [
      'an allowance each day',
      {
        daily_rate_minor: 3_000,
        pricing_model: 'daily_included',
        distance_rate_minor: 195,
        included_distance: 200,
      },
    ],
  ])('accepts a vehicle on %s', async (name, pricing) => {
    const plate = `KEEP-${name.replace(/\W/g, '').slice(0, 8)}`
    await expect(addVehicle(plate, pricing)).resolves.toEqual(expect.any(String))
  })
})

describe('a contract already signed on the old terms', () => {
  /*
   * Written past the guard, which is the only way such a row could exist: it
   * was stored before the guard did. Everything after this is what an agency
   * would actually do with it.
   */
  let legacyVehicle: string

  beforeAll(async () => {
    await db.sql(`alter table public.vehicles disable trigger vehicles_guard_withdrawn_pricing`)
    legacyVehicle = await addVehicle('LEGACY-1', {
      daily_rate_minor: 0,
      pricing_model: 'base_distance',
      base_charge_minor: 12_000,
      distance_rate_minor: 109,
    })
    await db.sql(`alter table public.vehicles enable trigger vehicles_guard_withdrawn_pricing`)
  })

  it('is left exactly where it was', async () => {
    const [row] = await db.sql<{ pricing_model: string; base_charge_minor: number }>(
      `select pricing_model::text as pricing_model, base_charge_minor::int as base_charge_minor
         from public.vehicles where id = $1`,
      [legacyVehicle],
    )
    // Nothing in this migration rewrote it. What it should say instead is the
    // owner's decision, not a migration's.
    expect(row!.pricing_model).toBe('base_distance')
    expect(row!.base_charge_minor).toBe(12_000)
  })

  it('can still be corrected', async () => {
    await db.sql(`update public.vehicles set base_charge_minor = 13000 where id = $1`, [
      legacyVehicle,
    ])

    const [row] = await db.sql<{ base_charge_minor: number }>(
      `select base_charge_minor::int as base_charge_minor from public.vehicles where id = $1`,
      [legacyVehicle],
    )
    // An agency must be able to service an agreement it signed under an
    // architecture that has since been withdrawn. Freezing it would turn a
    // product decision into a customer's problem.
    expect(row!.base_charge_minor).toBe(13_000)
  })

  it('can be moved onto one of the remaining configurations', async () => {
    await db.sql(
      `update public.vehicles
          set pricing_model = 'daily_distance'::public.rental_pricing_model,
              daily_rate_minor = 3000, base_charge_minor = 0, distance_rate_minor = 109
        where id = $1`,
      [legacyVehicle],
    )

    const [row] = await db.sql<{ pricing_model: string }>(
      `select pricing_model::text as pricing_model from public.vehicles where id = $1`,
      [legacyVehicle],
    )
    expect(row!.pricing_model).toBe('daily_distance')
  })
})

describe('a vehicle on the public booking page needs a price', () => {
  it('refuses to publish one quoted at nothing', async () => {
    const id = await addVehicle('PUB-1', { daily_rate_minor: 0, pricing_model: 'daily' })

    const message = await failure(() =>
      db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [id]),
    )
    // The page quotes `daily_rate_minor * days`. A stranger shown a hire at
    // nothing is worse than a vehicle that is simply not listed.
    expect(message).toMatch(/vehicles_published_needs_a_price/i)
  })

  it('leaves an unpublished vehicle at nought alone', async () => {
    // Not every vehicle is for hire. One being prepared, or kept for the
    // agency's own use, is a real thing to record.
    await expect(
      addVehicle('PUB-2', { daily_rate_minor: 0, pricing_model: 'daily' }),
    ).resolves.toEqual(expect.any(String))
  })

  it('publishes one that is hired by distance', async () => {
    // `vehicles_public_booking_daily_only` was dropped by 20261203100600 once
    // the booking page could quote every arrangement.
    const id = await addVehicle('PUB-3', {
      daily_rate_minor: 3_000,
      pricing_model: 'daily_included',
      distance_rate_minor: 195,
      included_distance: 200,
    })
    await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [id])

    const [row] = await db.sql<{ published: boolean }>(
      `select public_booking_enabled as published from public.vehicles where id = $1`,
      [id],
    )
    expect(row!.published).toBe(true)
  })
})

describe('rentals: a hire is not a new configuration', () => {
  it('lets a vehicle that still has these terms be hired out', async () => {
    // A vehicle on a withdrawn arrangement may still be published, is still
    // quoted by the public booking page, and may still be hired at the
    // counter. Refusing the contract would leave an agency with a vehicle
    // strangers can request and nobody can convert.
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1,'Historic','Hirer') returning id`,
      [organizationId],
    )

    await db.sql(`alter table public.vehicles disable trigger vehicles_guard_withdrawn_pricing`)
    const vehicle = await addVehicle('HIRE-OLD', {
      daily_rate_minor: 0,
      pricing_model: 'base_distance',
      base_charge_minor: 12_000,
      distance_rate_minor: 109,
    })
    await db.sql(`alter table public.vehicles enable trigger vehicles_guard_withdrawn_pricing`)

    await expect(
      db.sql(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, status,
            daily_rate_minor, currency, pricing_model, base_charge_minor, distance_rate_minor)
         values ($1,$2,$3,'2026-12-20T09:00:00Z','2026-12-23T09:00:00Z','draft',
                 0,'USD','base_distance'::public.rental_pricing_model,12000,109)`,
        [organizationId, vehicle, customer!.id],
      ),
    ).resolves.toBeDefined()
  })

  it('refuses a new booking on a starting charge', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1,'Withdrawal','Customer') returning id`,
      [organizationId],
    )
    const vehicle = await addVehicle('RENT-1', {
      daily_rate_minor: 3_000,
      pricing_model: 'daily',
    })

    // The vehicle is hired by the day, so this booking is inventing a
    // starting charge rather than inheriting one.
    const message = await failure(() =>
      db.sql(
        `insert into public.rentals
           (organization_id, vehicle_id, customer_id, starts_at, ends_at, status,
            daily_rate_minor, currency, pricing_model, base_charge_minor, distance_rate_minor)
         values ($1,$2,$3,'2026-12-10T09:00:00Z','2026-12-13T09:00:00Z','draft',
                 0,'USD','base_distance'::public.rental_pricing_model,12000,109)`,
        [organizationId, vehicle, customer!.id],
      ),
    )
    expect(message).toMatch(/Starting-charge pricing has been withdrawn/i)
  })
})
