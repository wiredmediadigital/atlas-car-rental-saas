// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let userId: string
let organizationId: string
let vehicleOne: string
let vehicleTwo: string
let driverId: string

async function rental(vehicleId: string, startsAt: string, endsAt: string): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'draft')
     returning id`,
    [organizationId, vehicleId, driverId, startsAt, endsAt],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [organizationId, row!.id, driverId],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const account = await signUp(db, {
    email: 'driver-availability-owner@test.local',
    fullName: 'Driver Availability Owner',
    organizationName: 'Driver Availability Organization',
    currency: 'EUR',
  })
  userId = account.userId
  organizationId = account.organizationId!

  const vehicles = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'One', 'DRV-A', 'EUR', 1000),
            ($1, 'Test', 'Two', 'DRV-B', 'EUR', 1000)
     returning id`,
    [organizationId],
  )
  vehicleOne = vehicles[0]!.id
  vehicleTwo = vehicles[1]!.id
  const [driver] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Driver', 'Conflict') returning id`,
    [organizationId],
  )
  driverId = driver!.id
})

afterAll(async () => db?.close())

describe('driver availability commitments', () => {
  it('rejects overlapping reserved assignments while allowing the half-open boundary', async () => {
    const first = await rental(vehicleOne, '2035-01-01 10:00+00', '2035-01-03 10:00+00')
    await db.sql(`select public.rental_confirm($1)`, [first])

    const overlap = await rental(vehicleTwo, '2035-01-02 10:00+00', '2035-01-04 10:00+00')
    await db.expectRejection(
      () => db.sql(`select public.rental_confirm($1)`, [overlap]),
      /driver availability conflict/i,
    )

    const boundary = await rental(vehicleTwo, '2035-01-03 10:00+00', '2035-01-04 10:00+00')
    await db.sql(`select public.rental_confirm($1)`, [boundary])
  })

  it('returns tenant-scoped availability without exposing driver UUIDs in the UI message fields', async () => {
    const rows = await db.asUser(userId, (session) =>
      session.sql<{
        customer_id: string
        available: boolean
        conflict_reference: string | null
      }>(
        `select customer_id, available, conflict_reference
           from public.driver_availability($1, $2::uuid[], $3::timestamptz, $4::timestamptz)`,
        [organizationId, [driverId], '2035-01-02 10:00+00', '2035-01-04 10:00+00'],
      ),
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]?.available).toBe(false)
    expect(rows[0]?.conflict_reference).toMatch(/^RNT-/)
  })
})

/*
 * DR-D R4.2. The refusal that ended an owner acceptance round.
 *
 * An early handover moves the rental start to now, so the period the driver is
 * checked against is not the one anybody booked — it stretches from this moment
 * to the agreed return. A commitment that never overlapped the original schedule
 * can overlap the amended one, and the refusal below is that case. It is
 * correct, and these keep it correct while proving the two things that had only
 * ever been established by reading the migration: that a rental is excluded from
 * its own conflict check, and that a preview refused halfway through its
 * simulation leaves nothing behind for a later confirm to find.
 */
