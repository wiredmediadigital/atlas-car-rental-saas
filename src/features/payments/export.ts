import {
  buildReportCsv,
  csvDate,
  csvMoney,
  csvNumber,
  csvText,
  type ReportCsvContext,
} from '@/features/reports/csv'

import {
  fetchAllocationLedger,
  fetchOutstandingBalances,
  fetchPaymentLedger,
  type AllocationLedgerQuery,
  type OutstandingQuery,
  type PaymentLedgerQuery,
} from './api'

/**
 * The accounting exports.
 *
 * WHY THESE ARE NOT "DOWNLOAD WHAT IS ON SCREEN". A bookkeeper reconciling a
 * month does not want page three of twenty-five; they want every row that
 * matched. So each export pages through the same query the screen is showing
 * until the result is exhausted, and the figures come from the same views —
 * one definition of what was received and what it was assigned to, whether it
 * is being read in a browser or in a spreadsheet.
 *
 * THE CAP IS DECLARED, NOT SILENT. An agency with a quarter of a million
 * payments would otherwise sit watching a spinner while the browser filled
 * with rows. The export stops at `EXPORT_ROW_LIMIT` and says so in its own
 * provenance block, because a truncated ledger that does not admit it is
 * worse than no ledger: somebody will add up the column.
 *
 * MONEY IS A PLAIN DECIMAL with the currency in its own column, never through
 * a locale formatter — `1.234,56` and `1,234.56` are the same amount and
 * different files. Every free-text cell goes through `csvText`, which
 * neutralises the formula characters a spreadsheet would otherwise execute.
 */

export const EXPORT_ROW_LIMIT = 5_000
const EXPORT_PAGE_SIZE = 100

export interface ExportResult {
  readonly csv: string
  readonly rowCount: number
  /** True when the agency has more matching rows than the cap allows. */
  readonly truncated: boolean
}

interface Page<T> {
  readonly rows: T[]
  readonly total: number
}

/** Walks a paged read to the cap, then stops and says it stopped. */
async function collect<T>(read: (page: number, pageSize: number) => Promise<Page<T>>) {
  const rows: T[] = []
  let page = 1
  let total: number

  for (;;) {
    const result = await read(page, EXPORT_PAGE_SIZE)
    total = result.total
    rows.push(...result.rows)

    if (result.rows.length < EXPORT_PAGE_SIZE) break
    if (rows.length >= EXPORT_ROW_LIMIT) break
    page += 1
  }

  return { rows: rows.slice(0, EXPORT_ROW_LIMIT), truncated: total > EXPORT_ROW_LIMIT }
}

interface ExportContext {
  readonly agencyName: string
  readonly generatedAt: string
  readonly from?: string
  readonly to?: string
  readonly currency?: string | null
  readonly filters?: readonly string[]
}

function context(
  reportName: string,
  given: ExportContext,
  truncated: boolean,
  rowCount: number,
): ReportCsvContext {
  const filters = [...(given.filters ?? [])]
  if (truncated) {
    filters.push(
      `TRUNCATED: the first ${EXPORT_ROW_LIMIT} rows of a larger result. Narrow the dates or the filters for the rest.`,
    )
  }
  filters.push(`Rows in this file: ${rowCount}`)

  return {
    agencyName: given.agencyName,
    reportName,
    periodLabel:
      given.from || given.to
        ? `${given.from ?? 'the beginning'} to ${given.to ?? 'today'}`
        : 'All dates',
    from: given.from ?? '',
    to: given.to ?? '',
    currency: given.currency ?? null,
    generatedAt: given.generatedAt,
    filters,
  }
}

// -----------------------------------------------------------------------------
// Payments received and refunded
// -----------------------------------------------------------------------------

const PAYMENT_HEADERS = [
  'Date',
  'Payment reference',
  'Direction',
  'Purpose',
  'Method',
  'Customer',
  'Booking',
  'Amount',
  'Currency',
  'Allocated',
  'Unallocated',
  'Status',
  'Voided',
  'Void reason',
  'Internal transfer',
  'Notes',
] as const

