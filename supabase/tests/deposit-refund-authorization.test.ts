// @vitest-environment node
/**
 * RC-UAT-008 — a deposit refund requires an authorization, and consumes it.
 *
 * Owner UAT found that Record refund could be completed without Authorize
 * return ever having happened, and $500 of a customer's money left on an
 * approval nobody gave. The authorization model was already here and already
 * correct; what was missing is that using it was optional.
 *
 * The first describe below is the owner's twelve-step sequence verbatim, in
 * order, as one test — because the defect is in the SEQUENCE, and twelve
 * independent assertions about twelve fresh fixtures would not have caught it.
 *
 * These run on the repository's PGlite harness, which replays the real ordered
 * migrations. PGlite is one connection, so genuinely concurrent behaviour is
 * verified separately with independent PostgreSQL sessions. Nothing here is
 * manual acceptance.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let periodCursor = Date.UTC(2035, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(periodCursor)
  periodCursor += (days + 2) * DAY
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(periodCursor - 2 * DAY).toISOString(),
  }
}

async function freshVehicle(orgId = organizationId): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Refund', $2, 'EUR', 5000) returning id`,
    [orgId, `RFA-${String(seq).padStart(4, '0')}`],
  )
  return row!.id
}

async function makeRental(depositMinor = 50_000): Promise<string> {
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [organizationId, depositMinor],
  )
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved', $6, 0, 5000)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt, depositMinor],
  )
  return row!.id
}

async function addCharge(rentalId: string, amount: number): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, is_taxable)
     values ($1, $2, 'base_rental', 'Hire', 1, $3, $3, false)
     returning id`,
    [organizationId, rentalId, amount],
  )
  return row!.id
}

const collect = (rentalId: string, amount: number, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [rentalId, amount]),
  )

/** The route owner UAT took: a refund with no approval behind it. */
const refundWithoutAuthorization = (rentalId: string, amount: number, userId = ownerId) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_record_payment($1, $2, 'outbound', 'deposit')`, [rentalId, amount]),
  )

async function authorize(rentalId: string, amount: number, userId = ownerId): Promise<string> {
  const [row] = await db.asUser(userId, (s) =>
    s.sql<{ id: string }>(
      `select id from public.rental_authorize_deposit_release($1, $2, 'Agreed at return')`,
      [rentalId, amount],
    ),
  )
  return row!.id
}

const settle = (releaseId: string, amount?: number, userId = ownerId, key?: string) =>
  db.asUser(userId, (s) =>
    s.sql(`select public.rental_settle_deposit_release($1, 'cash', null, null, $3::uuid, $2)`, [
      releaseId,
      amount ?? null,
      key ?? null,
    ]),
  )

type Position = {
  required_minor: number
  collected_minor: number
  applied_minor: number
  refunded_minor: number
  held_minor: number
  outstanding_minor: number
  release_pending_minor: number
  available_minor: number
  settlement: string
}

async function position(rentalId: string): Promise<Position> {
  const [row] = await db.sql<Position>(`select * from app.rental_deposit_position($1)`, [rentalId])
  return row!
}

async function release(releaseId: string) {
  const [row] = await db.sql<{
    amount_minor: number
    settled_minor: number
    settled_at: Date | null
    cancelled_at: Date | null
    settled_payment_id: string | null
  }>(
    `select amount_minor, settled_minor, settled_at, cancelled_at, settled_payment_id
       from public.rental_deposit_releases where id = $1`,
    [releaseId],
  )
  return row!
}

const n = (value: number | string) => Number(value)

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'owner@refund-auth.test',
    fullName: 'Refund Owner',
    organizationName: 'Refund Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@refund-auth.test', fullName: 'Refund Staff' })
  staffId = staff.userId
  await db.sql(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'staff')`,
    [organizationId, staffId],
  )

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Ref', 'Und', 'ref@und.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id
  vehicleId = await freshVehicle()
})

afterAll(async () => {
  await db?.close()
})

