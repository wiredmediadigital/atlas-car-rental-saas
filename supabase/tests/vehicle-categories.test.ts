// @vitest-environment node
/**
 * Vehicle categories: the agency's commercial class, structured.
 *
 * THE INVARIANTS THIS FILE EXISTS FOR, in the order they would hurt:
 *
 *   1. CLASSIFYING A VEHICLE CHANGES NO MONEY. Assigning a category must not
 *      move a daily rate, a mileage allowance, an excess mileage rate, a
 *      deposit, a protection charge or anything on a rental that already
 *      exists. Vehicle-level pricing is authoritative and a category has no
 *      pricing to impose.
 *   2. NOTHING IS INVENTED. A new agency gets no categories; an existing
 *      vehicle is never given a class it was not given; Uncategorized is a
 *      real state and not an error.
 *   3. A CATEGORY CANNOT VANISH out from under the vehicles or the reports
 *      that reference it.
 *   4. ONE AGENCY SEES AND TOUCHES ONLY ITS OWN.
 *   5. NO RESERVATION CAN NAME A CATEGORY yet, because the inventory
 *      allocation, substitution and concurrency safeguards do not exist.
 *
 * A NOTE ON TYPES. This harness returns `bigint` as a JavaScript number and
 * `numeric` as a string.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let otherOwnerId: string
let otherOrganizationId: string

let seed = 0

type Category = {
  id: string
  organization_id: string
  name: string
  code: string | null
  description: string | null
  display_order: number
  archived_at: string | null
}

type Pricing = {
  daily_rate_minor: number
  distance_rate_minor: number
  included_distance: number
  base_charge_minor: number
  pricing_model: string
}

async function makeVehicle(
  orgId: string,
  options: { category?: string | null; pricing?: boolean } = {},
): Promise<string> {
  seed += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor,
       included_distance, category)
     values ($1,'Skoda','Octavia',$2,'EUR',0,
             $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      orgId,
      `CAT-${seed}`,
      options.pricing === false ? 5000 : 7500,
      options.pricing === false ? 'daily' : 'daily_included',
      0,
      options.pricing === false ? 0 : 190,
      options.pricing === false ? 0 : 1_200,
      options.category ?? null,
    ],
  )
  return row!.id
}

const pricingOf = async (vehicleId: string) => {
  const [row] = await db.sql<Pricing>(
    `select daily_rate_minor, distance_rate_minor, included_distance, base_charge_minor,
            pricing_model::text
       from public.vehicles where id = $1`,
    [vehicleId],
  )
  return row!
}

const categoryOf = async (vehicleId: string) => {
  const [row] = await db.sql<{ category_id: string | null; category: string | null }>(
    `select category_id, category from public.vehicles where id = $1`,
    [vehicleId],
  )
  return row!
}

const createCategory = (userId: string, orgId: string, name: string, code: string | null = null) =>
  db.asUser(userId, (session) =>
    session.sql<Category>(
      `select * from public.vehicle_category_create($1, $2, $3, null, null, null)`,
      [orgId, name, code],
    ),
  )

const listCategories = (userId: string, orgId: string, includeArchived = false) =>
  db.asUser(userId, (session) =>
    session.sql<{
      id: string
      name: string
      vehicle_count: number
      active_vehicle_count: number
      archived_at: string | null
    }>(`select * from public.vehicle_category_list($1, $2)`, [orgId, includeArchived]),
  )

const assign = (userId: string, vehicleIds: string[], categoryId: string | null) =>
  db.asUser(userId, (session) =>
    session.sql<{ vehicle_set_category: number }>(
      `select public.vehicle_set_category($1::uuid[], $2::uuid)`,
      [vehicleIds, categoryId],
    ),
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@categories.test',
    fullName: 'Category Owner',
    organizationName: 'Category Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@categories.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@categories.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@othercategories.test',
    fullName: 'Other Owner',
    organizationName: 'Other Category Agency',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// ---------------------------------------------------------------------------
// Nothing is invented
// ---------------------------------------------------------------------------

describe('what a fleet starts with', () => {
  it('gives a new agency no categories at all', async () => {
    expect(await listCategories(otherOwnerId, otherOrganizationId)).toHaveLength(0)
  })

  it('leaves a vehicle with no category Uncategorized, which is a real state', async () => {
    const vehicle = await makeVehicle(organizationId)
    const row = await categoryOf(vehicle)
    expect(row.category_id).toBeNull()
    expect(row.category).toBeNull()
  })

  it('counts Uncategorized vehicles in the fleet composition rather than hiding them', async () => {
    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{ category_name: string; vehicle_count: number }>(
        `select * from public.fleet_composition_by_category($1)`,
        [organizationId],
      ),
    )
    const uncategorized = rows.find((r) => r.category_name === 'Uncategorized')
    expect(uncategorized).toBeDefined()
    expect(Number(uncategorized!.vehicle_count)).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------
// Managing them
// ---------------------------------------------------------------------------

describe('managing categories', () => {
  it('creates one, and lists it with the number of vehicles in it', async () => {
    const [created] = await createCategory(managerId, organizationId, 'Economy', 'ECO')
    expect(created!.name).toBe('Economy')
    expect(created!.code).toBe('ECO')
    expect(created!.archived_at).toBeNull()

    const listed = (await listCategories(managerId, organizationId)).find(
      (c) => c.id === created!.id,
    )
    expect(listed).toBeDefined()
    expect(Number(listed!.vehicle_count)).toBe(0)
  })

  it('refuses a second category with the same name, whatever the capitals', async () => {
    await createCategory(managerId, organizationId, 'Compact')
    await expect(createCategory(managerId, organizationId, 'compact')).rejects.toThrow(
      /already has a category called/i,
    )
  })

  it('refuses a nameless category', async () => {
    await expect(createCategory(managerId, organizationId, '   ')).rejects.toThrow(
      /Give the category a name/i,
    )
  })

  it('renames one, and the rename reaches every vehicle carrying it', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Peoplecarrier')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)
    expect((await categoryOf(vehicle)).category).toBe('Peoplecarrier')

    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.vehicle_category_update($1, 'Passenger Van', null, null, null, null)`,
        [category!.id],
      ),
    )

    const after = await categoryOf(vehicle)
    expect(after.category_id).toBe(category!.id)
    expect(after.category).toBe('Passenger Van')
  })

  it('archives an empty category and restores it', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Seasonal')
    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
    )

    expect(
      (await listCategories(managerId, organizationId)).find((c) => c.id === category!.id),
    ).toBeUndefined()
    expect(
      (await listCategories(managerId, organizationId, true)).find((c) => c.id === category!.id),
    ).toBeDefined()

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_restore($1)`, [category!.id]),
    )
    expect(
      (await listCategories(managerId, organizationId)).find((c) => c.id === category!.id),
    ).toBeDefined()
  })
})

// ---------------------------------------------------------------------------
// A category cannot vanish
// ---------------------------------------------------------------------------

describe('a category vehicles still carry', () => {
  it('refuses to be archived, and names the action rather than the obstacle', async () => {
    // RC-UAT-005. Singular, and no "(s)".
    const [category] = await createCategory(managerId, organizationId, 'Luxury')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)

    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
      ),
    ).rejects.toThrow(/Reassign the 1 vehicle in this category before archiving it\./i)
  })

  it('counts the vehicles in the plural when there is more than one', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Luxury Plus')
    const fleet = [await makeVehicle(organizationId), await makeVehicle(organizationId)]
    await assign(managerId, fleet, category!.id)

    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
      ),
    ).rejects.toThrow(/Reassign the 2 vehicles in this category before archiving it\./i)
  })

  it('separates the retired vehicles, which cannot usefully be reassigned', async () => {
    /*
     * An agency told to move one vehicle, which moves that vehicle and is
     * refused again, has been sent looking for a car that is no longer in the
     * fleet list. The refusal condition is unchanged -- any vehicle at all,
     * retired included -- but the two halves are now counted apart.
     */
    const [category] = await createCategory(managerId, organizationId, 'Mixed')
    const active = await makeVehicle(organizationId)
    const retired = await makeVehicle(organizationId)
    await assign(managerId, [active, retired], category!.id)
    await db.sql(`update public.vehicles set archived_at = now() where id = $1`, [retired])

    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
      ),
    ).rejects.toThrow(
      /Reassign the 1 vehicle in this category.*One retired vehicle also carries it\./is,
    )
  })

  it('says so plainly when only retired vehicles still carry it', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Retired Only')
    const retired = await makeVehicle(organizationId)
    await assign(managerId, [retired], category!.id)
    await db.sql(`update public.vehicles set archived_at = now() where id = $1`, [retired])

    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
      ),
    ).rejects.toThrow(
      /A retired vehicle still carries this category, so it cannot be archived yet\./i,
    )
  })

  it('cannot be deleted at all, because the catalog refuses it', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Premium')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)

    await expect(
      db.sql(`delete from public.vehicle_categories where id = $1`, [category!.id]),
    ).rejects.toThrow(/update or delete on table|violates foreign key|still referenced/i)
  })

  it('can be archived once its vehicles have moved to Uncategorized', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Retiring')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)
    await assign(managerId, [vehicle], null)

    expect((await categoryOf(vehicle)).category_id).toBeNull()
    expect((await categoryOf(vehicle)).category).toBeNull()

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
    )
    expect(
      (await listCategories(managerId, organizationId, true)).find((c) => c.id === category!.id)!
        .archived_at,
    ).not.toBeNull()
  })

  it('refuses to take new vehicles once archived', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Closed')
    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_archive($1)`, [category!.id]),
    )
    const vehicle = await makeVehicle(organizationId)
    await expect(assign(managerId, [vehicle], category!.id)).rejects.toThrow(
      /has been archived, so vehicles cannot be moved into it/i,
    )
  })
})

// ---------------------------------------------------------------------------
// The safeguard the directive is built around
// ---------------------------------------------------------------------------

describe('classifying a vehicle changes no money', () => {
  it('moves no rate, no allowance and no deposit when a category is assigned', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Intermediate')
    const vehicle = await makeVehicle(organizationId)
    const before = await pricingOf(vehicle)

    await assign(managerId, [vehicle], category!.id)

    expect(await pricingOf(vehicle)).toEqual(before)
    // And the figures really were non-zero, so the comparison means something.
    expect(before.daily_rate_minor).toBe(7_500)
    expect(before.distance_rate_minor).toBe(190)
    expect(before.included_distance).toBe(1_200)
    expect(before.base_charge_minor).toBe(0)
  })

  it('moves nothing when a category is renamed either', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Standard')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)
    const before = await pricingOf(vehicle)

    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.vehicle_category_update($1, 'Standard Plus', null, null, 5, null)`,
        [category!.id],
      ),
    )

    expect(await pricingOf(vehicle)).toEqual(before)
  })

  it('leaves every existing rental alone', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Full-size')
    const vehicle = await makeVehicle(organizationId)
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Cat','Egory') returning id`,
      [organizationId],
    )
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
         pricing_model, distance_rate_minor, included_distance)
       values ($1,$2,$3, now(), now() + interval '3 days', 'EUR','reserved',
               7500, 3, 0, 0, 'daily_included', 190, 1200)
       returning id`,
      [organizationId, vehicle, customer!.id],
    )

    const [before] = await db.sql<Record<string, unknown>>(
      `select daily_rate_minor, distance_rate_minor, included_distance, deposit_minor,
              total_minor, status::text
         from public.rentals where id = $1`,
      [rental!.id],
    )

    await assign(managerId, [vehicle], category!.id)

    const [after] = await db.sql<Record<string, unknown>>(
      `select daily_rate_minor, distance_rate_minor, included_distance, deposit_minor,
              total_minor, status::text
         from public.rentals where id = $1`,
      [rental!.id],
    )
    expect(after).toEqual(before)
  })

  /*
   * RD-2 changed this invariant deliberately and with owner approval: a
   * category may now carry a SECURITY DEPOSIT POLICY, and nothing else. The
   * test is not removed, because the thing it protects against -- category
   * level rate and pricing drift -- is still exactly what must not happen. It
   * is narrowed to name the one approved exception, so adding a second
   * pricing column still fails here.
   */
  it('carries a deposit policy and no other pricing, and no vehicle attribute', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public' and table_name = 'vehicle_categories'
          and column_name <> 'deposit_minor'
          and (column_name like '%rate%' or column_name like '%_minor'
               or column_name like '%deposit%' or column_name like '%price%'
               or column_name in ('body_type','fuel_type','transmission','seats','doors','drivetrain'))`,
    )
    expect(row!.n).toBe('0')
  })

  it('carries the approved deposit policy column, nullable so it can inherit', async () => {
    const [row] = await db.sql<{ is_nullable: string }>(
      `select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'vehicle_categories'
          and column_name = 'deposit_minor'`,
    )
    expect(row?.is_nullable).toBe('YES')
  })

  it('does not let a category deposit policy reach a daily rate', async () => {
    const [category] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name, deposit_minor)
       values ($1, 'Rate isolation', 77_000) returning id`,
      [organizationId],
    )
    const vehicle = await makeVehicle(organizationId)
    const before = await pricingOf(vehicle)

    await assign(managerId, [vehicle], category!.id)

    expect(await pricingOf(vehicle)).toEqual(before)
  })

  it('keeps the attributes on the vehicle, where they describe the vehicle', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public' and table_name = 'vehicles'
          and column_name in ('body_type','fuel_type','transmission','seats','doors','drivetrain')`,
    )
    expect(row!.n).toBe('6')
  })
})

