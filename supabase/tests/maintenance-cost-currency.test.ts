// @vitest-environment node
/**
 * MP-015 — a maintenance record's costs are in the record's currency
 * (20261203101400).
 *
 * THE DEFECT, STATED PRECISELY. `public.maintenance_actual_cost` sums
 * `amount_minor` over every linked cost and returns one `bigint`. Nothing
 * stopped those costs being in different currencies: `expenses.currency` is
 * `not null` with no tie to the agency or the vehicle, the expense form takes
 * a free-text three-letter code, and neither `maintenance_link_expense` nor
 * `app.guard_maintenance_expense_link` said anything about currency.
 *
 * So a repair with parts bought abroad and labour paid at home reported one
 * number that was neither amount. Reachable from the product's own screens.
 *
 * WHAT THE FIX IS, AND WHAT IT IS NOT. The record already declares a
 * currency, so the costs are held to it — which makes the existing `bigint`
 * correct by construction, changes no caller and converts nothing. There is
 * no exchange rate here and there is not meant to be: a rate needs a date and
 * a source this product does not have.
 *
 * THE CASES THAT MATTER MOST are the last three. A rebuild that added the
 * currency check and quietly dropped one of 20261128130000's three would pass
 * every test about currency and silently undo a previous remediation.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let vehicleId: string
let otherVehicleId: string
let categoryId: string

let seq = 0

function asOwner<T>(run: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

/** A maintenance record on `vehicleId`, in the currency given. */
async function record(currency = 'USD', vehicle?: string): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.maintenance_records
       (organization_id, vehicle_id, reference, title, category, currency, created_by)
     values ($1,$2,$3,'Panel work','bodywork_collision',$4::public.currency_code,$5)
     returning id`,
    [
      organizationId,
      vehicle ?? vehicleId,
      `MNT-${String(seq).padStart(4, '0')}`,
      currency,
      ownerId,
    ],
  )
  return row!.id
}

/** An unlinked vehicle cost. */
async function expense(
  options: { currency?: string; amountMinor?: number; vehicle?: string; allocation?: string } = {},
): Promise<string> {
  seq += 1
  const allocation = options.allocation ?? 'vehicle'
  const [row] = await db.sql<{ id: string }>(
    `insert into public.expenses
       (organization_id, category_id, allocation, vehicle_id, amount_minor, currency,
        incurred_on, description)
     values ($1,$2,$3::public.expense_allocation,$4,$5,$6::public.currency_code,
             '2050-03-10'::date,'Parts')
     returning id`,
    [
      organizationId,
      categoryId,
      allocation,
      allocation === 'vehicle' ? (options.vehicle ?? vehicleId) : null,
      options.amountMinor ?? 10_000,
      options.currency ?? 'USD',
    ],
  )
  return row!.id
}

function link(maintenanceId: string, expenseId: string) {
  return asOwner((session) =>
    session.sql(`select id from public.maintenance_link_expense($1, $2)`, [
      maintenanceId,
      expenseId,
    ]),
  )
}

async function actualCost(maintenanceId: string): Promise<number> {
  return asOwner(async (session) => {
    const [row] = await session.sql<{ cost: number }>(
      `select public.maintenance_actual_cost($1)::int as cost`,
      [maintenanceId],
    )
    return row!.cost
  })
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'mp015-owner@example.test',
    fullName: 'Mira Maintenance',
    organizationName: 'MP015 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'mp015-staff@example.test', fullName: 'Dana Desk' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  for (const [plate, slot] of [
    ['MP015-0001', 'a'],
    ['MP015-0002', 'b'],
  ] as const) {
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
       values ($1,'Skoda','Octavia',$2,'USD',5000,42000) returning id`,
      [organizationId, plate],
    )
    if (slot === 'a') vehicleId = vehicle!.id
    else otherVehicleId = vehicle!.id
  }

  const [category] = await db.sql<{ id: string }>(
    `select id from public.expense_categories where organization_id = $1 order by name limit 1`,
    [organizationId],
  )
  categoryId = category!.id
})

afterAll(async () => {
  await db?.close()
})

