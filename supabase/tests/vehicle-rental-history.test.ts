// @vitest-environment node
/**
 * One vehicle's rental history, at the database level.
 *
 * The screen this covers used to show the current and next booking and a count
 * of everything else, so a car that had come back showed "No contracts booked"
 * above "1 contract references this vehicle" and no way to find out which. The
 * panel that replaces it reads `public.rental_board` filtered to one vehicle,
 * so what is asserted here is that predicate: which contracts it returns, in
 * what order, counted how, and — the part that matters most — that asking the
 * question through a vehicle is not a way around the policies that would stop
 * somebody asking it through Contracts.
 *
 * Everything runs as `authenticated` with RLS in force, which is the position
 * a browser occupies.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, checkOutAtAgreedStart, signUp } from './support/harness'

let db: TestDatabase

interface Agency {
  ownerId: string
  staffId: string
  organizationId: string
}

let agencyA: Agency
let agencyB: Agency

/** The vehicle the history is about. */
let subject: string
/** A vehicle in the same agency that has never been booked. */
let untouched: string
/** The replacement used by the substitution case. */
let replacement: string
/** A vehicle belonging to the other agency. */
let foreign: string

let customerAda: string
let customerGrace: string

const DAY = 24 * 60 * 60 * 1000

async function setUpAgency(slug: string, name: string): Promise<Agency> {
  const owner = await signUp(db, {
    email: `owner@${slug}.test`,
    organizationName: name,
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error(`Provisioning failed for ${name}`)

  const staff = await signUp(db, { email: `staff@${slug}.test` })
  await addMember(db, owner.organizationId, staff.userId, 'staff')

  return { ownerId: owner.userId, staffId: staff.userId, organizationId: owner.organizationId }
}

async function createVehicle(organizationId: string, plate: string): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Volkswagen', 'ID.4', $2, 'EUR', 6000) returning id`,
    [organizationId, plate],
  )
  return row!.id
}

async function createCustomer(
  organizationId: string,
  first: string,
  last: string,
): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, $2, $3) returning id`,
    [organizationId, first, last],
  )
  return row!.id
}

interface RentalFixture {
  reference: string
  vehicleId: string
  customerId: string
  status: 'draft' | 'reserved' | 'active' | 'completed' | 'cancelled'
  startsAt: string
  endsAt: string
  organizationId?: string
  totalMinor?: number
}

/**
 * Seeds a contract in a terminal or pending state directly.
 *
 * The lifecycle trigger refuses to move a rental backwards, and a history fixture
 * needs contracts that are already finished, so these are inserted in the state
 * they are being asserted about rather than driven through the whole lifecycle.
 * The one case that genuinely needs the lifecycle — a car actually handed over —
 * uses the product's own `rental_check_out`.
 */
async function seedRental(fixture: RentalFixture): Promise<string> {
  const organizationId = fixture.organizationId ?? agencyA.organizationId
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, reference, vehicle_id, customer_id, status,
        starts_at, ends_at, currency, daily_rate_minor, subtotal_minor, total_minor,
        cancelled_at, completed_at)
     values ($1, $2, $3, $4, $5::public.rental_status, $6::timestamptz, $7::timestamptz,
             'EUR', 6000, $8, $8,
             case when $5 = 'cancelled' then now() end,
             case when $5 = 'completed' then now() end)
     returning id`,
    [
      organizationId,
      fixture.reference,
      fixture.vehicleId,
      fixture.customerId,
      fixture.status,
      fixture.startsAt,
      fixture.endsAt,
      fixture.totalMinor ?? 24_000,
    ],
  )
  return row!.id
}

function at(dayOffset: number): string {
  return new Date(Date.UTC(2026, 0, 1, 9, 0, 0) + dayOffset * DAY).toISOString()
}

/**
 * The panel's query, as SQL.
 *
 * `rental_board` is `security_invoker`, so this is the same read the browser
 * makes through PostgREST, under the same policies. The organization filter
 * narrows the result; RLS is what guards it.
 */
interface BoardRow {
  id: string
  reference: string
  status: string
  starts_at: string
  customer_name: string
  total_minor: number
  currency: string
  payment_status: string
  picked_up_at: string | null
  returned_at: string | null
}

