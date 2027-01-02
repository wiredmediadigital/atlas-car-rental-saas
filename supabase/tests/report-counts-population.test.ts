// @vitest-environment node
/**
 * Two counts that did not say which population they were counting.
 *
 * RD-UAT-001 and RD-UAT-006, owner UAT 2027-01-01, remediated in
 * `20270223100000_report_counts_say_which_population.sql`.
 *
 *   1. `customer_rental_summary` could count a customer's rentals and could
 *      not say how many of them were contracts, so the Activity tab reported
 *      seven for a customer the Overview tab reported six for. Drafts are
 *      rentals and quotations are not obligations; both facts are now
 *      available from one read.
 *
 *   2. `report_fleet_by_category` summed `hires_started`, `hires_completed`,
 *      `distance_units` and every day column over rows that the per-vehicle
 *      reports repeat PER CURRENCY, so a vehicle that traded in two counted
 *      its own hires and its own days twice. The money columns are genuinely
 *      per currency and are summed over every row, as they always were.
 *
 * The second is checked the way the rest of that report is checked: against
 * the per-vehicle reports over the same window, rather than against figures
 * written into the test. A test that restated the expected totals would pass
 * while the two reports disagreed with each other.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

const FROM = '2046-05-01'
const TO = '2046-06-01'

let db: TestDatabase
let ownerId: string
let organizationId: string
let otherOrganizationId: string
let otherCustomerId: string
let customerId: string
let emptyCustomerId: string
let fleetCustomerId: string
let twoCurrencyVehicle: string
let plainVehicle: string
let classId: string

function asOwner<T>(run: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

interface SummaryRow {
  rental_count: string
  completed_count: string
  cancelled_count: string
  draft_count: string
  contract_count: string
}

const summaryOf = (id: string) =>
  asOwner((session) =>
    session.sql<SummaryRow>(`select * from public.customer_rental_summary($1)`, [id]),
  )

interface CategoryRow {
  category_id: string | null
  vehicles: string
  hires_started: string
  hires_completed: string
  distance_units: string
  in_service_days: string
  rented_days: string
  available_days: string
  maintenance_days: string
  rental_revenue_minor: string
  direct_expense_minor: string
  currency_conflict: boolean
}

const byCategory = () =>
  asOwner((session) =>
    session.sql<CategoryRow>(
      `select * from public.report_fleet_by_category($1, $2::date, $3::date)`,
      [organizationId, FROM, TO],
    ),
  )

async function rental(
  vehicle: string,
  customer: string,
  status: string,
  startsAt: string,
  endsAt: string,
  currency = 'USD',
): Promise<void> {
  await db.sql(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,$6,$7::public.rental_status,
             3000,2,0,0,'daily')`,
    [organizationId, vehicle, customer, startsAt, endsAt, currency, status],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@population.test',
    fullName: 'Population Owner',
    organizationName: 'Population Agency',
  })
  ownerId = owner.userId!
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'owner@otherpopulation.test',
    fullName: 'Other Owner',
    organizationName: 'Other Population Agency',
  })
  otherOrganizationId = other.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Oliver','Brooks') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [empty] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Never','Hired') returning id`,
    [organizationId],
  )
  emptyCustomerId = empty!.id

  const [fleetCustomer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Fleet','Hirer') returning id`,
    [organizationId],
  )
  fleetCustomerId = fleetCustomer!.id

  const [stranger] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Somebody','Else') returning id`,
    [otherOrganizationId],
  )
  otherCustomerId = stranger!.id

  const [one] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, acquired_on)
     values ($1,'Skoda','Octavia','POP-1','USD',0,3000,'daily','2040-01-01') returning id`,
    [organizationId],
  )
  twoCurrencyVehicle = one!.id

  const [two] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, acquired_on)
     values ($1,'Skoda','Fabia','POP-2','USD',0,3000,'daily','2040-01-01') returning id`,
    [organizationId],
  )
  plainVehicle = two!.id

  const [category] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, code, display_order)
     values ($1,'Compact','CMP',10) returning id`,
    [organizationId],
  )
  classId = category!.id
  await db.sql(`update public.vehicles set category_id = $2 where id = any($1::uuid[])`, [
    [twoCurrencyVehicle, plainVehicle],
    classId,
  ])

  // Six contracts and one quotation, which is exactly the shape the owner saw.
  await rental(plainVehicle, customerId, 'draft', '2046-05-02T09:00:00Z', '2046-05-04T09:00:00Z')
  await rental(plainVehicle, customerId, 'reserved', '2046-05-06T09:00:00Z', '2046-05-08T09:00:00Z')
  await rental(plainVehicle, customerId, 'active', '2046-05-10T09:00:00Z', '2046-05-12T09:00:00Z')
  await rental(
    plainVehicle,
    customerId,
    'cancelled',
    '2046-05-14T09:00:00Z',
    '2046-05-16T09:00:00Z',
  )
  for (const day of [18, 20, 22]) {
    await rental(
      plainVehicle,
      customerId,
      'completed',
      `2046-05-${day}T09:00:00Z`,
      `2046-05-${day + 2}T09:00:00Z`,
    )
  }

  // Two hires on the vehicle that will carry two currencies, so its repeated
  // rows have something to double.
  await rental(
    twoCurrencyVehicle,
    fleetCustomerId,
    'completed',
    '2046-05-03T09:00:00Z',
    '2046-05-05T09:00:00Z',
  )
  await rental(
    twoCurrencyVehicle,
    fleetCustomerId,
    'completed',
    '2046-05-09T09:00:00Z',
    '2046-05-11T09:00:00Z',
  )

  /*
   * THE CONDITION THAT CAUSED THE DOUBLE COUNT. `report_fleet_performance`
   * emits one row per vehicle and currency, and a currency enters that set
   * from a payment, a cost, a financing instalment or an outstanding balance.
   * Two recorded costs in two currencies is the smallest way to put a second
   * row against one car.
   */
  const [expenseCategory] = await db.sql<{ id: string }>(
    `insert into public.expense_categories (organization_id, name)
     values ($1,'Workshop') returning id`,
    [organizationId],
  )
  for (const [currency, amount] of [
    ['USD', 5_000],
    ['EUR', 7_000],
  ] as const) {
    await db.sql(
      `insert into public.expenses (organization_id, category_id, allocation, vehicle_id,
         amount_minor, currency, incurred_on, status, description, created_by)
       values ($1,$2,'vehicle',$3,$4,$5,'2046-05-07'::date,'recorded','Pads',$6)`,
      [organizationId, expenseCategory!.id, twoCurrencyVehicle, amount, currency, ownerId],
    )
  }
}, 240_000)