describe('a record and its costs share one currency', () => {
  it('links a cost in the record’s own currency', async () => {
    const maintenanceId = await record('USD')
    await link(maintenanceId, await expense({ currency: 'USD', amountMinor: 30_000 }))

    expect(await actualCost(maintenanceId)).toBe(30_000)
  })

  it('refuses a cost in another currency, and says which', async () => {
    const maintenanceId = await record('USD')
    const euros = await expense({ currency: 'EUR', amountMinor: 15_000 })

    await expect(link(maintenanceId, euros)).rejects.toThrow(/currency \(USD\), not EUR/i)
  })

  it('refuses it through the trigger as well as the function', async () => {
    const maintenanceId = await record('USD')
    const euros = await expense({ currency: 'EUR' })

    /*
     * Straight at the column, the way an ordinary expense edit would reach
     * it. The function's check is for the message; the trigger's is what
     * makes the data correct.
     */
    await expect(
      db.sql(`update public.expenses set maintenance_id = $1 where id = $2`, [
        maintenanceId,
        euros,
      ]),
    ).rejects.toThrow(/record's currency|currency \(USD\)/i)
  })

  it('refuses a linked cost being switched to another currency afterwards', async () => {
    const maintenanceId = await record('USD')
    const cost = await expense({ currency: 'USD' })
    await link(maintenanceId, cost)

    // Linking in the right currency and then editing it is the way round the
    // link-time check that a trigger exists to close.
    await expect(
      db.sql(`update public.expenses set currency = 'EUR' where id = $1`, [cost]),
    ).rejects.toThrow(/currency/i)
  })

  it('leaves the figure a single amount, whatever was attempted', async () => {
    const maintenanceId = await record('USD')
    await link(maintenanceId, await expense({ currency: 'USD', amountMinor: 20_000 }))
    await link(maintenanceId, await expense({ currency: 'USD', amountMinor: 5_000 }))

    const euros = await expense({ currency: 'EUR', amountMinor: 999_999 })
    await expect(link(maintenanceId, euros)).rejects.toThrow()

    // 25,000 and not 1,024,999. Before this migration the refused link would
    // have succeeded and the figure would have been the second number.
    expect(await actualCost(maintenanceId)).toBe(25_000)
  })

  it('still ignores a voided cost', async () => {
    const maintenanceId = await record('USD')
    const cost = await expense({ currency: 'USD', amountMinor: 8_000 })
    await link(maintenanceId, cost)
    await db.sql(`update public.expenses set status = 'voided', voided_at = now() where id = $1`, [
      cost,
    ])

    expect(await actualCost(maintenanceId)).toBe(0)
  })

  it('lets an agency keep records in different currencies', async () => {
    // The fix constrains a cost to ITS OWN record, not an agency to one
    // currency. A vehicle bought abroad can have its own.
    const dollars = await record('USD')
    const euros = await record('EUR', otherVehicleId)

    await link(dollars, await expense({ currency: 'USD', amountMinor: 11_000 }))
    await link(
      euros,
      await expense({ currency: 'EUR', amountMinor: 22_000, vehicle: otherVehicleId }),
    )

    expect(await actualCost(dollars)).toBe(11_000)
    expect(await actualCost(euros)).toBe(22_000)
  })
})

describe('the invariants the rebuild must not have dropped', () => {
  it('still refuses a cost on the wrong vehicle', async () => {
    const maintenanceId = await record('USD')
    const elsewhere = await expense({ currency: 'USD', vehicle: otherVehicleId })

    await expect(link(maintenanceId, elsewhere)).rejects.toThrow(/same vehicle/i)
  })

  it('still refuses an overhead cost', async () => {
    const maintenanceId = await record('USD')
    const overhead = await expense({ currency: 'USD', allocation: 'overhead' })

    await expect(link(maintenanceId, overhead)).rejects.toThrow(/vehicle expense/i)
  })

  it('still refuses moving a linked cost straight to another record', async () => {
    const first = await record('USD')
    const second = await record('USD')
    const cost = await expense({ currency: 'USD' })
    await link(first, cost)

    await expect(
      db.sql(`update public.expenses set maintenance_id = $1 where id = $2`, [second, cost]),
    ).rejects.toThrow(/already attached|Unlink it first/i)
  })

  it('still refuses attaching new work to a cancelled record', async () => {
    const maintenanceId = await record('USD')
    await db.sql(`update public.maintenance_records set status = 'cancelled' where id = $1`, [
      maintenanceId,
    ])

    await expect(link(maintenanceId, await expense({ currency: 'USD' }))).rejects.toThrow(
      /cancelled/i,
    )
  })

  it('is still a manager’s decision', async () => {
    const maintenanceId = await record('USD')
    const cost = await expense({ currency: 'USD' })

    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select id from public.maintenance_link_expense($1, $2)`, [
          maintenanceId,
          cost,
        ]),
      ),
    ).rejects.toThrow()
  })
})

describe('what the existing data is told about itself', () => {
  it('reports a wrong-currency link rather than rewriting it', async () => {
    const maintenanceId = await record('USD')
    const cost = await expense({ currency: 'USD' })
    await link(maintenanceId, cost)

    /*
     * Forced past the trigger the only way anything can be: as the table
     * owner, with the trigger disabled, standing in for a row that predates
     * the rule. Nothing in the product can produce this any more.
     */
    await db.sql(`alter table public.expenses disable trigger expenses_guard_maintenance_link`)
    await db.sql(`update public.expenses set currency = 'EUR' where id = $1`, [cost])
    await db.sql(`alter table public.expenses enable trigger expenses_guard_maintenance_link`)

    const [row] = await db.sql<{ anomaly: string; expense_id: string }>(
      `select anomaly, expense_id from app.maintenance_expense_anomalies where expense_id = $1`,
      [cost],
    )
    expect(row?.anomaly).toBe('wrong currency')

    // Reported, not corrected. What an inconsistent financial record should
    // have said is the owner's decision.
    const [unchanged] = await db.sql<{ currency: string; maintenance_id: string | null }>(
      `select currency, maintenance_id from public.expenses where id = $1`,
      [cost],
    )
    expect(unchanged!.currency).toBe('EUR')
    expect(unchanged!.maintenance_id).toBe(maintenanceId)
  })

  it('keeps the anomalies view out of every client’s reach', async () => {
    const [row] = await db.sql<{ anon: boolean; staff: boolean }>(
      `select has_table_privilege('anon','app.maintenance_expense_anomalies','select') as anon,
              has_table_privilege('authenticated','app.maintenance_expense_anomalies','select') as staff`,
    )
    expect(row!.anon).toBe(false)
    expect(row!.staff).toBe(false)
  })
})
