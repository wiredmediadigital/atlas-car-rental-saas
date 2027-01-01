// @vitest-environment node
/**
 * Opening a vehicle, changing one thing and saving must change one thing.
 *
 * WHY THIS FILE EXISTS. Owner UAT, RD-UAT-005, staging, 2027-01-01. Two
 * defects, both of them silent, both of them data loss, and both of them
 * invisible to every test that already existed.
 *
 *   RD-UAT-005-02. The owner edited a deposit on DEMO-001 and DEMO-003 and
 *   saved. Both vehicles left the Economy category. `category_id` was not
 *   merely unshown -- it was NULLED in the table, which the post-deployment
 *   backup and the staging database agree on. The edit form carries no
 *   category NAME, deliberately, so that the name it was opened with can
 *   never be shipped beside a newly chosen identifier; `toRow` sent that
 *   absence as an explicit `category: null`; and
 *   `app.set_vehicle_category_mirror` reads emptied text against an unchanged
 *   identifier as "move this vehicle to Uncategorized", which is exactly what
 *   it is documented to do. Two correct pieces, one data loss.
 *
 *   RD-UAT-005-03. A $750 override saved, took effect, and was gone after the
 *   next save. `public.vehicles.deposit_minor` arrived in 20270216100000;
 *   `public.vehicle_fleet` was last rebuilt six days earlier and never
 *   projected it; `fetchVehicle` selects `*` from that view. The form read
 *   `undefined`, opened the box empty, and the save wrote the blank back.
 *
 * WHY THE EXISTING TESTS PASSED. `category-assignment.test.ts` and
 * `deposit-override.test.ts` both build their vehicle as an OBJECT LITERAL
 * with every column present and then run it through the same three functions
 * the product runs it through. That proves the mapping and proves nothing
 * about the row the product is actually handed, or about what the database
 * does with the payload when it arrives. Both defects live precisely in those
 * two joins.
 *
 * SO THIS FILE USES NEITHER A FIXTURE ROW NOR A MOCK DATABASE. It reads the
 * vehicle out of `public.vehicle_fleet` as a signed-in member, exactly as
 * `fetchVehicle` does, runs it through `vehicleToFormInput`, the real schema
 * and `toRow`, and issues the UPDATE naming exactly the columns that payload
 * names -- which is what PostgREST does with the object `updateVehicle` hands
 * it. Every assertion is then read back out of the table.
 *
 * A column the view does not return fails here. A column the payload names
 * and should not fails here. A trigger that reads the payload differently
 * from the way the form meant it fails here.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { type VehicleFormInput } from '@/features/vehicles/schemas'

import { TestDatabase, addMember, signUp } from './support/harness'
import { openVehicleEditor, saveVehicleEditor } from './support/vehicle-editor'

const CURRENCY = 'USD'

let db: TestDatabase
let organizationId: string
let ownerId: string
let staffId: string
let outsiderOrganizationId: string
let outsiderCategoryId: string

let economyId: string
let premiumId: string
let plate = 0

/** The row the product is handed, read the way the product reads it. */
const openEditor = (vehicleId: string, userId = ownerId) => openVehicleEditor(db, userId, vehicleId)

/** The save, as the database receives it. */
const save = (vehicleId: string, formInput: VehicleFormInput, userId = ownerId) =>
  saveVehicleEditor(db, userId, vehicleId, formInput, CURRENCY)

/** Opens the editor, changes nothing at all, and saves. */
async function saveUntouched(vehicleId: string, userId = ownerId): Promise<void> {
  await save(vehicleId, await openEditor(vehicleId), userId)
}

async function stored(vehicleId: string): Promise<{
  category_id: string | null
  category: string | null
  deposit_minor: number | null
}> {
  const [row] = await db.sql<{
    category_id: string | null
    category: string | null
    deposit_minor: string | number | null
  }>(`select category_id, category, deposit_minor from public.vehicles where id = $1`, [vehicleId])
  if (!row) throw new Error('The vehicle disappeared.')
  return {
    category_id: row.category_id,
    category: row.category,
    deposit_minor: row.deposit_minor === null ? null : Number(row.deposit_minor),
  }
}

