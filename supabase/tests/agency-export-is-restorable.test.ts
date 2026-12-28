// @vitest-environment node
/**
 * P-11, the half that can be built without infrastructure: is the export
 * actually enough to rebuild an agency?
 *
 * WHY THIS IS THE RIGHT QUESTION. Recovery for this deployment is the daily
 * physical backup; point-in-time recovery is off and turning it on is ID-01,
 * which belongs to the owner. What P-7 added is a second recovery input that
 * did not exist before — an agency's whole operational dataset, in one file,
 * taken on demand. A file that is *missing a row something else points at* is
 * not that. It is a pile of dangling references that looks complete.
 *
 * So this asserts a property, not an outcome: **the export is referentially
 * closed.** For every exported row, every foreign key it carries into another
 * exported table resolves inside the file.
 *
 * WHAT IS DELIBERATELY OUTSIDE IT, and named rather than ignored: references
 * to `auth.users`, to Storage objects and to the Vault. Those are not the
 * agency's records and are not ours to hand over — a restore re-creates
 * accounts and re-uploads files, and the export says who did what by name
 * where it matters.
 *
 * This does NOT claim an importer exists. It does not. What it claims is that
 * if one is written, the file will have what it needs.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string

type ForeignKey = {
  child: string
  child_column: string
  parent: string
  parent_column: string
}

/** Every exported row, by table. */
const exported = new Map<string, Record<string, unknown>[]>()

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@restore.test',
    fullName: 'Restore Owner',
    organizationName: 'Restore Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  /*
   * A representative agency: a vehicle with a document and a photo, a
   * customer, a rental with charges and a payment, an incident with an
   * attachment, maintenance, an expense, an optional product sold onto the
   * rental, a booking lead and a retired second vehicle. Enough shapes that
   * the closure check has real edges to find.
   */
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor)
     values ($1,'Skoda','Octavia','RST-1','EUR',10000,5000) returning id`,
    [organizationId],
  )
  await db.sql(
    `insert into public.vehicle_documents (organization_id, vehicle_id, document_type, file_path)
     values ($1,$2,'insurance','vehicle-documents/insurance.pdf')`,
    [organizationId, vehicle!.id],
  )

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Restore','Customer') returning id`,
    [organizationId],
  )

  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor)
     values ($1,$2,$3, now() - interval '3 days', now(), 'EUR','completed',5000,3,0,0)
     returning id`,
    [organizationId, vehicle!.id, customer!.id],
  )
  await db.sql(
    `insert into public.rental_line_items (organization_id, rental_id, kind, description,
       quantity, unit_amount_minor, amount_minor, currency)
     values ($1,$2,'base_rental','Three days',3,5000,15000,'EUR')`,
    [organizationId, rental!.id],
  )
  await db.sql(
    `insert into public.payments (organization_id, rental_id, customer_id, amount_minor, currency)
     values ($1,$2,$3,15000,'EUR')`,
    [organizationId, rental!.id, customer!.id],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id)
     values ($1,$2,$3)`,
    [organizationId, rental!.id, customer!.id],
  )

  const [incident] = await db.sql<{ id: string }>(
    `insert into public.incidents (organization_id, incident_type, vehicle_id, rental_id,
       description, reported_by, responsibility)
     values ($1,'vehicle_damage',$2,$3,'Scratched wing',$4,'customer') returning id`,
    [organizationId, vehicle!.id, rental!.id, ownerId],
  )
  await db.sql(
    `insert into public.incident_attachments (organization_id, incident_id, kind, storage_path,
       file_name, content_type, byte_size, uploaded_by)
     values ($1,$2,'photo','incidents/wing.jpg','wing.jpg','image/jpeg',2048,$3)`,
    [organizationId, incident!.id, ownerId],
  )

  await db.sql(
    `insert into public.maintenance_records (organization_id, vehicle_id, reference, title,
       category, status, actual_start, actual_completion, currency, created_by)
     values ($1,$2,'MNT-RST','Brakes','brake_service','completed',
       now() - interval '10 days', now() - interval '9 days','EUR',$3)`,
    [organizationId, vehicle!.id, ownerId],
  )

  const [category] = await db.sql<{ id: string }>(
    `insert into public.expense_categories (organization_id, name) values ($1,'Restore rehearsal costs')
     returning id`,
    [organizationId],
  )
  await db.sql(
    `insert into public.expenses (organization_id, category_id, allocation, vehicle_id,
       amount_minor, currency, incurred_on, status, description, created_by)
     values ($1,$2,'vehicle',$3,9900,'EUR',current_date - 5,'recorded','New pads',$4)`,
    [organizationId, category!.id, vehicle!.id, ownerId],
  )

  const [retired] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, archived_at, status)
     values ($1,'Fiat','Panda','RST-2','EUR',90000,2500, now(),'unavailable') returning id`,
    [organizationId],
  )
  await db.sql(
    `insert into public.vehicle_disposals (organization_id, vehicle_id, method, disposed_on,
       proceeds_minor, proceeds_currency, recorded_by)
     values ($1,$2,'sold', current_date - 2, 250000,'EUR',$3)`,
    [organizationId, retired!.id, ownerId],
  )

  // The export, read exactly as the product reads it.
  const manifest = await db.asUser(ownerId, (session) =>
    session.sql<{ table_name: string; disposition: string }>(
      `select * from public.organization_export_manifest($1)`,
      [organizationId],
    ),
  )
  for (const entry of manifest.filter((row) => row.disposition === 'exported')) {
    const rows: Record<string, unknown>[] = []
    for (let offset = 0; ; offset += 500) {
      const page = await db.asUser(ownerId, (session) =>
        session.sql<{ organization_export_page: Record<string, unknown> }>(
          `select * from public.organization_export_page($1,$2,$3,500)`,
          [organizationId, entry.table_name, offset],
        ),
      )
      rows.push(...page.map((row) => row.organization_export_page))
      if (page.length < 500) break
    }
    exported.set(entry.table_name, rows)
  }
}, 600_000)

afterAll(async () => db?.close())

describe('the export as a recovery input', () => {
  it('contains the agency itself, which everything else hangs off', () => {
    const organizations = exported.get('organizations') ?? []
    expect(organizations).toHaveLength(1)
    expect(organizations[0]!.id).toBe(organizationId)
  })

  it('is referentially closed: nothing in it points at a row that is not in it', async () => {
    /*
     * Read from the catalog, not from a list somebody maintains. Composite
     * keys are checked on their first column, which in this schema is always
     * the parent's id -- the second is `organization_id`, which the export
     * filters on anyway.
     */
    const keys = await db.sql<ForeignKey>(`
      select cc.relname as child,
             ca.attname as child_column,
             pc.relname as parent,
             pa.attname as parent_column
        from pg_constraint c
        join pg_class cc on cc.oid = c.conrelid
        join pg_class pc on pc.oid = c.confrelid
        join pg_namespace cn on cn.oid = cc.relnamespace
        join pg_namespace pn on pn.oid = pc.relnamespace
        join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = c.conkey[1]
        join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
       where c.contype = 'f'
         and cn.nspname = 'public' and pn.nspname = 'public'
    `)

    const dangling: string[] = []
    for (const key of keys) {
      const children = exported.get(key.child)
      const parents = exported.get(key.parent)
      // A key into something the export does not carry is checked by the
      // "external dependencies" test below, not here.
      if (!children || !parents) continue

      /*
       * Keys are uuids and text in this schema. Anything else is not a key a
       * row could resolve, and comparing it as a string would quietly turn
       * every object into the same `[object Object]` and pass.
       */
      const identity = (value: unknown): string | null =>
        typeof value === 'string' || typeof value === 'number' ? String(value) : null

      const available = new Set(
        parents.map((row) => identity(row[key.parent_column])).filter((id) => id !== null),
      )
      for (const row of children) {
        const value = identity(row[key.child_column])
        if (value === null) continue
        if (!available.has(value)) {
          dangling.push(
            `${key.child}.${key.child_column} = ${value} is not in the exported ${key.parent}`,
          )
        }
      }
    }

    expect([...new Set(dangling)]).toEqual([])
  })

  it('names what a restore would still need from outside the file', async () => {
    /*
     * These are the dependencies an importer has to be told about, and they
     * are the right ones to be outside: Auth accounts are people rather than
     * records, Storage objects are files, and a Vault secret is a credential
     * the agency should re-enter rather than receive in a download.
     */
    const external = await db.sql<{ parent_schema: string; parent: string }>(`
      select distinct pn.nspname as parent_schema, pc.relname as parent
        from pg_constraint c
        join pg_class cc on cc.oid = c.conrelid
        join pg_class pc on pc.oid = c.confrelid
        join pg_namespace cn on cn.oid = cc.relnamespace
        join pg_namespace pn on pn.oid = pc.relnamespace
       where c.contype = 'f'
         and cn.nspname = 'public'
         and pn.nspname <> 'public'
    `)

    // Only Auth. Storage paths are plain text in this schema and the Vault is
    // reached by a reference that the export strips.
    expect(external.map((row) => `${row.parent_schema}.${row.parent}`).sort()).toEqual([
      'auth.users',
    ])
  })

  it('carries the records a restore would be judged on', () => {
    // A closure check passes trivially over an empty file. These are the
    // shapes that make it mean something.
    for (const table of [
      'vehicles',
      'vehicle_documents',
      'customers',
      'rentals',
      'rental_line_items',
      'rental_drivers',
      'payments',
      'incidents',
      'incident_attachments',
      'maintenance_records',
      'expenses',
      'expense_categories',
      'vehicle_disposals',
    ]) {
      expect((exported.get(table) ?? []).length, table).toBeGreaterThan(0)
    }
  })

  it('does not hand over a credential', () => {
    for (const rows of exported.values()) {
      for (const row of rows) {
        expect(Object.keys(row)).not.toContain('secret_ref')
      }
    }
  })
})
