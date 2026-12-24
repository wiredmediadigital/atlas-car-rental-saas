// @vitest-environment node
/**
 * Regression cover for the "Edit customer" behaviour the owner already relies
 * on, held against the Wave 2 phone-identity enforcement.
 *
 * The shared-contact duplicate warning, editing a customer who has no verified
 * phone identity, and a signed agreement that does not change when the customer
 * record does, all worked before Wave 2 and all have to keep working. Each is
 * exercised through the path a caller actually reaches — the authenticated
 * PostgREST surface under RLS, or the service-role RPC the
 * `customer-phone-identity` Edge Function calls — not by writing the table as
 * the owner, which would prove nothing about the boundary.
 *
 * Which path is which, as of this branch:
 *   create / edit of contact details   -> Edge Function -> service-role-only
 *                                         customer_{create,update}_with_phone_identity
 *   unrelated profile fields           -> direct PostgREST UPDATE under the
 *                                         customers_update RLS policy, with
 *                                         app.guard_customer_phone_identity_write()
 *                                         refusing identity writes
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let otherOwnerId: string
let otherOrganizationId: string
let vehicleId: string

let seq = 0

type CustomerRow = {
  id: string
  phone: string | null
  phone_country_code: string | null
  phone_e164: string | null
}

/** The payload shape the Edge Function hands to the service RPC. */
function detailsWithIdentity(overrides: Record<string, unknown> = {}) {
  seq += 1
  return {
    customer_type: 'individual',
    first_name: 'Verified',
    last_name: `Customer ${seq}`,
    email: `verified-${seq}@edit.test`,
    phone: '06 12 34 56 78',
    phone_country_code: 'FR',
    phone_e164: '+33612345678',
    ...overrides,
  }
}

const serviceCreate = (details: Record<string, unknown>, actor = ownerId, org = organizationId) =>
  db.asServiceRole(actor, (session) =>
    session.sql<CustomerRow>(
      `select id, phone, phone_country_code, phone_e164
         from public.customer_create_with_phone_identity($1, true, $2, $3::jsonb, $4::jsonb)`,
      [actor, org, JSON.stringify(details), JSON.stringify([])],
    ),
  )

const serviceUpdate = (
  customerId: string,
  details: Record<string, unknown>,
  actor = ownerId,
  org = organizationId,
) =>
  db.asServiceRole(actor, (session) =>
    session.sql<CustomerRow>(
      `select id, phone, phone_country_code, phone_e164
         from public.customer_update_with_phone_identity($1, true, $2, $3, $4::jsonb)`,
      [actor, org, customerId, JSON.stringify(details)],
    ),
  )

