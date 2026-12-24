// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let staffId: string
let otherOwnerId: string
let otherOrganizationId: string

const validCustomer = (firstName = 'Grace') => ({
  customer_type: 'individual',
  first_name: firstName,
  last_name: 'Hopper',
  phone: '06 12 34 56 78',
  phone_country_code: 'FR',
  phone_e164: '+33612345678',
})

async function serviceCreate(actorId = ownerId, orgId = organizationId, aal2 = true) {
  return db.asServiceRole(actorId, (session) =>
    session.sql<{ id: string; phone_e164: string }>(
      `select id, phone_e164 from public.customer_create_with_phone_identity(
         $1::uuid, $2::boolean, $3::uuid, $4::jsonb, '[]'::jsonb
       )`,
      [actorId, aal2, orgId, JSON.stringify(validCustomer())],
    ),
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'phone-identity-owner@example.test',
    organizationName: 'Phone identity agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  const staff = await signUp(db, { email: 'phone-identity-staff@example.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')
  const other = await signUp(db, {
    email: 'phone-identity-other@example.test',
    organizationName: 'Other phone identity agency',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!
})

afterAll(async () => db.close())

describe('customer phone identity write boundary', () => {
  it('removes direct client INSERT and the old caller-supplied identity RPC', async () => {
    const [grants] = await db.sql<{
      insert_allowed: boolean
      old_rpc_allowed: boolean
      create_rpc_allowed: boolean
      service_create_allowed: boolean
      service_update_allowed: boolean
    }>(
      `select
         has_table_privilege('authenticated','public.customers','insert') as insert_allowed,
         has_function_privilege('authenticated',
           'public.customer_create_with_identity_decisions(uuid,jsonb,jsonb)','execute') as old_rpc_allowed,
         has_function_privilege('authenticated',
           'public.customer_create_with_phone_identity(uuid,boolean,uuid,jsonb,jsonb)','execute') as create_rpc_allowed,
         has_function_privilege('service_role',
           'public.customer_create_with_phone_identity(uuid,boolean,uuid,jsonb,jsonb)','execute') as service_create_allowed,
         has_function_privilege('service_role',
           'public.customer_update_with_phone_identity(uuid,boolean,uuid,uuid,jsonb)','execute') as service_update_allowed`,
    )
    expect(grants).toEqual({
      insert_allowed: false,
      old_rpc_allowed: false,
      create_rpc_allowed: false,
      service_create_allowed: true,
      service_update_allowed: true,
    })
    await db.asUser(staffId, async (session) => {
      await session.expectRejection(() =>
        session.sql(
          `insert into public.customers(organization_id, customer_type, first_name, last_name,
             phone, phone_country_code, phone_e164)
           values ($1, 'individual', 'Forged', 'Phone', '06 12 34 56 78', 'FR', '+33612345678')`,
          [organizationId],
        ),
      )
      await session.expectRejection(() =>
        session.sql(
          `select * from public.customer_create_with_identity_decisions(
             $1, $2::jsonb, '[]'::jsonb
           )`,
          [organizationId, JSON.stringify(validCustomer())],
        ),
      )
    })
  })

  it('rechecks actor assurance, active tenant membership, role, and billing in service RPCs', async () => {
    await expect(
      db.asServiceRole(ownerId, (session) =>
        session.sql(
          `select * from public.customer_create_with_phone_identity(
           $1, false, $2, $3::jsonb, '[]'::jsonb
         )`,
          [ownerId, organizationId, JSON.stringify(validCustomer())],
        ),
      ),
    ).rejects.toThrow(/verified staff session/i)

    await expect(serviceCreate(ownerId, otherOrganizationId)).rejects.toThrow(/permission/i)
    await expect(serviceCreate(otherOwnerId, organizationId)).rejects.toThrow(/permission/i)

    const [customer] = await serviceCreate()
    expect(customer?.phone_e164).toBe('+33612345678')
  })

  it('blocks direct update from changing normalized identity or making it stale', async () => {
    const [customer] = await serviceCreate()
    await db.asUser(staffId, async (session) => {
      await session.expectRejection(() =>
        session.sql(
          `update public.customers set phone_country_code = 'US', phone_e164 = '+12025550100'
           where id = $1`,
          [customer!.id],
        ),
      )
      await session.expectRejection(() =>
        session.sql(`update public.customers set phone = '202 555 0100' where id = $1`, [
          customer!.id,
        ]),
      )
      // Other direct customer actions remain available through their own RLS
      // policies; they do not alter or stale the identity pair.
      await session.sql(`update public.customers set notes = 'Review note' where id = $1`, [
        customer!.id,
      ])
      await session.sql(`update public.customers set archived_at = now() where id = $1`, [
        customer!.id,
      ])
      await session.sql(`update public.customers set archived_at = null where id = $1`, [
        customer!.id,
      ])
    })
  })

  it('allows the server update path to replace a validated identity and rejects a cross-tenant actor', async () => {
    const [customer] = await serviceCreate()
    const updated = {
      ...validCustomer('Grace B.'),
      phone: '07 12 34 56 78',
      phone_country_code: 'FR',
      phone_e164: '+33712345678',
    }
    const [row] = await db.asServiceRole(ownerId, (session) =>
      session.sql<{ phone: string; phone_country_code: string; phone_e164: string }>(
        `select phone, phone_country_code, phone_e164
         from public.customer_update_with_phone_identity($1, true, $2, $3, $4::jsonb)`,
        [ownerId, organizationId, customer!.id, JSON.stringify(updated)],
      ),
    )
    expect(row).toEqual({
      phone: '07 12 34 56 78',
      phone_country_code: 'FR',
      phone_e164: '+33712345678',
    })

    await expect(
      db.asServiceRole(otherOwnerId, (session) =>
        session.sql(
          `select * from public.customer_update_with_phone_identity($1, true, $2, $3, $4::jsonb)`,
          [otherOwnerId, organizationId, customer!.id, JSON.stringify(updated)],
        ),
      ),
    ).rejects.toThrow(/permission/i)
  })

  it('refuses an unauthorized staff member the lenient import path entirely', async () => {
    // Finding D: this RPC is SECURITY DEFINER on a table that is not FORCE RLS,
    // so the `phone_e164 is not null` check in the customers_insert policy never
    // ran for it. It is refused now at the boundary that does run. The full
    // privilege model is asserted in customer-import-authorization.test.ts.
    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
            organizationId,
            JSON.stringify(validCustomer('Unauthorized')),
          ]),
        /country-qualified phone is required/i,
      ),
    )
  })

  it('ignores forged normalized identity on legacy imports while retaining raw input', async () => {
    // The agency's owner authorizes the historical import first. What the
    // import then does with a forged country/E.164 pair is unchanged.
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.customer_import_session_open($1, $2, 60)`, [
        organizationId,
        'Migrating the historical customer book',
      ]),
    )
    const [imported] = await db.asUser(ownerId, (session) =>
      session.sql<{
        phone: string | null
        phone_country_code: string | null
        phone_e164: string | null
      }>(
        `select phone, phone_country_code, phone_e164
         from public.customer_import_create($1, $2::jsonb)`,
        [
          organizationId,
          JSON.stringify({
            ...validCustomer('Imported'),
            phone: '06 12 34 56 78',
            phone_country_code: 'US',
            phone_e164: '+12025550100',
          }),
        ],
      ),
    )
    expect(imported).toEqual({
      phone: '06 12 34 56 78',
      phone_country_code: null,
      phone_e164: null,
    })
  })
})
