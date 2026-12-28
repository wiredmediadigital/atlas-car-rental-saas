// @vitest-environment node
/**
 * F-9, F-7 and F-6: a vehicle leaving the fleet, and what it did while it was
 * in it.
 *
 * THE INVARIANT THIS FILE EXISTS FOR, and it is the owner's: a disposal
 * records a fact and invents no accounting. Nothing here may post to a
 * ledger, apply depreciation, or produce a gain or loss. The report says what
 * the agency received and what it had paid, and the difference between the
 * two is the difference between two recorded figures — asserted below as
 * arithmetic, never as a result.
 *
 * The second half is about not measuring the same thing twice. The
 * availability report recomputes the denominator `report_fleet_performance`
 * uses, so the two are asserted to agree for the same window on the same
 * fixture. That is a stronger guarantee than sharing a helper: it checks the
 * answers.
 *
 * Types: this harness returns `bigint` as a JavaScript number and `numeric`
 * as a string.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let organizationId: string
let outsiderId: string

let seed = 0

type Disposal = {
  id: string
  vehicle_id: string
  method: string
  disposed_on: string
  proceeds_minor: number | null
  proceeds_currency: string | null
  reversed_at: string | null
  reversal_reason: string | null
}

async function makeVehicle(options: { acquiredOn?: string; priceMinor?: number } = {}) {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, acquired_on, acquisition_price_minor, acquisition_currency)
     values ($1,'Skoda','Octavia',$2,'EUR',10000,5000,
       ${options.acquiredOn ?? 'null'}, $3, ${options.priceMinor === undefined ? 'null' : `'EUR'`})
     returning id`,
    [organizationId, `FLEET-${seed}`, options.priceMinor ?? null],
  )
  return vehicle!.id
}

const dispose = (
  userId: string,
  vehicleId: string,
  overrides: { method?: string; on?: string; proceeds?: number | null } = {},
) =>
  db.asUser(userId, (session) =>
    session.sql<Disposal>(
      `select * from public.vehicle_dispose($1, $2::public.vehicle_disposal_method,
         (${overrides.on ?? 'current_date'})::date, $3,
         ${overrides.proceeds === null || overrides.proceeds === undefined ? 'null' : `'EUR'`},
         'Trade buyer', 'INV-1', null)`,
      [vehicleId, overrides.method ?? 'sold', overrides.proceeds ?? null],
    ),
  )

const vehicleRow = async (vehicleId: string) => {
  const [row] = await db.sql<{ status: string; archived_at: string | null }>(
    `select status::text, archived_at::text from public.vehicles where id = $1`,
    [vehicleId],
  )
  return row!
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@fleet.test',
    fullName: 'Fleet Owner',
    organizationName: 'Fleet Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@fleet.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const other = await signUp(db, {
    email: 'owner@fleet-other.test',
    organizationName: 'Other Fleet Agency',
  })
  outsiderId = other.userId
}, 600_000)

afterAll(async () => db?.close())

describe('retiring a vehicle', () => {
  it('records how it left, and takes it out of the fleet', async () => {
    const vehicleId = await makeVehicle()
    const [disposal] = await dispose(ownerId, vehicleId, { proceeds: 250_000 })

    expect(disposal!.method).toBe('sold')
    expect(disposal!.proceeds_minor).toBe(250_000)
    expect(disposal!.proceeds_currency).toBe('EUR')

    const after = await vehicleRow(vehicleId)
    expect(after.archived_at).not.toBeNull()
    expect(after.status).toBe('unavailable')
  })

  it('posts nothing to any ledger, which is the whole point', async () => {
    const vehicleId = await makeVehicle()
    const before = await db.sql<{ lines: number; payments: number; expenses: number }>(
      `select (select count(*) from public.rental_line_items)::int as lines,
              (select count(*) from public.payments)::int as payments,
              (select count(*) from public.expenses)::int as expenses`,
    )
    await dispose(ownerId, vehicleId, { proceeds: 999_999 })
    const after = await db.sql<{ lines: number; payments: number; expenses: number }>(
      `select (select count(*) from public.rental_line_items)::int as lines,
              (select count(*) from public.payments)::int as payments,
              (select count(*) from public.expenses)::int as expenses`,
    )
    expect(after[0]).toEqual(before[0])
  })

  it('refuses a vehicle still out on hire, and says which commitment', async () => {
    const vehicleId = await makeVehicle()
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Still','Out') returning id`,
      [organizationId],
    )
    await db.sql(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor)
       values ($1,$2,$3, now() - interval '1 day', now() + interval '2 days','EUR','active',5000,3,0,0)`,
      [organizationId, vehicleId, customer!.id],
    )

    await db.expectRejection(() => dispose(ownerId, vehicleId), /out on an active rental/i)
    expect((await vehicleRow(vehicleId)).archived_at).toBeNull()
  })

  it('refuses a vehicle a reservation still holds, and names the reservation', async () => {
    const vehicleId = await makeVehicle()
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Booked','Later') returning id`,
      [organizationId],
    )
    const [rental] = await db.sql<{ reference: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor)
       values ($1,$2,$3, now() + interval '10 days', now() + interval '13 days','EUR','reserved',5000,3,0,0)
       returning reference`,
      [organizationId, vehicleId, customer!.id],
    )

    const message = await db.expectRejection(() => dispose(ownerId, vehicleId), /still holds/i)
    expect(message).toContain(rental!.reference)
  })

  it('refuses a vehicle with maintenance still open, and names the job', async () => {
    const vehicleId = await makeVehicle()
    const [job] = await db.sql<{ reference: string }>(
      `insert into public.maintenance_records (organization_id, vehicle_id, reference, title,
         category, status, scheduled_start, currency, created_by)
       values ($1,$2,'MNT-OPEN','Clutch','mechanical_repair','scheduled', now() + interval '1 day','EUR',$3)
       returning reference`,
      [organizationId, vehicleId, ownerId],
    )

    const message = await db.expectRejection(
      () => dispose(ownerId, vehicleId),
      /still open on this vehicle/i,
    )
    expect(message).toContain(job!.reference)
  })

  it('refuses a disposal dated before the vehicle was acquired', async () => {
    const vehicleId = await makeVehicle({ acquiredOn: `current_date - 10` })
    await db.expectRejection(
      () => dispose(ownerId, vehicleId, { on: `current_date - 30` }),
      /before the vehicle was acquired/i,
    )
  })

  it('refuses a disposal dated in the future', async () => {
    const vehicleId = await makeVehicle()
    await db.expectRejection(
      () => dispose(ownerId, vehicleId, { on: `current_date + 30` }),
      /in the future/i,
    )
  })

  it('refuses a manager, because selling a car is not a shift decision', async () => {
    const vehicleId = await makeVehicle()
    await db.expectRejection(() => dispose(managerId, vehicleId), /not found/i)
    expect((await vehicleRow(vehicleId)).archived_at).toBeNull()
  })

  it('refuses another agency outright', async () => {
    const vehicleId = await makeVehicle()
    await db.expectRejection(() => dispose(outsiderId, vehicleId), /not found/i)
  })

  it('refuses a second disposal of the same vehicle', async () => {
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId, { proceeds: 100_000 })
    await db.expectRejection(() => dispose(ownerId, vehicleId), /already left the fleet/i)
  })

  it('accepts a write-off with no proceeds, which is not the same as none recorded', async () => {
    const vehicleId = await makeVehicle()
    const [disposal] = await dispose(ownerId, vehicleId, {
      method: 'written_off',
      proceeds: 0,
    })
    expect(disposal!.proceeds_minor).toBe(0)
    expect(disposal!.proceeds_currency).toBe('EUR')
  })
})

describe('bringing one back', () => {
  it('reverses the disposal, keeps it, and returns the vehicle to service', async () => {
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId, { proceeds: 10_000 })

    const [reversed] = await db.asUser(ownerId, (session) =>
      session.sql<Disposal>(
        `select * from public.vehicle_disposal_reverse($1, 'Recorded against the wrong car')`,
        [vehicleId],
      ),
    )
    expect(reversed!.reversed_at).not.toBeNull()
    expect(reversed!.reversal_reason).toBe('Recorded against the wrong car')

    const after = await vehicleRow(vehicleId)
    expect(after.archived_at).toBeNull()
    expect(after.status).toBe('available')

    // The record of the disposal is still there. It happened.
    const [kept] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.vehicle_disposals where vehicle_id = $1`,
      [vehicleId],
    )
    expect(kept!.n).toBe(1)
  })

  it('refuses a reversal with no reason', async () => {
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId)
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.vehicle_disposal_reverse($1, '   ')`, [vehicleId]),
        ),
      /Say why/i,
    )
  })

  it('lets a vehicle be retired again, and reads the history in order', async () => {
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId)
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.vehicle_disposal_reverse($1, 'Sale fell through')`, [vehicleId]),
    )
    await dispose(ownerId, vehicleId, { proceeds: 200_000 })

    const rows = await db.sql<{ reversed_at: string | null }>(
      `select reversed_at::text from public.vehicle_disposals
        where vehicle_id = $1 order by recorded_at`,
      [vehicleId],
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]!.reversed_at).not.toBeNull()
    expect(rows[1]!.reversed_at).toBeNull()
  })

  it('will not let a retired vehicle be un-archived by an ordinary update', async () => {
    // Otherwise a sold car comes back into the fleet with its disposal still
    // standing: both retired and available at once.
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId)

    await db.expectRejection(
      () => db.sql(`update public.vehicles set archived_at = null where id = $1`, [vehicleId]),
      /Reverse the disposal/i,
    )
  })
})

describe('what the disposal report says, and refuses to say', () => {
  it('reports proceeds, acquisition and their plain difference', async () => {
    const vehicleId = await makeVehicle({ acquiredOn: `current_date - 400`, priceMinor: 1_800_000 })
    await dispose(ownerId, vehicleId, { proceeds: 1_100_000 })

    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{
        proceeds_minor: number
        acquisition_price_minor: number
        proceeds_less_acquisition_minor: number | null
        days_held: number | null
        recorded_by_name: string | null
      }>(
        `select * from public.report_vehicle_disposals($1, current_date - 1, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicleId],
      ),
    )

    expect(row!.proceeds_minor).toBe(1_100_000)
    expect(row!.acquisition_price_minor).toBe(1_800_000)
    // A difference between two recorded figures. Not a loss: no depreciation
    // has been applied and nothing has been posted anywhere.
    expect(row!.proceeds_less_acquisition_minor).toBe(-700_000)
    expect(row!.days_held).toBe(400)
    expect(row!.recorded_by_name).toBe('Fleet Owner')
  })

  it('refuses to subtract across currencies, and leaves the difference empty', async () => {
    seed += 1
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, acquired_on, acquisition_price_minor, acquisition_currency)
       values ($1,'Skoda','Octavia',$2,'EUR',10000,5000, current_date - 100, 1000000, 'USD')
       returning id`,
      [organizationId, `FX-${seed}`],
    )
    await dispose(ownerId, vehicle!.id, { proceeds: 500_000 })

    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{ proceeds_less_acquisition_minor: number | null }>(
        `select * from public.report_vehicle_disposals($1, current_date - 1, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicle!.id],
      ),
    )
    expect(row!.proceeds_less_acquisition_minor).toBeNull()
  })

  it('leaves the difference empty when nobody recorded what it sold for', async () => {
    const vehicleId = await makeVehicle({ acquiredOn: `current_date - 50`, priceMinor: 900_000 })
    await dispose(ownerId, vehicleId, { proceeds: null })

    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{
        proceeds_minor: number | null
        proceeds_less_acquisition_minor: number | null
      }>(
        `select * from public.report_vehicle_disposals($1, current_date - 1, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicleId],
      ),
    )
    expect(row!.proceeds_minor).toBeNull()
    expect(row!.proceeds_less_acquisition_minor).toBeNull()
  })

  it('leaves a reversed disposal out of it', async () => {
    const vehicleId = await makeVehicle()
    await dispose(ownerId, vehicleId, { proceeds: 1_000 })
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.vehicle_disposal_reverse($1, 'Wrong car')`, [vehicleId]),
    )

    const rows = await db.asUser(ownerId, (session) =>
      session.sql(
        `select * from public.report_vehicle_disposals($1, current_date - 1, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicleId],
      ),
    )
    expect(rows).toHaveLength(0)
  })

  it('shows one agency nothing of another', async () => {
    await db.expectRejection(
      () =>
        db.asUser(outsiderId, (session) =>
          session.sql(
            `select * from public.report_vehicle_disposals($1, current_date - 1, current_date + 1)`,
            [organizationId],
          ),
        ),
      /./,
    )
  })
})

describe('availability and downtime', () => {
  /** A vehicle that was hired for four days and in the workshop for two. */
  async function fixture() {
    const vehicleId = await makeVehicle({ acquiredOn: `current_date - 365` })
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Avail','Case') returning id`,
      [organizationId],
    )
    await db.sql(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor)
       values ($1,$2,$3, now() - interval '20 days', now() - interval '16 days',
         'EUR','completed',5000,4,0,0)`,
      [organizationId, vehicleId, customer!.id],
    )
    await db.sql(
      `insert into public.maintenance_records (organization_id, vehicle_id, reference, title,
         category, status, actual_start, actual_completion, estimated_cost_minor, currency, created_by)
       values ($1,$2,$3,'Brakes','brake_service','completed',
         now() - interval '10 days', now() - interval '8 days', 30000,'EUR',$4)`,
      [organizationId, vehicleId, `MNT-${seed}`, ownerId],
    )
    return vehicleId
  }

  const availability = (vehicleId: string) =>
    db.asUser(ownerId, (session) =>
      session.sql<{
        in_service_days: string
        rented_days: string
        maintenance_days: string
        available_days: string
        calendar_utilisation_bps: number | null
        available_utilisation_bps: number | null
        maintenance_jobs: number
        maintenance_cost_minor: number
        maintenance_estimate_minor: number
      }>(
        `select * from public.report_fleet_availability($1, current_date - 30, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicleId],
      ),
    )

  it('counts the days in the workshop, and takes them out of what was available', async () => {
    const vehicleId = await fixture()
    const [row] = await availability(vehicleId)

    expect(Math.round(Number(row!.rented_days))).toBe(4)
    expect(Math.round(Number(row!.maintenance_days))).toBe(2)
    expect(Number(row!.available_days)).toBeCloseTo(
      Number(row!.in_service_days) - Number(row!.maintenance_days),
      5,
    )
    expect(row!.maintenance_jobs).toBe(1)
  })

  it('reports a higher utilisation against the days it could actually have earned', async () => {
    const vehicleId = await fixture()
    const [row] = await availability(vehicleId)

    expect(row!.available_utilisation_bps).toBeGreaterThan(row!.calendar_utilisation_bps!)
  })

  it('agrees with the fleet performance report about the same two measurements', async () => {
    /*
     * The denominator is written twice, in two functions. This is the thing
     * that stops them drifting: it compares the answers rather than the code.
     */
    const vehicleId = await fixture()
    const [availabilityRow] = await availability(vehicleId)
    const [performanceRow] = await db.asUser(ownerId, (session) =>
      session.sql<{ in_service_days: string; rented_days: string }>(
        `select in_service_days::text, rented_days::text
           from public.report_fleet_performance($1, current_date - 30, current_date + 1)
          where vehicle_id = $2`,
        [organizationId, vehicleId],
      ),
    )

    expect(Number(availabilityRow!.in_service_days)).toBeCloseTo(
      Number(performanceRow!.in_service_days),
      6,
    )
    expect(Number(availabilityRow!.rented_days)).toBeCloseTo(Number(performanceRow!.rented_days), 6)
  })

  it('does not count work that was only ever scheduled', async () => {
    const vehicleId = await makeVehicle({ acquiredOn: `current_date - 365` })
    await db.sql(
      `insert into public.maintenance_records (organization_id, vehicle_id, reference, title,
         category, status, scheduled_start, expected_completion, currency, created_by)
       values ($1,$2,$3,'Service','preventive','scheduled',
         now() - interval '5 days', now() - interval '3 days','EUR',$4)`,
      [organizationId, vehicleId, `SCHED-${seed}`, ownerId],
    )

    const [row] = await availability(vehicleId)
    expect(Number(row!.maintenance_days)).toBe(0)
    expect(row!.maintenance_jobs).toBe(0)
  })

  it('reports what was spent separately from what was estimated', async () => {
    const vehicleId = await fixture()
    const [job] = await db.sql<{ id: string }>(
      `select id from public.maintenance_records where vehicle_id = $1 limit 1`,
      [vehicleId],
    )
    const [category] = await db.sql<{ id: string }>(
      `insert into public.expense_categories (organization_id, name) values ($1, $2) returning id`,
      [organizationId, `Repairs ${seed}`],
    )
    await db.sql(
      `insert into public.expenses (organization_id, category_id, allocation, vehicle_id,
         maintenance_id, amount_minor, currency, incurred_on, status, description, created_by)
       values ($1,$2,'vehicle',$3,$4,41500,'EUR', current_date - 9,'recorded','New pads',$5)`,
      [organizationId, category!.id, vehicleId, job!.id, ownerId],
    )

    const [row] = await availability(vehicleId)
    expect(row!.maintenance_cost_minor).toBe(41_500)
    expect(row!.maintenance_estimate_minor).toBe(30_000)
  })

  it('is not readable by another agency', async () => {
    await db.expectRejection(
      () =>
        db.asUser(outsiderId, (session) =>
          session.sql(
            `select * from public.report_fleet_availability($1, current_date - 30, current_date + 1)`,
            [organizationId],
          ),
        ),
      /./,
    )
  })
})
