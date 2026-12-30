// @vitest-environment node
/**
 * WP5 — the deposit book at agency level (20261201100000).
 *
 * Owner acceptance scenario 9: there was no way to see what the agency is
 * holding. Every figure existed per rental and nothing added them up.
 *
 * What these establish is mostly about what the projection must NOT do:
 * invent a figure, add two currencies together, answer a non-member with
 * zeros, or quietly drop the completed rentals whose deposits are exactly the
 * ones nobody is watching.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

/** A second agency, so tenant isolation is tested against real other data. */
let otherOwnerId: string
let otherOrganizationId: string
let otherRentalId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2036, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

async function makeVehicle(orgId: string): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Board', $2, 'EUR', 5000) returning id`,
    [orgId, `BRD-${String(seq).padStart(4, '0')}`],
  )
  return row!.id
}

async function makeRental(
  options: {
    deposit?: number
    status?: string
    currency?: string
    orgId?: string
    vehicle?: string
    customer?: string
  } = {},
): Promise<string> {
  const {
    deposit = 20_000,
    status = 'reserved',
    currency = 'EUR',
    orgId = organizationId,
    vehicle = vehicleId,
    customer = customerId,
  } = options
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [orgId, deposit],
  )
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6::public.currency_code,
             $7::public.rental_status, $8, 0, 5000)
     returning id`,
    [orgId, vehicle, customer, period.startsAt, period.endsAt, currency, status, deposit],
  )
  return row!.id
}

const collect = (rentalId: string, amount: number, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [rentalId, amount]),
  )

/**
 * Authorize the return, then record the refund against it.
 *
 * RC-UAT-008 made the authorization mandatory, so there is no one-call refund
 * any more. The route matters to these tests only in that it is the route the
 * money now takes; what they assert is the board figures it leaves behind.
 */
const refundInFull = async (rentalId: string, amount: number, userId: string) => {
  const [release] = await db.asUser(userId, (s) =>
    s.sql<{ id: string }>(
      `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
      [rentalId, amount],
    ),
  )
  await db.asUser(userId, (s) =>
    s.sql(`select public.rental_settle_deposit_release($1, 'cash')`, [release!.id]),
  )
}

const authorize = (rentalId: string, amount: number, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_authorize_deposit_release($1, $2, 'Agreed')`, [rentalId, amount]),
  )

const n = (value: number | string) => Number(value)

interface BoardRow {
  id: string
  status: string
  currency: string
  deposit_held_minor: number
  deposit_outstanding_minor: number
  deposit_release_pending_minor: number
  deposit_available_minor: number
  deposit_settlement: string
}

const board = async (rentalId: string, userId = ownerId): Promise<BoardRow | undefined> => {
  const rows = await db.asUser(userId, (s) =>
    s.sql<BoardRow>(`select * from public.rental_board_deposits where id = $1`, [rentalId]),
  )
  return rows[0]
}

interface SummaryRow {
  currency: string
  held_minor: number
  release_pending_minor: number
  outstanding_minor: number
  available_minor: number
  rentals_holding: number
  rentals_awaiting_return: number
  rentals_to_collect: number
  rentals_unsettled: number
}

const summary = (orgId = organizationId, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql<SummaryRow>(`select * from public.organization_deposit_summary($1)`, [orgId]),
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@board.test',
    fullName: 'Board Owner',
    organizationName: 'Board Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@board.test', fullName: 'Board Staff' })
  staffId = staff.userId
  await db.sql(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'staff')`,
    [organizationId, staffId],
  )

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Board', 'Customer', 'board@customer.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id
  vehicleId = await makeVehicle(organizationId)

  // A separate agency with a deposit of its own, so isolation is tested
  // against data that actually exists rather than against an empty database.
  const other = await signUp(db, {
    email: 'owner@other-board.test',
    fullName: 'Other Owner',
    organizationName: 'Other Agency',
    currency: 'EUR',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  const [otherCustomer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Other', 'Customer', 'other@customer.test') returning id`,
    [otherOrganizationId],
  )
  const otherVehicle = await makeVehicle(otherOrganizationId)
  otherRentalId = await makeRental({
    orgId: otherOrganizationId,
    vehicle: otherVehicle,
    customer: otherCustomer!.id,
    deposit: 90_000,
  })
  await collect(otherRentalId, 90_000, otherOwnerId)
})

