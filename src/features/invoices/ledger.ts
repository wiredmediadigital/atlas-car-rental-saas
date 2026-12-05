import type {
  InvoiceCreditStatus,
  InvoiceKind,
  InvoiceLedgerEntry,
  InvoiceSettlementStatus,
  InvoiceStatus,
} from '@/types/database'
import type { BadgeTone } from '@/components/ui'

/**
 * How a financial document is described on screen, with no React in sight.
 *
 * THREE STATUSES, THREE MAPPINGS, NEVER COMBINED. `status` is the document's
 * own lifecycle, `credit_status` is what has been credited against it and
 * `settlement` is what is left to collect. The temptation is a single "state"
 * column, and the first thing it does is show a fully credited invoice as
 * paid — a document nobody will ever collect, filed under money arriving.
 * They stay apart here so they cannot be folded together by accident further
 * down.
 *
 * OUTSTANDING IS NOT ALWAYS KNOWABLE. The view says, per row, what the records
 * support: `rental_payments` where a booking has one issued invoice, and
 * `allocations` where it has several and only money named against a document
 * counts. Where they support nothing, this module returns no figure rather
 * than a zero — a zero in a money column reads as "settled", which is a
 * different claim entirely.
 */

export type InvoiceKindFilter = InvoiceKind | 'all'
export type InvoiceStatusFilter = InvoiceStatus | 'all'
export type InvoiceSettlementFilter = InvoiceSettlementStatus | 'all'

export interface InvoiceLedgerFilters {
  readonly search: string
  readonly kind: InvoiceKindFilter
  readonly status: InvoiceStatusFilter
  readonly settlement: InvoiceSettlementFilter
  /** Inclusive issue-date bounds, as `YYYY-MM-DD`. Empty means unbounded. */
  readonly issuedFrom: string
  readonly issuedTo: string
}

export const EMPTY_INVOICE_FILTERS: InvoiceLedgerFilters = {
  search: '',
  kind: 'all',
  status: 'all',
  settlement: 'all',
  issuedFrom: '',
  issuedTo: '',
}

/* -------------------------------------------------------------------------- */
/* Searching                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * PostgREST reads an `or=` value as a comma-separated list of clauses, so a
 * comma or a bracket typed into the search box would split it and produce a
 * filter nobody asked for. Stripped rather than escaped: none of the three
 * searchable fields can contain one meaningfully.
 */
export function escapeForOrFilter(term: string): string {
  return term.replace(/[,()]/g, ' ').trim()
}

/**
 * The `or=` clause for a free-text term, or null when there is nothing to
 * search. All three fields someone would actually type: the number on the
 * document, the person it was raised against, and the booking reference they
 * read off the contract.
 */
export function searchClause(term: string): string | null {
  const cleaned = escapeForOrFilter(term)
  if (cleaned === '') return null

  const pattern = `%${cleaned}%`
  return [
    `document_number.ilike.${pattern}`,
    `customer_name.ilike.${pattern}`,
    `rental_reference.ilike.${pattern}`,
  ].join(',')
}

/* -------------------------------------------------------------------------- */
/* Badges                                                                     */
/* -------------------------------------------------------------------------- */

export interface BadgePresentation {
  readonly label: string
  readonly tone: BadgeTone
}

const LIFECYCLE: Record<InvoiceStatus, BadgePresentation> = {
  draft: { label: 'Draft', tone: 'neutral' },
  issued: { label: 'Issued', tone: 'positive' },
  void: { label: 'Voided', tone: 'critical' },
}

export function lifecycleBadge(status: InvoiceStatus): BadgePresentation {
  return LIFECYCLE[status]
}

const CREDIT: Record<InvoiceCreditStatus, BadgePresentation | null> = {
  // Nothing has been credited, so there is nothing to say. An "Uncredited"
  // badge on every ordinary invoice is noise in the column that only matters
  // when it is not empty.
  none: null,
  partly_credited: { label: 'Partly credited', tone: 'caution' },
  fully_credited: { label: 'Fully credited', tone: 'caution' },
  credit_note: { label: 'Credit note', tone: 'info' },
}

export function creditBadge(status: InvoiceCreditStatus): BadgePresentation | null {
  return CREDIT[status]
}

