// @vitest-environment node
/**
 * Fleet reporting rolled up to the rental category.
 *
 * WHAT THESE TESTS ARE FOR. The directive's requirement is not that the
 * category report produces nice numbers -- it is that its numbers ARE the
 * vehicle-level numbers, grouped. So almost every assertion below compares the
 * category report against `report_fleet_performance` and
 * `report_fleet_availability` over the same window, rather than against
 * figures written into the test. A test that restated the expected totals
 * would pass while the two reports disagreed with each other, which is the
 * only failure that actually matters here.
 *
 * The two things that cannot be checked that way, and so are checked directly:
 *
 *   * Utilisation is weighted by vehicle-days, not averaged across vehicles.
 *     The fixture gives two cars in one class very different service lengths,
 *     which is exactly when the mean and the weighted figure diverge.
 *   * Uncategorized vehicles are a row, not an omission.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

const DAY = 24 * 60 * 60 * 1000
const FROM = '2045-03-01'
const TO = '2045-04-01'

let db: TestDatabase
let ownerId: string
let organizationId: string
let otherOrganizationId: string
let customerId: string

let longServing: string
let shortServing: string
let unclassified: string
let classId: string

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

async function makeVehicle(plate: string, acquiredOn: string, org = organizationId) {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, acquired_on)
     values ($1,'Skoda','Octavia',$2,'USD',0,2400,'daily',$3::date) returning id`,
    [org, plate, acquiredOn],
  )
  return row!.id
}

let cursor = Date.UTC(2045, 2, 2, 9, 0, 0)
async function hire(vehicle: string, days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  const endsAt = new Date(cursor - 2 * DAY)
  await db.sql(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','completed',2400,$6,0,0,'daily')`,
    [organizationId, vehicle, customerId, startsAt.toISOString(), endsAt.toISOString(), days],
  )
}

interface CategoryRow {
  category_id: string | null
  category_name: string | null
  vehicles: number
  rental_revenue_minor: number
  operating_contribution_minor: number
  direct_expense_minor: number
  in_service_days: string
  rented_days: string
  available_days: string
  maintenance_days: string
  calendar_utilisation_bps: number | null
  available_utilisation_bps: number | null
  hires_completed: number
}

const byCategory = (org = organizationId) =>
  asOwner((session) =>
    session.sql<CategoryRow>(
      `select * from public.report_fleet_by_category($1, $2::date, $3::date)`,
      [org, FROM, TO],
    ),
  )

const perVehicle = () =>
  asOwner(async (session) => {
    const performance = await session.sql<Record<string, string | number | null>>(
      `select * from public.report_fleet_performance($1, $2::date, $3::date)`,
      [organizationId, FROM, TO],
    )
    const availability = await session.sql<Record<string, string | number | null>>(
      `select * from public.report_fleet_availability($1, $2::date, $3::date)`,
      [organizationId, FROM, TO],
    )
    return { performance, availability }
  })

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@catreport.test',
    fullName: 'Report Owner',
    organizationName: 'Report Agency',
  })
  ownerId = owner.userId!
  organizationId = owner.organizationId!
  await subscribe(organizationId)
  await db
    .sql(`update public.organization_settings set currency = 'USD' where organization_id = $1`, [
      organizationId,
    ])
    .catch(() => undefined)

  const other = await signUp(db, {
    email: 'owner@othercatreport.test',
    fullName: 'Other Owner',
    organizationName: 'Other Report Agency',
  })
  otherOrganizationId = other.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Cat','Report') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  // One class, two cars that were in service for very different lengths of the
  // window, so a mean of percentages and a vehicle-day weighting differ.
  const [category] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, code, display_order)
     values ($1,'Intermediate','INT',10) returning id`,
    [organizationId],
  )
  classId = category!.id

  longServing = await makeVehicle('CAT-LONG', '2040-01-01')
  shortServing = await makeVehicle('CAT-SHORT', '2045-03-25')
  unclassified = await makeVehicle('CAT-NONE', '2040-01-01')

  await db.sql(`update public.vehicles set category_id = $2 where id = any($1::uuid[])`, [
    [longServing, shortServing],
    classId,
  ])

  await hire(longServing, 6)
  await hire(longServing, 4)
  await hire(shortServing, 1)
  await hire(unclassified, 3)

  // Another agency with the same class name and its own fleet, so tenancy is
  // exercised rather than assumed.
  const otherVehicle = await makeVehicle('OTH-1', '2040-01-01', otherOrganizationId)
  const [otherCategory] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, display_order)
     values ($1,'Intermediate',10) returning id`,
    [otherOrganizationId],
  )
  await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
    otherVehicle,
    otherCategory!.id,
  ])
}, 240_000)

afterAll(async () => {
  await db?.close()
})

describe('the category totals are the vehicle totals, grouped', () => {
  it('reports one row per class the agency uses, plus Uncategorized', async () => {
    const rows = await byCategory()
    expect(rows.map((row) => row.category_name)).toEqual(['Intermediate', null])
  })

  it('counts every vehicle exactly once', async () => {
    const rows = await byCategory()
    const total = rows.reduce((sum, row) => sum + Number(row.vehicles), 0)
    const { performance } = await perVehicle()
    expect(total).toBe(performance.length)
  })

  it('reconciles every money column against the vehicle-level report', async () => {
    const rows = await byCategory()
    const { performance } = await perVehicle()

    interface Totals {
      rental_revenue_minor: number
      operating_contribution_minor: number
      direct_expense_minor: number
    }
    const expected = new Map<string | null, Totals>()
    const classOf = (vehicleId: string) => (vehicleId === unclassified ? null : classId)
    for (const vehicle of performance) {
      const key = classOf(String(vehicle.vehicle_id))
      const into: Totals = expected.get(key) ?? {
        rental_revenue_minor: 0,
        operating_contribution_minor: 0,
        direct_expense_minor: 0,
      }
      into.rental_revenue_minor += Number(vehicle.rental_revenue_minor)
      into.operating_contribution_minor += Number(vehicle.operating_contribution_minor)
      into.direct_expense_minor += Number(vehicle.direct_expense_minor)
      expected.set(key, into)
    }

    for (const row of rows) {
      const want = expected.get(row.category_id)
      expect(want).toBeDefined()
      expect(Number(row.rental_revenue_minor)).toBe(want!.rental_revenue_minor)
      expect(Number(row.operating_contribution_minor)).toBe(want!.operating_contribution_minor)
      expect(Number(row.direct_expense_minor)).toBe(want!.direct_expense_minor)
    }
  })

  it('reconciles the days against the availability report', async () => {
    const rows = await byCategory()
    const { availability } = await perVehicle()

    const sum = (ids: string[], column: string) =>
      availability
        .filter((row) => ids.includes(String(row.vehicle_id)))
        .reduce((total, row) => total + Number(row[column]), 0)

    const classRow = rows.find((row) => row.category_id === classId)!
    expect(Number(classRow.in_service_days)).toBeCloseTo(
      sum([longServing, shortServing], 'in_service_days'),
      6,
    )
    expect(Number(classRow.rented_days)).toBeCloseTo(
      sum([longServing, shortServing], 'rented_days'),
      6,
    )
    expect(Number(classRow.maintenance_days)).toBeCloseTo(
      sum([longServing, shortServing], 'maintenance_days'),
      6,
    )
    expect(Number(classRow.available_days)).toBeCloseTo(
      sum([longServing, shortServing], 'available_days'),
      6,
    )
  })

  it('keeps the fleet total intact across the classes', async () => {
    const rows = await byCategory()
    const { availability } = await perVehicle()
    const fleetDays = availability.reduce((total, row) => total + Number(row.in_service_days), 0)
    const categoryDays = rows.reduce((total, row) => total + Number(row.in_service_days), 0)
    expect(categoryDays).toBeCloseTo(fleetDays, 6)
  })
})

describe('utilisation is weighted by vehicle-days', () => {
  it('divides the summed hire days by the summed service days', async () => {
    const rows = await byCategory()
    const classRow = rows.find((row) => row.category_id === classId)!

    const expected = Math.round(
      Math.min(Number(classRow.rented_days) / Number(classRow.in_service_days), 1) * 10000,
    )
    expect(classRow.calendar_utilisation_bps).toBe(expected)
  })

  it('is not the average of the two vehicles percentages', async () => {
    const rows = await byCategory()
    const { availability } = await perVehicle()
    const classRow = rows.find((row) => row.category_id === classId)!

    const each = availability
      .filter((row) => [longServing, shortServing].includes(String(row.vehicle_id)))
      .map((row) => Number(row.calendar_utilisation_bps))
    const mean = Math.round(each.reduce((total, value) => total + value, 0) / each.length)

    // The fixture is built so the two genuinely differ; if they ever stop
    // differing this test is no longer testing anything and should be told so.
    expect(each).toHaveLength(2)
    expect(mean).not.toBe(classRow.calendar_utilisation_bps)
  })

  it('measures available utilisation against the days the vehicle could be hired', async () => {
    const rows = await byCategory()
    const classRow = rows.find((row) => row.category_id === classId)!
    const expected = Math.round(
      Math.min(Number(classRow.rented_days) / Number(classRow.available_days), 1) * 10000,
    )
    expect(classRow.available_utilisation_bps).toBe(expected)
  })
})

describe('reassigning a vehicle moves its figures and changes no total', () => {
  it('redistributes between the categories and leaves the fleet exactly where it was', async () => {
    /*
     * RC-UAT-004 and RC-UAT-014 together. Now that a reassignment actually
     * persists, the reporting consequence is worth asserting: a category is
     * a GROUPING, so moving a vehicle moves its figures from one row to
     * another and the fleet total must not move at all.
     *
     * The report groups by the category a vehicle carries NOW, for every
     * period -- there is no historical class attribution and none is
     * invented here. That is a disclosed product decision, and it is why
     * this test restates the past rather than asserting it was preserved.
     */
    const fleetTotals = (rows: Awaited<ReturnType<typeof byCategory>>) => ({
      vehicles: rows.reduce((sum, row) => sum + Number(row.vehicles), 0),
      revenue: rows.reduce((sum, row) => sum + Number(row.rental_revenue_minor), 0),
      contribution: rows.reduce((sum, row) => sum + Number(row.operating_contribution_minor), 0),
      expense: rows.reduce((sum, row) => sum + Number(row.direct_expense_minor), 0),
      inService: rows.reduce((sum, row) => sum + Number(row.in_service_days), 0),
      rented: rows.reduce((sum, row) => sum + Number(row.rented_days), 0),
    })

    const before = await byCategory()
    const beforeTotals = fleetTotals(before)
    const beforeClass = before.find((row) => row.category_id === classId)!

    const [premium] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name, code, display_order)
       values ($1,'Intermediate Plus','INTP',20) returning id`,
      [organizationId],
    )
    await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
      shortServing,
      premium!.id,
    ])

    try {
      const after = await byCategory()
      const afterTotals = fleetTotals(after)

      // Nothing about the fleet changed. A category carries no money of its
      // own, so there is none to create or destroy by regrouping.
      expect(afterTotals.vehicles).toBe(beforeTotals.vehicles)
      expect(afterTotals.revenue).toBe(beforeTotals.revenue)
      expect(afterTotals.contribution).toBe(beforeTotals.contribution)
      expect(afterTotals.expense).toBe(beforeTotals.expense)
      expect(afterTotals.inService).toBeCloseTo(beforeTotals.inService, 6)
      expect(afterTotals.rented).toBeCloseTo(beforeTotals.rented, 6)

      // And the figures moved, rather than being duplicated or dropped.
      const afterClass = after.find((row) => row.category_id === classId)!
      const afterPremium = after.find((row) => row.category_id === premium!.id)!
      expect(afterPremium).toBeDefined()
      expect(Number(afterClass.vehicles) + Number(afterPremium.vehicles)).toBe(
        Number(beforeClass.vehicles),
      )
      expect(
        Number(afterClass.rental_revenue_minor) + Number(afterPremium.rental_revenue_minor),
      ).toBe(Number(beforeClass.rental_revenue_minor))
      expect(Number(afterClass.rented_days) + Number(afterPremium.rented_days)).toBeCloseTo(
        Number(beforeClass.rented_days),
        6,
      )

      // The remaining class is now one vehicle, so its weighted utilisation
      // is that vehicle's own -- which is the point of weighting by
      // vehicle-days rather than averaging percentages.
      expect(Number(afterClass.vehicles)).toBe(1)
    } finally {
      // Put the fixture back, so the tests after this one read the fleet the
      // setup built rather than the one this test rearranged.
      await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
        shortServing,
        classId,
      ])
      await db.sql(`delete from public.vehicle_categories where id = $1`, [premium!.id])
    }
  })

  it('leaves a reassigned vehicle own figures untouched', async () => {
    // The vehicle-level report is the authority the category rows are
    // grouped from, and regrouping must not reach into it.
    const before = (await perVehicle()).performance.find(
      (row) => String(row.vehicle_id) === shortServing,
    )
    const [spare] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name, display_order)
       values ($1,'Temporary',30) returning id`,
      [organizationId],
    )
    await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
      shortServing,
      spare!.id,
    ])

    try {
      const after = (await perVehicle()).performance.find(
        (row) => String(row.vehicle_id) === shortServing,
      )
      expect(after).toEqual(before)
    } finally {
      await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
        shortServing,
        classId,
      ])
      await db.sql(`delete from public.vehicle_categories where id = $1`, [spare!.id])
    }
  })
})