function historyFor(
  userId: string,
  vehicleId: string,
  options: {
    organizationId?: string
    status?: string
    search?: string
    startsFrom?: string
    startsBefore?: string
    limit?: number
    offset?: number
  } = {},
): Promise<BoardRow[]> {
  const organizationId = options.organizationId ?? agencyA.organizationId
  return db.asUser(userId, (session) =>
    session.sql<BoardRow>(
      `select id, reference, status::text, starts_at::text, customer_name,
              total_minor, currency::text, payment_status::text,
              picked_up_at::text, returned_at::text
         from public.rental_board
        where organization_id = $1
          and vehicle_id = $2
          and ($3::text is null or status::text = $3)
          and ($4::text is null or reference ilike '%' || $4 || '%'
                                or customer_name ilike '%' || $4 || '%')
          and ($5::timestamptz is null or starts_at >= $5)
          and ($6::timestamptz is null or starts_at < $6)
        order by starts_at desc, reference desc
        limit $7 offset $8`,
      [
        organizationId,
        vehicleId,
        options.status ?? null,
        options.search ?? null,
        options.startsFrom ?? null,
        options.startsBefore ?? null,
        options.limit ?? 100,
        options.offset ?? 0,
      ],
    ),
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  agencyA = await setUpAgency('alpha-history', 'Alpha History')
  agencyB = await setUpAgency('beta-history', 'Beta History')

  subject = await createVehicle(agencyA.organizationId, 'EV-DEMO-006')
  untouched = await createVehicle(agencyA.organizationId, 'EV-DEMO-007')
  replacement = await createVehicle(agencyA.organizationId, 'EV-DEMO-008')
  foreign = await createVehicle(agencyB.organizationId, 'BETA-100')

  customerAda = await createCustomer(agencyA.organizationId, 'Ada', 'Lovelace')
  customerGrace = await createCustomer(agencyA.organizationId, 'Grace', 'Hopper')

  // Two finished hires, a cancellation, one car actually out, and one booked
  // for later. Spaced so the exclusion constraint never has to arbitrate.
  await seedRental({
    reference: 'R-0001',
    vehicleId: subject,
    customerId: customerAda,
    status: 'completed',
    startsAt: at(0),
    endsAt: at(4),
  })
  await seedRental({
    reference: 'R-0002',
    vehicleId: subject,
    customerId: customerGrace,
    status: 'completed',
    startsAt: at(10),
    endsAt: at(14),
    totalMinor: 30_000,
  })
  await seedRental({
    reference: 'R-0003',
    vehicleId: subject,
    customerId: customerAda,
    status: 'cancelled',
    startsAt: at(20),
    endsAt: at(24),
  })

  const live = await seedRental({
    reference: 'R-0004',
    vehicleId: subject,
    customerId: customerGrace,
    status: 'reserved',
    startsAt: at(30),
    endsAt: at(34),
  })
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [agencyA.organizationId, live, customerGrace],
  )
  await checkOutAtAgreedStart(db, live, 21_000, 80)

  await seedRental({
    reference: 'R-0005',
    vehicleId: subject,
    customerId: customerAda,
    status: 'reserved',
    startsAt: at(60),
    endsAt: at(64),
  })

  // The other agency's own contract, on its own vehicle. It must never be
  // reachable from this side of the fence by any route.
  await seedRental({
    reference: 'B-0001',
    vehicleId: foreign,
    customerId: await createCustomer(agencyB.organizationId, 'Beta', 'Renter'),
    status: 'completed',
    startsAt: at(0),
    endsAt: at(4),
    organizationId: agencyB.organizationId,
  })
}, 180_000)

afterAll(async () => {
  await db?.close()
})

describe('a vehicle with no contracts', () => {
  it('has an empty history rather than a missing one', async () => {
    expect(await historyFor(agencyA.ownerId, untouched)).toEqual([])
  })

  it('counts zero contracts against it', async () => {
    const [usage] = await db.asUser(agencyA.ownerId, (session) =>
      session.sql<{ rentals_count: number }>(`select * from public.vehicle_usage($1)`, [untouched]),
    )
    expect(Number(usage?.rentals_count)).toBe(0)
  })
})

describe('the complete history of one vehicle', () => {
  it('lists every contract, not only the ones still ahead of it', async () => {
    const rows = await historyFor(agencyA.ownerId, subject)

    expect(rows.map((row) => row.reference).sort()).toEqual([
      'R-0001',
      'R-0002',
      'R-0003',
      'R-0004',
      'R-0005',
    ])
  })

  it('keeps a completed hire after the vehicle is free again', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { status: 'completed' })
    expect(rows.map((row) => row.reference)).toEqual(['R-0002', 'R-0001'])
  })

  it('shows a cancelled booking rather than dropping it', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { status: 'cancelled' })
    expect(rows.map((row) => row.reference)).toEqual(['R-0003'])
  })

  it('shows what is out now alongside what is finished', async () => {
    const rows = await historyFor(agencyA.ownerId, subject)
    const byReference = new Map(rows.map((row) => [row.reference, row]))

    expect(byReference.get('R-0004')?.status).toBe('active')
    expect(byReference.get('R-0001')?.status).toBe('completed')
  })

  it('shows an upcoming reservation', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { status: 'reserved' })
    expect(rows.map((row) => row.reference)).toEqual(['R-0005'])
  })

  it('distinguishes the actual handover from the scheduled period', async () => {
    const rows = await historyFor(agencyA.ownerId, subject)
    const byReference = new Map(rows.map((row) => [row.reference, row]))

    // The one contract that was genuinely checked out carries a handover time;
    // a cancellation never had one and must not be given one.
    expect(byReference.get('R-0004')?.picked_up_at).not.toBeNull()
    expect(byReference.get('R-0003')?.picked_up_at).toBeNull()
    expect(byReference.get('R-0003')?.returned_at).toBeNull()
  })

  it('carries the authoritative total, currency and payment state', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { status: 'completed' })
    const second = rows.find((row) => row.reference === 'R-0002')

    expect(Number(second?.total_minor)).toBe(30_000)
    expect(second?.currency).toBe('EUR')
    // Derived by the database from settled payments, never by the screen.
    expect(second?.payment_status).toBe('unpaid')
  })
})