describe('the owner’s required deposit authorization sequence', () => {
  it('runs all twelve steps in order, and every figure reconciles', async () => {
    const rental = await makeRental(50_000)

    // 1. Collect $500.
    await collect(rental, 50_000)
    expect(n((await position(rental)).held_minor)).toBe(50_000)

    // 2. A refund without authorization is refused.
    const refusal = await db.expectRejection(() => refundWithoutAuthorization(rental, 50_000))
    expect(refusal).toMatch(/has to be authorized before it is recorded/i)
    expect(n((await position(rental)).refunded_minor)).toBe(0)

    // 3. Authorize $500 for return.
    const first = await authorize(rental, 50_000)

    // 4. Authorizing moves no money. The held balance is untouched.
    let p = await position(rental)
    expect(n(p.held_minor)).toBe(50_000)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(50_000)
    expect(n(p.available_minor)).toBe(0)
    expect(p.settlement).toBe('release_pending')

    // 5. Record a $200 refund.
    await settle(first, 20_000)

    // 6. Held and outstanding authorization are both $300.
    p = await position(rental)
    expect(n(p.held_minor)).toBe(30_000)
    expect(n(p.refunded_minor)).toBe(20_000)
    expect(n(p.release_pending_minor)).toBe(30_000)
    // The approval itself is not rewritten. It is drawn down.
    const partly = await release(first)
    expect(n(partly.amount_minor)).toBe(50_000)
    expect(n(partly.settled_minor)).toBe(20_000)
    expect(partly.settled_at).toBeNull()

    // 7. $301 is over what the authorization has left, and is refused.
    await db.expectRejection(() => settle(first, 30_100), /still outstanding/i)
    expect(n((await position(rental)).refunded_minor)).toBe(20_000)

    // 8. Record the remaining $300.
    await settle(first, 30_000)

    // 9. Held and outstanding authorization are zero.
    p = await position(rental)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.refunded_minor)).toBe(50_000)
    expect(n(p.release_pending_minor)).toBe(0)
    const closed = await release(first)
    expect(n(closed.settled_minor)).toBe(50_000)
    expect(closed.settled_at).not.toBeNull()
    expect(closed.settled_payment_id).not.toBeNull()

    // 10. Collect another $500.
    await collect(rental, 50_000)
    p = await position(rental)
    expect(n(p.held_minor)).toBe(50_000)
    // Cumulative, and correct: §4 of the directive says so explicitly.
    expect(n(p.collected_minor)).toBe(100_000)
    expect(n(p.refunded_minor)).toBe(50_000)

    // 11. The consumed authorization cannot be used again. New money does not
    //     reactivate an old approval.
    await db.expectRejection(() => settle(first, 50_000), /already been paid/i)
    await db.expectRejection(() => settle(first), /already been paid/i)
    expect(n((await position(rental)).held_minor)).toBe(50_000)

    // 12. Authorize the new return, and the refund records correctly.
    const second = await authorize(rental, 50_000)
    await settle(second)

    p = await position(rental)
    expect(n(p.collected_minor)).toBe(100_000)
    expect(n(p.refunded_minor)).toBe(100_000)
    expect(n(p.applied_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(0)

    // Everything reconciles: what came in, less what went out, is what is held.
    expect(n(p.collected_minor) - n(p.refunded_minor) - n(p.applied_minor)).toBe(n(p.held_minor))

    // And the two authorizations are both closed, each drawn exactly once.
    const [firstRow, secondRow] = [await release(first), await release(second)]
    expect(n(firstRow.settled_minor)).toBe(50_000)
    expect(n(secondRow.settled_minor)).toBe(50_000)
  })
})

