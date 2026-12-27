// @vitest-environment node
/**
 * E-5: the operational `organization_settings` columns, and the invariants that
 * had to hold before any of them was given a screen.
 *
 * These seven columns have existed since `20260813090100` and none of them had
 * a management interface in any build. Four are given one by E-5 -- the other
 * three are recorded as superseded or surfaceless rather than wired to a
 * control that saves and changes nothing.
 *
 * WHAT THIS FILE IS ACTUALLY FOR. Giving a column a text box is easy; the
 * dangerous part is what else the column touches. `rental_reference_prefix` is
 * read by the BEFORE INSERT trigger that names every hire, so a careless change
 * could renumber history or hand two rentals the same reference.
 * `compliance_reminder_lead_days` decides when a warning appears and must not
 * decide whether a vehicle is compliant. And the write path is a generic
 * PostgREST UPDATE, so the only thing standing between a staff member and the
 * agency's reference numbering is one RLS policy.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let adminId: string
let managerId: string
let staffId: string
let organizationId: string
let otherAdminId: string
let otherOrganizationId: string

let seed = 0

type Settings = {
  distance_unit: string
  volume_unit: string
  date_format: string
  time_format: string
  first_day_of_week: number
  rental_reference_prefix: string
  compliance_reminder_lead_days: number
}

const settingsOf = async (orgId: string) => {
  const [row] = await db.sql<Settings>(
    `select distance_unit, volume_unit, date_format, time_format, first_day_of_week,
            rental_reference_prefix, compliance_reminder_lead_days
       from public.organization_settings where organization_id = $1`,
    [orgId],
  )
  return row!
}

const updateAs = (userId: string, orgId: string, sql: string, params: unknown[] = []) =>
  db.asUser(userId, (session) => session.sql(sql, [orgId, ...params]))

async function createRental(orgId: string): Promise<{ id: string; reference: string }> {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Mazda','3',$2,'EUR',0,5000,'daily') returning id`,
    [orgId, `E5-REF-${seed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Ref',$2) returning id`,
    [orgId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string; reference: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3, now(), now() + interval '3 days','EUR','reserved',5000,3,0,0,'daily')
     returning id, reference`,
    [orgId, vehicle!.id, customer!.id],
  )
  return rental!
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@e5-settings.test',
    fullName: 'Settings Owner',
    organizationName: 'E5 Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const admin = await signUp(db, { email: 'admin@e5-settings.test' })
  adminId = admin.userId
  await addMember(db, organizationId, adminId, 'admin')

  const manager = await signUp(db, { email: 'manager@e5-settings.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@e5-settings.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@e5-other.test',
    organizationName: 'E5 Other Agency',
  })
  otherAdminId = other.userId
  otherOrganizationId = other.organizationId!
}, 600_000)

afterAll(async () => db?.close())

describe('what a newly provisioned agency starts with', () => {
  it('has every operational preference set, and none of them null', async () => {
    const settings = await settingsOf(organizationId)
    expect(settings).toEqual({
      distance_unit: 'km',
      volume_unit: 'litre',
      date_format: 'dd/MM/yyyy',
      time_format: '24h',
      first_day_of_week: 1,
      rental_reference_prefix: 'RNT',
      compliance_reminder_lead_days: 30,
    })
  })

  it('gives each agency its own row, so one cannot read across', async () => {
    const mine = await settingsOf(organizationId)
    const theirs = await settingsOf(otherOrganizationId)
    expect(mine).toEqual(theirs)

    await db.sql(
      `update public.organization_settings set rental_reference_prefix = 'OTH'
        where organization_id = $1`,
      [otherOrganizationId],
    )
    expect((await settingsOf(organizationId)).rental_reference_prefix).toBe('RNT')
    await db.sql(
      `update public.organization_settings set rental_reference_prefix = 'RNT'
        where organization_id = $1`,
      [otherOrganizationId],
    )
  })
})

describe('who may change them', () => {
  it('lets an owner and an administrator save', async () => {
    for (const [userId, value] of [
      [ownerId, 21],
      [adminId, 22],
    ] as const) {
      await updateAs(
        userId,
        organizationId,
        `update public.organization_settings set compliance_reminder_lead_days = $2
          where organization_id = $1`,
        [value],
      )
      expect((await settingsOf(organizationId)).compliance_reminder_lead_days).toBe(value)
    }
  })

  it('refuses a manager and a staff member, who can still read', async () => {
    const before = await settingsOf(organizationId)

    for (const userId of [managerId, staffId]) {
      await updateAs(
        userId,
        organizationId,
        `update public.organization_settings set compliance_reminder_lead_days = 99
          where organization_id = $1`,
      )
      // RLS does not raise on an UPDATE whose USING clause excludes the row;
      // it matches nothing. The proof is that the value did not move.
      expect((await settingsOf(organizationId)).compliance_reminder_lead_days).toBe(
        before.compliance_reminder_lead_days,
      )

      const rows = await db.asUser(userId, (session) =>
        session.sql(`select 1 from public.organization_settings where organization_id = $1`, [
          organizationId,
        ]),
      )
      expect(rows).toHaveLength(1)
    }
  })

  it('refuses an administrator of another agency entirely', async () => {
    const before = await settingsOf(organizationId)

    await updateAs(
      otherAdminId,
      organizationId,
      `update public.organization_settings set rental_reference_prefix = 'HACK'
        where organization_id = $1`,
    )
    expect(await settingsOf(organizationId)).toEqual(before)

    const visible = await db.asUser(otherAdminId, (session) =>
      session.sql(`select 1 from public.organization_settings where organization_id = $1`, [
        organizationId,
      ]),
    )
    expect(visible).toHaveLength(0)
  })

  it('does not let the generic write path reach another agency by id', async () => {
    const before = await settingsOf(otherOrganizationId)
    await updateAs(
      adminId,
      otherOrganizationId,
      `update public.organization_settings set distance_unit = 'mi' where organization_id = $1`,
    )
    expect(await settingsOf(otherOrganizationId)).toEqual(before)
  })
})

describe('the values the columns will accept', () => {
  const refuses = async (column: string, value: unknown) => {
    await expect(
      db.sql(`update public.organization_settings set ${column} = $2 where organization_id = $1`, [
        organizationId,
        value,
      ]),
    ).rejects.toThrow()
  }

  it('refuses a reference prefix the form also refuses', async () => {
    for (const value of ['A', 'TOOMANYCH', 'AB-CD', 'ab', 'AB CD', '']) {
      await refuses('rental_reference_prefix', value)
    }
  })

  it('accepts the prefixes the form allows', async () => {
    for (const value of ['AB', 'HIRE1', 'ABCDEFGH', '12']) {
      await db.sql(
        `update public.organization_settings set rental_reference_prefix = $2
          where organization_id = $1`,
        [organizationId, value],
      )
      expect((await settingsOf(organizationId)).rental_reference_prefix).toBe(value)
    }
    await db.sql(
      `update public.organization_settings set rental_reference_prefix = 'RNT'
        where organization_id = $1`,
      [organizationId],
    )
  })

  it('bounds the compliance window at 1 and 365 inclusive', async () => {
    for (const value of [0, 366, -1]) await refuses('compliance_reminder_lead_days', value)
    for (const value of [1, 365, 30]) {
      await db.sql(
        `update public.organization_settings set compliance_reminder_lead_days = $2
          where organization_id = $1`,
        [organizationId, value],
      )
      expect((await settingsOf(organizationId)).compliance_reminder_lead_days).toBe(value)
    }
  })

  it('bounds the week start at 0 and 6, and the units to two values each', async () => {
    for (const value of [-1, 7]) await refuses('first_day_of_week', value)
    await refuses('distance_unit', 'nautical')
    await refuses('volume_unit', 'pint')

    for (const value of [0, 6]) {
      await db.sql(
        `update public.organization_settings set first_day_of_week = $2 where organization_id = $1`,
        [organizationId, value],
      )
      expect((await settingsOf(organizationId)).first_day_of_week).toBe(value)
    }
    await db.sql(
      `update public.organization_settings set first_day_of_week = 1 where organization_id = $1`,
      [organizationId],
    )
  })
})

/**
 * The part that could do real damage.
 *
 * `app` builds a rental's reference in a BEFORE INSERT trigger from the prefix,
 * the agency's year and a counter it increments with an UPDATE ... RETURNING.
 * Changing the prefix must therefore name the NEXT hire differently and leave
 * every hire already named exactly as it is -- along with the links, invoices
 * and agreements that quote it.
 */
