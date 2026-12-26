import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type Session,
  type World,
} from './support/world'

let world: World
let fixture: Fixture

beforeAll(async () => {
  world = await startWorld()
  const session = await world.open()
  fixture = await seedFixture(session, 'wave2-remediation')
  await subscribeFixture(session, fixture.organizationId)
  await session.end()
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

/**
 * Genuine two-session races for the Wave 2 consolidated remediation.
 *
 * The PGlite harness that carries the rest of this programme's database tests
 * is one connection, so what it proves about concurrency is the serialized
 * equivalent: the state a second transaction would have committed, applied
 * before the first one runs. That is a real property and it is not this one.
 *
 * This file is the real thing — a container, a replayed migration tree, and
 * two sessions holding locks against each other, with `waitUntilBlocked`
 * so nothing is inferred from a sleep.
 */

/** A manager, so approvals and requirement adjustments are authorized. */
async function managerId(session: Session, label: string): Promise<string> {
  await session.reset()
  const [user] = await session.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data)
     values ($1, '{"full_name":"Harness Manager"}'::jsonb) returning id`,
    [`wave2-remediation-${label}@concurrency.invalid`],
  )
  await session.query(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'manager')`,
    [fixture.organizationId, user!.id],
  )
  return user!.id
}

/**
 * A reserved rental carrying a frozen requirement.
 *
 * The requirement is set by moving the AGENCY default and letting the freeze
 * trigger take it, because writing `deposit_minor` directly is refused -- that
 * is the control under test, not a fixture inconvenience.
 */
async function reservedRentalRequiring(
  session: Session,
  label: string,
  requiredMinor: number,
): Promise<string> {
  await session.reset()
  await session.query(
    `update public.organization_settings set default_deposit_minor = $2 where organization_id = $1`,
    [fixture.organizationId, requiredMinor],
  )
  const [rental] = await session.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'USD', 'reserved', 0, 5000)
     returning id`,
    [
      fixture.organizationId,
      fixture.vehicleId,
      fixture.customerId,
      `2029-05-${label}T09:00:00Z`,
      `2029-05-${label}T18:00:00Z`,
    ],
  )
  await session.query(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [fixture.organizationId, rental!.id, fixture.customerId],
  )
  return rental!.id
}

const collectDeposit = (session: Session, rentalId: string, minor: number) =>
  session.query(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
    rentalId,
    minor,
  ])

const checkOut = (session: Session, rentalId: string) =>
  session.query(
    `select public.rental_check_out($1, 1000, null, null,
       (select starts_at from public.rentals where id = $1))`,
    [rentalId],
  )

describe('a handover racing a change to what the deposit has to be', () => {
  /*
   * The browser read a $100 requirement, the desk collected $100, and a
   * manager raised it to $450 in the next room. Both transactions are open at
   * once. The guard re-reads the position inside the checkout transaction, so
   * the question is whether it re-reads the REQUIREMENT too, or trusts the row
   * it loaded first.
   */
  it('refuses the handover when the requirement is raised first and commits first', async () => {
    const setup = await world.open()
    const manager = await managerId(setup, 'raise-first')
    const rentalId = await reservedRentalRequiring(setup, '11', 10_000)
    await setup.asUser(fixture.ownerId)
    await collectDeposit(setup, rentalId, 10_000)

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()

    // A: the manager raises the requirement and holds the row.
    await a.asUser(manager)
    await a.query('begin')
    await a.query(
      `select public.rental_adjust_deposit_requirement($1, 45000, 'Damage history on the previous hire.', false)`,
      [rentalId],
    )

    // B: the desk asks for the handover, on a browser that still believes 10,000.
    await b.asUser(fixture.ownerId)
    const bDone = b
      .query('begin')
      .then(() => checkOut(b, rentalId))
      .then(() => b.query('commit'))
      .then(() => 'committed')
      .catch((error: Error) => error.message)

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B is waiting on A, not racing past it').toBe('Lock')

    await a.query('commit')

    const outcome = await bDone
    expect(outcome, 'the handover must see the raised requirement').toMatch(
      /Collect the full required deposit/,
    )

    const [rental] = await setup.query<{ status: string; deposit_minor: string }>(
      `select status::text, deposit_minor::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.status).toBe('reserved')
    expect(rental!.deposit_minor).toBe('45000')

    await a.end()
    await b.end()
    await watcher.end()
    await setup.end()
  })

  /*
   * The other way round. A waiver and a handover are both legitimate; the
   * handover must not be refused on a requirement that has just been lifted,
   * and the held money must not move because of either.
   */
  it('allows the handover when an authorized waiver commits first, and moves no money', async () => {
    const setup = await world.open()
    const manager = await managerId(setup, 'waive-first')
    const rentalId = await reservedRentalRequiring(setup, '12', 30_000)
    await setup.asUser(fixture.ownerId)
    await collectDeposit(setup, rentalId, 30_000)

    const [before] = await setup.query<{ held: string }>(
      `select deposit_held_minor::text as held from public.rentals where id = $1`,
      [rentalId],
    )

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()

    await a.asUser(manager)
    await a.query('begin')
    await a.query(
      `select public.rental_adjust_deposit_requirement($1, 0, 'Long-standing corporate account.', true)`,
      [rentalId],
    )

    await b.asUser(fixture.ownerId)
    const bDone = b
      .query('begin')
      .then(() => checkOut(b, rentalId))
      .then(() => b.query('commit'))
      .then(() => 'committed')
      .catch((error: Error) => error.message)

    expect((await world.waitUntilBlocked(watcher, b.pid)).wait_event_type).toBe('Lock')
    await a.query('commit')
    expect(await bDone).toBe('committed')

    const [after] = await setup.query<{ status: string; held: string; required: string }>(
      `select status::text, deposit_held_minor::text as held, deposit_minor::text as required
         from public.rentals where id = $1`,
      [rentalId],
    )
    expect(after!.status).toBe('active')
    expect(after!.required).toBe('0')
    // Requirement state and money movement are separate concepts, under
    // contention as much as anywhere else.
    expect(after!.held).toBe(before!.held)

    await a.end()
    await b.end()
    await watcher.end()
    await setup.end()
  })
})

