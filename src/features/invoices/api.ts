import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import { collectForExport, type CollectedRows } from '@/lib/export/csv-export'
import type {
  InvoiceKind,
  InvoiceLedgerEntry,
  InvoiceStatus,
  InvoiceSummaryRow,
  RentalInvoice,
  RentalInvoicePosition,
} from '@/types/database'

import {
  searchClause,
  type InvoiceKindFilter,
  type InvoiceSettlementFilter,
  type InvoiceStatusFilter,
} from './ledger'
import type {
  CreditNoteSnapshot,
  InvoiceSnapshot,
  TaxComponentSnapshot,
  CreditAllocation,
} from './snapshot'

/**
 * Everything the invoicing module asks of the database.
 *
 * Every state change is an RPC, never a client write. Issuing an invoice
 * takes a number from the agency's counter, freezes a snapshot and stamps the
 * document in one transaction; as separate writes, a dropped connection
 * between them leaves a number consumed with no document against it, which is
 * exactly the gap the numbering rules exist to prevent.
 *
 * `issueInvoice` and `creditInvoice` carry an idempotency key for the same
 * reason payments do. A retry after a lost response must return the document
 * the first attempt created, not raise a second one — and the guarantee is a
 * unique index in the database, not a check here.
 *
 * Tenancy is never a `where` clause the caller could forget. The table is
 * under RLS; the organization filters below narrow a result, they do not
 * guard it.
 */

export type { InvoiceKind, InvoiceStatus, RentalInvoicePosition } from '@/types/database'
export type InvoiceSettlement = 'draft' | 'void' | 'outstanding' | 'part_settled' | 'settled'

/**
 * A document row, with its snapshot narrowed.
 *
 * The database contract types `snapshot` as `Json`, because that is what the
 * column is. Here it is known to be one of the two document shapes, so the
 * row is restated with that one field tightened rather than redeclared field
 * by field — a second copy of the row shape is a second thing to drift.
 */
export type InvoiceRow = Omit<RentalInvoice, 'snapshot'> &
  Partial<
    Pick<
      InvoiceLedgerEntry,
      | 'credited_minor'
      | 'allocated_minor'
      | 'settled_minor'
      | 'outstanding_minor'
      | 'credit_status'
      | 'settlement'
      | 'settlement_basis'
    >
  > & {
    snapshot: InvoiceSnapshot | CreditNoteSnapshot
  }

/** One document with its settlement worked out from live payments. */
export interface InvoiceDetail {
  id: string
  rental_id: string
  kind: InvoiceKind
  status: InvoiceStatus
  document_number: string | null
  version: number
  currency: string
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  deposit_held_minor: number
  issued_at: string | null
  credited_minor: number
  paid_minor: number
  outstanding_minor: number
  settlement: InvoiceSettlement
  snapshot: InvoiceSnapshot | CreditNoteSnapshot
}

const ROW_COLUMNS =
  'id, organization_id, rental_id, kind, status, document_number, credits_invoice_id, version, ' +
  'snapshot, currency, subtotal_minor, discount_minor, tax_minor, total_minor, tax_rate_bps, ' +
  'tax_label, deposit_held_minor, issued_at, voided_at, void_reason, created_at'

export const INVOICE_PAGE_SIZE = 25

export interface InvoiceQuery {
  organizationId: string
  /** Free text over the document number. */
  search?: string
  status?: InvoiceStatus | 'all'
  kind?: InvoiceKind | 'all'
  rentalId?: string
  page?: number
  pageSize?: number
}

export interface InvoicePage {
  rows: InvoiceRow[]
  total: number
}