describe('changing the reference prefix', () => {
  it('names only hires created afterwards, and never renames one', async () => {
    await db.sql(
      `update public.organization_settings set rental_reference_prefix = 'RNT'
        where organization_id = $1`,
      [organizationId],
    )
    const before = await createRental(organizationId)
    expect(before.reference).toMatch(/^RNT-\d{4}-\d{5}$/)

    await updateAs(
      adminId,
      organizationId,
      `update public.organization_settings set rental_reference_prefix = 'HIRE'
        where organization_id = $1`,
    )

    const after = await createRental(organizationId)
    expect(after.reference).toMatch(/^HIRE-\d{4}-\d{5}$/)

    const [unchanged] = await db.sql<{ reference: string }>(
      `select reference from public.rentals where id = $1`,
      [before.id],
    )
    expect(unchanged!.reference).toBe(before.reference)
  })

  it('continues the counter rather than restarting it', async () => {
    const first = await createRental(organizationId)
    await updateAs(
      adminId,
      organizationId,
      `update public.organization_settings set rental_reference_prefix = 'NEXT'
        where organization_id = $1`,
    )
    const second = await createRental(organizationId)

    const number = (reference: string) => Number(reference.slice(-5))
    expect(number(second.reference)).toBe(number(first.reference) + 1)
  })

  it('keeps every reference in the agency unique across a prefix change', async () => {
    const [row] = await db.sql<{ total: number; distinct: number }>(
      `select count(*)::int as total, count(distinct reference)::int as distinct
         from public.rentals where organization_id = $1`,
      [organizationId],
    )
    expect(row!.distinct).toBe(row!.total)
    expect(row!.total).toBeGreaterThan(2)
  })

  it('does not touch the other agency, which keeps its own numbering', async () => {
    const theirs = await createRental(otherOrganizationId)
    expect(theirs.reference).toMatch(/^RNT-\d{4}-\d{5}$/)
  })
})