/** A customer the way history left one: a number, no verified identity. */
async function legacyCustomer(phone = '01 02 03 04 05', extra = ''): Promise<string> {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers
       (organization_id, first_name, last_name, email, phone, secondary_phone)
     values ($1, 'Legacy', $2, $3, $4, $5) returning id`,
    [
      organizationId,
      `Customer ${seq}`,
      `legacy-${seq}@edit.test`,
      phone,
      extra === '' ? null : extra,
    ],
  )
  return row!.id
}

type Duplicate = { customer_id: string; match_reason: string; match_strength: string }

const duplicates = (
  phone: string | null,
  excludeCustomerId: string | null = null,
  actor = staffId,
  org = organizationId,
) =>
  db.asUser(actor, (session) =>
    session.sql<Duplicate>(
      `select customer_id, match_reason, match_strength
         from public.find_customer_duplicates($1, null, $2, '[]'::jsonb, $3)`,
      [org, phone, excludeCustomerId],
    ),
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@customer-edit.test',
    fullName: 'Edit Owner',
    organizationName: 'Edit Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@customer-edit.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@other-edit.test',
    organizationName: 'Other Edit Agency',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Test', 'Edit', 'EDIT-0001', 'EUR', 5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 600_000)

afterAll(async () => db?.close())

describe('create and edit are distinguishable at the server boundary', () => {
  it('demands a country-qualified identity to establish one on create', async () => {
    await expect(
      serviceCreate({ ...detailsWithIdentity(), phone_country_code: null, phone_e164: null }),
    ).rejects.toThrow(/country-qualified phone is required/i)
  })

  it('does not demand one to edit a customer who never had one', async () => {
    const legacy = await legacyCustomer('01 02 03 04 05')
    const [updated] = await serviceUpdate(legacy, {
      customer_type: 'individual',
      first_name: 'Legacy',
      last_name: 'Renamed',
      email: 'legacy-renamed@edit.test',
      phone: '01 02 03 04 05',
      phone_country_code: null,
      phone_e164: null,
      city: 'Casablanca',
    })
    // Still no identity, and none invented from the address it just gained.
    expect(updated).toMatchObject({
      phone: '01 02 03 04 05',
      phone_country_code: null,
      phone_e164: null,
    })
  })

  it('lets an unrelated profile edit through the ordinary client path with no phone at all', async () => {
    const legacy = await legacyCustomer('01 02 03 04 05')
    await db.asUser(staffId, async (session) => {
      await session.sql(
        `update public.customers set notes = 'Prefers morning pickups' where id = $1`,
        [legacy],
      )
      await session.sql(`update public.customers set city = 'Rabat' where id = $1`, [legacy])
      await session.sql(`update public.customers set archived_at = now() where id = $1`, [legacy])
      await session.sql(`update public.customers set archived_at = null where id = $1`, [legacy])
    })
    const [row] = await db.sql<CustomerRow & { notes: string }>(
      `select id, phone, phone_country_code, phone_e164, notes from public.customers where id = $1`,
      [legacy],
    )
    expect(row).toMatchObject({ phone_e164: null, notes: 'Prefers morning pickups' })
  })

  it('refuses to drop an established identity on an edit', async () => {
    const [created] = await serviceCreate(detailsWithIdentity())
    await expect(
      serviceUpdate(created!.id, {
        ...detailsWithIdentity(),
        phone: '',
        phone_country_code: null,
        phone_e164: null,
      }),
    ).rejects.toThrow(/country-qualified phone is required/i)

    const [unchanged] = await db.sql<CustomerRow>(
      `select id, phone, phone_country_code, phone_e164 from public.customers where id = $1`,
      [created!.id],
    )
    expect(unchanged).toMatchObject({ phone_country_code: 'FR', phone_e164: '+33612345678' })
  })

  it('refuses a new raw number left behind the old validated pair', async () => {
    const [created] = await serviceCreate(detailsWithIdentity())
    await expect(
      serviceUpdate(created!.id, {
        ...detailsWithIdentity(),
        phone: '07 98 76 54 32',
        phone_country_code: 'FR',
        phone_e164: '+33612345678',
      }),
    ).rejects.toThrow(/revalidate the phone number/i)
  })

  it('accepts a genuinely revalidated identity on an edit', async () => {
    const [created] = await serviceCreate(detailsWithIdentity())
    const [updated] = await serviceUpdate(created!.id, {
      ...detailsWithIdentity(),
      phone: '07 12 34 56 78',
      phone_country_code: 'FR',
      phone_e164: '+33712345678',
    })
    expect(updated).toMatchObject({
      phone: '07 12 34 56 78',
      phone_country_code: 'FR',
      phone_e164: '+33712345678',
    })
  })

  it('keeps the edit RPC off the client surface and the direct guard in place', async () => {
    const [grants] = await db.sql<Record<string, boolean>>(
      `select
         has_function_privilege('authenticated',
           'public.customer_update_with_phone_identity(uuid,boolean,uuid,uuid,jsonb)','execute')
             as client_update,
         has_table_privilege('authenticated','public.customers','update') as client_profile_update,
         exists (select 1 from pg_catalog.pg_trigger t
                  where t.tgrelid = 'public.customers'::regclass
                    and t.tgname = 'customers_phone_identity_write_guard') as guard_present`,
    )
    expect(grants).toEqual({
      client_update: false,
      client_profile_update: true,
      guard_present: true,
    })
  })

  it('refuses a cross-tenant actor on the edit path', async () => {
    const [created] = await serviceCreate(detailsWithIdentity())
    await expect(
      serviceUpdate(created!.id, detailsWithIdentity(), otherOwnerId, organizationId),
    ).rejects.toThrow(/permission/i)
    await expect(
      serviceUpdate(created!.id, detailsWithIdentity(), otherOwnerId, otherOrganizationId),
    ).rejects.toThrow(/not found in this agency/i)
  })
})

describe('shared-contact duplicate warnings', () => {
  it('still warns about two customers sharing a legacy telephone number', async () => {
    const first = await legacyCustomer('06 11 22 33 44')
    const second = await legacyCustomer('06 11 22 33 44')

    const seenFromSecond = await duplicates('06 11 22 33 44', second)
    expect(seenFromSecond.map((row) => row.customer_id)).toEqual([first])
    expect(seenFromSecond[0]).toMatchObject({
      match_reason: 'Same phone number',
      match_strength: 'weak',
    })
  })

  it('never lets a customer match itself', async () => {
    const only = await legacyCustomer('06 55 44 33 22')
    expect(await duplicates('06 55 44 33 22', only)).toEqual([])
    // Without the exclusion the function has nothing to exclude by, and the
    // record does appear — which is why the Edit screen passes it.
    expect((await duplicates('06 55 44 33 22')).map((row) => row.customer_id)).toEqual([only])
  })

  it('matches a verified identity against a legacy number for the same person', async () => {
    const legacy = await legacyCustomer('06 12 34 56 78')
    const [verified] = await serviceCreate(detailsWithIdentity())
    const seen = await duplicates('06 12 34 56 78', verified!.id)
    expect(seen.map((row) => row.customer_id)).toContain(legacy)
  })

  it('leaves the secondary telephone number outside identity matching', async () => {
    const withSecondary = await legacyCustomer('06 99 88 77 66', '06 10 20 30 40')
    expect(await duplicates('06 10 20 30 40')).toEqual([])
    expect((await duplicates('06 99 88 77 66')).map((row) => row.customer_id)).toContain(
      withSecondary,
    )

    const [generated] = await db.sql<{ definition: string }>(
      `select pg_catalog.pg_get_expr(d.adbin, d.adrelid) as definition
         from pg_catalog.pg_attrdef d
         join pg_catalog.pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        where d.adrelid = 'public.customers'::regclass and a.attname = 'phone_normalized'`,
    )
    expect(generated!.definition).not.toMatch(/secondary_phone/)
  })

  it('does not reach into another agency', async () => {
    await legacyCustomer('06 77 66 55 44')
    expect(await duplicates('06 77 66 55 44', null, otherOwnerId, otherOrganizationId)).toEqual([])
    await db.asUser(otherOwnerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `select * from public.find_customer_duplicates($1, null, $2, '[]'::jsonb, null)`,
            [organizationId, '06 77 66 55 44'],
          ),
        /not a member/i,
      ),
    )
  })
})

describe('recorded identity decisions', () => {
  async function decided(): Promise<{ newId: string; matchedId: string }> {
    const matched = await legacyCustomer('06 12 34 56 78')
    const [created] = await db.asServiceRole(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.customer_create_with_phone_identity($1, true, $2, $3::jsonb, $4::jsonb)`,
        [
          ownerId,
          organizationId,
          JSON.stringify(detailsWithIdentity()),
          JSON.stringify([
            {
              matched_customer_id: matched,
              match_kind: 'phone',
              reason: 'Different person, same household line',
            },
          ]),
        ],
      ),
    )
    return { newId: created!.id, matchedId: matched }
  }

  it('records the declaration once, at the point it was made', async () => {
    const { newId, matchedId } = await decided()
    const [row] = await db.asUser(staffId, (session) =>
      session.sql<{ match_kind: string; reason: string; decided_by: string }>(
        `select match_kind, reason, decided_by from public.customer_identity_decisions
          where customer_id = $1 and matched_customer_id = $2`,
        [newId, matchedId],
      ),
    )
    expect(row).toEqual({
      match_kind: 'phone',
      reason: 'Different person, same household line',
      decided_by: ownerId,
    })
  })

  it('does not demand a fresh declaration on every later edit', async () => {
    const { newId, matchedId } = await decided()

    // An unrelated edit, and a contact edit that leaves the number alone.
    await db.asUser(staffId, (session) =>
      session.sql(`update public.customers set notes = 'Reviewed' where id = $1`, [newId]),
    )
    await serviceUpdate(newId, { ...detailsWithIdentity(), first_name: 'Verified Again' })

    const [kept] = await db.asUser(staffId, (session) =>
      session.sql<{ n: number }>(
        `select count(*)::int as n from public.customer_identity_decisions
          where customer_id = $1 and matched_customer_id = $2`,
        [newId, matchedId],
      ),
    )
    expect(kept!.n).toBe(1)
  })

  it('keeps the decision history read-only for a client', async () => {
    const { newId, matchedId } = await decided()
    await db.asUser(staffId, async (session) => {
      await session.expectRejection(() =>
        session.sql(`delete from public.customer_identity_decisions where customer_id = $1`, [
          newId,
        ]),
      )
      await session.expectRejection(() =>
        session.sql(
          `insert into public.customer_identity_decisions
             (organization_id, customer_id, matched_customer_id, match_kind, reason, decided_by)
           values ($1, $2, $3, 'phone', 'Forged declaration', $4)`,
          [organizationId, newId, matchedId, staffId],
        ),
      )
    })
    await db.asUser(otherOwnerId, async (session) => {
      expect(
        await session.sql(
          `select id from public.customer_identity_decisions where customer_id = $1`,
          [newId],
        ),
      ).toEqual([])
    })
  })
})