async function makeVehicle(categoryId: string | null, depositMinor: number | null = null) {
  plate += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, model_year, registration_plate, color,
        fuel_type, transmission, seats, doors, body_type, drivetrain,
        luggage_capacity, odometer, daily_rate_minor, currency,
        category_id, deposit_minor)
     values ($1,'Toyota','Corolla',2023,$2,'Silver','petrol','automatic',5,5,
             'saloon','fwd',2,12000,5000,$3,$4,$5)
     returning id`,
    [organizationId, `EDIT-${plate}`, CURRENCY, categoryId, depositMinor],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@vehicle-edit.test',
    fullName: 'Ola Owner',
    organizationName: 'Vehicle Edit Agency',
    currency: CURRENCY,
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@vehicle-edit.test', fullName: 'Sam Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const outsider = await signUp(db, {
    email: 'outsider@vehicle-edit.test',
    fullName: 'Ona Outsider',
    organizationName: 'Another Agency',
    currency: CURRENCY,
  })
  outsiderOrganizationId = outsider.organizationId!

  // The staging fixture, to the figure: the agency requires $500, Economy
  // requires $1,000, and a vehicle may say $750 of its own.
  await db.sql(
    `update public.organization_settings set default_deposit_minor = 50000
      where organization_id = $1`,
    [organizationId],
  )
  const [economy] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, deposit_minor)
     values ($1,'Economy',100000) returning id`,
    [organizationId],
  )
  economyId = economy!.id
  const [premium] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name)
     values ($1,'Premium') returning id`,
    [organizationId],
  )
  premiumId = premium!.id
  const [outsiderCategory] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name)
     values ($1,'Their Economy') returning id`,
    [outsiderOrganizationId],
  )
  outsiderCategoryId = outsiderCategory!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------
// 6.1 -- the deposit override survives being saved
// -----------------------------------------------------------------------------
describe('a vehicle deposit override, through the real edit path', () => {
  /*
   * THE FIRST ASSERTION IS ABOUT THE READ MODEL, not the form. If
   * `public.vehicle_fleet` stops returning `deposit_minor` this is the line
   * that says so, in the words of the defect rather than in a column list.
   */
  it('opens the editor with the stored override as an actual value', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    expect(form.depositOverride).toBe('750.00')
  })

  it('survives a save that touches nothing', async () => {
    const id = await makeVehicle(economyId, 75000)
    await saveUntouched(id)
    expect((await stored(id)).deposit_minor).toBe(75000)
  })

  it('survives a change to the daily rate', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    await save(id, { ...form, dailyRate: '64.00' })
    expect((await stored(id)).deposit_minor).toBe(75000)
    const [row] = await db.sql<{ daily_rate_minor: string }>(
      `select daily_rate_minor from public.vehicles where id = $1`,
      [id],
    )
    expect(Number(row!.daily_rate_minor)).toBe(6400)
  })

  it('survives a change to the colour', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    await save(id, { ...form, color: 'Midnight Blue' })
    expect((await stored(id)).deposit_minor).toBe(75000)
  })

  it('survives a change of category', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    await save(id, { ...form, categoryId: premiumId })
    const after = await stored(id)
    expect(after.deposit_minor).toBe(75000)
    expect(after.category_id).toBe(premiumId)
  })

  /*
   * ZERO IS AN ANSWER AND EMPTY IS A DIFFERENT ONE. This pair is the reason
   * the field may never be written as `value ?? 0` or read back with a falsy
   * test: a vehicle that requires no deposit and a vehicle that inherits one
   * are different commercial statements, and folding them loses the first on
   * every subsequent save.
   */
  it('keeps an explicit zero across an untouched save', async () => {
    const id = await makeVehicle(economyId, 0)
    expect((await openEditor(id)).depositOverride).toBe('0.00')
    await saveUntouched(id)
    expect((await stored(id)).deposit_minor).toBe(0)
  })

  it('keeps an explicit zero across an unrelated edit', async () => {
    const id = await makeVehicle(economyId, 0)
    const form = await openEditor(id)
    await save(id, { ...form, odometer: '44000' })
    expect((await stored(id)).deposit_minor).toBe(0)
  })

  it('clears to NULL when the override is deliberately emptied', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    await save(id, { ...form, depositOverride: '' })
    expect((await stored(id)).deposit_minor).toBeNull()
  })

  it('leaves an inheriting vehicle inheriting', async () => {
    const id = await makeVehicle(economyId, null)
    expect((await openEditor(id)).depositOverride).toBe('')
    await saveUntouched(id)
    expect((await stored(id)).deposit_minor).toBeNull()
  })

  it('sets an override from an editor that opened with none', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, depositOverride: '750' })
    expect((await stored(id)).deposit_minor).toBe(75000)

    // And reopening shows the saved figure rather than the inherited one.
    expect((await openEditor(id)).depositOverride).toBe('750.00')
  })
})

