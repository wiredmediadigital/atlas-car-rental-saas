// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp, addMember } from './support/harness'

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
    line_item_id?: string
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

async function issueHistoricalFixture(
  rentalId: string,
  taxDocument: Record<string, unknown> | null,
): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_invoices (
       organization_id, rental_id, kind, status, version, document_number, snapshot,
       currency, subtotal_minor, tax_minor, total_minor, tax_rate_bps, tax_label,
       issued_at, issued_by, created_by
     ) values (
       $1, $2, 'invoice', 'issued', 99, $3, $4::jsonb, 'EUR',
       46500, 9300, 55800, 2000, 'VAT', now(), $5, $5
     ) returning id`,
    [
      organizationId,
      rentalId,
      `H-${rentalId}`,
      JSON.stringify(taxDocument ? { tax_document: taxDocument } : {}),
      ownerId,
    ],
  )
  return row!.id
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
  it('keeps tax mutation helpers unavailable while read resolution stays tenant-scoped', async () => {
    const [privileges] = await db.asUser(ownerId, (session) =>
      session.sql<{
        rebuild: boolean
        lineIds: boolean
        selectionRows: boolean
      }>(`select
        has_function_privilege('authenticated', 'app.rebuild_line_tax_snapshots(uuid,uuid[],bigint)', 'execute') as rebuild,
        has_function_privilege('authenticated', 'app.line_tax_ids(uuid)', 'execute') as "lineIds",
        has_function_privilege('authenticated', 'app.tax_selection_rows(uuid,uuid[])', 'execute') as "selectionRows"`),
    )

    expect(privileges).toEqual({ rebuild: false, lineIds: false, selectionRows: true })
  })

  it('rejects a credit note that references an invoice from another agency', async () => {
    const other = await signUp(db, {
      email: 'mp026-dr-b3-other-owner@example.test',
      fullName: 'Other B3 Owner',
      organizationName: 'Other B3 Agency',
      currency: 'EUR',
    })
    const [otherVehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Other', 'Tax', 'B3-OTHER-001', 'EUR', 5000) returning id`,
      [other.organizationId],
    )
    const [otherCustomer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Other', 'Customer') returning id`,
      [other.organizationId],
    )
    const [otherDriver] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Other', 'Driver') returning id`,
      [other.organizationId],
    )
    const [otherRental] = await db.asUser(other.userId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_create_taxed(
           $1, $2, $3, '2039-02-01 09:00+00', '2039-02-03 09:00+00', 2,
           '{}', '{}', null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [otherVehicle!.id, otherCustomer!.id, otherDriver!.id],
      ),
    )
    const [otherInvoice] = await db.asUser(other.userId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_invoice_issue($1, gen_random_uuid())`,
        [otherRental!.id],
      ),
    )

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(`select app.invoice_credit_plan($1, null, null)`, [otherInvoice!.id]),
      ),
    ).rejects.toThrow(/issued invoice in this agency/i)

    const ownerRentalId = await createRental([])
    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `insert into public.rental_invoices (
             organization_id, rental_id, kind, status, version, document_number,
             credits_invoice_id, snapshot, currency, subtotal_minor, discount_minor,
             tax_minor, total_minor, issued_at, issued_by, created_by
           ) values (
             $1, $2, 'credit_note', 'issued', 99, 'CROSS-TENANT-B3-CREDIT',
             $3, '{}'::jsonb, 'EUR', 1, 0, 0, 1, now(), $4, $4
           )`,
          [organizationId, ownerRentalId, otherInvoice!.id, ownerId],
        ),
      ),
    ).rejects.toThrow(/same agency and rental/i)
  })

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
    const [baseLine] = await db.sql<{ id: string }>(
      `select id from public.rental_line_items where rental_id = $1 and kind = 'base_rental'`,
      [rentalId],
    )
    expect(snapshot.lines[0]!.line_item_id).toBe(baseLine!.id)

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

  it('refuses historical partial and full credits when only aggregate tax facts remain', async () => {
    const rentalId = await createRental([vatId])
    const invoiceId = await issueHistoricalFixture(rentalId, null)
    const before = await db.sql<{ docs: number; credits: number }>(
      `select count(*)::int as docs,
              count(*) filter (where kind='credit_note')::int as credits
         from public.rental_invoices where rental_id=$1`,
      [rentalId],
    )

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_credit_allocate($1, null, null, null, null)`, [
          invoiceId,
        ]),
      ),
    ).rejects.toThrow(/original frozen tax components/i)
    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `select id from public.rental_credit_note_issue($1, 'Unsupported partial', 1000, gen_random_uuid())`,
          [invoiceId],
        ),
      ),
    ).rejects.toThrow(/line allocation unavailable/i)
    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `select id from public.rental_credit_note_issue($1, 'Unsupported full', null, gen_random_uuid())`,
          [invoiceId],
        ),
      ),
    ).rejects.toThrow(/original frozen tax components/i)

    const after = await db.sql<{ docs: number; credits: number }>(
      `select count(*)::int as docs,
              count(*) filter (where kind='credit_note')::int as credits
         from public.rental_invoices where rental_id=$1`,
      [rentalId],
    )
    expect(after).toEqual(before)
  })

  /*
   * DR-D R4.3. The refusal moved forward, from confirmation to preview.
   *
   * It used to arrive only when the replacement was confirmed, so the desk was
   * shown a complete financial preview and an enabled Credit and re-issue
   * action for an invoice that could never be replaced -- and a quote row was
   * written for it. The safeguard always held; it simply answered too late.
   * The preview now reaches the same authoritative planner the confirmation
   * path reaches, which is why the refusal reads identically.
   */
  it('refuses a historical replacement at preview when tax attribution is absent', async () => {
    const rentalId = await createRental([vatId])
    const invoiceId = await issueHistoricalFixture(rentalId, null)
    const before = await db.sql<{ docs: number; credits: number; payments: number }>(
      `select (select count(*)::int from public.rental_invoices where rental_id=$1) docs,
              (select count(*)::int from public.rental_invoices where rental_id=$1 and kind='credit_note') credits,
              (select count(*)::int from public.payments where rental_id=$1) payments`,
      [rentalId],
    )

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_invoice_reissue_preview($1) preview`, [rentalId]),
      ),
    ).rejects.toThrow(/original frozen tax components/i)

    // A refused preview is not a preview: nothing is left for a later
    // confirmation to pick up.
    const [quotes] = await db.sql<{ count: number }>(
      `select count(*)::int as count from app.rental_invoice_reissue_quotes where rental_id = $1`,
      [rentalId],
    )
    expect(quotes!.count).toBe(0)

    const after = await db.sql<{ docs: number; credits: number; payments: number }>(
      `select (select count(*)::int from public.rental_invoices where rental_id=$1) docs,
              (select count(*)::int from public.rental_invoices where rental_id=$1 and kind='credit_note') credits,
              (select count(*)::int from public.payments where rental_id=$1) payments`,
      [rentalId],
    )
    expect(after).toEqual(before)

    // Defence in depth: the authoritative planner still refuses on its own.
    // This adds a gate, it does not move one.
    const [invoice] = await db.sql<{ total_minor: number }>(
      `select total_minor from public.rental_invoices where id = $1`,
      [invoiceId],
    )
    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(`select app.invoice_credit_plan($1, null, $2)`, [
          invoiceId,
          invoice!.total_minor,
        ]),
      ),
    ).rejects.toThrow(/tax attribution/i)
  })

  it('permits a complete historical correction when the frozen legacy component is sufficient', async () => {
    const rentalId = await createRental([vatId])
    const invoiceId = await issueHistoricalFixture(rentalId, {
      document_version: 1,
      contract: 'legacy',
      tax_treatment: 'legacy_unallocated',
      allocation_available: false,
      legacy: {
        tax_code: 'legacy-vat',
        display_name: 'VAT',
        rate_ppm: 200_000,
        taxable_base_minor: 46_500,
        tax_minor: 9_300,
      },
      components: [],
      total_tax_minor: 9_300,
    })

    const [credit] = await db.asUser(ownerId, (session) =>
      session.sql<{ total_minor: number; tax_minor: number; snapshot: CreditSnapshotRecord }>(
        `select total_minor::int as total_minor, tax_minor::int as tax_minor, snapshot
           from public.rental_credit_note_issue($1, 'Supported frozen legacy correction', null, gen_random_uuid())`,
        [invoiceId],
      ),
    )
    expect(credit).toMatchObject({ total_minor: 55_800, tax_minor: 9_300 })
    expect(credit!.snapshot.credit_tax_document).toMatchObject({
      scope: 'full',
      tax_attribution: 'full_document_snapshot',
      tax_document: { legacy: { display_name: 'VAT', rate_ppm: 200_000, tax_minor: 9_300 } },
    })
  })

  it('carries an earlier standalone concession into a replacement collectible position exactly once', async () => {
    const rentalId = await createRental([vatId])
    const invoice = await issueInvoice(rentalId)
    const baseLine = await db.sql<{ id: string }>(
      `select id from public.rental_line_items where rental_id = $1 and kind = 'base_rental'`,
      [rentalId],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_credit_note_issue($1, 'First partial correction', 1000, gen_random_uuid())`,
        [invoice.id],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql("select public.rental_add_charge($1,'other','Damage',1,1000,true,$2::uuid[],5)", [
        rentalId,
        [vatId],
      ]),
    )

    const [quote] = await db.asUser(ownerId, (session) =>
      session.sql<{ preview: { quote_id: string; carried_customer_credit_minor: number } }>(
        `select public.rental_invoice_reissue_preview($1) preview`,
        [rentalId],
      ),
    )
    expect(quote!.preview.carried_customer_credit_minor).toBe(1000)
    const [replacement] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; total_minor: number; customer_credit_applied_minor: number }>(
        `select id,total_minor,customer_credit_applied_minor from public.rental_invoice_reissue_confirm($1,'Changed charges after partial standalone credit',gen_random_uuid(),$2)`,
        [rentalId, quote!.preview.quote_id],
      ),
    )
    const credits = await db.sql<{ total_minor: number; snapshot: CreditSnapshotRecord }>(
      `select total_minor::int as total_minor, snapshot
         from public.rental_invoices where credits_invoice_id = $1 and kind = 'credit_note'
        order by created_at`,
      [invoice.id],
    )
    const [original] = await db.sql<{ total_minor: number; status: string }>(
      `select total_minor::int as total_minor, status
         from public.rental_invoices where id = $1`,
      [invoice.id],
    )

    expect(original).toEqual({ total_minor: invoice.total_minor, status: 'issued' })
    expect(replacement!.customer_credit_applied_minor).toBe(1000)
    expect(credits).toHaveLength(2)
    expect(credits.reduce((total, row) => total + row.total_minor, 0)).toBe(invoice.total_minor)
    expect(baseLine).toHaveLength(1)
    const replacementInvoices = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )
    expect(replacementInvoices[0]!.count).toBe(2)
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

  it('allows a partial single-tax credit while preserving the document facts', async () => {
    const [originalTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        "select organization_tax_create($1,'c1_exact','Exact',99750,'EXACT') id",
        [organizationId],
      ),
    )
    const rentalId = await createRental([originalTax!.id])
    const invoice = await issueInvoice(rentalId)

    const requestKey = crypto.randomUUID()
    const [credit] = await db.asUser(ownerId, (session) =>
      session.sql<{ snapshot: CreditSnapshotRecord; total_minor: number }>(
        "select snapshot, total_minor::int as total_minor from public.rental_credit_note_issue($1, 'Single-tax partial correction', 1000, $2)",
        [invoice.id, requestKey],
      ),
    )

    await expect(
      db.asUser(ownerId, (s) =>
        s.sql("select rental_credit_allocate($1,null,0,'Single-tax partial correction',$2)", [
          invoice.id,
          requestKey,
        ]),
      ),
    ).rejects.toThrow(/different correction/)
    expect(credit!.total_minor).toBe(1000)
    expect(credit!.snapshot.credit_tax_document).toMatchObject({
      scope: 'partial',
      tax_attribution: 'line_allocated',
      net_minor: 909,
      tax_minor: 91,
      gross_minor: 1000,
      allocations: [{ net_minor: 909, components: [{ tax_minor: 91, rate_ppm: 99750 }] }],
    })
  })

  it('reverses an ordinary taxed charge through the existing manager workflow', async () => {
    const rentalId = await createRental([vatId])
    const [charge] = await db.sql<{ id: string }>(
      `insert into public.rental_line_items (
         organization_id, rental_id, kind, description, quantity,
         unit_amount_minor, amount_minor, currency, is_taxable, sort_order, created_by
       ) values ($1, $2, 'other', 'Taxed reversal candidate', 1, 1000, 1000, 'EUR', true, 1, $3)
       returning id`,
      [organizationId, rentalId, ownerId],
    )

    const [reversal] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; tax_selection_recorded: boolean }>(
        `select id, tax_selection_recorded
           from public.rental_reverse_charge($1, 'Taxed charge entered in error')`,
        [charge!.id],
      ),
    )

    expect(reversal!.tax_selection_recorded).toBe(true)
  })

  it('removes tax snapshots before rental lines during account purge', async () => {
    const [purge] = await db.sql<{ tables: string[] }>(
      `select app.organization_purge_tables() as tables`,
    )
    expect(purge!.tables).not.toContain('rental_line_item_tax_snapshots')
    const [foreignKey] = await db.sql<{ definition: string }>(
      `select pg_get_constraintdef(oid) as definition
         from pg_constraint
        where conname = 'rental_line_item_tax_snapshots_rental_line_item_id_fkey'`,
    )
    expect(foreignKey!.definition).toMatch(/on delete cascade/i)
  })

  it('preserves the applied tax version when an existing charge is amended', async () => {
    const rentalId = await createRental([vatId])
    const [lineBefore] = await db.sql<{ id: string; tax_version_id: string; rate_ppm: number }>(
      `select l.id, s.tax_version_id, s.rate_ppm
         from public.rental_line_items l
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where l.rental_id = $1 and l.kind = 'base_rental'
        order by s.component_order limit 1`,
      [rentalId],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.organization_tax_update($1, 'Amendment version', 250000, 'VAT-B3-AMEND')`,
        [vatId],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`update public.rental_line_items set amount_minor = 11000 where id = $1`, [
        lineBefore!.id,
      ]),
    )

    const [lineAfter] = await db.sql<{ tax_version_id: string; rate_ppm: number }>(
      `select tax_version_id, rate_ppm
         from public.rental_line_item_tax_snapshots
        where rental_line_item_id = $1
        order by component_order limit 1`,
      [lineBefore!.id],
    )
    expect(lineAfter).toEqual({
      tax_version_id: lineBefore!.tax_version_id,
      rate_ppm: lineBefore!.rate_ppm,
    })
  })

  it('keeps long tax names valid through the forty-character compatibility field', async () => {
    const longName = 'A tax display name that is deliberately longer than forty characters'
    const [tax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'long_name', $2, 50000, 'LONG-B3') as id`,
        [organizationId, longName],
      ),
    )
    const [rental] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; tax_label: string }>(
        `select id, tax_label from public.rental_create_taxed(
           $1, $2, $3, '2039-05-01 09:00+00', '2039-05-03 09:00+00', 2,
           $4::uuid[], '{}', null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [vehicleId, customerId, driverId, [tax!.id]],
      ),
    )
    expect(rental!.tax_label.length).toBeLessThanOrEqual(40)
  })

  it('uses independent component rates for a multi-tax distance reconciliation preview', async () => {
    const [distanceTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'distance_b3', 'Distance B3', 100000, 'DIST-B3') as id`,
        [organizationId],
      ),
    )
    const [localTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'distance_local_b3', 'Distance local B3', 50000, 'DIST-LOCAL-B3') as id`,
        [organizationId],
      ),
    )
    const [rental] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_create_taxed(
           $1, $2, $3, '2039-06-01 09:00+00', '2039-06-03 09:00+00', 2,
           $4::uuid[], '{}', null, null, null, 0, 'daily_distance', 0, 0, 100, 0, 10,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [vehicleId, customerId, driverId, [distanceTax!.id, localTax!.id]],
      ),
    )
    await db.sql(`update public.rentals set pickup_odometer = 0 where id = $1`, [rental!.id])

    const [preview] = await db.asUser(ownerId, (session) =>
      session.sql<{ adjustment_minor: number; tax_adjustment_minor: number }>(
        `select adjustment_minor, tax_adjustment_minor
           from public.rental_distance_reconciliation($1, 20)`,
        [rental!.id],
      ),
    )

    expect(preview).toMatchObject({ adjustment_minor: 1000, tax_adjustment_minor: 150 })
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

describe('DR-C1 credits against issued facts', () => {
  async function fixture(base = 10000) {
    const ids: string[] = []
    for (const [i, name] of ['GST', 'QST'].entries()) {
      const [row] = await db.asUser(ownerId, (s) =>
        s.sql<{ id: string }>('select organization_tax_create($1,$2,$3,$4,$5) id', [
          organizationId,
          'c' + crypto.randomUUID().replaceAll('-', '').slice(0, 10),
          name,
          i ? 99750 : 50000,
          name + '-C1',
        ]),
      )
      ids.push(row!.id)
    }
    const [gst, qst] = ids
    const rental = await createRental([gst!, qst!])
    if (base !== 10000)
      await db.sql(
        "update rental_line_items set amount_minor=$2::bigint,unit_amount_minor=$2::bigint/2 where rental_id=$1 and kind='base_rental'",
        [rental, base],
      )
    return { rental, gst: gst!, qst: qst! }
  }
  const call = (
    id: string,
    lines: Record<string, number> | null,
    previous: number | null = null,
    key: string | null = null,
  ) =>
    db
      .asUser(ownerId, (s) =>
        s.sql<{
          result: {
            id: string
            gross_minor: number
            available: { line_item_id: string; description: string }[]
            snapshot: {
              credit_tax_document: {
                gross_minor: number
                net_minor: number
                tax_minor: number
                allocations: { components: TaxComponent[] }[]
              }
            }
          }
        }>('select rental_credit_allocate($1,$2::jsonb,$3,$4,$5) result', [
          id,
          lines ? JSON.stringify(lines) : null,
          previous,
          key ? 'Correction' : null,
          key,
        ]),
      )
      .then((rows) => rows[0]!.result)
  it('isolates delivery GST and an untaxed charge from the dual-tax base', async () => {
    const { rental, gst } = await fixture(40000)
    for (const [label, ids] of [
      ['Delivery', [gst]],
      ['Untaxed', []],
    ] as const) {
      await db.asUser(ownerId, (s) =>
        s.sql("select rental_add_charge($1,'other',$2,1,10000,true,$3::uuid[],5)", [
          rental,
          label,
          ids,
        ]),
      )
    }
    const { id, total_minor } = await issueInvoice(rental)
    expect(total_minor).toBe(66490)
    const plan = await call(id, null)
    let previous = 0
    for (const [label, gross] of [
      ['Delivery', 10500],
      ['Untaxed', 10000],
    ] as const) {
      const line = plan.available.find((l) => l.description === label)!
      const note = await call(id, { [line.line_item_id]: 10000 }, previous, crypto.randomUUID())
      expect(note.snapshot.credit_tax_document).toMatchObject({
        net_minor: 10000,
        tax_minor: gross - 10000,
        gross_minor: gross,
      })
      expect(
        note.snapshot.credit_tax_document.allocations[0]!.components.map((c) => c.tax_minor),
      ).toEqual(label === 'Delivery' ? [500] : [])
      previous += gross
    }
    expect((await call(id, null)).gross_minor).toBe(45990)
  })
  it('exhausts rounded historical components through successive partial credits after a rate change', async () => {
    const { rental, qst } = await fixture()
    const { id } = await issueInvoice(rental)
    const line = (await call(id, null)).available[0]!.line_item_id
    await db.asUser(ownerId, (s) =>
      s.sql("select organization_tax_update($1,'Changed',200000,'NEW')", [qst]),
    )
    let previous = 0
    const totals = new Map<number, number>()
    for (const net of [1, 3333, 3333, 3333]) {
      const result = (await call(id, { [line]: net }, previous, crypto.randomUUID())).snapshot
        .credit_tax_document
      expect(result.net_minor).toBe(net)
      previous += result.gross_minor
      for (const c of result.allocations[0]!.components) {
        totals.set(c.rate_ppm!, (totals.get(c.rate_ppm!) ?? 0) + c.tax_minor!)
        expect(c.registration_identifier).toMatch(/-C1$/)
      }
    }
    expect(previous).toBe(11498)
    expect(totals).toEqual(
      new Map([
        [50000, 500],
        [99750, 998],
      ]),
    )
    await expect(call(id, null)).rejects.toThrow(/remaining/)
  })
  it('rejects foreign line IDs, stale previews, anonymous reads and mutation', async () => {
    const { rental } = await fixture()
    const { id } = await issueInvoice(rental)
    const line = (await call(id, null)).available[0]!.line_item_id
    await expect(call(id, { [crypto.randomUUID()]: 1 }, 0, crypto.randomUUID())).rejects.toThrow(
      /only lines/,
    )
    await call(id, { [line]: 300 }, 0, crypto.randomUUID())
    await expect(call(id, { [line]: 300 }, 0, crypto.randomUUID())).rejects.toThrow(/changed/)
    await expect(
      db.asUser(ownerId, (s) => s.sql('delete from invoice_credit_allocations')),
    ).rejects.toThrow()
    const staff = await signUp(db, {
      email: 'credit-staff-c1@example.test',
      fullName: 'Synthetic staff',
    })
    await addMember(db, organizationId, staff.userId, 'staff')
    await expect(
      db.asUser(staff.userId, (s) =>
        s.sql("select rental_credit_allocate($1,null,0,'Staff',gen_random_uuid())", [id]),
      ),
    ).rejects.toThrow(/denied|permission/)
    await expect(
      db.asUser(ownerId, (s) =>
        s.sql("update rental_invoices set status='void' where credits_invoice_id=$1", [id]),
      ),
    ).rejects.toThrow(/immutable/)
    const [unchanged] = await db.asUser(ownerId, (s) =>
      s.sql<{ net: string }>(
        "update rental_invoices set snapshot='{}' where credits_invoice_id=$1 returning snapshot#>>'{credit_tax_document,net_minor}' net",
        [id],
      ),
    )
    expect(unchanged!.net).toBe('300')
    await db.sql('set role anon')
    try {
      await expect(db.sql('select * from invoice_credit_allocations')).rejects.toThrow(
        /permission denied/,
      )
      await expect(
        db.sql('select rental_credit_allocate($1,null,null,null,null)', [id]),
      ).rejects.toThrow(/permission denied/)
    } finally {
      await db.sql('reset role')
    }
  })
})
