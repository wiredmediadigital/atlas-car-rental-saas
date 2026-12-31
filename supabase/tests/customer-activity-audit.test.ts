// @vitest-environment node
/**
 * RD-1, section 5.7 — the Activity tab's audit, proved underneath the browser.
 *
 * The workspace shows eligibility history and says, in as many words, that
 * the record cannot be edited or removed and that a correction is a further
 * decision. That is a claim about the database, not about the interface, and
 * a claim a screen makes about a person's history is worth proving.
 *
 * Four things are checked here:
 *
 *   1. NOBODY CAN EDIT OR REMOVE AN EVENT. Not staff, not a manager, not an
 *      administrator, not the owner. `authenticated` holds SELECT and nothing
 *      else, so an UPDATE or a DELETE is refused by privilege before RLS is
 *      even consulted.
 *   2. A CORRECTION IS A FURTHER EVENT, and both survive.
 *   3. HISTORY SURVIVES A PROFILE CHANGE. Renaming or archiving a customer
 *      leaves every decision about them exactly where it was.
 *   4. THE ACTOR IS THE PERSON WHO DECIDED, recorded per event, so a history
 *      inherited by a new manager says who did what.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let ownerId: string
let adminId: string
let managerId: string
let staffId: string
let customerId: string

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@activity-audit.test',
    organizationName: 'Activity Audit Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Madrid',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  ownerId = owner.userId
  organizationId = owner.organizationId

  const admin = await signUp(db, { email: 'admin@activity-audit.test' })
  const manager = await signUp(db, { email: 'manager@activity-audit.test' })
  const staff = await signUp(db, { email: 'staff@activity-audit.test' })
  adminId = admin.userId
  managerId = manager.userId
  staffId = staff.userId
  await addMember(db, organizationId, adminId, 'admin')
  await addMember(db, organizationId, managerId, 'manager')
  await addMember(db, organizationId, staffId, 'staff')

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Rosa', 'Iglesias') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  // One real decision, taken by the manager, to have a history to protect.
  await db.asUser(managerId, (session) =>
    session.sql(
      `select public.customer_eligibility_transition(
         $1, 'flagged', 'conduct', 'Left the vehicle unlocked overnight')`,
      [customerId],
    ),
  )
}, 600_000)

afterAll(async () => db?.close())

const events = () =>
  db.asUser(managerId, (session) =>
    session.sql<{
      id: string
      previous_state: string
      new_state: string
      reason: string
      actor_id: string
      created_at: string
    }>(
      `select id, previous_state, new_state, reason, actor_id, created_at
         from public.customer_eligibility_events
        where customer_id = $1
        order by created_at`,
      [customerId],
    ),
  )

describe('an eligibility decision cannot be edited or removed', () => {
  it('refuses an update from the owner', async () => {
    const [event] = await events()

    await db.expectRejection(() =>
      db.asUser(ownerId, (session) =>
        session.sql(
          `update public.customer_eligibility_events set reason = 'rewritten' where id=$1`,
          [event!.id],
        ),
      ),
    )

    const [after] = await events()
    expect(after!.reason).toBe('Left the vehicle unlocked overnight')
  })

  it('refuses a delete from the owner', async () => {
    const [event] = await events()

    await db.expectRejection(() =>
      db.asUser(ownerId, (session) =>
        session.sql(`delete from public.customer_eligibility_events where id=$1`, [event!.id]),
      ),
    )

    expect(await events()).toHaveLength(1)
  })

  it('refuses both from an administrator, a manager and staff', async () => {
    const [event] = await events()

    for (const actor of [adminId, managerId, staffId]) {
      await db.expectRejection(() =>
        db.asUser(actor, (session) =>
          session.sql(`update public.customer_eligibility_events set reason='x' where id=$1`, [
            event!.id,
          ]),
        ),
      )
      await db.expectRejection(() =>
        db.asUser(actor, (session) =>
          session.sql(`delete from public.customer_eligibility_events where id=$1`, [event!.id]),
        ),
      )
    }

    expect(await events()).toHaveLength(1)
  })

  /*
   * The reason there is nothing to edit: the table has no updated_at and
   * `authenticated` was granted SELECT alone. A later migration that granted
   * UPDATE would make the Activity tab's promise false, so the grant itself
   * is the assertion.
   */
  it('grants signed-in users nothing but SELECT on the table', async () => {
    const grants = await db.sql<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_schema='public' and table_name='customer_eligibility_events'
          and grantee='authenticated'`,
    )

    expect(grants.map((row) => row.privilege_type).sort()).toEqual(['SELECT'])
  })

  it('carries no column that would let an event be silently rewritten', async () => {
    const columns = await db.sql<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema='public' and table_name='customer_eligibility_events'`,
    )

    expect(columns.map((row) => row.column_name)).not.toContain('updated_at')
  })
})

describe('a correction is a further decision, not an alteration', () => {
  it('keeps the original beside the correction, in order', async () => {
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_reinstate(
           $1, 'conduct', 'Spoke to them; the vehicle was locked after all')`,
        [customerId],
      ),
    )

    const all = await events()
    expect(all).toHaveLength(2)
    expect(all[0]!.new_state).toBe('flagged')
    expect(all[1]!.previous_state).toBe('flagged')
    expect(all[1]!.new_state).toBe('can_rent')
    expect(all[0]!.reason).toBe('Left the vehicle unlocked overnight')
  })

  it('attributes each decision to the person who took it', async () => {
    await db.asUser(adminId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition(
           $1, 'restricted', 'safety', 'Second incident, pending review')`,
        [customerId],
      ),
    )

    const all = await events()
    expect(all).toHaveLength(3)
    expect(all[0]!.actor_id).toBe(managerId)
    expect(all[2]!.actor_id).toBe(adminId)
  })

  it('records when each decision was taken, in order', async () => {
    const all = await events()
    const times = all.map((row) => new Date(row.created_at).getTime())

    expect(times.every((value) => Number.isFinite(value))).toBe(true)
    expect([...times].sort((a, b) => a - b)).toEqual(times)
  })
})

describe('history survives what happens to the profile afterwards', () => {
  it('keeps every decision when the customer is renamed', async () => {
    const before = await events()

    await db.asUser(managerId, (session) =>
      session.sql(`update public.customers set first_name='Rosa María' where id=$1`, [customerId]),
    )

    const after = await events()
    expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id))
    expect(after.map((row) => row.reason)).toEqual(before.map((row) => row.reason))
  })

  it('keeps every decision when the customer is archived', async () => {
    const before = await events()

    await db.asUser(managerId, (session) =>
      session.sql(`update public.customers set archived_at = now() where id=$1`, [customerId]),
    )

    expect((await events()).map((row) => row.id)).toEqual(before.map((row) => row.id))
  })

  it('still shows an ordinary member of staff nothing of it', async () => {
    const seen = await db.asUser(staffId, (session) =>
      session.sql(`select id from public.customer_eligibility_events where customer_id=$1`, [
        customerId,
      ]),
    )

    expect(seen).toEqual([])
  })
})