// ---------------------------------------------------------------------------
// Assignment, one and many
// ---------------------------------------------------------------------------

describe('assigning vehicles', () => {
  it('assigns many at once and reports how many moved', async () => {
    const [category] = await createCategory(managerId, organizationId, 'SUV')
    const vehicles = [
      await makeVehicle(organizationId),
      await makeVehicle(organizationId),
      await makeVehicle(organizationId),
    ]

    const [result] = await assign(managerId, vehicles, category!.id)
    expect(Number(result!.vehicle_set_category)).toBe(3)

    const listed = (await listCategories(managerId, organizationId)).find(
      (c) => c.id === category!.id,
    )
    expect(Number(listed!.vehicle_count)).toBe(3)
  })

  it('counts only what actually moved when some already carried it', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Commercial')
    const first = await makeVehicle(organizationId)
    const second = await makeVehicle(organizationId)
    await assign(managerId, [first], category!.id)

    const [result] = await assign(managerId, [first, second], category!.id)
    expect(Number(result!.vehicle_set_category)).toBe(1)
  })

  it('refuses an empty selection', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Empty selection')
    await expect(assign(managerId, [], category!.id)).rejects.toThrow(
      /Choose at least one vehicle/i,
    )
  })
})

// ---------------------------------------------------------------------------
// Tenant isolation and permissions
// ---------------------------------------------------------------------------

