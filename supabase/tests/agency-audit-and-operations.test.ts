// @vitest-environment node
/**
 * P-8 and P-9: what happened in an agency, and what failed.
 *
 * THE TWO THINGS THAT WOULD BE WORST HERE, and they are opposites:
 *
 *   * **Showing too much.** The audit trail reads ten tables, one of which
 *     holds the confidential explanation behind a decision to refuse a
 *     customer. That note is held separately from the stated reason on
 *     purpose, and a trail that merged the two would undo the separation.
 *   * **Deleting too much.** A retention period is an agency's choice, and a
 *     sweep that honoured it over expense corrections, financing corrections
 *     or E5 classified records would be deleting the books and the
 *     fail-closed records with them.
 *
 * And for P-9: the reporting path is the one place a client writes a row of
 * its own, so it is checked for what it accepts, what it refuses, and whether
 * it can be used to fill the database.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let organizationId: string
let outsiderId: string

type Entry = {
  occurred_at: string
  category: string
  summary: string
  actor_name: string | null
  reason: string | null
  detail: Record<string, unknown>
}

const trail = (userId: string, orgId: string = organizationId) =>
  db.asUser(userId, (session) =>
    session.sql<Entry>(
      `select * from public.organization_audit_trail($1, now() - interval '30 days', now() + interval '1 day', 200, 0)`,
      [orgId],
    ),
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@audit.test',
    fullName: 'Audit Owner',
    organizationName: 'Audit Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@audit.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const other = await signUp(db, {
    email: 'owner@audit-other.test',
    organizationName: 'Other Audit Agency',
  })
  outsiderId = other.userId
}, 600_000)

afterAll(async () => db?.close())

describe('reading the trail', () => {
  it('shows a team event, with who did it', async () => {
    await db.sql(
      `insert into public.organization_team_events (organization_id, event, actor_name, target_name)
       values ($1,'invitation_created','Audit Owner','A Colleague')`,
      [organizationId],
    )

    const entries = await trail(ownerId)
    const team = entries.find((entry) => entry.category === 'team')
    expect(team).toBeDefined()
    expect(team!.summary).toContain('A Colleague')
    expect(team!.actor_name).toBe('Audit Owner')
  })

  it('refuses a manager, and another agency', async () => {
    await db.expectRejection(() => trail(managerId), /not found/i)
    await db.expectRejection(() => trail(outsiderId), /not found/i)
  })

  it('refuses a period that ends before it starts, and an unreasonable page', async () => {
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select * from public.organization_audit_trail($1, now(), now() - interval '1 day', 10, 0)`,
            [organizationId],
          ),
        ),
      /must end after it starts/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select * from public.organization_audit_trail($1, now() - interval '1 day', now(), 5000, 0)`,
            [organizationId],
          ),
        ),
      /between 1 and 500/i,
    )
  })

  it('never carries the confidential explanation behind an eligibility decision', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Audit','Subject') returning id`,
      [organizationId],
    )
    await db.sql(
      `insert into public.customer_eligibility_events (organization_id, customer_id, event_kind,
         previous_state, new_state, reason_category, reason, confidential_explanation, actor_id)
       values ($1,$2,'status_change','can_rent','do_not_rent','conduct',
         'Refused for conduct at the desk','THE PRIVATE NOTE NOBODY ELSE SEES',$3)`,
      [organizationId, customer!.id, ownerId],
    )

    const entries = await trail(ownerId)
    const eligibility = entries.find((entry) => entry.category === 'eligibility')
    expect(eligibility).toBeDefined()
    expect(eligibility!.reason).toBe('Refused for conduct at the desk')

    const everything = JSON.stringify(entries)
    expect(everything).not.toContain('THE PRIVATE NOTE')
  })

  it('shows one agency nothing of another', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ((select organization_id from public.organization_members where user_id = $1 limit 1),
         'individual','Their','Customer') returning id`,
      [outsiderId],
    )
    expect(customer!.id).toBeTruthy()

    const entries = await trail(ownerId)
    expect(entries.every((entry) => !JSON.stringify(entry).includes(customer!.id))).toBe(true)
  })
})

describe('how long it is kept', () => {
  /*
   * This block exists because the first design of this feature was wrong, and
   * the database said so. A retention setting with a sweep was written, and
   * `app.team_events_are_immutable` refused the delete: team history is
   * deletable only as part of its agency disappearing. That rule is older
   * than this feature and it is right -- a record of who was given access,
   * and who took it away, is exactly the record somebody wants gone when it
   * matters most.
   *
   * So the answer to "how long is it kept" is "for the life of the agency",
   * and these assertions pin the two halves of that.
   */
  it('refuses to delete team history outside an agency being removed', async () => {
    await db.sql(
      `insert into public.organization_team_events (organization_id, event, occurred_at, actor_name, target_name)
       values ($1,'member_removed', now() - interval '20 years','Old Actor','Old Target')`,
      [organizationId],
    )
    await db.expectRejection(
      () =>
        db.sql(
          `delete from public.organization_team_events
            where organization_id = $1 and occurred_at < now() - interval '15 years'`,
          [organizationId],
        ),
      /cannot be deleted once written/i,
    )
  })

  it('introduced no retention setting, because none could be honoured', async () => {
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from pg_attribute
        where attrelid = 'public.organization_settings'::regclass
          and attname = 'audit_retention_months' and attnum > 0 and not attisdropped`,
    )
    expect(row!.n).toBe(0)
  })
})

describe('recording a failure', () => {
  const record = (userId: string, surface: string, code: string, message?: string) =>
    db.asUser(userId, (session) =>
      session.sql(`select public.record_operational_event($1,$2,$3,$4)`, [
        organizationId,
        surface,
        code,
        message ?? null,
      ]),
    )

  const events = () =>
    db.sql<{ surface: string; code: string; occurrences: number; message: string | null }>(
      `select surface, code, occurrences, message from public.operational_events
        where organization_id = $1 order by surface, code`,
      [organizationId],
    )

  it('counts repeats into one row rather than a row each', async () => {
    // A failing page in a retry loop is thousands of events a minute. One row
    // an hour with a count is the same information and cannot fill a database.
    for (let index = 0; index < 25; index += 1) {
      await record(managerId, 'rentals.detail', '42501', 'Rental not found.')
    }

    const rows = (await events()).filter((row) => row.surface === 'rentals.detail')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.occurrences).toBe(25)
  })

  it('keeps the first message of the hour, not the last', async () => {
    await record(managerId, 'reports.fleet', '57014', 'First message.')
    await record(managerId, 'reports.fleet', '57014', 'A later one.')

    const row = (await events()).find((entry) => entry.surface === 'reports.fleet')!
    expect(row.message).toBe('First message.')
  })

  it('drops a malformed report rather than raising it', async () => {
    // A reporting path that fails in front of somebody already looking at a
    // failure is worse than no report at all.
    await record(managerId, 'Rentals Detail!!', '42501')
    await record(managerId, 'rentals.detail', 'code with spaces')

    const rows = await events()
    expect(rows.some((row) => row.surface.includes(' '))).toBe(false)
    expect(rows.some((row) => row.code.includes(' '))).toBe(false)
  })

  it('caps and flattens the message, so it cannot carry a payload', async () => {
    await record(managerId, 'booking.lead', '23514', `${'x'.repeat(900)}\n\nand more`)

    const row = (await events()).find((entry) => entry.surface === 'booking.lead')!
    expect(row.message!.length).toBe(500)
    expect(row.message).not.toContain('\n')
  })

  it('refuses a member of another agency', async () => {
    await db.expectRejection(
      () =>
        db.asUser(outsiderId, (session) =>
          session.sql(`select public.record_operational_event($1,'rentals.detail','42501',null)`, [
            organizationId,
          ]),
        ),
      /not found/i,
    )
  })

  it('cannot be written directly by a client at any role', async () => {
    const [row] = await db.sql<{ i: boolean; u: boolean; d: boolean }>(
      `select has_table_privilege('authenticated','public.operational_events','INSERT') as i,
              has_table_privilege('authenticated','public.operational_events','UPDATE') as u,
              has_table_privilege('authenticated','public.operational_events','DELETE') as d`,
    )
    expect(row).toEqual({ i: false, u: false, d: false })
  })

  it('is read by an administrator and not by a manager', async () => {
    const asOwner = await db.asUser(ownerId, (session) =>
      session.sql(
        `select * from public.organization_operational_summary($1, now() - interval '1 day', now() + interval '1 day')`,
        [organizationId],
      ),
    )
    expect(asOwner.length).toBeGreaterThan(0)

    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select * from public.organization_operational_summary($1, now() - interval '1 day', now() + interval '1 day')`,
            [organizationId],
          ),
        ),
      /not found/i,
    )
  })

  it('sweeps itself after ninety days, whatever an agency chose for its audit trail', async () => {
    await db.sql(
      `insert into public.operational_events (organization_id, occurred_hour, surface, code)
       values ($1, now() - interval '200 days', 'old.surface', 'X1')`,
      [organizationId],
    )
    const removed = await db.sql<{ n: number }>(
      `select app.purge_expired_operational_events(1000) as n`,
    )
    expect(Number(removed[0]!.n)).toBe(1)

    const rows = await events()
    expect(rows.some((row) => row.surface === 'old.surface')).toBe(false)
  })
})