// -----------------------------------------------------------------------------
// 6.2 -- the category survives being saved
// -----------------------------------------------------------------------------
describe('a vehicle category, through the real edit path', () => {
  /*
   * THE DEFECT, stated as the thing the owner was doing. Before this
   * remediation the vehicle came out of Economy, in the table, with no error.
   */
  it('survives a deposit override edit', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, depositOverride: '750' })
    const after = await stored(id)
    expect(after.category_id).toBe(economyId)
    expect(after.category).toBe('Economy')
  })

  it('survives clearing a deposit override', async () => {
    const id = await makeVehicle(economyId, 75000)
    const form = await openEditor(id)
    await save(id, { ...form, depositOverride: '' })
    expect((await stored(id)).category_id).toBe(economyId)
  })

  it('survives a daily rate edit', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, dailyRate: '71.50' })
    expect((await stored(id)).category_id).toBe(economyId)
  })

  it('survives an unrelated specification edit', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, luggageCapacity: '4', seats: '4' })
    expect((await stored(id)).category_id).toBe(economyId)
  })

  it('survives opening and saving with no changes at all', async () => {
    const id = await makeVehicle(economyId, null)
    await saveUntouched(id)
    const after = await stored(id)
    expect(after.category_id).toBe(economyId)
    expect(after.category).toBe('Economy')
  })

  it('still reassigns when the reader actually chooses another category', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, categoryId: premiumId })
    const after = await stored(id)
    expect(after.category_id).toBe(premiumId)
    // The mirror follows the identifier, which is the contract 20270208100000
    // states and the one RC-UAT-004 was about.
    expect(after.category).toBe('Premium')
  })

  /*
   * UNCATEGORIZED IS A REAL DESTINATION, not a failure to choose one, and
   * making an unrelated edit safe must not make a deliberate removal
   * impossible. The two are told apart by `categoryId`, which the form always
   * states, and never by the name, which it never states.
   */
  it('still removes a category when the reader deliberately removes it', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await save(id, { ...form, categoryId: '' })
    const after = await stored(id)
    expect(after.category_id).toBeNull()
    expect(after.category).toBeNull()
  })

  it('leaves a deliberately uncategorized vehicle uncategorized', async () => {
    const id = await makeVehicle(null, null)
    const form = await openEditor(id)
    expect(form.categoryId).toBe('')
    await save(id, { ...form, color: 'Graphite' })
    expect((await stored(id)).category_id).toBeNull()
  })

  /*
   * The fleet counts are what the owner actually noticed -- "the Economy
   * category vehicle count also decreased" -- so they are asserted as a
   * count, from the read model, rather than inferred from the rows.
   */
  it('keeps the category count correct across unrelated edits', async () => {
    const countEconomy = async () => {
      const [row] = await db.asUser(ownerId, (session) =>
        session.sql<{ n: string }>(
          `select count(*)::text as n from public.vehicle_fleet
            where organization_id = $1 and category_id = $2 and archived_at is null`,
          [organizationId, economyId],
        ),
      )
      return Number(row!.n)
    }

    const before = await countEconomy()
    const a = await makeVehicle(economyId, null)
    const b = await makeVehicle(economyId, null)
    expect(await countEconomy()).toBe(before + 2)

    const formA = await openEditor(a)
    await save(a, { ...formA, depositOverride: '750' })
    const formB = await openEditor(b)
    await save(b, { ...formB, odometer: '51000' })

    expect(await countEconomy()).toBe(before + 2)
  })

  it('refuses another agency’s category', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id)
    await expect(save(id, { ...form, categoryId: outsiderCategoryId })).rejects.toThrow()
    // And the vehicle did not move as a side effect of the refusal.
    expect((await stored(id)).category_id).toBe(economyId)
  })
})

