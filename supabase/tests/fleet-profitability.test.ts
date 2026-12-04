// @vitest-environment node
/**
 * WP8 — Fleet Profitability and Reporting (20261203100900).
 *
 * TWO THINGS ARE ESTABLISHED HERE, and both are about a report being
 * incomplete rather than visibly wrong, which is the harder failure to catch.
 *
 * DISTANCE REVENUE, COUNTED ONCE. A rental billed up front carries an
 * `estimate` line and, after return, a signed `reconciliation` line for the
 * difference. They are two rows of ONE charge. The work package is explicit
 * that the actual distance charge must never be added on top of the estimated
 * one, and names the figure that would result if it were. The case below
 * asserts the right answer and, separately, asserts the forbidden one is not
 * produced — because "it equals 136.50" and "it is not 214.50" fail
 * differently when somebody changes the arithmetic.
 *
 * MP-006, CLOSED. `expenses` had no `incident_id`, so a cost that never
 * became maintenance work could not be attributed to the incident it came
 * from at all. It can now — and the risk that creates is double counting,
 * because a cost can reach one incident by two routes at once. The cases
 * below count expenses, not routes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string
let vehicleId: string
let otherVehicleId: string
let categoryId: string

let otherOwnerId: string
let otherOrganizationId: string
let otherVehicleElsewhere: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000

/** Every contract in this file starts inside this window. */
const FROM = '2045-03-01'
const TO = '2045-04-01'
let cursor = Date.UTC(2045, 2, 2, 9, 0, 0)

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

interface HireOptions {
  readonly vehicle?: string
  readonly upfront?: boolean
  readonly dailyRateMinor?: number
  readonly distanceRateMinor?: number
}

async function hire(options: HireOptions = {}): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
        pricing_model, distance_rate_minor, distance_unit, distance_billing)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','completed',
             $6,3,0,0,'daily_distance'::public.rental_pricing_model,$7,'km',
             $8::public.rental_distance_billing)
     returning id`,
    [
      organizationId,
      options.vehicle ?? vehicleId,
      customerId,
      period.startsAt,
      period.endsAt,
      options.dailyRateMinor ?? 2_400,
      options.distanceRateMinor ?? 195,
      options.upfront ? 'upfront_estimate' : 'on_return',
    ],
  )
  return row!.id
}

async function line(
  rentalId: string,
  kind: string,
  amountMinor: number,
  quantity: number,
  role: string | null = null,
): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order, distance_role)
     values ($1,$2,$3::public.rental_charge_kind,'Charge',$4,$5,$6,'USD',true,$7,
             $8::public.rental_distance_role)
     returning id`,
    [
      organizationId,
      rentalId,
      kind,
      quantity,
      quantity === 0 ? amountMinor : Math.round(amountMinor / quantity),
      amountMinor,
      seq,
      role,
    ],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
  return row!.id
}

interface DistanceRow {
  registration_plate: string
  distance_revenue_minor: number
  hire_revenue_minor: number
  billed_units: number
  estimated_minor: number
  reconciled_minor: number
  upfront_contracts: number
  contracts: number
}

async function distanceRevenue(plate?: string): Promise<DistanceRow | undefined> {
  return asOwner(async (session) => {
    const rows = await session.sql<DistanceRow>(
      `select registration_plate,
              distance_revenue_minor::int as distance_revenue_minor,
              hire_revenue_minor::int as hire_revenue_minor,
              billed_units::int as billed_units,
              estimated_minor::int as estimated_minor,
              reconciled_minor::int as reconciled_minor,
              upfront_contracts::int as upfront_contracts,
              contracts::int as contracts
         from public.report_distance_revenue($1, $2::date, $3::date)`,
      [organizationId, FROM, TO],
    )
    return plate ? rows.find((row) => row.registration_plate === plate) : rows[0]
  })
}

/** What one incident cost, in one currency. Nought when nothing is attributed. */
async function incidentCost(incidentId: string, currency = 'USD'): Promise<number> {
  return asOwner(async (session) => {
    const rows = await session.sql<{ currency: string; amount: number }>(
      `select currency, amount_minor::int as amount from public.incident_cost($1)`,
      [incidentId],
    )
    return rows.find((row) => row.currency === currency)?.amount ?? 0
  })
}