describe('what these settings must never change', () => {
  it('moves no money', async () => {
    const totals = async () => {
      const [row] = await db.sql<{ rentals: string; items: string; payments: string }>(
        `select coalesce(sum(r.total_minor),0)::text as rentals,
                (select coalesce(sum(li.amount_minor),0)::text from public.rental_line_items li
                  where li.organization_id = $1) as items,
                (select coalesce(sum(p.amount_minor),0)::text from public.payments p
                  where p.organization_id = $1) as payments
           from public.rentals r where r.organization_id = $1`,
        [organizationId],
      )
      return row!
    }

    const before = await totals()
    await updateAs(
      adminId,
      organizationId,
      `update public.organization_settings
          set distance_unit = 'mi', first_day_of_week = 0,
              compliance_reminder_lead_days = 7, rental_reference_prefix = 'MON'
        where organization_id = $1`,
    )
    expect(await totals()).toEqual(before)
  })

  it('leaves stored timestamps and agreed rental windows exactly as they were', async () => {
    const snapshot = async () =>
      db.sql<{ id: string; starts_at: string; ends_at: string }>(
        `select id, starts_at::text, ends_at::text from public.rentals
          where organization_id = $1 order by created_at`,
        [organizationId],
      )

    const before = await snapshot()
    await updateAs(
      adminId,
      organizationId,
      `update public.organization_settings set first_day_of_week = 3, distance_unit = 'km'
        where organization_id = $1`,
    )
    expect(await snapshot()).toEqual(before)
  })

  it('refuses to let a unit change reach an odometer reading at all', async () => {
    const [vehicle] = await db.sql<{ id: string; odometer: number }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Toyota','Yaris','E5-ODO','EUR',40000,5000,'daily') returning id, odometer`,
      [organizationId],
    )
    expect(vehicle!.odometer).toBe(40000)

    // This test used to assert that a unit change left the number alone, which
    // was true and was the whole problem: 40,000 km became 40,000 mi, the same
    // integer claiming 1.6 times the distance. 20270125100000 refuses the
    // change instead, so the reading is protected rather than merely unmoved.
    await expect(
      updateAs(
        adminId,
        organizationId,
        `update public.organization_settings set distance_unit = 'mi' where organization_id = $1`,
      ),
    ).rejects.toThrow(/cannot be changed once readings exist/i)

    const [after] = await db.sql<{ odometer: number }>(
      `select odometer from public.vehicles where id = $1`,
      [vehicle!.id],
    )
    expect(after!.odometer).toBe(40000)
    expect((await settingsOf(organizationId)).distance_unit).toBe('km')
  })
})

/**
 * The distance unit cannot move under readings already recorded in it.
 *
 * E-5 shipped the control with a warning that changing the unit relabels rather
 * than converts. The warning was true and insufficient: an agency with 40,000
 * km on a car could switch to miles and the car would read 40,000 mi, claiming
 * 1.6 times the distance, with its next service due at a different moment in
 * its actual life.
 *
 * Rentals are deliberately not part of this. They snapshot
 * `rentals.distance_unit` at creation, so a signed contract keeps the unit it
 * was agreed under whatever the agency does afterwards -- which is why an
 * agency with rentals but no odometer readings may still choose its unit.
 */