export async function fetchInvoices(query: InvoiceQuery): Promise<InvoicePage> {
  const {
    organizationId,
    search = '',
    status = 'all',
    kind = 'all',
    rentalId,
    page = 0,
    pageSize = INVOICE_PAGE_SIZE,
  } = query

  let builder = getSupabaseClient()
    .from('rental_invoices')
    .select(ROW_COLUMNS, { count: 'exact' })
    .eq('organization_id', organizationId)

  if (status !== 'all') builder = builder.eq('status', status)
  if (kind !== 'all') builder = builder.eq('kind', kind)
  if (rentalId) builder = builder.eq('rental_id', rentalId)

  const term = search.trim()
  if (term !== '') {
    // Only the document number. The rest of the document lives in frozen
    // jsonb, and a filter that half-searches it would quietly miss rows and
    // look like the invoice was never raised.
    builder = builder.ilike('document_number', `%${term}%`)
  }

  const from = page * pageSize
  const { data, error, count } = await builder
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)
  return { rows: (data ?? []) as unknown as InvoiceRow[], total: count ?? 0 }
}

export async function fetchRentalInvoices(rentalId: string): Promise<InvoiceRow[]> {
  const client = getSupabaseClient()
  const [documents, ledger] = await Promise.all([
    client
      .from('rental_invoices')
      .select(ROW_COLUMNS + ', issue_idempotency_key')
      .eq('rental_id', rentalId)
      .order('created_at', { ascending: false }),
    client.from('invoice_ledger').select('*').eq('rental_id', rentalId),
  ])

  if (documents.error) throw toAppError(documents.error)
  if (ledger.error) throw toAppError(ledger.error)

  const ledgerById = new Map(
    ((ledger.data ?? []) as unknown as InvoiceLedgerEntry[]).map((row) => [row.id, row]),
  )
  return ((documents.data ?? []) as unknown as InvoiceRow[]).map((document) => ({
    ...document,
    ...(() => {
      const row = ledgerById.get(document.id)
      return row
        ? {
            credited_minor: row.credited_minor,
            allocated_minor: row.allocated_minor,
            settled_minor: row.settled_minor,
            outstanding_minor: row.outstanding_minor,
            credit_status: row.credit_status,
            settlement: row.settlement,
            settlement_basis: row.settlement_basis,
          }
        : {}
    })(),
  }))
}

export async function fetchInvoiceDetail(invoiceId: string): Promise<InvoiceDetail> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_detail', { p_invoice_id: invoiceId })
    .single()

  if (error) throw toAppError(error)
  return data as unknown as InvoiceDetail
}

/**
 * The current settlement of one document, from the same projection used by
 * the invoice list. In particular, `settled_minor` follows the projection's
 * document-level allocation rule when a rental has competing invoices.
 */
export async function fetchInvoiceLedgerEntry(invoiceId: string): Promise<InvoiceLedgerEntry> {
  const { data, error } = await getSupabaseClient()
    .from('invoice_ledger')
    .select('*')
    .eq('id', invoiceId)
    .single()

  if (error) throw toAppError(error)
  return data
}

/** Creates the draft, or refreshes the one that already exists. */
export async function draftInvoice(rentalId: string): Promise<InvoiceRow> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_draft', { p_rental_id: rentalId })
    .single()

  if (error) throw toAppError(error)
  return data
}

export interface IssueInvoiceInput {
  rentalId: string
  /**
   * Generated by the caller before the first attempt and reused on every
   * retry. Without it a lost response is indistinguishable from a failure,
   * and the obvious response — try again — raises a second invoice.
   */
  idempotencyKey: string
}

export async function issueInvoice(input: IssueInvoiceInput): Promise<InvoiceRow> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_issue', {
      p_rental_id: input.rentalId,
      p_idempotency_key: input.idempotencyKey,
    })
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function voidInvoice(invoiceId: string, reason: string): Promise<InvoiceRow> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_void', { p_invoice_id: invoiceId, p_reason: reason })
    .single()

  if (error) throw toAppError(error)
  return data
}

export interface CreditPlan {
  available: Array<{
    line_item_id: string
    description: string
    original_minor: number
    remaining_minor: number
    components: TaxComponentSnapshot[]
  }>
  allocations: CreditAllocation[]
  previous_minor: number
  net_minor: number
  tax_minor: number
  gross_minor: number
  settlement_preview?: {
    original_charges_minor: number
    existing_customer_credits_minor: number
    current_obligation_minor: number
    credit_minor: number
    revised_obligation_minor: number
    payments_minor: number
    outstanding_minor: number
    customer_credit_minor: number
  }
}
export async function previewCredit(
  invoiceId: string,
  lines: Record<string, number> | null,
): Promise<CreditPlan> {
  const { data, error } = await getSupabaseClient().rpc('rental_credit_allocate', {
    p_invoice_id: invoiceId,
    p_lines: lines,
    p_previous_minor: null,
    p_reason: null,
    p_key: null,
  })
  if (error) throw toAppError(error)
  return data as unknown as CreditPlan
}
export interface CreditInvoiceInput {
  allocation?: { lines: Record<string, number> | null; previous: number }
  invoiceId: string
  reason: string
  /** Null credits whatever is left of the invoice. */
  amountMinor: number | null
  idempotencyKey: string
}