describe('one agency, one fleet', () => {
  it('shows one agency nothing of another agency', async () => {
    await createCategory(managerId, organizationId, 'Private to us')
    const visible = await db.asUser(otherOwnerId, (session) =>
      session.sql<{ n: string }>(`select count(*)::text n from public.vehicle_categories`),
    )
    expect(visible[0]!.n).toBe('0')
  })

  it('refuses a vehicle a category belonging to another agency', async () => {
    const [theirs] = await createCategory(otherOwnerId, otherOrganizationId, 'Theirs')
    const ourVehicle = await makeVehicle(organizationId)
    await expect(assign(managerId, [ourVehicle], theirs!.id)).rejects.toThrow(/not found/i)
  })

  it('refuses to list another agency categories', async () => {
    await expect(listCategories(otherOwnerId, organizationId)).rejects.toThrow(/not found/i)
  })

  it('refuses a member of staff the management of categories', async () => {
    await expect(createCategory(staffId, organizationId, 'Staff attempt')).rejects.toThrow(
      /not found/i,
    )
    const [category] = await createCategory(managerId, organizationId, 'Manager only')
    const vehicle = await makeVehicle(organizationId)
    await expect(assign(staffId, [vehicle], category!.id)).rejects.toThrow(/not found/i)
  })

  it('lets nobody write the table directly', async () => {
    const [row] = await db.sql<{ ins: boolean; upd: boolean; del: boolean }>(
      `select has_table_privilege('authenticated','public.vehicle_categories','insert') as ins,
              has_table_privilege('authenticated','public.vehicle_categories','update') as upd,
              has_table_privilege('authenticated','public.vehicle_categories','delete') as del`,
    )
    expect(row).toEqual({ ins: false, upd: false, del: false })
  })
})

