// @vitest-environment node
/**
 * RD-1 section 5.6, second pass — an identification number is revealed, not
 * served.
 *
 * What was true before: the workspace masked the number in the browser while
 * the payload behind the mask carried it in full, for every document of every
 * customer, on every visit. The mask was a curtain. A reveal left no trace.
 *
 * What these tests hold:
 *
 *   * `authenticated` cannot read the column at all — refused by privilege,
 *     at any role and any assurance level, not by a policy that could be
 *     widened later without anybody noticing.
 *   * The masked form is computed by the database and is what a list returns.
 *   * One function reveals the number, checks membership itself, and records
 *     who asked.
 *   * The record cannot contain the number: it has no text column.
 *   * The workflows that must survive — recording, correcting, expiry,
 *     qualification, files, and the licence number inside a signed agreement
 *     — survive.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let organizationId: string
let ownerId: string
let managerId: string
let staffId: string
let customerId: string
let passportId: string
let licenceId: string

let otherOrganizationId: string
let outsiderId: string

const PASSPORT = 'PA-7781-X'
const LICENCE = 'DL-4412-K'

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@document-reveal.test',
    organizationName: 'Document Reveal Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error('Provisioning failed')
  ownerId = owner.userId
  organizationId = owner.organizationId

  const manager = await signUp(db, { email: 'manager@document-reveal.test' })
  const staff = await signUp(db, { email: 'staff@document-reveal.test' })
  managerId = manager.userId
  staffId = staff.userId
  await addMember(db, organizationId, managerId, 'manager')
  await addMember(db, organizationId, staffId, 'staff')

  const outsider = await signUp(db, {
    email: 'outsider@document-reveal.test',
    organizationName: 'Somebody Else Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!outsider.organizationId) throw new Error('Second agency not created')
  outsiderId = outsider.userId
  otherOrganizationId = outsider.organizationId

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Lara', 'Mendes') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [passport] = await db.sql<{ id: string }>(
    `insert into public.customer_documents
       (organization_id, customer_id, document_type, document_number, issuing_country,
        expires_on)
     values ($1, $2, 'passport', $3, 'PT', '2032-01-01') returning id`,
    [organizationId, customerId, PASSPORT],
  )
  passportId = passport!.id

  const [licence] = await db.sql<{ id: string }>(
    `insert into public.customer_documents
       (organization_id, customer_id, document_type, document_number, issuing_country,
        expires_on, license_classes)
     values ($1, $2, 'driver_license', $3, 'PT', '2030-06-30', array['B','C1'])
     returning id`,
    [organizationId, customerId, LICENCE],
  )
  licenceId = licence!.id
}, 600_000)

afterAll(async () => db?.close())

describe('the number is not part of an ordinary read', () => {
  it('refuses the column to the owner', async () => {
    await db.asUser(ownerId, (session) =>
      session.expectRejection(
        () => session.sql(`select document_number from public.customer_documents`),
        /permission denied/i,
      ),
    )
  })

  it('refuses it to a manager and to staff as well', async () => {
    for (const actor of [managerId, staffId]) {
      await db.asUser(actor, (session) =>
        session.expectRejection(
          () => session.sql(`select document_number from public.customer_documents`),
          /permission denied/i,
        ),
      )
    }
  })

  /*
   * Asked of the catalog rather than of a query, because this is a privilege
   * and not a policy. A policy can be widened by a later migration without
   * anybody reading it; a grant that does not name the column cannot be.
   */
  it('is absent from the grant itself, not merely filtered', async () => {
    const rows = await db.sql<{ column_name: string }>(
      `select column_name from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'customer_documents'
          and grantee = 'authenticated' and privilege_type = 'SELECT'
          and column_name = 'document_number'`,
    )
    expect(rows).toEqual([])
  })

  it('serves the masked form instead, computed by the database', async () => {
    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{ document_number_masked: string; document_type: string }>(
        `select document_type, document_number_masked from public.customer_documents
          where customer_id = $1 order by document_type`,
        [customerId],
      ),
    )

    // The last four characters of the number AS PRESENTED, punctuation and
    // all -- the same rule the browser used to apply, now applied once, by
    // the database, where it cannot drift from the value it masks.
    expect(rows.map((row) => row.document_number_masked)).toEqual(['•••• 81-X', '•••• 12-K'])
  })

  it('leaves everything else about the document readable', async () => {
    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{ expires_on: string; license_classes: string[]; issuing_country: string }>(
        `select expires_on, license_classes, issuing_country from public.customer_documents
          where id = $1`,
        [licenceId],
      ),
    )

    // Expiry and qualification are the operational facts. They were never the
    // sensitive part and they have not moved.
    expect(new Date(row!.expires_on).toISOString().slice(0, 10)).toBe('2030-06-30')
    expect(row!.license_classes).toEqual(['B', 'C1'])
    expect(row!.issuing_country).toBe('PT')
  })
})