describe('the count beside the tab', () => {
  it('agrees with the list it labels', async () => {
    const [usage] = await db.asUser(agencyA.ownerId, (session) =>
      session.sql<{ rentals_count: number }>(`select * from public.vehicle_usage($1)`, [subject]),
    )
    const rows = await historyFor(agencyA.ownerId, subject)

    // `vehicle_usage` counts `rentals.vehicle_id`; the panel counts rows of
    // `rental_board` for the same vehicle. They are the same predicate under
    // the same policies, and a tab that says 5 above a list of 4 is the kind
    // of discrepancy nobody reports and everybody stops trusting.
    expect(Number(usage?.rentals_count)).toBe(rows.length)
    expect(rows.length).toBe(5)
  })

  it('counts a cancelled contract, because the list shows one', async () => {
    const [usage] = await db.asUser(agencyA.ownerId, (session) =>
      session.sql<{ rentals_count: number }>(`select * from public.vehicle_usage($1)`, [subject]),
    )
    const cancelled = await historyFor(agencyA.ownerId, subject, { status: 'cancelled' })

    expect(cancelled.length).toBe(1)
    expect(Number(usage?.rentals_count)).toBeGreaterThanOrEqual(cancelled.length)
  })
})

describe('ordering and paging', () => {
  it('puts the most recently scheduled contract first', async () => {
    const rows = await historyFor(agencyA.ownerId, subject)
    expect(rows.map((row) => row.reference)).toEqual([
      'R-0005',
      'R-0004',
      'R-0003',
      'R-0002',
      'R-0001',
    ])
  })

  it('splits into pages that neither repeat a contract nor lose one', async () => {
    const first = await historyFor(agencyA.ownerId, subject, { limit: 2, offset: 0 })
    const second = await historyFor(agencyA.ownerId, subject, { limit: 2, offset: 2 })
    const third = await historyFor(agencyA.ownerId, subject, { limit: 2, offset: 4 })

    const seen = [...first, ...second, ...third].map((row) => row.reference)
    expect(seen).toEqual(['R-0005', 'R-0004', 'R-0003', 'R-0002', 'R-0001'])
    expect(new Set(seen).size).toBe(seen.length)
  })
})

describe('searching and filtering', () => {
  it('finds a contract by its number', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { search: 'R-0002' })
    expect(rows.map((row) => row.reference)).toEqual(['R-0002'])
  })

  it('finds a contract by the renter’s name', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, { search: 'Grace' })
    expect(rows.map((row) => row.reference)).toEqual(['R-0004', 'R-0002'])
  })

  it('bounds the list by the scheduled collection', async () => {
    const rows = await historyFor(agencyA.ownerId, subject, {
      startsFrom: at(10),
      startsBefore: at(25),
    })
    expect(rows.map((row) => row.reference)).toEqual(['R-0003', 'R-0002'])
  })

  it('never reaches another vehicle’s contracts through a filter', async () => {
    const rows = await historyFor(agencyA.ownerId, untouched, { search: 'R-000' })
    expect(rows).toEqual([])
  })
})