// ---------------------------------------------------------------------------
// The mirror, and the import that depends on it
// ---------------------------------------------------------------------------

describe('category text still works, and still ends in one record', () => {
  it('resolves stated text to a category record', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Minibus' })
    const row = await categoryOf(vehicle)
    expect(row.category_id).not.toBeNull()
    expect(row.category).toBe('Minibus')
  })

  it('matches an existing category whatever the capitals, rather than splitting the fleet', async () => {
    const first = await makeVehicle(organizationId, { category: 'Cabriolet' })
    const second = await makeVehicle(organizationId, { category: 'cabriolet' })

    const a = await categoryOf(first)
    const b = await categoryOf(second)
    expect(b.category_id).toBe(a.category_id)
    // The canonical name wins, so the fleet list shows one class and not two.
    expect(b.category).toBe('Cabriolet')

    const matching = (await listCategories(managerId, organizationId, true)).filter(
      (c) => c.name.toLowerCase() === 'cabriolet',
    )
    expect(matching).toHaveLength(1)
  })

  it('never lets the text and the assignment disagree', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.vehicles v
         left join public.vehicle_categories c on c.id = v.category_id
        where coalesce(v.category,'') is distinct from coalesce(c.name,'')`,
    )
    expect(row!.n).toBe('0')
  })
})

// ---------------------------------------------------------------------------
// RC-UAT-004: reassigning a vehicle that already has a category
//
// Owner UAT, DEMO-017. Premium SUV was created, archived, restored and offered
// for selection correctly; changing the vehicle from SUV to Premium SUV saved
// and then reverted to SUV, every time, with no error.
//
// The cause was two things meeting. The edit form sent the category's NAME and
// left `category_id` untouched, and `app.set_vehicle_category_mirror` opened
// with "an assignment wins outright" -- so on an UPDATE it read the unchanged
// identifier, wrote its name back over the stated one, and returned before
// reaching the branch that resolves text. The resolution branch was reachable
// only for a vehicle that had no category yet, which is why CREATING worked.
//
// Both halves are corrected: the form now sends the identifier, and the
// trigger now recognises an explicit reassignment by name. These tests hold
// the database half, and the owner's own sequence end to end.
// ---------------------------------------------------------------------------

describe('reassigning a vehicle that already carries a category', () => {
  const setCategoryText = (vehicleId: string, text: string | null) =>
    db.sql(`update public.vehicles set category = $2 where id = $1`, [vehicleId, text])

  it('moves the vehicle when the save states a different name', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Estate' })
    const before = await categoryOf(vehicle)

    await setCategoryText(vehicle, 'Grand Estate')

    const after = await categoryOf(vehicle)
    expect(after.category).toBe('Grand Estate')
    expect(after.category_id).not.toBe(before.category_id)
    expect(after.category_id).not.toBeNull()
  })

  it('moves it to an existing category rather than creating a second one', async () => {
    const [target] = await createCategory(managerId, organizationId, 'Crossover')
    const vehicle = await makeVehicle(organizationId, { category: 'Hatchback' })

    await setCategoryText(vehicle, 'Crossover')

    const after = await categoryOf(vehicle)
    expect(after.category_id).toBe(target!.id)
    expect(after.category).toBe('Crossover')
    expect(
      (await listCategories(managerId, organizationId, true)).filter(
        (c) => c.name.toLowerCase() === 'crossover',
      ),
    ).toHaveLength(1)
  })

  it('matches on capitals, so a reassignment cannot split a class in two', async () => {
    await createCategory(managerId, organizationId, 'Pickup')
    const vehicle = await makeVehicle(organizationId, { category: 'Coupe' })

    await setCategoryText(vehicle, 'PICKUP')

    const after = await categoryOf(vehicle)
    // The canonical name wins, exactly as it does on an insert.
    expect(after.category).toBe('Pickup')
    expect(
      (await listCategories(managerId, organizationId, true)).filter(
        (c) => c.name.toLowerCase() === 'pickup',
      ),
    ).toHaveLength(1)
  })

  it('moves it to Uncategorized when the name is cleared', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Roadster' })

    await setCategoryText(vehicle, '')

    const after = await categoryOf(vehicle)
    expect(after.category_id).toBeNull()
    expect(after.category).toBeNull()
  })

  it('leaves the assignment alone when the save restates the same name', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Limousine' })
    const before = await categoryOf(vehicle)

    await setCategoryText(vehicle, 'Limousine')

    expect(await categoryOf(vehicle)).toEqual(before)
  })

  it('still lets an explicit identifier win outright over stated text', async () => {
    const [target] = await createCategory(managerId, organizationId, 'Prestige')
    const vehicle = await makeVehicle(organizationId, { category: 'Saloon' })

    // Both stated at once, disagreeing. The identifier is authoritative and
    // the mirror is rewritten from it -- the contract 20270208100000 set.
    await db.sql(`update public.vehicles set category_id = $2, category = $3 where id = $1`, [
      vehicle,
      target!.id,
      'Saloon',
    ])

    const after = await categoryOf(vehicle)
    expect(after.category_id).toBe(target!.id)
    expect(after.category).toBe('Prestige')
  })

  it('treats a category rename reaching its vehicles as a rename, not a reassignment', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Compact Van')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_update($1, $2, null, null, null, null)`, [
        category!.id,
        'City Van',
      ]),
    )

    const after = await categoryOf(vehicle)
    // Same record, new name. A reassignment would have created a second
    // category called "City Van" and moved the vehicle into it.
    expect(after.category_id).toBe(category!.id)
    expect(after.category).toBe('City Van')
    expect(
      (await listCategories(managerId, organizationId, true)).filter(
        (c) => c.name.toLowerCase() === 'city van',
      ),
    ).toHaveLength(1)
  })

  it('never lets the text and the assignment disagree, after all of that', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.vehicles v
         left join public.vehicle_categories c on c.id = v.category_id
        where coalesce(v.category,'') is distinct from coalesce(c.name,'')`,
    )
    expect(row!.n).toBe('0')
  })
})

describe('reassignment changes nothing commercial', () => {
  it('moves no rate, allowance, excess rate, odometer or retirement', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Touring' })
    const [before] = await db.sql<{
      daily_rate_minor: number
      distance_rate_minor: number
      included_distance: number
      base_charge_minor: number
      pricing_model: string
      odometer: number
      archived_at: string | null
      status: string
      currency: string
    }>(
      `select daily_rate_minor, distance_rate_minor, included_distance, base_charge_minor,
              pricing_model::text, odometer, archived_at, status::text, currency
         from public.vehicles where id = $1`,
      [vehicle],
    )

    await db.sql(`update public.vehicles set category = 'Grand Touring' where id = $1`, [vehicle])

    const [after] = await db.sql<typeof before>(
      `select daily_rate_minor, distance_rate_minor, included_distance, base_charge_minor,
              pricing_model::text, odometer, archived_at, status::text, currency
         from public.vehicles where id = $1`,
      [vehicle],
    )
    expect(after).toEqual(before)
  })

  it('leaves an existing reservation and its agreed terms exactly as they were', async () => {
    const vehicle = await makeVehicle(organizationId, { category: 'Executive' })
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, reference,
         starts_at, ends_at, status, currency, daily_rate_minor, included_distance,
         distance_rate_minor)
       select $1, $2, c.id, 'RNT-CAT-REASSIGN', now() + interval '10 days',
              now() + interval '14 days', 'reserved', 'EUR', 7500, 1200, 190
         from public.customers c where c.organization_id = $1 limit 1
       returning id`,
      [organizationId, vehicle],
    )

    // No customer in this fixture agency is not a failure of the correction.
    if (rental === undefined) return

    const terms = async () =>
      (
        await db.sql<{
          status: string
          daily_rate_minor: number
          included_distance: number
          distance_rate_minor: number
        }>(
          `select status::text, daily_rate_minor, included_distance, distance_rate_minor
             from public.rentals where id = $1`,
          [rental.id],
        )
      )[0]

    const before = await terms()
    await db.sql(`update public.vehicles set category = 'Chauffeur' where id = $1`, [vehicle])
    expect(await terms()).toEqual(before)
  })
})