describe('a Restricted commitment racing its own approval', () => {
  async function restrictedDraft(setup: Session, label: string, manager: string) {
    // Raw inserts run on the reset connection: Wave 2 revoked INSERT on
    // public.customers from `authenticated`, which is a control rather than a
    // fixture inconvenience.
    await setup.reset()
    const [customer] = await setup.query<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Restricted', $2) returning id`,
      [fixture.organizationId, label],
    )
    const [rental] = await setup.query<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          deposit_minor, tax_rate_bps, daily_rate_minor)
       values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'USD', 'draft', 0, 0, 5000)
       returning id`,
      [
        fixture.organizationId,
        fixture.vehicleId,
        customer!.id,
        `2030-06-${label}T09:00:00Z`,
        `2030-06-${label}T18:00:00Z`,
      ],
    )
    await setup.query(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1, $2, $3, 'primary')`,
      [fixture.organizationId, rental!.id, customer!.id],
    )
    await setup.asUser(manager)
    await setup.query(
      `select public.customer_eligibility_transition($1, 'restricted', 'conduct', 'Harness restriction')`,
      [customer!.id],
    )
    await setup.reset()
    return { customerId: customer!.id, rentalId: rental!.id }
  }

  /*
   * The confirmation consumes the approval inside its own transaction. The
   * question is what happens to a confirmation that arrives while the approval
   * it depends on is still uncommitted and therefore invisible.
   *
   * Measured: it does not race past and it does not fail. It BLOCKS, because
   * both statements take the same row locks, and when the approval commits the
   * confirmation sees it and succeeds. Serialization is the mechanism, which is
   * a stronger answer than a refusal would have been -- a refusal would have
   * made two legitimate operations race for who went first.
   */
  it('makes a confirmation wait for the approval it depends on, rather than overtaking it', async () => {
    const setup = await world.open()
    const manager = await managerId(setup, 'approve-race')
    const { customerId, rentalId } = await restrictedDraft(setup, '21', manager)

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()

    await a.asUser(manager)
    await a.query('begin')
    await a.query(
      `select public.customer_eligibility_approve_commitment($1, $2, 'Reviewed identity and documents')`,
      [rentalId, customerId],
    )

    // B is issued without awaiting, so it is in flight while we watch it.
    await b.asUser(manager)
    const bDone = b
      .query('begin')
      .then(() => b.query(`select public.rental_confirm($1)`, [rentalId]))
      .then(() => b.query('commit'))
      .then(() => 'confirmed')
      .catch((error: Error) => error.message)

    const blocked = await world.waitUntilBlocked(watcher, b.pid)
    expect(blocked.wait_event_type, 'B waits on A rather than deciding without it').toBe('Lock')

    await a.query('commit')
    expect(await bDone).toBe('confirmed')

    const [rental] = await setup.query<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.status).toBe('reserved')

    // And the approval it waited for is the one it used up.
    const [open] = await setup.query<{ count: string }>(
      `select count(*)::text as count
         from public.customer_eligibility_commitment_approvals
        where rental_id = $1 and consumed_at is null`,
      [rentalId],
    )
    expect(open!.count).toBe('0')

    await a.end()
    await b.end()
    await watcher.end()
    await setup.end()
  })

  /*
   * One approval, two confirmations, both in flight. Exactly one may consume
   * it. This is the property the unique partial index and the FOR UPDATE in
   * app.assert_customer_eligible_for_commitment exist for, and a single
   * connection cannot test it.
   */
  it('lets exactly one of two racing confirmations consume a single approval', async () => {
    const setup = await world.open()
    const manager = await managerId(setup, 'reuse-race')
    const first = await restrictedDraft(setup, '22', manager)
    const second = await restrictedDraft(setup, '23', manager)

    // The same customer on both rentals, approved once on the first only.
    await setup.reset()
    await setup.query(`update public.rentals set customer_id = $2 where id = $1`, [
      second.rentalId,
      first.customerId,
    ])
    await setup.query(`update public.rental_drivers set customer_id = $2 where rental_id = $1`, [
      second.rentalId,
      first.customerId,
    ])
    await setup.asUser(manager)
    await setup.query(
      `select public.customer_eligibility_approve_commitment($1, $2, 'Reviewed identity and documents')`,
      [first.rentalId, first.customerId],
    )
    await setup.reset()

    const a = await world.open()
    const b = await world.open()
    await a.asUser(manager)
    await b.asUser(manager)

    const [aOutcome, bOutcome] = await Promise.all([
      a
        .query(`select public.rental_confirm($1)`, [first.rentalId])
        .then(() => 'confirmed')
        .catch((error: Error) => error.message),
      b
        .query(`select public.rental_confirm($1)`, [second.rentalId])
        .then(() => 'confirmed')
        .catch((error: Error) => error.message),
    ])

    // The approval is bound to one rental, so the other is refused whichever
    // order they arrive in. An approval is never reusable.
    expect(aOutcome).toBe('confirmed')
    expect(bOutcome).toMatch(/Manager approval is required/)

    const [consumed] = await setup.query<{ open: string }>(
      `select count(*)::text as open
         from public.customer_eligibility_commitment_approvals
        where customer_id = $1 and consumed_at is null`,
      [first.customerId],
    )
    expect(consumed!.open).toBe('0')

    await a.end()
    await b.end()
    await setup.end()
  })

  /*
   * A commitment in flight while the customer is moved to Do not rent. The
   * commitment must not slip under the change.
   */
  it('refuses a confirmation that races a transition to Do not rent', async () => {
    const setup = await world.open()
    const manager = await managerId(setup, 'dnr-race')
    const { customerId, rentalId } = await restrictedDraft(setup, '24', manager)
    await setup.asUser(manager)
    await setup.query(
      `select public.customer_eligibility_reinstate($1, 'conduct', 'Cleared for the harness')`,
      [customerId],
    )
    await setup.reset()

    const a = await world.open()
    const b = await world.open()
    const watcher = await world.open()

    const owner = fixture.ownerId
    await a.asUser(owner)
    await a.query('begin')
    await a.query(
      `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Harness DNR')`,
      [customerId],
    )

    await b.asUser(manager)
    const bDone = b
      .query('begin')
      .then(() => b.query(`select public.rental_confirm($1)`, [rentalId]))
      .then(() => b.query('commit'))
      .then(() => 'confirmed')
      .catch((error: Error) => error.message)

    expect((await world.waitUntilBlocked(watcher, b.pid)).wait_event_type).toBe('Lock')
    await a.query('commit')

    expect(await bDone).toMatch(/Do not rent/)

    const [rental] = await setup.query<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental!.status).toBe('draft')

    await a.end()
    await b.end()
    await watcher.end()
    await setup.end()
  })
})