describe('the reveal', () => {
  const reveal = (actor: string, documentId: string) =>
    db.asUser(actor, (session) =>
      session.sql<{ customer_document_reveal: string }>(
        `select public.customer_document_reveal($1)`,
        [documentId],
      ),
    )

  it('gives a member of the agency the whole number', async () => {
    const [row] = await reveal(staffId, passportId)
    expect(row!.customer_document_reveal).toBe(PASSPORT)
  })

  it('records who asked, for which document, and when', async () => {
    const rows = await db.sql<{
      actor_id: string
      document_id: string
      customer_id: string
      organization_id: string
      revealed_at: string
    }>(
      `select actor_id, document_id, customer_id, organization_id, revealed_at
         from public.customer_document_reveals order by revealed_at`,
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]!.actor_id).toBe(staffId)
    expect(rows[0]!.document_id).toBe(passportId)
    expect(rows[0]!.customer_id).toBe(customerId)
    expect(rows[0]!.organization_id).toBe(organizationId)
    expect(Number.isFinite(new Date(rows[0]!.revealed_at).getTime())).toBe(true)
  })

  it('records a second look as a second event rather than overwriting the first', async () => {
    await reveal(managerId, passportId)

    const rows = await db.sql<{ actor_id: string }>(
      `select actor_id from public.customer_document_reveals order by revealed_at`,
    )
    expect(rows.map((row) => row.actor_id)).toEqual([staffId, managerId])
  })

  /*
   * A document in another agency and one that never existed answer
   * identically. The caller must not learn that an id belongs to somebody.
   */
  it('refuses a member of another agency, without saying the document exists', async () => {
    const message = await db.asUser(outsiderId, (session) =>
      session.expectRejection(
        () => session.sql(`select public.customer_document_reveal($1)`, [passportId]),
        /Document not found/i,
      ),
    )
    expect(message).not.toContain(PASSPORT)

    const missing = await db.asUser(outsiderId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_document_reveal($1)`, [
            '00000000-0000-4000-8000-000000000000',
          ]),
        /Document not found/i,
      ),
    )
    expect(missing).toBe(message)
  })

  it('leaves no record when it refuses', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.customer_document_reveals
        where organization_id = $1`,
      [otherOrganizationId],
    )
    expect(Number(row!.n)).toBe(0)
  })
})

describe('the record of a reveal', () => {
  it('has no column that could hold the number', async () => {
    const rows = await db.sql<{ column_name: string; data_type: string }>(
      `select column_name, data_type from information_schema.columns
        where table_schema = 'public' and table_name = 'customer_document_reveals'
          and data_type in ('text', 'character varying', 'json', 'jsonb')`,
    )
    expect(rows).toEqual([])
  })

  it('cannot be written by a client', async () => {
    await db.asUser(ownerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `insert into public.customer_document_reveals
               (organization_id, customer_id, document_id, actor_id)
             values ($1, $2, $3, $4)`,
            [organizationId, customerId, passportId, ownerId],
          ),
        /permission denied|row-level security/i,
      ),
    )
  })

  it('cannot be edited or deleted by a client', async () => {
    for (const statement of [
      `update public.customer_document_reveals set actor_id = actor_id`,
      `delete from public.customer_document_reveals`,
    ]) {
      await db.asUser(ownerId, (session) =>
        session.expectRejection(
          () => session.sql(statement),
          /permission denied|row-level security/i,
        ),
      )
    }
  })

  it('is readable by management and not by staff', async () => {
    const seenByManager = await db.asUser(managerId, (session) =>
      session.sql(`select id from public.customer_document_reveals`),
    )
    const seenByStaff = await db.asUser(staffId, (session) =>
      session.sql(`select id from public.customer_document_reveals`),
    )

    expect(seenByManager.length).toBeGreaterThan(0)
    expect(seenByStaff).toEqual([])
  })
})

describe('the workflows that had to survive', () => {
  it('still lets a member record a document and read everything but the number back', async () => {
    const [created] = await db.asUser(staffId, (session) =>
      session.sql<{ id: string; document_number_masked: string }>(
        `insert into public.customer_documents
           (organization_id, customer_id, document_type, document_number, issuing_country)
         values ($1, $2, 'national_id', 'NI-9921-Q', 'PT')
         returning id, document_number_masked`,
        [organizationId, customerId],
      ),
    )

    expect(created!.document_number_masked).toBe('•••• 21-Q')
  })

  it('still lets a member correct one', async () => {
    const [updated] = await db.asUser(staffId, (session) =>
      session.sql<{ document_number_masked: string }>(
        `update public.customer_documents set document_number = 'NI-9921-R'
          where customer_id = $1 and document_type = 'national_id'
        returning document_number_masked`,
        [customerId],
      ),
    )

    expect(updated!.document_number_masked).toBe('•••• 21-R')
  })

  /*
   * The agreement a customer signs carries their licence number, and must.
   * public.rental_issue_contract reads it through an app helper now that it
   * has no grant of its own; the helper checks membership for itself.
   */
  it('still gives a member the number where a contract needs it', async () => {
    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{ customer_document_number: string | null }>(
        `select app.customer_document_number($1)`,
        [licenceId],
      ),
    )
    expect(row!.customer_document_number).toBe(LICENCE)
  })

  it('gives another agency nothing through that helper either', async () => {
    const [row] = await db.asUser(outsiderId, (session) =>
      session.sql<{ customer_document_number: string | null }>(
        `select app.customer_document_number($1)`,
        [licenceId],
      ),
    )
    expect(row!.customer_document_number).toBeNull()
  })

  it('does not record a reveal for a contract read, because it is not one', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.customer_document_reveals where document_id = $1`,
      [licenceId],
    )
    expect(Number(row!.n)).toBe(0)
  })
})