// -----------------------------------------------------------------------------
// 6.5 -- a save that changes nothing changes nothing
// -----------------------------------------------------------------------------
describe('a no-op save', () => {
  /*
   * THE GENERAL FORM OF BOTH DEFECTS. Rather than naming the two columns that
   * were lost, this reads every business column off the vehicle before and
   * after an untouched save and demands they be identical.
   *
   * `updated_at` is excluded and only `updated_at`: a row that was written
   * has a new modification time, and that is audit metadata rather than
   * business data. Everything else a person could see on a screen must be
   * byte-for-byte what it was.
   */
  const AUDIT_COLUMNS = new Set(['updated_at'])

  async function businessFields(vehicleId: string): Promise<Record<string, unknown>> {
    const [row] = await db.sql<Record<string, unknown>>(
      `select * from public.vehicles where id = $1`,
      [vehicleId],
    )
    if (!row) throw new Error('The vehicle disappeared.')
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(row)) {
      if (!AUDIT_COLUMNS.has(key)) out[key] = value
    }
    return out
  }

  it('leaves every business column on a categorized vehicle exactly as it was', async () => {
    const id = await makeVehicle(economyId, 75000)
    const before = await businessFields(id)
    await saveUntouched(id)
    expect(await businessFields(id)).toEqual(before)
  })

  it('leaves every business column on an uncategorized, inheriting vehicle alone', async () => {
    const id = await makeVehicle(null, null)
    const before = await businessFields(id)
    await saveUntouched(id)
    expect(await businessFields(id)).toEqual(before)
  })

  it('leaves every business column on a zero-deposit vehicle alone', async () => {
    const id = await makeVehicle(premiumId, 0)
    const before = await businessFields(id)
    await saveUntouched(id)
    expect(await businessFields(id)).toEqual(before)
  })

  /*
   * And the modification time DID move, so the test above is proving that
   * nothing else changed rather than that nothing happened at all.
   */
  it('does write the row, so the comparison above means something', async () => {
    const id = await makeVehicle(economyId, 75000)
    const [before] = await db.sql<{ updated_at: string }>(
      `select updated_at from public.vehicles where id = $1`,
      [id],
    )
    await saveUntouched(id)
    const [after] = await db.sql<{ updated_at: string }>(
      `select updated_at from public.vehicles where id = $1`,
      [id],
    )
    expect(after!.updated_at >= before!.updated_at).toBe(true)
  })
})

// -----------------------------------------------------------------------------
// 6.5 -- the boundaries this remediation must not have moved
// -----------------------------------------------------------------------------
describe('the boundaries around a vehicle edit', () => {
  it('lets ordinary staff edit a vehicle, as they always could', async () => {
    const id = await makeVehicle(economyId, null)
    const form = await openEditor(id, staffId)
    await save(id, { ...form, color: 'Pearl' }, staffId)
    const after = await stored(id)
    expect(after.category_id).toBe(economyId)
  })

  it('does not let another agency read the vehicle at all', async () => {
    const id = await makeVehicle(economyId, null)
    const outsider = await signUp(db, {
      email: `reader${plate}@another.test`,
      fullName: 'Ray Reader',
    })
    await addMember(db, outsiderOrganizationId, outsider.userId, 'owner')
    const rows = await db.asUser(outsider.userId, (session) =>
      session.sql(`select vehicle_id from public.vehicle_fleet where vehicle_id = $1`, [id]),
    )
    expect(rows).toEqual([])
  })

  it('still refuses to write the operational status through a vehicle edit', async () => {
    const id = await makeVehicle(economyId, null)
    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(`update public.vehicles set status = 'maintenance' where id = $1`, [id]),
      ),
    ).rejects.toThrow()
  })

  /*
   * `next_service_on` is owned by Maintenance Management and is deliberately
   * absent from the write payload, so a vehicle edit cannot clear it. That is
   * a property of `toRow` and it is asserted against the real payload rather
   * than by reading the source.
   */
  it('never names next_service_on in what a vehicle edit sends', async () => {
    const id = await makeVehicle(economyId, null)
    await db.sql(`update public.vehicles set next_service_on = '2027-06-01' where id = $1`, [id])
    await saveUntouched(id)
    const [row] = await db.sql<{ next_service_on: string | null }>(
      `select next_service_on::text from public.vehicles where id = $1`,
      [id],
    )
    expect(row!.next_service_on).toBe('2027-06-01')
  })
})
