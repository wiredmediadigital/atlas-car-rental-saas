// @vitest-environment node
/**
 * Upgrading a fleet that already has categories typed into it.
 *
 * WHY THIS IS A SEPARATE FILE. `vehicle-categories.test.ts` replays every
 * migration onto an empty database, so the BACKFILL in `20270208100000` runs
 * against no rows and proves nothing. The backfill is the riskiest part of
 * that migration: it is the one step that touches data an agency already has,
 * and `vehicles.category` has been free text since the first fleet migration.
 *
 * So this applies everything up to the migration BEFORE categories, puts a
 * real fleet in — including the messy parts, differing capitals and padding
 * around the same class — and only then applies the rest.
 *
 * WHAT IT HOLDS.
 *
 *   * Every class an agency actually typed becomes exactly one category.
 *   * "SUV", "suv" and " SUV " are ONE class, not three.
 *   * A vehicle with no category stays Uncategorized. Nothing is invented.
 *   * One agency's classes never reach another agency's fleet.
 *   * Not one rate, allowance, deposit or rental moves.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

/** The migration immediately before `20270208100000_vehicle_categories`. */
const BEFORE_CATEGORIES = '20270207100000'

let db: TestDatabase
let organizationId: string
let otherOrganizationId: string
let pricingBefore: Record<string, unknown>[]
let retiredVehicleId: string
let rentedVehicleId: string
let rentalsBefore: Record<string, unknown>[]

beforeAll(async () => {
  db = await TestDatabase.create({ upTo: BEFORE_CATEGORIES })

  const owner = await signUp(db, {
    email: 'owner@upgrade.test',
    fullName: 'Upgrade Owner',
    organizationName: 'Upgrade Agency',
  })
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'owner@otherupgrade.test',
    fullName: 'Other Owner',
    organizationName: 'Other Upgrade Agency',
  })
  otherOrganizationId = other.organizationId!

  /*
   * The fleet as an agency actually leaves it: the same class typed three
   * ways, a class used once, and two cars nobody ever classified.
   */
  const fleet: Array<[string, string | null]> = [
    ['UPG-1', 'SUV'],
    ['UPG-2', 'suv'],
    ['UPG-3', '  SUV  '],
    ['UPG-4', 'Economy'],
    ['UPG-5', null],
    ['UPG-6', '   '],
  ]
  for (const [plate, category] of fleet) {
    await db.sql(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model, distance_rate_minor, included_distance, category)
       values ($1,'Skoda','Octavia',$2,'EUR',0,7500,'daily_included',190,1200,$3)`,
      [organizationId, plate, category],
    )
  }

  /*
   * A RETIRED CAR. Out of the fleet, still on the books, and still classified.
   * Its class has to survive the upgrade: a car that is sold is exactly the
   * car whose history somebody looks up later.
   */
  const [retired] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, distance_rate_minor, included_distance,
       category, archived_at)
     values ($1,'Volvo','S90','UPG-7','EUR',0,9900,'daily_included',250,1500,'Luxury', now())
     returning id`,
    [organizationId],
  )
  retiredVehicleId = retired!.id

  /*
   * A CAR WITH HISTORY. One finished rental and one live one, so the upgrade
   * is asked to classify a vehicle that agreed terms are already hanging off.
   */
  const [rentedVehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, distance_rate_minor, included_distance, category)
     values ($1,'Skoda','Octavia','UPG-8','EUR',0,7500,'daily_included',190,1200,'Commercial')
     returning id`,
    [organizationId],
  )
  rentedVehicleId = rentedVehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Hist','Ory') returning id`,
    [organizationId],
  )
  for (const status of ['completed', 'reserved']) {
    await db.sql(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
         pricing_model, distance_rate_minor, included_distance)
       values ($1,$2,$3, now() - interval '10 days', now() - interval '7 days', 'EUR',
               $4::public.rental_status, 7500, 3, 0, 0, 'daily_included', 190, 1200)`,
      [organizationId, rentedVehicleId, customer!.id, status],
    )
  }

  rentalsBefore = await db.sql<Record<string, unknown>>(
    `select id, status::text, daily_rate_minor, distance_rate_minor, included_distance,
            deposit_minor, total_minor, tax_rate_bps, pricing_model::text
       from public.rentals order by status::text`,
  )

  // The other agency uses the same word for its own class.
  await db.sql(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, category)
     values ($1,'Fiat','Panda','OTH-1','EUR',0,5000,'daily','SUV')`,
    [otherOrganizationId],
  )

  pricingBefore = await db.sql<Record<string, unknown>>(
    `select registration_plate, daily_rate_minor, distance_rate_minor, included_distance,
            base_charge_minor, pricing_model::text
       from public.vehicles order by registration_plate`,
  )

  await db.applyMigrationsAfter(BEFORE_CATEGORIES)
}, 240_000)

afterAll(async () => {
  await db?.close()
})

const categoriesOf = (orgId: string) =>
  db.sql<{ name: string; display_order: number }>(
    `select name, display_order from public.vehicle_categories
      where organization_id = $1 order by display_order, name`,
    [orgId],
  )

