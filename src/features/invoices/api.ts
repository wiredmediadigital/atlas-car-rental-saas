import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type {
  InvoiceKind,
  InvoiceStatus,
  RentalInvoice,
  RentalInvoicePosition,
} from '@/types/database'

import type { CreditNoteSnapshot, InvoiceSnapshot } from './snapshot'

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
export type InvoiceRow = Omit<RentalInvoice, 'snapshot'> & {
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
  const { data, error } = await getSupabaseClient()
    .from('rental_invoices')
    .select(ROW_COLUMNS)
    .eq('rental_id', rentalId)
    .order('created_at', { ascending: false })

  if (error) throw toAppError(error)
  return (data ?? []) as unknown as InvoiceRow[]
}

export async function fetchInvoiceDetail(invoiceId: string): Promise<InvoiceDetail> {
  const { data, error } = await getSupabaseClient()
    .rpc('rental_invoice_detail', { p_invoice_id: invoiceId })
    .single()

  if (error) throw toAppError(error)
  return data as unknown as InvoiceDetail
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

export interface CreditInvoiceInput {
  invoiceId: string
  reason: string
  /** Null credits whatever is left of the invoice. */
  amountMinor: number | null
  idempotencyKey: string
}

export async function creditInvoice(input: CreditInvoiceInput): Promise<InvoiceRow> {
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
    .rpc('rental_invoice_reissue', {
      p_rental_id: input.rentalId,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey,
    })
    .single()

  if (error) throw toAppError(error)
  return data
}