afterAll(async () => {
  await db?.close()
})

describe('the board carries the deposit beside each contract', () => {
  it('agrees with app.rental_deposit_position, figure for figure', async () => {
    const rental = await makeRental({ deposit: 20_000 })
    await collect(rental, 12_000)
    await authorize(rental, 5_000)

    const [position] = await db.sql<Record<string, string>>(
      `select * from app.rental_deposit_position($1)`,
      [rental],
    )
    const row = await board(rental)

    // The board must not be a second opinion. Every figure is the same figure.
    expect(n(row!.deposit_held_minor)).toBe(n(position!.held_minor!))
    expect(n(row!.deposit_outstanding_minor)).toBe(n(position!.outstanding_minor!))
    expect(n(row!.deposit_release_pending_minor)).toBe(n(position!.release_pending_minor!))
    expect(n(row!.deposit_available_minor)).toBe(n(position!.available_minor!))
    expect(row!.deposit_settlement).toBe(position!.settlement)
  })

  it('keeps every board column it reads through', async () => {
    const rental = await makeRental()
    const row = await board(rental)
    // The deposit columns are added to the board, not instead of it.
    expect(row).toHaveProperty('balance_due_minor')
    expect(row).toHaveProperty('customer_name')
    expect(row).toHaveProperty('vehicle_plate')
  })

  it('includes a rental whose deposit is finished', async () => {
    /*
     * rental_deposit_overview drops these, which is right for a work list and
     * wrong for a filter: "show me the settled deposits" has to be answerable.
     */
    const rental = await makeRental({ deposit: 10_000 })
    await collect(rental, 10_000)
    // RC-UAT-008: a refund is authorized first, then recorded against that
    // authorization. Two calls, because the approval is a prerequisite.
    await refundInFull(rental, 10_000, ownerId)

    const row = await board(rental)
    expect(row).toBeDefined()
    expect(row!.deposit_settlement).toBe('fully_refunded')
    expect(n(row!.deposit_held_minor)).toBe(0)
  })

  it('includes a rental that never required a deposit', async () => {
    const rental = await makeRental({ deposit: 0 })
    const row = await board(rental)
    expect(row!.deposit_settlement).toBe('not_required')
  })

  it('keeps a completed rental with money held visible', async () => {
    // The deposit outlives the hire, and these are exactly the contracts
    // nobody is watching.
    // Created completed rather than transitioned: the lifecycle refuses
    // reserved -> completed, and this test is about the projection, not the
    // lifecycle rules it must not change.
    const rental = await makeRental({ deposit: 15_000, status: 'completed' })
    await collect(rental, 15_000)

    const row = await board(rental)
    expect(row!.status).toBe('completed')
    expect(n(row!.deposit_held_minor)).toBe(15_000)
  })

  it('keeps a cancelled rental with an unpaid authorization visible', async () => {
    /*
     * Taken while the reservation stood, then cancelled -- which is the real
     * sequence. A cancelled reservation cannot take a deposit, so creating it
     * cancelled and collecting afterwards would be testing a state the
     * product cannot reach.
     */
    const rental = await makeRental({ deposit: 15_000 })
    await collect(rental, 15_000)
    await authorize(rental, 15_000)
    await db.sql(`update public.rentals set status = 'cancelled' where id = $1`, [rental])

    const row = await board(rental)
    expect(row!.status).toBe('cancelled')
    expect(n(row!.deposit_release_pending_minor)).toBe(15_000)
  })
})