const vehicle = async (plate: string) => {
  const [row] = await db.sql<{ category: string | null; category_id: string | null }>(
    `select category, category_id from public.vehicles where registration_plate = $1`,
    [plate],
  )
  return row!
}

describe('the backfill', () => {
  it('makes one category per class the agency actually typed', async () => {
    const names = (await categoriesOf(organizationId)).map((c) => c.name)
    expect(names.map((n) => n.toLowerCase()).sort()).toEqual([
      'commercial',
      'economy',
      'luxury',
      'suv',
    ])
  })

  it('treats SUV, suv and a padded SUV as one class, not three', async () => {
    const first = await vehicle('UPG-1')
    const second = await vehicle('UPG-2')
    const third = await vehicle('UPG-3')

    expect(first.category_id).not.toBeNull()
    expect(second.category_id).toBe(first.category_id)
    expect(third.category_id).toBe(first.category_id)

    // And the mirror is the canonical name, trimmed, on all three.
    expect(first.category).toBe(second.category)
    expect(second.category).toBe(third.category)
    expect(first.category?.trim()).toBe(first.category)
  })

  it('leaves an unclassified vehicle Uncategorized rather than inventing a class', async () => {
    expect(await vehicle('UPG-5')).toEqual({ category: null, category_id: null })
    // A category of nothing but spaces is not a class either.
    expect(await vehicle('UPG-6')).toEqual({ category: null, category_id: null })
  })

  it('keeps one agency classes out of another agency fleet', async () => {
    const ours = await categoriesOf(organizationId)
    const theirs = await categoriesOf(otherOrganizationId)

    expect(theirs.map((c) => c.name)).toEqual(['SUV'])
    // Same word, different record: a category belongs to one agency.
    const theirVehicle = await vehicle('OTH-1')
    expect(ours.some((c) => c.name === 'SUV')).toBe(true)
    expect(theirVehicle.category_id).not.toBeNull()

    const [crossed] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.vehicles v
         join public.vehicle_categories c on c.id = v.category_id
        where c.organization_id <> v.organization_id`,
    )
    expect(crossed!.n).toBe('0')
  })

  it('gives the categories a stable order rather than leaving them at zero', async () => {
    const orders = (await categoriesOf(organizationId)).map((c) => c.display_order)
    expect(new Set(orders).size).toBe(orders.length)
    expect(orders.every((o) => o > 0)).toBe(true)
  })

  it('leaves the text and the assignment agreeing everywhere', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.vehicles v
         left join public.vehicle_categories c on c.id = v.category_id
        where coalesce(v.category,'') is distinct from coalesce(c.name,'')`,
    )
    expect(row!.n).toBe('0')
  })
})

describe('the fleet that is not a tidy list of current cars', () => {
  it('classifies a retired vehicle rather than dropping its class', async () => {
    const [row] = await db.sql<{ category: string | null; category_id: string | null }>(
      `select category, category_id from public.vehicles where id = $1`,
      [retiredVehicleId],
    )
    expect(row!.category).toBe('Luxury')
    expect(row!.category_id).not.toBeNull()
  })

  it('keeps a class that only a retired vehicle carries', async () => {
    const names = (await categoriesOf(organizationId)).map((c) => c.name)
    expect(names).toContain('Luxury')
  })

  it('classifies a vehicle that rentals already hang off', async () => {
    const [row] = await db.sql<{ category: string | null; category_id: string | null }>(
      `select category, category_id from public.vehicles where id = $1`,
      [rentedVehicleId],
    )
    expect(row!.category_id).not.toBeNull()
    // It shares a class with nothing else, so the canonical name is exactly
    // what the agency typed.
    expect(row!.category).toBe('Commercial')
  })

  it('changes nothing on the rentals that vehicle already had', async () => {
    const after = await db.sql<Record<string, unknown>>(
      `select id, status::text, daily_rate_minor, distance_rate_minor, included_distance,
              deposit_minor, total_minor, tax_rate_bps, pricing_model::text
         from public.rentals order by status::text`,
    )
    expect(after).toEqual(rentalsBefore)
    expect(after).toHaveLength(2)
  })
})

describe('what the upgrade must not move', () => {
  it('changes not one rate, allowance or pricing model on any vehicle', async () => {
    const after = await db.sql<Record<string, unknown>>(
      `select registration_plate, daily_rate_minor, distance_rate_minor, included_distance,
              base_charge_minor, pricing_model::text
         from public.vehicles order by registration_plate`,
    )
    expect(after).toEqual(pricingBefore)
  })

  it('gives no rental a category, because category-level booking does not exist', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public'
          and table_name in ('rentals','booking_leads')
          and column_name like '%categor%'`,
    )
    expect(row!.n).toBe('0')
  })

  it('still refuses to delete a category the fleet carries', async () => {
    const [category] = await db.sql<{ id: string }>(
      `select id from public.vehicle_categories where organization_id = $1 limit 1`,
      [organizationId],
    )
    await expect(
      db.sql(`delete from public.vehicle_categories where id = $1`, [category!.id]),
    ).rejects.toThrow(/update or delete on table|violates foreign key|still referenced/i)
  })
})