describe('two conversions of the same booking request', () => {
  /*
   * A lead converted twice produces two rentals for one request, and the
   * second one holds a vehicle nobody asked for. Exactly one must win.
   */
  it('lets exactly one of two racing conversions create a rental', async () => {
    const setup = await world.open()
    await setup.reset()
    const [lead] = await setup.query<{ id: string }>(
      `insert into public.booking_leads
         (organization_id, vehicle_id, reference, full_name, email, phone,
          phone_country_code, phone_e164,
          starts_at, ends_at, status, currency, daily_rate_minor, billable_days,
          quoted_total_minor)
       values ($1, $2, 'REQ-RACE0001', 'Racing Requester', 'racer@concurrency.invalid',
               '+1 415 555 2671', 'US', '+14155552671',
               '2031-02-01T09:00:00Z'::timestamptz,
               '2031-02-04T09:00:00Z'::timestamptz, 'new', 'USD', 5000, 3, 15000)
       returning id`,
      [fixture.organizationId, fixture.vehicleId],
    )

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const convert = (session: Session) =>
      session
        .query(
          `select * from public.convert_booking_lead(
             $1, '{"identity_decisions": []}'::jsonb, null::uuid[])`,
          [lead!.id],
        )
        .then(() => 'converted')
        .catch((error: Error) => error.message)

    const [aOutcome, bOutcome] = await Promise.all([convert(a), convert(b)])

    const won = [aOutcome, bOutcome].filter((outcome) => outcome === 'converted')
    const lost = [aOutcome, bOutcome].filter((outcome) => outcome !== 'converted')
    expect(
      won,
      `exactly one may convert; outcomes were ${JSON.stringify([aOutcome, bOutcome])}`,
    ).toHaveLength(1)
    // The loser is told the request is already converted, not given a second
    // rental. The lead row is taken FOR UPDATE, so the two serialize.
    expect(lost[0]).toMatch(/already been converted/)

    const [rentals] = await setup.query<{ count: string }>(
      `select count(*)::text as count from public.rentals
        where organization_id = $1 and starts_at = '2031-02-01T09:00:00Z'::timestamptz`,
      [fixture.organizationId],
    )
    expect(rentals!.count).toBe('1')

    await a.end()
    await b.end()
    await setup.end()
  })
})