export async function creditInvoice(input: CreditInvoiceInput): Promise<InvoiceRow> {
  if (input.allocation) {
    const { data, error } = await getSupabaseClient().rpc('rental_credit_allocate', {
      p_invoice_id: input.invoiceId,
      p_lines: input.allocation.lines,
      p_previous_minor: input.allocation.previous,
      p_reason: input.reason,
      p_key: input.idempotencyKey,
    })
    if (error) throw toAppError(error)
    return data as unknown as InvoiceRow
  }
  const { data, error } = await getSupabaseClient()
    .rpc('rental_credit_note_issue', {
      p_invoice_id: input.invoiceId,
      p_reason: input.reason,
      p_amount_minor: input.amountMinor,
      p_idempotency_key: input.idempotencyKey,
    })
    .single()

  if (error) throw toAppError(error)
  return data
}

/** Discards a draft. The database refuses anything else. */
export async function discardDraft(invoiceId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('rental_invoices').delete().eq('id', invoiceId)
  if (error) throw toAppError(error)
}

/**
 * Where the rental stands against the document it has issued.
 *
 * An issued invoice is frozen and a rental is not, so the two drift the
 * moment the hire is extended, a charge is added or the distance is settled
 * at return. Before this existed, nothing in the product put the two figures
 * beside each other, and the only way to notice was to do it by hand.
 *
 * Derived in the database on read. Nothing is stored, so this cannot
 * disagree with the rental or with the document.
 */
export async function fetchInvoicePosition(rentalId: string): Promise<RentalInvoicePosition> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_position', { p_rental_id: rentalId })
    .single()

  if (error) throw toAppError(error)
  return data
}

export interface ReissueInvoiceInput {
  rentalId: string
  /** Required: the credit note that precedes the new invoice has to say why. */
  reason: string
  idempotencyKey: string
  quoteId: string
}

export interface InvoiceReissuePreview {
  quote_id: string
  invoice_id: string
  invoice_number: string
  invoice_total_minor: number
  existing_credits_minor: number
  remaining_amount_credit_minor: number
  carried_customer_credit_minor: number
  replacement_invoice_total_minor: number
  replacement_subtotal_minor: number
  replacement_tax_minor: number
  current_rental_charges_minor: number
  revised_collectible_minor: number
  customer_payments_minor: number
  outstanding_minor: number
  available_customer_credit_minor: number
  currency: string
}

export async function fetchInvoiceReissuePreview(rentalId: string): Promise<InvoiceReissuePreview> {
  const { data, error } = await getSupabaseClient().rpc('rental_invoice_reissue_preview', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data as unknown as InvoiceReissuePreview
}

/**
 * Credits the live invoice in full and issues a replacement, in one step.
 *
 * Not a way to amend a frozen document — the correction is still a credit
 * note followed by a new invoice, which is what tax authorities expect. What
 * the single call buys is that the two halves cannot come apart: as separate
 * requests, a dropped connection between them leaves a credited invoice with
 * no replacement and a number series somebody has to explain.
 */
export async function reissueInvoice(input: ReissueInvoiceInput): Promise<InvoiceRow> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_reissue_confirm', {
      p_rental_id: input.rentalId,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey,
      p_quote_id: input.quoteId,
    })
    .single()

  if (error) throw toAppError(error)
  return data
}

/* -------------------------------------------------------------------------- */
/* The document ledger                                                        */
/* -------------------------------------------------------------------------- */