async function makeIncident(vehicle = vehicleId, org = organizationId, reporter = ownerId) {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.incidents
       (organization_id, reference, incident_type, vehicle_id, description, reported_by)
     values ($1, $2, 'accident', $3, 'Kerbed the nearside wheel', $4)
     returning id`,
    [org, `INC-${String(seq).padStart(4, '0')}`, vehicle, reporter],
  )
  return row!.id
}

async function cost(options: {
  amountMinor: number
  incidentId?: string | null
  maintenanceId?: string | null
  allocation?: string
  vehicle?: string | null
  rentalId?: string | null
  status?: string
}): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.expenses
       (organization_id, category_id, allocation, vehicle_id, rental_id, amount_minor,
        currency, incurred_on, description, incident_id, maintenance_id, status, voided_at)
     values ($1,$2,$3::public.expense_allocation,$4,$5,$6,'USD','2045-03-10'::date,
             'Incident cost',$7,$8,$9::public.expense_status,
             case when $9 = 'voided' then now() end)
     returning id`,
    [
      organizationId,
      categoryId,
      options.allocation ?? 'vehicle',
      'vehicle' in options ? options.vehicle : vehicleId,
      options.rentalId ?? null,
      options.amountMinor,
      options.incidentId ?? null,
      options.maintenanceId ?? null,
      options.status ?? 'recorded',
    ],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp8-owner@example.test',
    fullName: 'Petra Profit',
    organizationName: 'WP8 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'wp8-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP8 Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  await subscribe(organizationId)
  await subscribe(otherOrganizationId)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Noor','Haddad') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  for (const [plate, target] of [
    ['WP8-0001', 'a'],
    ['WP8-0002', 'b'],
  ] as const) {
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
       values ($1,'Mazda','Mazda3',$2,'USD',2400,42000) returning id`,
      [organizationId, plate],
    )
    if (target === 'a') vehicleId = vehicle!.id
    else otherVehicleId = vehicle!.id
  }

  const [elsewhere] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
     values ($1,'Mazda','Mazda3','WP8-9999','USD',2400,10000) returning id`,
    [otherOrganizationId],
  )
  otherVehicleElsewhere = elsewhere!.id

  const [category] = await db.sql<{ id: string }>(
    `select id from public.expense_categories
      where organization_id = $1 order by name limit 1`,
    [organizationId],
  )
  categoryId = category!.id
})

afterAll(async () => {
  await db?.close()
})

describe('distance revenue', () => {
  it('reports a hire that settled its distance at return', async () => {
    const rentalId = await hire()
    await line(rentalId, 'base_rental', 7_200, 3)
    await line(rentalId, 'distance', 13_650, 70, 'actual')

    const row = await distanceRevenue('WP8-0001')
    expect(row?.distance_revenue_minor).toBe(13_650)
    expect(row?.hire_revenue_minor).toBe(7_200)
    expect(row?.billed_units).toBe(70)
    expect(row?.contracts).toBe(1)
  })

  it('counts an estimate and its settlement as ONE charge, never as two', async () => {
    // The work package's own figures: 40 km estimated at 1.95, settled at 70.
    const rentalId = await hire({ vehicle: otherVehicleId, upfront: true })
    await line(rentalId, 'base_rental', 7_200, 3)
    await line(rentalId, 'distance', 7_800, 40, 'estimate')
    await line(rentalId, 'distance', 5_850, 30, 'reconciliation')

    const row = await distanceRevenue('WP8-0002')

    // 70 km at 1.95 — the whole charge, once.
    expect(row?.distance_revenue_minor).toBe(13_650)

    // And emphatically NOT the estimate plus a full actual figure. That sum
    // is the defect §18 names by amount, and it fails differently from the
    // assertion above if somebody changes the arithmetic.
    expect(row?.distance_revenue_minor).not.toBe(21_450)

    expect(row?.estimated_minor).toBe(7_800)
    expect(row?.reconciled_minor).toBe(5_850)
    expect(row?.upfront_contracts).toBe(1)
  })

  it('lets a reversal cancel what it reverses, with no filter to keep in step', async () => {
    const rentalId = await hire()
    await line(rentalId, 'base_rental', 7_200, 3)
    const charge = await line(rentalId, 'distance', 3_900, 20, 'actual')

    const before = (await distanceRevenue('WP8-0001'))!.distance_revenue_minor

    await asOwner((session) =>
      session.sql(`select public.rental_reverse_charge($1, 'Odometer misread')`, [charge]),
    )

    const after = (await distanceRevenue('WP8-0001'))!.distance_revenue_minor
    expect(after).toBe(before - 3_900)
  })

  it('refuses another agency outright, rather than answering with nothing', async () => {
    await expect(
      db.asUser(otherOwnerId, (session) =>
        session.sql(`select 1 from public.report_distance_revenue($1, $2::date, $3::date)`, [
          organizationId,
          FROM,
          TO,
        ]),
      ),
    ).rejects.toThrow()
  })

  it('grants anon nothing', async () => {
    const [row] = await db.sql<{ granted: boolean }>(
      `select has_function_privilege(
                'anon','public.report_distance_revenue(uuid, date, date)','execute'
              ) as granted`,
    )
    expect(row!.granted).toBe(false)
  })
})