export async function exportPaymentLedger(
  query: PaymentLedgerQuery,
  given: ExportContext,
): Promise<ExportResult> {
  const { rows, truncated } = await collect((page, pageSize) =>
    fetchPaymentLedger({ ...query, page, pageSize }),
  )

  const body = rows.map((row) => [
    csvText(row.paid_at),
    csvText(row.reference),
    csvText(row.direction === 'inbound' ? 'Received' : 'Refunded'),
    csvText(row.purpose === 'deposit' ? 'Deposit' : 'Rental charge'),
    csvText(row.method),
    csvText(row.customer_name),
    csvText(row.rental_reference),
    csvMoney(row.amount_minor, row.currency),
    csvText(row.currency),
    csvMoney(row.allocated_minor, row.currency),
    csvMoney(row.unallocated_minor, row.currency),
    csvText(row.allocation_status),
    row.voided_at ? csvText(row.voided_at) : '',
    csvText(row.void_reason),
    // An internal deposit transfer is neither money received nor money
    // refunded, and an accountant adding the amount column needs to know.
    row.deposit_transfer_id ? 'Yes' : 'No',
    csvText(row.notes),
  ])

  return {
    csv: buildReportCsv(context('Payments', given, truncated, body.length), PAYMENT_HEADERS, body),
    rowCount: body.length,
    truncated,
  }
}

// -----------------------------------------------------------------------------
// Allocation decisions
// -----------------------------------------------------------------------------

const ALLOCATION_HEADERS = [
  'Decided',
  'Invoice',
  'Invoice kind',
  'Booking',
  'Customer',
  'Payment reference',
  'Payment date',
  'Method',
  'Amount',
  'Currency',
  'Kind',
  'Still stands',
  'Reversed',
  'Reason',
] as const

export async function exportAllocationLedger(
  query: AllocationLedgerQuery,
  given: ExportContext,
): Promise<ExportResult> {
  const { rows, truncated } = await collect((page, pageSize) =>
    fetchAllocationLedger({ ...query, page, pageSize }),
  )

  const body = rows.map((row) => [
    csvText(row.created_at),
    csvText(row.invoice_number),
    csvText(row.invoice_kind === 'credit_note' ? 'Credit note' : 'Invoice'),
    csvText(row.rental_reference),
    csvText(row.customer_name),
    csvText(row.payment_reference),
    csvText(row.paid_at),
    csvText(row.method),
    // Negative on a reversal, deliberately: the pair sums to nothing, which
    // is the whole point of recording a reversal rather than deleting a row.
    csvMoney(row.amount_minor, row.currency),
    csvText(row.currency),
    row.is_reversal ? 'Reversal' : 'Allocation',
    row.is_effective ? 'Yes' : 'No',
    row.reversed_at ? csvText(row.reversed_at) : '',
    csvText(row.reversal_reason),
  ])

  return {
    csv: buildReportCsv(
      context('Payment allocations', given, truncated, body.length),
      ALLOCATION_HEADERS,
      body,
    ),
    rowCount: body.length,
    truncated,
  }
}

// -----------------------------------------------------------------------------
// What is still owed
// -----------------------------------------------------------------------------

const OUTSTANDING_HEADERS = [
  'Booking',
  'Status',
  'Customer',
  'Email',
  'Phone',
  'Vehicle',
  'Starts',
  'Ends',
  'Returned',
  'Days outstanding',
  'Charged',
  'Paid',
  'Outstanding',
  'Currency',
  'Invoice',
  'Invoice issued',
] as const

export async function exportOutstandingBalances(
  query: OutstandingQuery,
  given: ExportContext,
): Promise<ExportResult> {
  const { rows, truncated } = await collect((page, pageSize) =>
    fetchOutstandingBalances({ ...query, page, pageSize }),
  )

  const body = rows.map((row) => [
    csvText(row.reference),
    csvText(row.status),
    csvText(row.customer_name),
    csvText(row.customer_email),
    csvText(row.customer_phone),
    csvText(row.vehicle_plate),
    csvDate(row.starts_at),
    csvDate(row.ends_at),
    row.returned_at ? csvDate(row.returned_at) : '',
    csvNumber(row.days_outstanding),
    csvMoney(row.total_minor, row.currency),
    csvMoney(row.amount_paid_minor, row.currency),
    csvMoney(row.balance_due_minor, row.currency),
    csvText(row.currency),
    csvText(row.invoice_number),
    row.invoice_issued_at ? csvDate(row.invoice_issued_at) : '',
  ])

  return {
    csv: buildReportCsv(
      context('Outstanding balances', given, truncated, body.length),
      OUTSTANDING_HEADERS,
      body,
    ),
    rowCount: body.length,
    truncated,
  }
}