describe('signed agreement snapshots', () => {
  async function issuedFor(customerId: string): Promise<{ rentalId: string; contractId: string }> {
    seq += 1
    const startsAt = new Date(Date.UTC(2035, 0, 1 + seq * 3, 9, 0, 0)).toISOString()
    const endsAt = new Date(Date.UTC(2035, 0, 3 + seq * 3, 9, 0, 0)).toISOString()
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          tax_rate_bps, daily_rate_minor)
       values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'draft', 0, 5000)
       returning id`,
      [organizationId, vehicleId, customerId, startsAt, endsAt],
    )
    await db.sql(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1, $2, $3, 'primary')`,
      [organizationId, rental!.id, customerId],
    )
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, amount_minor, currency, is_taxable)
       values ($1, $2, 'base_rental', '2 days at 50.00', 10000, 'EUR', false)`,
      [organizationId, rental!.id],
    )
    await db.sql(`select public.rental_confirm($1)`, [rental!.id])
    const [contract] = await db.sql<{ id: string }>(
      `select id from public.rental_issue_contract($1)`,
      [rental!.id],
    )
    return { rentalId: rental!.id, contractId: contract!.id }
  }

  const snapshotOf = (contractId: string) =>
    db
      .sql<{ snapshot: Record<string, unknown> }>(
        `select snapshot from public.rental_contracts where id = $1`,
        [contractId],
      )
      .then((rows) => rows[0]!.snapshot)

  it('does not change when the customer behind it is edited', async () => {
    const [customer] = await serviceCreate(
      detailsWithIdentity({ first_name: 'Original', last_name: 'Signatory' }),
    )
    const { contractId } = await issuedFor(customer!.id)
    await db.sql(
      `update public.rental_contracts
          set status = 'signed', signed_at = now(), renter_signature_name = 'Original Signatory'
        where id = $1`,
      [contractId],
    )
    const before = await snapshotOf(contractId)

    await serviceUpdate(customer!.id, {
      ...detailsWithIdentity({ first_name: 'Renamed', last_name: 'Afterwards' }),
      phone: '07 12 34 56 78',
      phone_country_code: 'FR',
      phone_e164: '+33712345678',
      city: 'Marrakesh',
    })
    await db.asUser(staffId, (session) =>
      session.sql(`update public.customers set notes = 'Edited after signing' where id = $1`, [
        customer!.id,
      ]),
    )

    expect(await snapshotOf(contractId)).toEqual(before)
    const renter = (before as { renter: Record<string, unknown> }).renter
    expect(renter).toMatchObject({ phone: '06 12 34 56 78' })
    expect(String(renter.display_name)).toMatch(/Original/)
  })

  it('refuses a direct rewrite of a signed snapshot, whoever asks', async () => {
    const [customer] = await serviceCreate(detailsWithIdentity())
    const { contractId } = await issuedFor(customer!.id)
    await db.sql(
      `update public.rental_contracts
          set status = 'signed', signed_at = now(), renter_signature_name = 'Signer'
        where id = $1`,
      [contractId],
    )
    const before = await snapshotOf(contractId)

    // The immutability trigger restores the frozen value rather than raising,
    // which is the behaviour 20260815100100 documents. Either way the evidence
    // on disk is the evidence that was signed.
    await db.asUser(ownerId, (session) =>
      session.sql(
        `update public.rental_contracts set snapshot = '{"renter":{"display_name":"Forged"}}'::jsonb
          where id = $1`,
        [contractId],
      ),
    )
    await db.sql(
      `update public.rental_contracts set snapshot = '{"renter":{"display_name":"Forged"}}'::jsonb
        where id = $1`,
      [contractId],
    )
    expect(await snapshotOf(contractId)).toEqual(before)
  })

  it('leaves an issued but unsigned snapshot equally frozen', async () => {
    const [customer] = await serviceCreate(detailsWithIdentity())
    const { contractId } = await issuedFor(customer!.id)
    const before = await snapshotOf(contractId)

    await serviceUpdate(customer!.id, detailsWithIdentity({ first_name: 'Changed' }))
    expect(await snapshotOf(contractId)).toEqual(before)
  })
})