describe('what it must not do', () => {
  it('reports Uncategorized explicitly rather than dropping it', async () => {
    const rows = await byCategory()
    const uncategorized = rows.find((row) => row.category_id === null)
    expect(uncategorized).toBeDefined()
    expect(Number(uncategorized!.vehicles)).toBe(1)
    expect(Number(uncategorized!.hires_completed)).toBeGreaterThan(0)
  })

  it('never reaches another agency fleet', async () => {
    const rows = await byCategory()
    const total = rows.reduce((sum, row) => sum + Number(row.vehicles), 0)
    // Three here; the other agency has one, under a class of the same name.
    expect(total).toBe(3)
  })

  it('refuses another agency identifier outright', async () => {
    await expect(byCategory(otherOrganizationId)).rejects.toThrow()
  })

  it('is not executable by anon', async () => {
    const [row] = await db.sql<{ allowed: boolean }>(
      `select has_function_privilege('anon','public.report_fleet_by_category(uuid, date, date)','execute') as allowed`,
    )
    expect(row!.allowed).toBe(false)
  })

  it('moves no vehicle price, because a category has none', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'report_fleet_by_category'
          and (pg_get_functiondef(p.oid) like '%daily_rate_minor%'
            or pg_get_functiondef(p.oid) like '%deposit_minor%')`,
    )
    expect(row!.n).toBe('0')
  })
})