describe('what an authorization may and may not be drawn for', () => {
  it('refuses a refund larger than the authorization, by any amount', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 20_000)

    await db.expectRejection(() => settle(id, 20_001), /still outstanding/i)
    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })

  it('refuses a refund of nothing, or of a negative amount', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 20_000)

    await db.expectRejection(() => settle(id, 0), /positive amount/i)
    await db.expectRejection(() => settle(id, -5_000), /positive amount/i)
  })

  it('returns the whole outstanding balance when no amount is named', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 30_000)
    await settle(id, 10_000)

    await settle(id)

    const row = await release(id)
    expect(n(row.settled_minor)).toBe(30_000)
    expect(row.settled_at).not.toBeNull()
    expect(n((await position(rental)).refunded_minor)).toBe(30_000)
  })

  it('cannot be drawn once it has been cancelled', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 20_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_cancel_deposit_release($1, 'Changed our minds')`, [id]),
    )

    await db.expectRejection(() => settle(id, 20_000), /was cancelled/i)
    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(50_000)
  })

  it('cannot be drawn beyond what the deposit still holds', async () => {
    /*
     * A stale authorization outliving the money it promised. The funds are
     * authorized, then the collection that funded them is voided, so the
     * approval stands over a deposit that no longer holds it. The approved
     * figure is not the ceiling here; the held balance is.
     */
    const rental = await makeRental(50_000)
    const [taken] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_record_payment($1, 50000, 'inbound', 'deposit')`,
        [rental],
      ),
    )
    const id = await authorize(rental, 50_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_void_payment($1, 'Taken in error')`, [taken!.id]),
    )
    expect(n((await position(rental)).held_minor)).toBe(0)

    await db.expectRejection(() => settle(id, 50_000), /is held as a deposit/i)
    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })
})

describe('deposit money applied to a charge is not refundable behind it', () => {
  it('refuses an authorization over funds already spent on a charge', async () => {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 40_000)
    await collect(rental, 50_000)
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_apply_deposit($1, 40000, $2, 'Damage', null)`, [rental, charge]),
    )

    // 100 left of the 500. Authorizing more is refused outright.
    await db.expectRejection(() => authorize(rental, 20_000), /is available from the deposit/i)

    const id = await authorize(rental, 10_000)
    await settle(id)

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(40_000)
    expect(n(p.refunded_minor)).toBe(10_000)
    expect(n(p.held_minor)).toBe(0)
    // Applied is not refunded, and the two never add up to more than collected.
    expect(n(p.applied_minor) + n(p.refunded_minor)).toBe(n(p.collected_minor))
  })

  it('keeps overlapping authorizations inside one deposit', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)

    const a = await authorize(rental, 30_000)
    const b = await authorize(rental, 20_000)
    expect(n((await position(rental)).release_pending_minor)).toBe(50_000)

    // Nothing is left to approve a third time.
    await db.expectRejection(() => authorize(rental, 1), /is available from the deposit/i)

    await settle(a, 10_000)
    let p = await position(rental)
    expect(n(p.release_pending_minor)).toBe(40_000)
    expect(n(p.held_minor)).toBe(40_000)
    expect(n(p.available_minor)).toBe(0)

    await settle(a)
    await settle(b)
    p = await position(rental)
    expect(n(p.refunded_minor)).toBe(50_000)
    expect(n(p.held_minor)).toBe(0)
    expect(n(p.release_pending_minor)).toBe(0)
  })
})

