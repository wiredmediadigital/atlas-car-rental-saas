// @vitest-environment node
/**
 * P-7: an agency taking its own data with it.
 *
 * THE INVARIANTS THAT MATTER, in order of how badly they would hurt:
 *
 *   1. **No other agency's rows.** An export that leaked across the tenant
 *      boundary would be the worst defect this product could have, and it is
 *      the one a dynamic-SQL export is most likely to produce.
 *   2. **No credentials.** The Vault reference on a GPS provider credential
 *      is useless to the agency and should not be in a file they email to
 *      their new platform.
 *   3. **Nothing missing.** The export inventory IS the purge inventory, so a
 *      table the schema gained and the purge forgot is caught by the
 *      account-closure suite and is caught here by the same list.
 *   4. **Not gated on paying.** Reading your own records is never conditional
 *      on a subscription being current.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let organizationId: string
let otherOwnerId: string
let otherOrganizationId: string

type ManifestRow = { table_name: string; disposition: string; row_count: number }

const manifest = (userId: string, orgId: string) =>
  db.asUser(userId, (session) =>
    session.sql<ManifestRow>(`select * from public.organization_export_manifest($1)`, [orgId]),
  )

const page = (userId: string, orgId: string, table: string, offset = 0, limit = 500) =>
  db.asUser(userId, (session) =>
    session.sql<{ organization_export_page: Record<string, unknown> }>(
      `select * from public.organization_export_page($1, $2, $3, $4)`,
      [orgId, table, offset, limit],
    ),
  )

async function seedAgency(orgId: string, plate: string, customerName: string) {
  await db.sql(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor)
     values ($1,'Skoda','Octavia',$2,'EUR',10000,5000)`,
    [orgId, plate],
  )
  await db.sql(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Export',$2)`,
    [orgId, customerName],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@export.test',
    fullName: 'Export Owner',
    organizationName: 'Export Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@export.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const other = await signUp(db, {
    email: 'owner@export-other.test',
    organizationName: 'Other Export Agency',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  await seedAgency(organizationId, 'EXP-1', 'Mine')
  await seedAgency(otherOrganizationId, 'OTH-1', 'Theirs')
}, 600_000)

afterAll(async () => db?.close())

describe('what there is to take', () => {
  it('names every table the purge deletes, and the organization itself', async () => {
    const rows = await manifest(ownerId, organizationId)
    const exported = rows.filter((row) => row.disposition === 'exported').map((r) => r.table_name)

    const [inventory] = await db.sql<{ t: string[] }>(`select app.organization_purge_tables() as t`)
    expect(exported).toEqual(['organizations', ...inventory!.t])
  })

  it('names what the platform keeps, so an agency is not left to find out', async () => {
    const rows = await manifest(ownerId, organizationId)
    const retained = rows.filter((row) => row.disposition === 'retained').map((r) => r.table_name)

    const [kept] = await db.sql<{ t: string[] }>(`select app.organization_retained_tables() as t`)
    expect(retained).toEqual(kept!.t)
    expect(retained).toContain('billing_subscriptions')
  })

  it('counts this agency and not the other', async () => {
    const rows = await manifest(ownerId, organizationId)
    const vehicles = rows.find((row) => row.table_name === 'vehicles')!
    expect(Number(vehicles.row_count)).toBe(1)
  })

  it('refuses a manager, and another agency outright', async () => {
    await db.expectRejection(() => manifest(managerId, organizationId), /not found/i)
    await db.expectRejection(() => manifest(otherOwnerId, organizationId), /not found/i)
  })
})

describe('reading a page', () => {
  it('returns this agency rows and no other', async () => {
    const rows = await page(ownerId, organizationId, 'vehicles')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.organization_export_page.registration_plate).toBe('EXP-1')

    const theirs = await page(otherOwnerId, otherOrganizationId, 'vehicles')
    expect(theirs).toHaveLength(1)
    expect(theirs[0]!.organization_export_page.registration_plate).toBe('OTH-1')
  })

  it('returns the organization row when asked for it', async () => {
    const rows = await page(ownerId, organizationId, 'organizations')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.organization_export_page.name).toBe('Export Agency')
  })

  it('refuses a table that is not part of the export', async () => {
    for (const table of ['profiles', 'billing_subscriptions', 'organization_members_view']) {
      await db.expectRejection(
        () => page(ownerId, organizationId, table),
        /not part of this agency|not found/i,
      )
    }
  })

  it('refuses a table name that is not a table at all', async () => {
    await db.expectRejection(
      () => page(ownerId, organizationId, 'vehicles; drop table public.rentals'),
      /not part of this agency/i,
    )
    // And the table it tried to name is still there.
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'rentals'`,
    )
    expect(row!.n).toBe(1)
  })

  it('refuses an unreasonable page size', async () => {
    await db.expectRejection(
      () => page(ownerId, organizationId, 'vehicles', 0, 5000),
      /between 1 and 1000/i,
    )
    await db.expectRejection(
      () => page(ownerId, organizationId, 'vehicles', -1, 10),
      /cannot be negative/i,
    )
  })

  it('pages without skipping or repeating a row', async () => {
    for (let index = 0; index < 5; index += 1) {
      await db.sql(
        `insert into public.customers (organization_id, customer_type, first_name, last_name)
         values ($1,'individual','Page',$2)`,
        [organizationId, `Customer ${index}`],
      )
    }

    const seen = new Set<string>()
    for (let offset = 0; ; offset += 2) {
      const rows = await page(ownerId, organizationId, 'customers', offset, 2)
      for (const row of rows) seen.add(row.organization_export_page.id as string)
      if (rows.length < 2) break
    }

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.customers where organization_id = $1`,
      [organizationId],
    )
    expect(seen.size).toBe(count!.n)
  })
})

describe('what never leaves', () => {
  it('removes the Vault reference from a provider credential', async () => {
    const [connection] = await db.sql<{ id: string }>(
      `insert into public.gps_provider_connections (organization_id, provider, label, base_url, status)
       values ($1,'wialon','Depot tracker','https://hst-api.wialon.com','never_connected')
       returning id`,
      [organizationId],
    )
    await db.sql(
      `insert into public.gps_provider_credentials (connection_id, organization_id, secret_ref,
         credential_set_by)
       values ($1,$2,gen_random_uuid(),$3)`,
      [connection!.id, organizationId, ownerId],
    )

    const rows = await page(ownerId, organizationId, 'gps_provider_credentials')
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0]!.organization_export_page)).not.toContain('secret_ref')
    // The rest of the record is there: an agency should know a credential exists.
    expect(rows[0]!.organization_export_page.connection_id).toBe(connection!.id)
  })
})

describe('what it is not conditional on', () => {
  it('still reads when the agency cannot write, because the data is theirs', async () => {
    /*
     * A billing-restricted agency can change nothing. It can still take its
     * own records: withholding them until an invoice is paid would be holding
     * somebody's data to ransom, and the function deliberately never calls
     * app.billing_require_write.
     */
    const definition = await db.sql<{ src: string }>(
      `select pg_get_functiondef(p.oid) as src from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'organization_export_page'`,
    )
    expect(definition[0]!.src).not.toMatch(/billing_require_write/)

    const rows = await page(ownerId, organizationId, 'vehicles')
    expect(rows).toHaveLength(1)
  })

  it('is not callable by an unauthenticated client', async () => {
    const [row] = await db.sql<{ manifest: boolean; page: boolean }>(
      `select has_function_privilege('anon','public.organization_export_manifest(uuid)','execute') as manifest,
              has_function_privilege('anon','public.organization_export_page(uuid, text, integer, integer)','execute') as page`,
    )
    expect(row).toEqual({ manifest: false, page: false })
  })
})
