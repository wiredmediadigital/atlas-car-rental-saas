/**
 * The shape of what an issued invoice says.
 *
 * This mirrors `app.rental_invoice_snapshot` in
 * `supabase/migrations/20261203100000_rental_invoicing.sql`. It is the only
 * thing the rendered document reads: not the rental, not the customer record,
 * not the fleet. That is deliberate — a document assembled from live rows is
 * rewritten every time anything it mentions changes, and an invoice sent in
 * March must still say in December what it said in March.
 *
 * Every field is optional on the way in. A snapshot is frozen at issue, so a
 * document issued before a field existed will not have it, and the renderer
 * has to cope with that rather than crash on an invoice from last year.
 */

export interface InvoiceAddress {
  line1?: string | null
  line2?: string | null
  city?: string | null
  region?: string | null
  postal_code?: string | null
  country_code?: string | null
}

export interface InvoiceAgency {
  name?: string | null
  legal_name?: string | null
  tax_identifier?: string | null
  email?: string | null
  phone?: string | null
  website?: string | null
  /** Frozen at issue, so the document stays dated as it was sent. */
  time_zone?: string | null
  address?: InvoiceAddress | null
  footer?: string | null
}

export interface InvoiceCustomer {
  customer_type?: string | null
  display_name?: string | null
  email?: string | null
  phone?: string | null
  address?: InvoiceAddress | null
}

export interface InvoiceVehicle {
  make?: string | null
  model?: string | null
  model_year?: number | null
  registration_plate?: string | null
  category?: string | null
}

export type TaxTreatment =
  'taxable' | 'zero_rated' | 'untaxed' | 'legacy_unallocated' | 'mixed' | 'multiple'

export interface TaxComponentSnapshot {
  tax_id?: string | null
  tax_version_id?: string | null
  tax_code?: string | null
  display_name?: string | null
  rate_ppm?: number | null
  registration_identifier?: string | null
  taxable_base_minor?: number | null
  tax_minor?: number | null
}

export interface TaxDocumentSnapshot {
  document_version?: number
  contract?: 'legacy' | 'charge_level_v2' | null
  tax_treatment?: TaxTreatment | null
  allocation_available?: boolean | null
  legacy?: TaxComponentSnapshot | null
  components?: TaxComponentSnapshot[] | null
  total_tax_minor?: number | null
}

export interface InvoiceRental {
  reference?: string | null
  starts_at?: string | null
  ends_at?: string | null
  picked_up_at?: string | null
  returned_at?: string | null
  pickup_location?: string | null
  return_location?: string | null
  billable_days?: number | null
  pricing_model?: string | null
  daily_rate_minor?: number | null
  base_charge_minor?: number | null
  distance_rate_minor?: number | null
  included_distance?: number | null
  distance_unit?: string | null
  pickup_odometer?: number | null
  return_odometer?: number | null
}

export interface InvoiceLine {
  line_item_id?: string | null
  kind: string
  description?: string | null
  quantity?: number | string | null
  unit_amount_minor?: number | null
  amount_minor: number
  is_taxable?: boolean | null
  tax_selection_recorded?: boolean | null
  tax_treatment?: TaxTreatment | null
  tax_components?: TaxComponentSnapshot[] | null
  reverses_line_item_id?: string | null
  reversal_reason?: string | null
}

export interface InvoiceTotals {
  currency?: string | null
  subtotal_minor?: number | null
  extras_minor?: number | null
  discount_minor?: number | null
  tax_rate_bps?: number | null
  tax_label?: string | null
  tax_minor?: number | null
  total_minor?: number | null
  tax_document?: TaxDocumentSnapshot | null
}

export interface InvoiceDeposit {
  agreed_minor?: number | null
  held_minor?: number | null
}

export interface InvoicePaymentsAtIssue {
  amount_paid_minor?: number | null
  balance_due_minor?: number | null
  payment_status?: string | null
}

export interface InvoiceSnapshot {
  presentation?: 'hire-unit-v1'
  document_version?: number
  captured_at?: string | null
  agency?: InvoiceAgency | null
  customer?: InvoiceCustomer | null
  vehicle?: InvoiceVehicle | null
  rental?: InvoiceRental | null
  lines?: InvoiceLine[] | null
  totals?: InvoiceTotals | null
  deposit?: InvoiceDeposit | null
  payments_at_issue?: InvoicePaymentsAtIssue | null
  tax_document?: TaxDocumentSnapshot | null
  /** Settlement-only customer credit carried forward; it never changes frozen tax facts. */
  customer_credit_applied_minor?: number | null
}

/** What a credit note freezes: the invoice it corrects, and why. */
export interface CreditNoteSnapshot {
  document_version?: number
  captured_at?: string | null
  credits?: {
    document_number?: string | null
    issued_at?: string | null
    total_minor?: number | null
  } | null
  reason?: string | null
  amount_minor?: number | null
  invoice_snapshot?: InvoiceSnapshot | null
  credit_tax_document?: {
    allocations?: CreditAllocation[]
    net_minor?: number
    tax_minor?: number
    scope?: 'full' | 'partial' | null
    tax_attribution?: string | null
    tax_document?: TaxDocumentSnapshot | null
  } | null
}

/**
 * One address on one line, skipping the parts an agency left blank.
 *
 * Printing empty lines, or a stray comma where a second address line should
 * have been, is how a document starts to look like it was generated rather
 * than written.
 */
export function formatAddress(address: InvoiceAddress | null | undefined): string {
  if (!address) return ''
  return [
    address.line1,
    address.line2,
    address.city,
    address.region,
    address.postal_code,
    address.country_code,
  ]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter((part) => part !== '')
    .join(', ')
}

/**
 * Whether a line reverses another charge.
 *
 * A reversal is kept on the document rather than netted away, so it needs to
 * be visibly a reversal and not a mysterious negative number.
 */
export function isReversal(line: InvoiceLine): boolean {
  return typeof line.reverses_line_item_id === 'string' && line.reverses_line_item_id !== ''
}

/** The lines a reader expects to see as charges, in the order they were added. */
export function chargeLines(snapshot: InvoiceSnapshot | null | undefined): InvoiceLine[] {
  return Array.isArray(snapshot?.lines) ? snapshot.lines : []
}

/**
 * What the document is for, in minor units, taken from the snapshot and not
 * recomputed.
 *
 * Re-deriving the total in the renderer would give the document a second
 * opinion about its own value, and the first time the two disagreed the
 * customer would be holding the wrong one.
 */
export function snapshotTotalMinor(snapshot: InvoiceSnapshot | null | undefined): number {
  const total = snapshot?.totals?.total_minor
  return typeof total === 'number' ? total : 0
}

export interface CreditAllocation {
  line_item_id: string
  description: string
  net_minor: number
  gross_minor: number
  components: TaxComponentSnapshot[]
}