afterAll(async () => {
  await db?.close()
})

describe('a customer rental summary says how many of the rentals are contracts', () => {
  it('counts drafts in the rental total, as it always did', async () => {
    const [row] = await summaryOf(customerId)
    expect(Number(row!.rental_count)).toBe(7)
  })

  it('counts the quotations separately', async () => {
    const [row] = await summaryOf(customerId)
    expect(Number(row!.draft_count)).toBe(1)
  })

  it('reports the contracts, which is the figure the Overview tab shows', async () => {
    const [row] = await summaryOf(customerId)
    expect(Number(row!.contract_count)).toBe(6)
  })

  it('keeps contracts and drafts adding up to the rental total', async () => {
    const [row] = await summaryOf(customerId)
    expect(Number(row!.contract_count) + Number(row!.draft_count)).toBe(Number(row!.rental_count))
  })

  it('still counts the completed and the cancelled it always counted', async () => {
    const [row] = await summaryOf(customerId)
    expect(Number(row!.completed_count)).toBe(3)
    expect(Number(row!.cancelled_count)).toBe(1)
  })

  it('reports nought rather than nothing for a customer who has never hired', async () => {
    const [row] = await summaryOf(emptyCustomerId)
    expect(Number(row!.rental_count)).toBe(0)
    expect(Number(row!.draft_count)).toBe(0)
    expect(Number(row!.contract_count)).toBe(0)
  })

  it('still refuses another agency customer indistinguishably from one that does not exist', async () => {
    await expect(summaryOf(otherCustomerId)).rejects.toThrow(/Customer not found/)
    await expect(summaryOf('00000000-0000-0000-0000-000000000000')).rejects.toThrow(
      /Customer not found/,
    )
  })

  it('is not executable by anon, and is not security definer', async () => {
    const [row] = await db.sql<{ anon: boolean; definer: boolean }>(
      `select has_function_privilege('anon','public.customer_rental_summary(uuid)','execute') as anon,
              (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname='public' and p.proname='customer_rental_summary') as definer`,
    )
    expect(row!.anon).toBe(false)
    expect(row!.definer).toBe(false)
  })
})