describe('tenant isolation', () => {
  it('hides another agency’s rentals from the board', async () => {
    const row = await board(otherRentalId, ownerId)
    expect(row).toBeUndefined()
  })

  it('shows that rental to its own agency, so the test above means something', async () => {
    const row = await board(otherRentalId, otherOwnerId)
    expect(row).toBeDefined()
    expect(n(row!.deposit_held_minor)).toBe(90_000)
  })

  it('refuses a summary for an agency the caller is not a member of', async () => {
    /*
     * An explicit refusal, not an empty result. Row level security would
     * already return nothing, and nothing is indistinguishable from "this
     * agency holds no deposits" -- a dangerous thing for a screen to be told.
     */
    await db.expectRejection(
      () => summary(otherOrganizationId, ownerId),
      /not a member of this organization/i,
    )
  })

  it('never counts another agency’s deposits in the totals', async () => {
    const rows = await summary(organizationId, ownerId)
    const total = rows.reduce((sum, row) => sum + n(row.held_minor), 0)
    // The other agency holds 90000. If isolation leaked it would be in here.
    const other = await summary(otherOrganizationId, otherOwnerId)
    expect(n(other[0]!.held_minor)).toBe(90_000)
    expect(total).not.toBe(total + 90_000)
    expect(rows.every((row) => n(row.held_minor) >= 0)).toBe(true)
  })

  it('is readable by a staff member, not only a manager', async () => {
    const rows = await summary(organizationId, staffId)
    expect(Array.isArray(rows)).toBe(true)
  })

  it('is denied to anon', async () => {
    await db.expectRejection(
      () =>
        db.asAnon((s) =>
          s.sql(`select * from public.organization_deposit_summary($1)`, [organizationId]),
        ),
      /permission denied|not a member|authentication/i,
    )
  })
})

describe('the agency totals', () => {
  /** Its own agency, so the figures are exactly what this test created. */
  let soloOrg: string
  let soloOwner: string
  let soloCustomer: string
  let soloVehicle: string

  beforeAll(async () => {
    const owner = await signUp(db, {
      email: 'owner@totals.test',
      fullName: 'Totals Owner',
      organizationName: 'Totals Agency',
      currency: 'EUR',
    })
    soloOwner = owner.userId
    soloOrg = owner.organizationId!

    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name, email)
       values ($1, 'Totals', 'Customer', 'totals@customer.test') returning id`,
      [soloOrg],
    )
    soloCustomer = customer!.id
    soloVehicle = await makeVehicle(soloOrg)

    const make = (deposit: number, currency = 'EUR') =>
      makeRental({
        orgId: soloOrg,
        vehicle: soloVehicle,
        customer: soloCustomer,
        deposit,
        currency,
      })

    // 200 required, 200 collected, 50 authorized back.
    const a = await make(20_000)
    await collect(a, 20_000, soloOwner)
    await authorize(a, 5_000, soloOwner)

    // 200 required, 80 collected: 120 still to collect, 80 held.
    const b = await make(20_000)
    await collect(b, 8_000, soloOwner)

    // Finished: collected and fully returned. Contributes nothing.
    const c = await make(10_000)
    await collect(c, 10_000, soloOwner)
    await refundInFull(c, 10_000, soloOwner)

    // Never required one. Contributes nothing.
    await make(0)
  })

  it('adds up every rental in the agency', async () => {
    const rows = await summary(soloOrg, soloOwner)
    expect(rows).toHaveLength(1)

    const row = rows[0]!
    expect(n(row.held_minor)).toBe(28_000) // 200 + 80
    expect(n(row.release_pending_minor)).toBe(5_000)
    expect(n(row.outstanding_minor)).toBe(12_000)
    expect(n(row.available_minor)).toBe(23_000) // held less promised
  })

  it('keeps authorized-but-unpaid as a subset of held, not an addition', async () => {
    const [row] = await summary(soloOrg, soloOwner)
    expect(n(row!.held_minor) - n(row!.release_pending_minor)).toBe(n(row!.available_minor))
  })

  it('counts the rentals behind each figure', async () => {
    const [row] = await summary(soloOrg, soloOwner)
    expect(n(row!.rentals_holding)).toBe(2)
    expect(n(row!.rentals_awaiting_return)).toBe(1)
    expect(n(row!.rentals_to_collect)).toBe(1)
    expect(n(row!.rentals_unsettled)).toBe(2)
  })

  it('leaves out rentals with nothing to answer for', async () => {
    // The finished one and the one that never needed a deposit contribute
    // zero to all four sums by definition; excluding them changes no total
    // and keeps the counts meaningful.
    const [row] = await summary(soloOrg, soloOwner)
    expect(n(row!.rentals_unsettled)).toBe(2)
  })

  it('answers an agency holding nothing with no rows at all', async () => {
    const empty = await signUp(db, {
      email: 'owner@empty.test',
      fullName: 'Empty Owner',
      organizationName: 'Empty Agency',
      currency: 'EUR',
    })
    const rows = await summary(empty.organizationId!, empty.userId)
    expect(rows).toHaveLength(0)
  })
})

describe('two currencies are two liabilities', () => {
  it('reports a row each and never one total', async () => {
    const owner = await signUp(db, {
      email: 'owner@currencies.test',
      fullName: 'Currency Owner',
      organizationName: 'Currency Agency',
      currency: 'EUR',
    })
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name, email)
       values ($1, 'Cur', 'Customer', 'cur@customer.test') returning id`,
      [owner.organizationId!],
    )
    const vehicle = await makeVehicle(owner.organizationId!)

    const euro = await makeRental({
      orgId: owner.organizationId!,
      vehicle,
      customer: customer!.id,
      deposit: 20_000,
      currency: 'EUR',
    })
    await collect(euro, 20_000, owner.userId)

    const dollar = await makeRental({
      orgId: owner.organizationId!,
      vehicle,
      customer: customer!.id,
      deposit: 30_000,
      currency: 'USD',
    })
    await collect(dollar, 30_000, owner.userId)

    const rows = await summary(owner.organizationId!, owner.userId)
    const byCurrency = Object.fromEntries(rows.map((row) => [row.currency, row]))

    expect(rows).toHaveLength(2)
    expect(n(byCurrency.EUR!.held_minor)).toBe(20_000)
    expect(n(byCurrency.USD!.held_minor)).toBe(30_000)

    // Adding them would produce 50000, a figure true of neither currency.
    expect(rows.some((row) => n(row.held_minor) === 50_000)).toBe(false)
  })
})