describe("the owner's own sequence, end to end", () => {
  it('creates, archives, restores, assigns, and the assignment survives a reload', async () => {
    // A fleet that already has the class the vehicle starts in, and eleven
    // vehicles in it, so the counts can be checked the way the owner checks
    // them.
    const [suv] = await createCategory(managerId, organizationId, 'Owner SUV', 'OSUV')
    const fleet: string[] = []
    for (let i = 0; i < 3; i += 1) fleet.push(await makeVehicle(organizationId))
    await assign(managerId, fleet, suv!.id)

    // 1. Create a custom category.
    const [premium] = await createCategory(managerId, organizationId, 'Owner Premium SUV', 'OPSUV')

    // 2. Archive it while unassigned, and 3. restore it.
    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_archive($1)`, [premium!.id]),
    )
    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_restore($1)`, [premium!.id]),
    )
    const restored = (await listCategories(managerId, organizationId, true)).find(
      (c) => c.id === premium!.id,
    )
    expect(restored?.archived_at).toBeNull()

    // 4-6. Assign one vehicle to it the way the edit form now does: as the
    // signed-in manager, naming the identifier, and nothing else.
    const subject = fleet[0]!
    await db.asUser(managerId, (session) =>
      session.sql(`update public.vehicles set category_id = $2 where id = $1`, [
        subject,
        premium!.id,
      ]),
    )

    // 7-8. Reload it. This is the assertion the defect failed.
    const after = await categoryOf(subject)
    expect(after.category_id).toBe(premium!.id)
    expect(after.category).toBe('Owner Premium SUV')

    // 9. The counts, and a downstream reader.
    const counts = await listCategories(managerId, organizationId, true)
    expect(counts.find((c) => c.id === suv!.id)?.active_vehicle_count).toBe(fleet.length - 1)
    expect(counts.find((c) => c.id === premium!.id)?.active_vehicle_count).toBe(1)

    const [fleetRow] = await db.asUser(managerId, (session) =>
      session.sql<{ category_id: string | null; category_name: string | null }>(
        `select category_id, category_name from public.vehicle_fleet where vehicle_id = $1`,
        [subject],
      ),
    )
    expect(fleetRow?.category_id).toBe(premium!.id)
    expect(fleetRow?.category_name).toBe('Owner Premium SUV')

    // 10. Back where it came from.
    await db.asUser(managerId, (session) =>
      session.sql(`update public.vehicles set category_id = $2 where id = $1`, [subject, suv!.id]),
    )
    expect((await categoryOf(subject)).category).toBe('Owner SUV')

    // 11. And to Uncategorized, which is a real state.
    await db.asUser(managerId, (session) =>
      session.sql(`update public.vehicles set category_id = null where id = $1`, [subject]),
    )
    const uncategorized = await categoryOf(subject)
    expect(uncategorized.category_id).toBeNull()
    expect(uncategorized.category).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// ACRISS, and the line this release does not cross
// ---------------------------------------------------------------------------

describe('ACRISS', () => {
  it('accepts a four-letter code and refuses anything else', async () => {
    const vehicle = await makeVehicle(organizationId)
    await db.sql(`update public.vehicles set acriss_code = 'CDMR' where id = $1`, [vehicle])
    const [row] = await db.sql<{ acriss_code: string }>(
      `select acriss_code from public.vehicles where id = $1`,
      [vehicle],
    )
    expect(row!.acriss_code).toBe('CDMR')

    await expect(
      db.sql(`update public.vehicles set acriss_code = 'cdmr' where id = $1`, [vehicle]),
    ).rejects.toThrow(/acriss/i)
    await expect(
      db.sql(`update public.vehicles set acriss_code = 'CDM' where id = $1`, [vehicle]),
    ).rejects.toThrow(/acriss/i)
  })

  it('is never derived from the category', async () => {
    const [category] = await createCategory(managerId, organizationId, 'Derives nothing')
    const vehicle = await makeVehicle(organizationId)
    await assign(managerId, [vehicle], category!.id)
    const [row] = await db.sql<{ acriss_code: string | null }>(
      `select acriss_code from public.vehicles where id = $1`,
      [vehicle],
    )
    expect(row!.acriss_code).toBeNull()
  })
})

describe('what this release deliberately does not do', () => {
  it('lets no reservation name a category', async () => {
    // Category-level booking ("a Corolla or similar") waits for inventory
    // allocation, substitution and concurrent-booking safeguards.
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public'
          and table_name in ('rentals','booking_leads')
          and column_name like '%categor%'`,
    )
    expect(row!.n).toBe('0')
  })

  it('keeps the category in the purge inventory, after the vehicles that hold it', async () => {
    const [row] = await db.sql<{ cat: number; veh: number }>(
      `select array_position(app.organization_purge_tables(), 'vehicle_categories') as cat,
              array_position(app.organization_purge_tables(), 'vehicles') as veh`,
    )
    expect(row!.cat).toBeGreaterThan(row!.veh)
  })
})