describe('tenant isolation', () => {
  it('shows a member of another agency nothing for this vehicle', async () => {
    const rows = await historyFor(agencyB.ownerId, subject, {
      organizationId: agencyA.organizationId,
    })
    expect(rows).toEqual([])
  })

  it('shows nothing even when the organization filter is dropped', async () => {
    // The filter in the application narrows a result. This is the proof that
    // removing it would not widen one.
    const rows = await db.asUser(agencyB.ownerId, (session) =>
      session.sql<{ reference: string }>(
        `select reference from public.rental_board where vehicle_id = $1`,
        [subject],
      ),
    )
    expect(rows).toEqual([])
  })

  it('refuses the count for another agency’s vehicle, in the same words as a missing one', async () => {
    const other = await db.expectRejection(() =>
      db.asUser(agencyB.ownerId, (session) =>
        session.sql(`select * from public.vehicle_usage($1)`, [subject]),
      ),
    )
    const missing = await db.expectRejection(() =>
      db.asUser(agencyB.ownerId, (session) =>
        session.sql(`select * from public.vehicle_usage($1)`, [
          '00000000-0000-0000-0000-000000000000',
        ]),
      ),
    )

    expect(other).toBe(missing)
    expect(other).toMatch(/vehicle not found/i)
  })

  it('keeps each agency’s own history to itself', async () => {
    const theirs = await historyFor(agencyB.ownerId, foreign, {
      organizationId: agencyB.organizationId,
    })
    expect(theirs.map((row) => row.reference)).toEqual(['B-0001'])

    const ours = await historyFor(agencyA.ownerId, foreign, {
      organizationId: agencyB.organizationId,
    })
    expect(ours).toEqual([])
  })

  it('denies the board to an unauthenticated caller entirely', async () => {
    await db.asAnon(async (session) => {
      await session.expectRejection(
        () => session.sql(`select * from public.rental_board`),
        /permission denied/i,
      )
      await session.expectRejection(
        () => session.sql(`select * from public.vehicle_usage($1)`, [subject]),
        /permission denied/i,
      )
    })
  })
})

describe('roles and what the history does not grant', () => {
  it('lets the front desk read the whole history, as the Contracts list does', async () => {
    // `rentals.view` is staff, and this panel must not be stricter than the
    // list it draws from — nor looser.
    const rows = await historyFor(agencyA.staffId, subject)
    expect(rows.length).toBe(5)
  })

  it('gives the front desk the same financial figures the Contracts list shows', async () => {
    const rows = await historyFor(agencyA.staffId, subject, { status: 'completed' })
    const second = rows.find((row) => row.reference === 'R-0002')

    expect(Number(second?.total_minor)).toBe(30_000)
    expect(second?.payment_status).toBe('unpaid')
  })

  it('is a read and nothing more: it opens no path to move a contract’s vehicle', async () => {
    await db.asUser(agencyA.staffId, async (session) => {
      await session.expectRejection(
        () =>
          session.sql(`update public.rentals set vehicle_id = $1 where reference = 'R-0001'`, [
            replacement,
          ]),
        /permission denied|not authorized|assignment/i,
      )
    })
  })

  it('does not let a member of another agency read a contract through the vehicle', async () => {
    await db.asUser(agencyB.staffId, async (session) => {
      const rows = await session.sql(`select id from public.rental_board where vehicle_id = $1`, [
        subject,
      ])
      expect(rows).toEqual([])
    })
  })
})

describe('what the association is, and what it is not', () => {
  it('attributes a contract to the vehicle its own record names', async () => {
    const [row] = await db.sql<{ vehicle_id: string }>(
      `select vehicle_id from public.rentals where reference = 'R-0001'`,
    )
    expect(row?.vehicle_id).toBe(subject)
  })

  it('moves a contract with its vehicle when it is substituted before collection', async () => {
    const moved = await seedRental({
      reference: 'R-0006',
      vehicleId: subject,
      customerId: customerAda,
      status: 'draft',
      startsAt: at(90),
      endsAt: at(94),
    })

    await db.asUser(agencyA.ownerId, (session) =>
      session.sql(`select public.rental_substitute_vehicle($1, $2)`, [moved, replacement]),
    )

    const onSubject = await historyFor(agencyA.ownerId, subject)
    const onReplacement = await historyFor(agencyA.ownerId, replacement)

    // The record follows the pointer. This is the documented limitation: a
    // contract that was planned on one car and collected in another is listed
    // under the car it ended up on, because `rentals.vehicle_id` is the only
    // association every contract in every agency has.
    // `public.rental_vehicle_assignments` records the earlier commitment, but
    // it is written only for agencies with the assignment lifecycle switched
    // on — off by default since 20261128140000 — so reading it here would make
    // a vehicle's history mean different things in different agencies.
    expect(onSubject.map((row) => row.reference)).not.toContain('R-0006')
    expect(onReplacement.map((row) => row.reference)).toEqual(['R-0006'])
  })

  it('keeps the count and the list agreeing after the substitution', async () => {
    const [usage] = await db.asUser(agencyA.ownerId, (session) =>
      session.sql<{ rentals_count: number }>(`select * from public.vehicle_usage($1)`, [
        replacement,
      ]),
    )
    const rows = await historyFor(agencyA.ownerId, replacement)

    expect(Number(usage?.rentals_count)).toBe(rows.length)
    expect(rows.length).toBe(1)
  })
})