describe('driver availability under an early-handover amendment', () => {
  async function newVehicle(plate: string): Promise<string> {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Test', 'Amendment', $2, 'EUR', 1000)
       returning id`,
      [organizationId, plate],
    )
    return row!.id
  }

  async function newDriver(name: string): Promise<string> {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Driver', $2) returning id`,
      [organizationId, name],
    )
    return row!.id
  }

  /** A confirmed rental for a named driver, so each case controls its own history. */
  async function reservedFor(
    vehicleId: string,
    customerId: string,
    startsAt: string,
    endsAt: string,
  ): Promise<string> {
    const [row] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status)
       values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'draft')
       returning id`,
      [organizationId, vehicleId, customerId, startsAt, endsAt],
    )
    await db.sql(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1, $2, $3, 'primary')`,
      [organizationId, row!.id, customerId],
    )
    await db.sql(`select public.rental_confirm($1)`, [row!.id])
    return row!.id
  }

  function preview(rentalId: string) {
    return db.asUser(userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_early_handover_preview(
           $1, clock_timestamp() - interval '1 minute', false, 500, null, 'Amendment', false, null
         ) as preview`,
        [rentalId],
      ),
    )
  }

  it('does not let a rental conflict with its own driver when its dates move', async () => {
    const driver = await newDriver('SelfCheck')
    const id = await reservedFor(
      await newVehicle('DRV-SELF'),
      driver,
      '2035-03-01 10:00+00',
      '2035-03-05 10:00+00',
    )

    // The same driver, the same rental, a window that overlaps its own. Without
    // the `r2.id <> rental` exclusion this is the refusal the desk would meet on
    // every schedule change it ever made.
    await db.sql(
      `update public.rentals
          set starts_at = '2035-03-02 10:00+00'::timestamptz,
              ends_at = '2035-03-06 10:00+00'::timestamptz
        where id = $1`,
      [id],
    )

    const [row] = await db.sql<{ starts_at: string }>(
      `select starts_at from public.rentals where id = $1`,
      [id],
    )
    expect(new Date(row!.starts_at).toISOString()).toBe('2035-03-02T10:00:00.000Z')
  })

  it('refuses the amendment when the revised period double-books the driver', async () => {
    const driver = await newDriver('DoubleBooked')
    const target = await reservedFor(
      await newVehicle('DRV-AMEND'),
      driver,
      '2035-06-01 10:00+00',
      '2035-06-05 10:00+00',
    )
    // Agreed long before the target rental, and nowhere near its booked window —
    // but squarely inside the window an early handover creates.
    await reservedFor(
      await newVehicle('DRV-OTHER'),
      driver,
      '2035-05-01 10:00+00',
      '2035-05-03 10:00+00',
    )

    await db.expectRejection(() => preview(target), /driver availability conflict/i)
  })

  it('leaves no schedule, pricing or quote behind when that preview is refused', async () => {
    const driver = await newDriver('RollbackCheck')
    const target = await reservedFor(
      await newVehicle('DRV-ROLLBACK'),
      driver,
      '2035-07-01 10:00+00',
      '2035-07-05 10:00+00',
    )
    await reservedFor(
      await newVehicle('DRV-ROLLBACK-OTHER'),
      driver,
      '2035-06-20 10:00+00',
      '2035-06-22 10:00+00',
    )

    const columns = `status, starts_at, ends_at, total_minor, subtotal_minor, tax_minor, billable_days`
    const [before] = await db.sql<Record<string, unknown>>(
      `select ${columns} from public.rentals where id = $1`,
      [target],
    )

    await db.expectRejection(() => preview(target), /driver availability conflict/i)

    const [after] = await db.sql<Record<string, unknown>>(
      `select ${columns} from public.rentals where id = $1`,
      [target],
    )
    expect(after).toEqual(before)

    // A refused preview is not a preview: nothing is left for a confirm to find.
    const [quotes] = await db.sql<{ count: number }>(
      `select count(*)::int as count from app.rental_early_handover_quotes where rental_id = $1`,
      [target],
    )
    expect(quotes!.count).toBe(0)
  })

  it('quotes the amendment for a driver who is free for the revised period', async () => {
    const driver = await newDriver('Free')
    const target = await reservedFor(
      await newVehicle('DRV-CLEAR'),
      driver,
      '2035-08-01 10:00+00',
      '2035-08-05 10:00+00',
    )

    const [quote] = await preview(target)

    expect(quote!.preview.quote_id).toBeTruthy()
    const [unchanged] = await db.sql<{ status: string; starts_at: string }>(
      `select status, starts_at from public.rentals where id = $1`,
      [target],
    )
    expect(unchanged!.status).toBe('reserved')
    expect(new Date(unchanged!.starts_at).toISOString()).toBe('2035-08-01T10:00:00.000Z')
  })
})
