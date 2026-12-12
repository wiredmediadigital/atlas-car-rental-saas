// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let driverId: string
let vatId: string
let localId: string
type TaxComponent = {
  rate_ppm?: number
  tax_minor?: number
  registration_identifier?: string | null
}

type TaxDocument = {
  tax_treatment?: string
  allocation_available?: boolean
  total_tax_minor?: number
  components: TaxComponent[]
  legacy?: { display_name?: string | null } | null
}

type InvoiceSnapshotRecord = {
  tax_document: TaxDocument
  lines: Array<{
    tax_treatment?: string
    tax_components: TaxComponent[]
  }>
}

type ContractSnapshotRecord = {
  pricing: { tax_document: TaxDocument }
}

type CreditSnapshotRecord = {
  credit_tax_document: {
    scope: string
    tax_attribution: string
    tax_document: TaxDocument
  }
}

async function createRental(taxes: string[] = [vatId, localId]): Promise<string> {
  const rows = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select id from public.rental_create_taxed(
         $1, $2, $3, '2039-01-01 09:00+00', '2039-01-03 09:00+00', 2,
         $4::uuid[], '{}', null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
         '[]'::jsonb, false, gen_random_uuid()
       )`,
      [vehicleId, customerId, driverId, taxes],
    ),
  )
  return rows[0]!.id
}

async function issueInvoice(rentalId: string): Promise<{ id: string; total_minor: number }> {
  const [row] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string; total_minor: number }>(
      `select id, total_minor::int as total_minor
         from public.rental_invoice_issue($1, gen_random_uuid())`,
      [rentalId],
    ),
  )
  return row!
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'mp026-dr-b3-owner@example.test',
    fullName: 'B3 Owner',
    organizationName: 'B3 Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'B3', 'Tax', 'B3-001', 'EUR', 5000) returning id`,
    [organizationId],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Customer') returning id`,
    [organizationId],
  )
  const [driver] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Driver') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
  customerId = customer!.id
  driverId = driver!.id

  const [vat] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'vat', 'VAT', 99750, 'VAT-B3') as id`,
      [organizationId],
    ),
  )
  const [local] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'local', 'Local tax', 50000, 'LOCAL-B3') as id`,
      [organizationId],
    ),
  )
  vatId = vat!.id
  localId = local!.id
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('MP-026 DR-B3 authoritative tax document integration', () => {
  it('freezes line and aggregate tax facts in invoice and contract snapshots', async () => {
    const rentalId = await createRental()
    const invoice = await issueInvoice(rentalId)

    const [invoiceRow] = await db.sql<{ snapshot: InvoiceSnapshotRecord }>(
      `select snapshot from public.rental_invoices where id = $1`,
      [invoice.id],
    )
    const snapshot = invoiceRow!.snapshot
    expect(snapshot.tax_document).toMatchObject({
      tax_treatment: 'multiple',
      allocation_available: true,
      total_tax_minor: 1498,
    })
    expect(snapshot.tax_document.components.map((row: TaxComponent) => row.tax_minor)).toEqual([
      998, 500,
    ])
    expect(
      snapshot.tax_document.components.map((row: TaxComponent) => row.registration_identifier),
    ).toEqual(['VAT-B3', 'LOCAL-B3'])
    expect(snapshot.lines[0]!.tax_components).toHaveLength(2)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    const [contract] = await db.asUser(ownerId, (session) =>
      session.sql<{ snapshot: ContractSnapshotRecord }>(
        `select snapshot from public.rental_issue_contract($1)`,
        [rentalId],
      ),
    )
    expect(contract!.snapshot.pricing.tax_document).toMatchObject({
      tax_treatment: 'multiple',
      allocation_available: true,
    })
    expect(contract!.snapshot.pricing.tax_document.components[0]!.rate_ppm).toBe(99750)

    const [facts] = await db.asUser(ownerId, (session) =>
      session.sql<{ facts: TaxDocument }>(`select public.rental_tax_document_facts($1) as facts`, [
        rentalId,
      ]),
    )
    expect(facts!.facts.total_tax_minor).toBe(1498)
  })

  it('preserves historical versions and supports an exact full credit', async () => {
    const rentalId = await createRental([vatId])
    const invoice = await issueInvoice(rentalId)
    const [before] = await db.sql<{ snapshot: InvoiceSnapshotRecord }>(
      `select snapshot from public.rental_invoices where id = $1`,
      [invoice.id],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.organization_tax_update($1, 'VAT changed after issue', 200000, 'VAT-B3-2')`,
        [vatId],
      ),
    )

    const [credit] = await db.asUser(ownerId, (session) =>
      session.sql<{ snapshot: CreditSnapshotRecord; tax_minor: number }>(
        `select snapshot, tax_minor::int as tax_minor
           from public.rental_credit_note_issue($1, 'Full correction', null, gen_random_uuid())`,
        [invoice.id],
      ),
    )
    expect(before!.snapshot.tax_document.components[0]!.rate_ppm).toBe(99750)
    expect(credit!.snapshot.credit_tax_document).toMatchObject({
      scope: 'full',
      tax_attribution: 'full_document_snapshot',
    })
    expect(credit!.snapshot.credit_tax_document.tax_document.components[0]!.rate_ppm).toBe(99750)
    expect(Number(credit!.tax_minor)).toBe(998)
  })

  it('fails closed for an unsupported partial multi-tax credit', async () => {
    const rentalId = await createRental()
    const invoice = await issueInvoice(rentalId)

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `select id from public.rental_credit_note_issue($1, 'Partial correction', 1000, gen_random_uuid())`,
          [invoice.id],
        ),
      ),
    ).rejects.toThrow(/partial multi-tax credit requires an approved tax allocation policy/i)

    const notes = await db.sql(
      `select id from public.rental_invoices where credits_invoice_id = $1`,
      [invoice.id],
    )
    expect(notes).toHaveLength(0)
  })

  it('labels legacy invoice tax as unavailable at line level without rewriting it', async () => {
    const owner = await signUp(db, {
      email: 'mp026-dr-b3-legacy@example.test',
      fullName: 'Legacy Owner',
      organizationName: 'B3 Legacy Agency',
      currency: 'EUR',
    })
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Legacy', 'Tax', 'LEG-001', 'EUR', 5000) returning id`,
      [owner.organizationId],
    )
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Legacy', 'Customer') returning id`,
      [owner.organizationId],
    )
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, tax_label, pricing_model)
       values ($1,$2,$3,'2039-04-01 09:00+00','2039-04-03 09:00+00','EUR','reserved',5000,2,2000,'Legacy VAT','daily')
       returning id`,
      [owner.organizationId, vehicle!.id, customer!.id],
    )
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental','Legacy hire',2,5000,10000,'EUR',true,0)`,
      [owner.organizationId, rental!.id],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [rental!.id])
    const [invoice] = await db.asUser(owner.userId, (session) =>
      session.sql<{ snapshot: InvoiceSnapshotRecord }>(
        `select snapshot from public.rental_invoice_issue($1, gen_random_uuid())`,
        [rental!.id],
      ),
    )
    expect(invoice!.snapshot.tax_document).toMatchObject({
      tax_treatment: 'legacy_unallocated',
      allocation_available: false,
    })
    expect(invoice!.snapshot.tax_document.legacy!.display_name).toBe('Legacy VAT')
    expect(invoice!.snapshot.lines[0]!.tax_treatment).toBe('legacy_unallocated')
    expect(invoice!.snapshot.lines[0]!.tax_components).toEqual([])
  })
})