/**
 * One row per document, with where it stands — the `invoice_ledger` view.
 *
 * Separate from `fetchInvoices` above, which reads the table and carries the
 * frozen snapshot the PDF renderer needs. This reads the view, which carries
 * the customer, the booking reference and the three statuses already worked
 * out in the database. Asking the table for those would mean a request per row
 * for the rental and another for the payments, and the settlement arithmetic
 * would then exist twice — once in SQL and once here, disagreeing.
 *
 * The view is SECURITY INVOKER, so RLS scopes it. The organization filter
 * narrows a result; it does not guard one.
 */
export interface InvoiceLedgerQuery {
  readonly organizationId: string
  /** Free text over document number, customer name and booking reference. */
  readonly search?: string
  readonly kind?: InvoiceKindFilter
  readonly status?: InvoiceStatusFilter
  readonly settlement?: InvoiceSettlementFilter
  /** Inclusive issue-date bounds as `YYYY-MM-DD`. */
  readonly issuedFrom?: string
  readonly issuedTo?: string
  readonly page?: number
  readonly pageSize?: number
}

export interface InvoiceLedgerPage {
  readonly rows: InvoiceLedgerEntry[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly pageCount: number
}

export async function fetchInvoiceLedger(query: InvoiceLedgerQuery): Promise<InvoiceLedgerPage> {
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? INVOICE_PAGE_SIZE))

  let request = getSupabaseClient()
    .from('invoice_ledger')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (query.kind && query.kind !== 'all') request = request.eq('kind', query.kind)
  if (query.status && query.status !== 'all') request = request.eq('status', query.status)
  if (query.settlement && query.settlement !== 'all') {
    request = request.eq('settlement', query.settlement)
  }

  const clause = searchClause(query.search ?? '')
  if (clause !== null) request = request.or(clause)

  if (query.issuedFrom) request = request.gte('issued_at', query.issuedFrom)
  if (query.issuedTo) {
    // `issued_at` is an instant, so a bare date as the upper bound means
    // midnight and excludes everything issued during the day the person asked
    // for — which is, reliably, the day they most wanted.
    request = request.lte('issued_at', `${query.issuedTo}T23:59:59.999Z`)
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order('created_at', { ascending: false })
    // Stable tiebreaker: two documents created in the same transaction can
    // otherwise swap between pages and appear twice, or not at all.
    .order('id', { ascending: true })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)

  const total = count ?? 0
  return {
    rows: data ?? [],
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

/**
 * Agency-wide invoicing totals, one row per currency.
 *
 * Computed in the database over the whole view rather than from the page on
 * screen, because a summary that only counts twenty-five rows is not a
 * summary. One row per currency and never a combined figure: this product
 * holds no exchange rate, and inventing one in a total somebody reconciles
 * against is the worst place to start.
 */
export async function fetchInvoiceSummary(organizationId: string): Promise<InvoiceSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('invoice_summary', {
    p_organization_id: organizationId,
  })

  if (error) throw toAppError(error)
  return (data ?? []) as unknown as InvoiceSummaryRow[]
}

/**
 * Every document matching a query, for the export.
 *
 * Pages through the same fetch the list uses, so a file cannot disagree with
 * the screen it was started from. The ceiling and the truncation flag live in
 * `collectForExport`, shared with the other exports.
 */
export async function fetchInvoiceLedgerForExport(
  query: InvoiceLedgerQuery,
): Promise<CollectedRows<InvoiceLedgerEntry>> {
  return collectForExport((page, pageSize) => fetchInvoiceLedger({ ...query, page, pageSize }))
}

/**
 * One document with its frozen snapshot, for the PDF.
 *
 * The ledger view deliberately does not carry the snapshot — it is a large
 * jsonb column and a list of twenty-five would drag it along for rows nobody
 * downloads. The renderer needs it, so it is fetched for the one document the
 * person actually asked for.
 */
export async function fetchInvoiceDocument(invoiceId: string): Promise<InvoiceRow> {
  const { data, error } = await getSupabaseClient()
    .from('rental_invoices')
    .select(ROW_COLUMNS)
    .eq('id', invoiceId)
    .single()

  if (error) throw toAppError(error)
  return data as unknown as InvoiceRow
}