describe('changing the distance unit', () => {
  const setUnit = (orgId: string, unit: string) =>
    db.sql(
      `update public.organization_settings set distance_unit = $2 where organization_id = $1`,
      [orgId, unit],
    )

  const unitOf = async (orgId: string) => (await settingsOf(orgId)).distance_unit

  it('is allowed for an agency that has recorded no distance at all', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-nodistance.test',
      organizationName: 'E5 No Distance Agency',
    })
    const orgId = fresh.organizationId!

    await setUnit(orgId, 'mi')
    expect(await unitOf(orgId)).toBe('mi')
    await setUnit(orgId, 'km')
    expect(await unitOf(orgId)).toBe('km')
  })

  it('is refused once a vehicle carries an odometer reading, and says why', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-odo.test',
      organizationName: 'E5 Odometer Agency',
    })
    const orgId = fresh.organizationId!

    await db.sql(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Renault','Clio','E5-GUARD-1','EUR',40000,5000,'daily')`,
      [orgId],
    )

    await expect(setUnit(orgId, 'mi')).rejects.toThrow(/cannot be changed once readings exist/i)
    expect(await unitOf(orgId)).toBe('km')
  })

  it('is refused on a service threshold even when the odometer is zero', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-threshold.test',
      organizationName: 'E5 Threshold Agency',
    })
    const orgId = fresh.organizationId!

    await db.sql(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, next_service_odometer, daily_rate_minor, pricing_model)
       values ($1,'Renault','Clio','E5-GUARD-2','EUR',0,50000,5000,'daily')`,
      [orgId],
    )

    await expect(setUnit(orgId, 'mi')).rejects.toThrow(/cannot be changed once readings exist/i)
  })

  it('is refused on an expense recorded against a reading', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-expodo.test',
      organizationName: 'E5 Expense Odometer Agency',
    })
    const orgId = fresh.organizationId!

    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Renault','Clio','E5-GUARD-3','EUR',0,5000,'daily') returning id`,
      [orgId],
    )
    const [category] = await db.sql<{ id: string }>(
      `select id from public.expense_categories where organization_id = $1 limit 1`,
      [orgId],
    )
    await db.sql(
      `insert into public.expenses (organization_id, vehicle_id, category_id, description,
         amount_minor, currency, incurred_on, allocation, odometer)
       values ($1,$2,$3,'Tyres',5000,'EUR',current_date,'vehicle',12345)`,
      [orgId, vehicle!.id, category!.id],
    )

    await expect(setUnit(orgId, 'mi')).rejects.toThrow(/cannot be changed once readings exist/i)
  })

  it('still lets the agency save its other settings while the unit is pinned', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-pinned.test',
      organizationName: 'E5 Pinned Agency',
    })
    const orgId = fresh.organizationId!
    await db.sql(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Renault','Clio','E5-GUARD-4','EUR',900,5000,'daily')`,
      [orgId],
    )

    // The guard refuses one column, not the row.
    await db.sql(
      `update public.organization_settings
          set first_day_of_week = 0, compliance_reminder_lead_days = 14
        where organization_id = $1`,
      [orgId],
    )
    const after = await settingsOf(orgId)
    expect(after.first_day_of_week).toBe(0)
    expect(after.compliance_reminder_lead_days).toBe(14)
    expect(after.distance_unit).toBe('km')
  })

  it('does not count rentals, which keep the unit they were agreed under', async () => {
    const fresh = await signUp(db, {
      email: 'owner@e5-rentalunit.test',
      organizationName: 'E5 Rental Unit Agency',
    })
    const orgId = fresh.organizationId!
    const rental = await createRental(orgId)

    const [row] = await db.sql<{ distance_unit: string }>(
      `select distance_unit from public.rentals where id = $1`,
      [rental.id],
    )
    expect(row!.distance_unit).toBe('km')

    // A rental exists, and its unit is its own, so the agency may still choose.
    await setUnit(orgId, 'mi')
    expect(await unitOf(orgId)).toBe('mi')

    // And the signed rental is untouched by that choice.
    const [after] = await db.sql<{ distance_unit: string }>(
      `select distance_unit from public.rentals where id = $1`,
      [rental.id],
    )
    expect(after!.distance_unit).toBe('km')
  })
})