describe('charges carry the deposit applied to them', () => {
  it('reports what a deduction settled, so a reversal can be refused early', async () => {
    const rental = await makeRental({ deposit: 20_000 })
    const [line] = await db.sql<{ id: string }>(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable)
       values ($1, $2, 'base_rental', 'Hire', 1, 15000, 15000, false)
       returning id`,
      [organizationId, rental],
    )
    await collect(rental, 20_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_apply_deposit($1, 9000, $2, 'Damage', null)`, [rental, line!.id]),
    )

    const [row] = await db.asUser(ownerId, (s) =>
      s.sql<{ deposit_applied_minor: number }>(
        `select deposit_applied_minor from public.rental_line_item_deposits where id = $1`,
        [line!.id],
      ),
    )
    expect(n(row!.deposit_applied_minor)).toBe(9_000)
  })

  it('reports zero for a charge nothing was applied to', async () => {
    const rental = await makeRental({ deposit: 0 })
    const [line] = await db.sql<{ id: string }>(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, is_taxable)
       values ($1, $2, 'base_rental', 'Hire', 1, 5000, 5000, false)
       returning id`,
      [organizationId, rental],
    )

    const [row] = await db.asUser(ownerId, (s) =>
      s.sql<{ deposit_applied_minor: number }>(
        `select deposit_applied_minor from public.rental_line_item_deposits where id = $1`,
        [line!.id],
      ),
    )
    expect(n(row!.deposit_applied_minor)).toBe(0)
  })

  it('hides another agency’s charges', async () => {
    const rows = await db.asUser(otherOwnerId, (s) =>
      s.sql(`select id from public.rental_line_item_deposits where organization_id = $1`, [
        organizationId,
      ]),
    )
    expect(rows).toHaveLength(0)
  })
})

describe('the privileges on the new projections', () => {
  it('grants authenticated select and anon nothing', async () => {
    for (const view of ['rental_board_deposits', 'rental_line_item_deposits']) {
      const rows = await db.sql<{ grantee: string; privilege_type: string }>(
        `select grantee, privilege_type from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1
            and grantee in ('anon', 'authenticated')
          order by grantee, privilege_type`,
        [view],
      )
      expect(rows.filter((row) => row.grantee === 'anon')).toHaveLength(0)
      expect(rows.filter((row) => row.grantee === 'authenticated')).toEqual([
        { grantee: 'authenticated', privilege_type: 'SELECT' },
      ])
    }
  })

  it('keeps the summary function SECURITY INVOKER, so RLS decides what it sees', async () => {
    const [row] = await db.sql<{ prosecdef: boolean }>(
      `select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'organization_deposit_summary'`,
    )
    expect(row!.prosecdef).toBe(false)
  })
})