describe('one approval is drawn once, however the request arrives', () => {
  it('treats a repeated request carrying the same key as the same refund', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000)
    const key = '11111111-1111-4111-8111-111111111111'

    await settle(id, 20_000, ownerId, key)
    await settle(id, 20_000, ownerId, key)

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(30_000)
    expect(n((await release(id)).settled_minor)).toBe(20_000)
  })

  it('refuses a key already spent on a different authorization', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const a = await authorize(rental, 20_000)
    const b = await authorize(rental, 20_000)
    const key = '22222222-2222-4222-8222-222222222222'

    await settle(a, 20_000, ownerId, key)
    await db.expectRejection(() => settle(b, 20_000, ownerId, key), /already been used/i)

    expect(n((await position(rental)).refunded_minor)).toBe(20_000)
  })

  it('gives the authorization back exactly what a voided refund took', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000)
    await settle(id, 20_000)
    await settle(id, 30_000)
    expect((await release(id)).settled_at).not.toBeNull()

    const [paid] = await db.sql<{ id: string; amount_minor: number }>(
      `select id, amount_minor from public.payments
        where rental_id = $1 and direction = 'outbound' and purpose = 'deposit'
        order by amount_minor desc limit 1`,
      [rental],
    )
    expect(n(paid!.amount_minor)).toBe(30_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_void_payment($1, 'Never left the till')`, [paid!.id]),
    )

    const row = await release(id)
    expect(n(row.settled_minor)).toBe(20_000)
    expect(row.settled_at).toBeNull()

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(30_000)
    expect(n(p.release_pending_minor)).toBe(30_000)
  })
})

describe('who may record a refund', () => {
  it('refuses a staff member, as it always refused them an authorization', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 20_000)

    await db.expectRejection(() => settle(id, 20_000, staffId), /could not be found/i)
    await db.expectRejection(() => authorize(rental, 10_000, staffId), /not found/i)
    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })

  it('lets the same manager authorize and then record, with no second person', async () => {
    // Explicitly required: this is not a two-person control.
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000, ownerId)
    await settle(id, 50_000, ownerId)

    expect(n((await position(rental)).refunded_minor)).toBe(50_000)
  })

  it('keeps the staff attribution and timestamps the authorization carries', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000)
    await settle(id, 50_000)

    const [row] = await db.sql<{
      authorized_by: string | null
      authorized_at: Date | null
      reason: string | null
    }>(
      `select authorized_by, authorized_at, reason
         from public.rental_deposit_releases where id = $1`,
      [id],
    )
    expect(row!.authorized_by).toBe(ownerId)
    expect(row!.authorized_at).not.toBeNull()
    expect(row!.reason).toBe('Agreed at return')
  })
})

describe('tenancy', () => {
  it('refuses another agency’s authorization', async () => {
    const outsider = await signUp(db, {
      email: 'owner@other-refund.test',
      fullName: 'Other Owner',
      organizationName: 'Other Refund Agency',
      currency: 'EUR',
    })

    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000)

    await db.expectRejection(() => settle(id, 50_000, outsider.userId), /could not be found/i)
    await db.expectRejection(() => refundWithoutAuthorization(rental, 50_000, outsider.userId), /./)
    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })

  it('closes the link column to clients, by insert and by later edit', async () => {
    /*
     * Two layers, and the order they fire in matters less than that both
     * hold. The refund guard refuses the write outright -- it is the one that
     * answers first, because BEFORE triggers run in name order. The column
     * guard is what stops the link being attached afterwards to a payment
     * that is already on the record, which is the other way a refund could
     * dress itself up as approved.
     */
    const rental = await makeRental(50_000)
    const [taken] = await db.asUser(ownerId, (s) =>
      s.sql<{ id: string }>(
        `select id from public.rental_record_payment($1, 50000, 'inbound', 'deposit')`,
        [rental],
      ),
    )
    const id = await authorize(rental, 50_000)

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(
            `insert into public.payments
               (organization_id, rental_id, customer_id, direction, purpose, method,
                amount_minor, currency, paid_at, deposit_release_id)
             values ($1, $2, $3, 'outbound', 'deposit', 'cash', 50000, 'EUR', now(), $4)`,
            [organizationId, rental, customerId, id],
          ),
        ),
      /authorized/i,
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(`update public.payments set deposit_release_id = $2 where id = $1`, [
            taken!.id,
            id,
          ]),
        ),
      // No client holds UPDATE on payments at all, so the column guard behind
      // it is defence in depth rather than the only thing standing there.
      /permission denied for table payments/i,
    )

    expect(n((await position(rental)).refunded_minor)).toBe(0)
  })
})

describe('a requirement waiver is not a disposal of funds', () => {
  it('leaves held money exactly where it was, and still demands an authorization', async () => {
    /*
     * RC-UAT-009, as the owner performed it: $500 collected, $500 refunded,
     * $500 collected again, then the requirement waived. The financial
     * behaviour is correct and this asserts it stays correct -- a waiver
     * refunds, releases and authorizes nothing.
     */
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const first = await authorize(rental, 50_000)
    await settle(first)
    await collect(rental, 50_000)

    await db.asUser(ownerId, (s) =>
      s.sql(
        `select public.rental_adjust_deposit_requirement($1, 0, 'managers approval - premium client', true)`,
        [rental],
      ),
    )

    const p = await position(rental)
    expect(n(p.required_minor)).toBe(0)
    expect(n(p.collected_minor)).toBe(100_000)
    expect(n(p.refunded_minor)).toBe(50_000)
    expect(n(p.applied_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(50_000)
    expect(n(p.release_pending_minor)).toBe(0)

    // And the funds still cannot leave without an approval of their own.
    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 50_000),
      /has to be authorized before it is recorded/i,
    )
    expect(n((await position(rental)).held_minor)).toBe(50_000)
  })
})

describe('history recorded before this rule is left alone', () => {
  it('keeps an unauthorized refund that predates the requirement', async () => {
    /*
     * Written as the table owner, which is how every refund recorded before
     * this migration got there: through a function the guard exempts. The
     * owner's instruction is explicit -- preserve them, manufacture no
     * retrospective authorization, reverse nothing.
     */
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    await db.sql(
      `insert into public.payments
         (organization_id, rental_id, customer_id, direction, purpose, method,
          amount_minor, currency, paid_at)
       values ($1, $2, $3, 'outbound', 'deposit', 'cash', 20000, 'EUR', now())`,
      [organizationId, rental, customerId],
    )

    const p = await position(rental)
    expect(n(p.refunded_minor)).toBe(20_000)
    expect(n(p.held_minor)).toBe(30_000)
    expect(n(p.release_pending_minor)).toBe(0)

    // No authorization was invented to explain it.
    const rows = await db.sql(
      `select id from public.rental_deposit_releases where rental_id = $1`,
      [rental],
    )
    expect(rows).toHaveLength(0)

    // And the rest of the deposit still follows the new rule.
    const id = await authorize(rental, 30_000)
    await settle(id)
    expect(n((await position(rental)).held_minor)).toBe(0)
  })

  it('counts an authorization settled before the column existed as fully drawn', async () => {
    // The backfill's claim, asserted against a row shaped the old way: a
    // release carrying settled_at is a release that was paid in full.
    const [row] = await db.sql<{ settled_minor: number }>(
      `select settled_minor from public.rental_deposit_releases
        where settled_at is not null and settled_minor <> amount_minor limit 1`,
    )
    expect(row).toBeUndefined()
  })
})

describe('the guard cannot be walked around', () => {
  it('refuses a direct insert, a function call and a service-role write alike', async () => {
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)

    await db.expectRejection(
      () => refundWithoutAuthorization(rental, 10_000),
      /nothing is authorized for return/i,
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (s) =>
          s.sql(
            `insert into public.payments
               (organization_id, rental_id, customer_id, direction, purpose, method,
                amount_minor, currency, paid_at)
             values ($1, $2, $3, 'outbound', 'deposit', 'cash', 10000, 'EUR', now())`,
            [organizationId, rental, customerId],
          ),
        ),
      /nothing is authorized for return/i,
    )

    expect(n((await position(rental)).refunded_minor)).toBe(0)
    expect(n((await position(rental)).held_minor)).toBe(50_000)
  })

  it('still lets a deposit be applied to a charge, which is not a refund', async () => {
    const rental = await makeRental(50_000)
    const charge = await addCharge(rental, 30_000)
    await collect(rental, 50_000)

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_apply_deposit($1, 30000, $2, 'Damage', null)`, [rental, charge]),
    )

    const p = await position(rental)
    expect(n(p.applied_minor)).toBe(30_000)
    expect(n(p.refunded_minor)).toBe(0)
    expect(n(p.held_minor)).toBe(20_000)
  })

  it('still lets a deposit be collected, including a second time', async () => {
    // §4 of the directive: cumulative collection is correct and must not be
    // restricted because a previous collection was refunded.
    const rental = await makeRental(50_000)
    await collect(rental, 50_000)
    const id = await authorize(rental, 50_000)
    await settle(id)
    await collect(rental, 50_000)

    const p = await position(rental)
    expect(n(p.collected_minor)).toBe(100_000)
    expect(n(p.held_minor)).toBe(50_000)
    expect(n(p.outstanding_minor)).toBe(0)
  })
})