const SETTLEMENT: Record<InvoiceSettlementStatus, BadgePresentation | null> = {
  paid: { label: 'Paid', tone: 'positive' },
  part_paid: { label: 'Part paid', tone: 'caution' },
  unpaid: { label: 'Unpaid', tone: 'critical' },
  // Named in full on purpose. "Not collectible" alone invites the question of
  // why, and the answer — it was credited away — is the whole reason the
  // document is still on the list and still immutable.
  not_collectible: { label: 'Fully credited — not collectible', tone: 'neutral' },
  // A credit note, a draft or a voided document. None of them is money owed,
  // and a badge claiming any settlement state for them would be a claim about
  // collection that nobody made.
  not_applicable: null,
}

export function settlementBadge(status: InvoiceSettlementStatus): BadgePresentation | null {
  return SETTLEMENT[status]
}

export function documentTypeLabel(kind: InvoiceKind): string {
  return kind === 'credit_note' ? 'Credit note' : 'Invoice'
}

/* -------------------------------------------------------------------------- */
/* Outstanding                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Shown beside an outstanding figure that was worked out from allocations.
 *
 * A booking with two issued invoices has payments that belong to the booking,
 * not to either document. Only money named against this one counts here, and
 * the figure is wrong to read any other way — so it never appears without
 * this sentence next to it.
 */
export const ALLOCATION_ATTRIBUTION_NOTE =
  'Attributed from allocations — this booking has more than one invoice'

export interface OutstandingPresentation {
  /**
   * The amount in minor units, or null where the records do not attribute one
   * to this document. Null is not zero: zero says settled.
   */
  readonly amountMinor: number | null
  /** Why there is no figure, or what qualifies the one there is. */
  readonly note: string | null
}

type OutstandingSource = Pick<
  InvoiceLedgerEntry,
  'kind' | 'status' | 'settlement' | 'settlement_basis' | 'outstanding_minor'
>

export function presentOutstanding(row: OutstandingSource): OutstandingPresentation {
  if (row.settlement === 'not_collectible') {
    // Credited in full. It is still a document and still readable, but it is
    // not money anybody will collect, so it contributes nothing here.
    return { amountMinor: null, note: 'Credited in full' }
  }

  if (row.settlement === 'not_applicable' || row.settlement_basis === 'none') {
    if (row.kind === 'credit_note') return { amountMinor: null, note: 'Credit note' }
    if (row.status === 'void') return { amountMinor: null, note: 'Voided' }
    if (row.status === 'draft') return { amountMinor: null, note: 'Not yet issued' }
    return { amountMinor: null, note: null }
  }

  if (row.settlement_basis === 'allocations') {
    return { amountMinor: row.outstanding_minor, note: ALLOCATION_ATTRIBUTION_NOTE }
  }

  return { amountMinor: row.outstanding_minor, note: null }
}

/* -------------------------------------------------------------------------- */
/* Describing the current view                                                */
/* -------------------------------------------------------------------------- */

const KIND_WORDS: Record<InvoiceKindFilter, string> = {
  all: 'invoices and credit notes',
  invoice: 'invoices',
  credit_note: 'credit notes',
}

const STATUS_WORDS: Record<InvoiceStatusFilter, string> = {
  all: '',
  draft: 'draft',
  issued: 'issued',
  void: 'voided',
}

const SETTLEMENT_WORDS: Record<InvoiceSettlementFilter, string> = {
  all: '',
  paid: 'paid',
  part_paid: 'part paid',
  unpaid: 'unpaid',
  not_collectible: 'fully credited',
  not_applicable: 'with no settlement to report',
}

/**
 * What the person was looking at, in words, for the export's provenance block.
 * A filtered export and an export of everything look identical once opened,
 * and reconciling against the wrong one is expensive.
 */
export function invoiceFilterLabel(filters: InvoiceLedgerFilters): string {
  const parts: string[] = []
  if (filters.status !== 'all') parts.push(STATUS_WORDS[filters.status])
  parts.push(KIND_WORDS[filters.kind])
  if (filters.settlement !== 'all') parts.push(SETTLEMENT_WORDS[filters.settlement])
  if (filters.search) parts.push(`matching "${filters.search}"`)
  if (filters.issuedFrom) parts.push(`issued from ${filters.issuedFrom}`)
  if (filters.issuedTo) parts.push(`issued up to ${filters.issuedTo}`)

  const sentence = parts.filter((part) => part !== '').join(' ')
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

/** How many filters beyond the search term are narrowing the list. */
export function countActiveFilters(filters: InvoiceLedgerFilters): number {
  return (
    (filters.kind === 'all' ? 0 : 1) +
    (filters.status === 'all' ? 0 : 1) +
    (filters.settlement === 'all' ? 0 : 1) +
    (filters.issuedFrom === '' ? 0 : 1) +
    (filters.issuedTo === '' ? 0 : 1)
  )
}