describe('MP-006 — what an incident cost', () => {
  it('counts a cost linked straight to the incident, which was impossible before', async () => {
    const incidentId = await makeIncident()
    await cost({ amountMinor: 45_000, incidentId })

    expect(await incidentCost(incidentId)).toBe(45_000)
  })

  it('still counts a cost that came through maintenance work', async () => {
    const incidentId = await makeIncident()
    seq += 1
    const [record] = await db.sql<{ id: string }>(
      `insert into public.maintenance_records
         (organization_id, vehicle_id, reference, title, category, currency,
          incident_id, created_by)
       values ($1,$2,$3,'Panel work','bodywork_collision','USD',$4,$5)
       returning id`,
      [organizationId, vehicleId, `MNT-${String(seq).padStart(4, '0')}`, incidentId, ownerId],
    )
    await cost({ amountMinor: 30_000, maintenanceId: record!.id })

    expect(await incidentCost(incidentId)).toBe(30_000)
  })

  it('counts a cost reachable BOTH ways exactly once', async () => {
    const incidentId = await makeIncident()
    seq += 1
    const [record] = await db.sql<{ id: string }>(
      `insert into public.maintenance_records
         (organization_id, vehicle_id, reference, title, category, currency,
          incident_id, created_by)
       values ($1,$2,$3,'Panel work','bodywork_collision','USD',$4,$5)
       returning id`,
      [organizationId, vehicleId, `MNT-${String(seq).padStart(4, '0')}`, incidentId, ownerId],
    )
    // Linked directly AND raised against the maintenance record from the same
    // incident. Counting paths rather than expenses would report 50,000.
    await cost({ amountMinor: 25_000, incidentId, maintenanceId: record!.id })

    expect(await incidentCost(incidentId)).toBe(25_000)
  })

  it('never adds two currencies together', async () => {
    const incidentId = await makeIncident()
    await cost({ amountMinor: 20_000, incidentId })
    await db.sql(
      `insert into public.expenses
         (organization_id, category_id, allocation, vehicle_id, amount_minor,
          currency, incurred_on, description, incident_id)
       values ($1,$2,'vehicle',$3,15000,'EUR','2045-03-11'::date,'Excess abroad',$4)`,
      [organizationId, categoryId, vehicleId, incidentId],
    )

    const rows = await asOwner((session) =>
      session.sql<{ currency: string; amount_minor: number }>(
        `select currency, amount_minor::int as amount_minor from public.incident_cost($1)`,
        [incidentId],
      ),
    )

    // Two rows, not one figure of 35,000. An excess paid in euros and a third
    // party settled in dollars are both costs of the same accident, and their
    // sum is not a number anybody can use.
    expect(rows).toHaveLength(2)
    expect(rows.find((row) => row.currency === 'USD')?.amount_minor).toBe(20_000)
    expect(rows.find((row) => row.currency === 'EUR')?.amount_minor).toBe(15_000)
  })

  it('counts a voided cost nowhere', async () => {
    const incidentId = await makeIncident()
    await cost({ amountMinor: 18_000, incidentId, status: 'voided' })

    expect(await incidentCost(incidentId)).toBe(0)
  })
})

describe('the link the interface has to be able to show', () => {
  it('carries the incident onto the expense ledger', async () => {
    const incidentId = await makeIncident()
    const expenseId = await cost({ amountMinor: 9_000, incidentId })

    const row = await asOwner(async (session) => {
      const [found] = await session.sql<{
        incident_id: string | null
        incident_reference: string | null
      }>(`select incident_id, incident_reference from public.expense_ledger where id = $1`, [
        expenseId,
      ])
      return found!
    })

    // Enforcing an invariant the interface cannot show is how a correct
    // database earns a reputation for being broken. 20261128130000 learned
    // that about maintenance; this is the same lesson, applied first.
    expect(row.incident_id).toBe(incidentId)
    expect(row.incident_reference).not.toBeNull()
  })
})

describe('what the incident link refuses', () => {
  it('refuses another agency’s incident', async () => {
    const elsewhere = await makeIncident(otherVehicleElsewhere, otherOrganizationId, otherOwnerId)

    await expect(cost({ amountMinor: 1_000, incidentId: elsewhere })).rejects.toThrow(
      /not this agency/i,
    )
  })

  it('refuses an overhead cost, because an incident happened to a vehicle', async () => {
    const incidentId = await makeIncident()

    await expect(
      cost({ amountMinor: 1_000, incidentId, allocation: 'overhead', vehicle: null }),
    ).rejects.toThrow(/belongs to the vehicle/i)
  })

  it('refuses a cost against a different vehicle', async () => {
    const incidentId = await makeIncident()

    await expect(cost({ amountMinor: 1_000, incidentId, vehicle: otherVehicleId })).rejects.toThrow(
      /not against the vehicle/i,
    )
  })

  it('refuses an edit that would move a linked cost off the vehicle', async () => {
    const incidentId = await makeIncident()
    const expenseId = await cost({ amountMinor: 5_000, incidentId })

    await expect(
      db.sql(`update public.expenses set vehicle_id = $1 where id = $2`, [
        otherVehicleId,
        expenseId,
      ]),
    ).rejects.toThrow(/not against the vehicle/i)
  })
})