describe('a class counts each vehicle once, whatever currencies it traded in', () => {
  it('has a vehicle the per-vehicle report really does report twice', async () => {
    const rows = await asOwner((session) =>
      session.sql<{ vehicle_id: string; currency: string }>(
        `select vehicle_id, currency from public.report_fleet_performance($1,$2::date,$3::date)
          where vehicle_id = $4`,
        [organizationId, FROM, TO, twoCurrencyVehicle],
      ),
    )
    // Without this, the rest of this block would pass on any implementation.
    expect(rows).toHaveLength(2)
  })

  it('counts two vehicles in the class, not three', async () => {
    const [row] = await byCategory()
    expect(Number(row!.vehicles)).toBe(2)
  })

  it('counts the hires started once, against the per-vehicle report', async () => {
    const perVehicle = await asOwner((session) =>
      session.sql<{ vehicle_id: string; hires_started: string; hires_completed: string }>(
        `select distinct vehicle_id, hires_started, hires_completed
           from public.report_fleet_performance($1,$2::date,$3::date)`,
        [organizationId, FROM, TO],
      ),
    )
    const started = perVehicle.reduce((total, row) => total + Number(row.hires_started), 0)
    const completed = perVehicle.reduce((total, row) => total + Number(row.hires_completed), 0)

    const [row] = await byCategory()
    expect(Number(row!.hires_started)).toBe(started)
    expect(Number(row!.hires_completed)).toBe(completed)
  })

  it('counts the days once, against the availability report', async () => {
    const perVehicle = await asOwner((session) =>
      session.sql<Record<string, string>>(
        `select distinct vehicle_id, in_service_days, rented_days, maintenance_days, available_days
           from public.report_fleet_availability($1,$2::date,$3::date)`,
        [organizationId, FROM, TO],
      ),
    )
    const sum = (key: string) => perVehicle.reduce((total, row) => total + Number(row[key]), 0)

    const [row] = await byCategory()
    expect(Number(row!.in_service_days)).toBeCloseTo(sum('in_service_days'), 6)
    expect(Number(row!.rented_days)).toBeCloseTo(sum('rented_days'), 6)
    expect(Number(row!.available_days)).toBeCloseTo(sum('available_days'), 6)
    expect(Number(row!.maintenance_days)).toBeCloseTo(sum('maintenance_days'), 6)
  })

  it('still sums the money over every currency row, because that is what money is', async () => {
    const perVehicle = await asOwner((session) =>
      session.sql<{ direct_expense_minor: string; rental_revenue_minor: string }>(
        `select direct_expense_minor, rental_revenue_minor
           from public.report_fleet_performance($1,$2::date,$3::date)`,
        [organizationId, FROM, TO],
      ),
    )
    const cost = perVehicle.reduce((total, row) => total + Number(row.direct_expense_minor), 0)

    const [row] = await byCategory()
    // $50.00 and €70.00 recorded against one car: both are still reported.
    expect(Number(row!.direct_expense_minor)).toBe(cost)
    expect(Number(row!.direct_expense_minor)).toBe(12_000)
  })

  it('says the class cannot be added up honestly, because it spans two currencies', async () => {
    const [row] = await byCategory()
    expect(row!.currency_conflict).toBe(true)
  })

  it('is not executable by anon', async () => {
    const [row] = await db.sql<{ anon: boolean }>(
      `select has_function_privilege(
         'anon','public.report_fleet_by_category(uuid, date, date)','execute') as anon`,
    )
    expect(row!.anon).toBe(false)
  })
})
