import { csvDate, csvMoney, csvNumber, csvText } from '@/features/reports/csv'
import { PAYMENT_METHOD_LABELS } from '@/features/rentals/schemas'
import {
  buildExportFile,
  csvBoolean,
  csvInstant,
  type ExportContext,
  type ExportFile,
} from '@/lib/export/csv-export'
import type {
  AllocationLedgerEntry,
  OutstandingBalance,
  PaymentLedgerEntry,
} from '@/types/database'

import { allocationState, allocationStatusLabel } from './status'
import { describeTransaction } from './transaction-type'

/**
 * The accounting exports.
 *
 * WHY THESE ARE NOT "DOWNLOAD WHAT IS ON SCREEN". A bookkeeper reconciling a
 * month does not want page three of twenty-five; they want every row that
 * matched. The paging happens in `collectForExport`, against the same fetch
 * the screen used, so a file cannot disagree with the list it was started
 * from — and the cap, when it is reached, is written into the file rather
 * than only into a toast that is gone by the time anybody opens it.
 *
 * MONEY IS A PLAIN DECIMAL with the currency in its own column, never through
 * a locale formatter — `1.234,56` and `1,234.56` are the same amount and
 * different files. Every free-text cell goes through `csvText`, which
 * neutralises the formula characters a spreadsheet would otherwise execute.
 *
 * THE AVAILABLE COLUMN IS `allocatable_minor`, THE SAME FIGURE THE SCREEN
 * SHOWS. `unallocated_minor` is a property of one receipt and can be larger
 * than the balance behind it; a file carrying both would let somebody add a
 * column and find money the agency does not have (MP-024).
 */

/* -------------------------------------------------------------------------- */
/* Payments received, refunded and moved                                      */
/* -------------------------------------------------------------------------- */

const PAYMENT_HEADERS = [
  'Customer',
  'Date',
  'Payment reference',
  'Method',
  'Booking',
  'Transaction type',
  'Movement',
  'Direction',
  'Purpose',
  'Amount',
  'Currency',
  'Allocated',
  'Available to assign',
  'Status',
  'Voided',
  'Void reason',
  'Notes',
] as const

export function exportPaymentLedger(
  context: ExportContext,
  rows: readonly PaymentLedgerEntry[],
): ExportFile {
  const body = rows.map((row) => {
    const transaction = describeTransaction(row)

    return [
      csvText(row.customer_name),
      csvInstant(row.paid_at),
      csvText(row.reference),
      csvText(PAYMENT_METHOD_LABELS[row.method] ?? row.method),
      csvText(row.rental_reference),
      csvText(transaction.label),
      // An accountant adding the amount column needs the internal movements
      // out of it: a deposit applied to a bill is a record-keeping entry, not
      // money the agency took.
      csvText(transaction.group === 'cash' ? 'Cash' : 'Internal'),
      csvText(row.direction === 'inbound' ? 'Received' : 'Refunded'),
      csvText(row.purpose === 'deposit' ? 'Deposit' : 'Rental charge'),
      csvMoney(row.amount_minor, row.currency),
      csvText(row.currency),
      csvMoney(row.allocated_minor, row.currency),
      csvMoney(row.allocatable_minor, row.currency),
      csvText(allocationStatusLabel(row.allocation_status)),
      csvBoolean(row.voided_at !== null),
      csvText(row.void_reason),
      csvText(row.notes),
    ]
  })

  return buildExportFile(context, 'payments', 'Payments', PAYMENT_HEADERS, body)
}

/* -------------------------------------------------------------------------- */
/* Allocation decisions                                                       */
/* -------------------------------------------------------------------------- */

const ALLOCATION_HEADERS = [
  'Customer',
  'Invoice',
  'Invoice kind',
  'Booking',
  'Allocated at',
  'Amount',
  'Currency',
  'Status',
  'Reversal reason',
  'Reversed at',
  'Payment reference',
  'Payment date',
  'Method',
] as const

export function exportAllocationLedger(
  context: ExportContext,
  rows: readonly AllocationLedgerEntry[],
): ExportFile {
  const body = rows.map((row) => [
    csvText(row.customer_name),
    csvText(row.invoice_number),
    csvText(row.invoice_kind === 'credit_note' ? 'Credit note' : 'Invoice'),
    csvText(row.rental_reference),
    csvInstant(row.created_at),
    // Negative on a reversal, deliberately: the pair sums to nothing, which
    // is the whole point of recording a reversal rather than deleting a row.
    csvMoney(row.amount_minor, row.currency),
    csvText(row.currency),
    csvText(allocationState(row).label),
    csvText(row.reversal_reason),
    row.reversed_at ? csvInstant(row.reversed_at) : '',
    csvText(row.payment_reference),
    csvInstant(row.paid_at),
    csvText(PAYMENT_METHOD_LABELS[row.method] ?? row.method),
  ])

  return buildExportFile(
    context,
    'payment-allocations',
    'Payment allocations',
    ALLOCATION_HEADERS,
    body,
  )
}

/* -------------------------------------------------------------------------- */
/* What is still owed                                                         */
/* -------------------------------------------------------------------------- */

const OUTSTANDING_HEADERS = [
  'Customer',
  'Booking',
  'Vehicle',
  'Invoice',
  'Rental status',
  'Outstanding',
  'Currency',
  'Due date',
  'Days outstanding',
  'Charged',
  'Paid',
  'Payment status',
  'Email',
  'Phone',
  'Starts',
  'Ends',
  'Returned',
  'Invoice issued',
] as const

/**
 * The product records no payment due date, so the column says that rather
 * than deriving one from the end of the hire. A date somebody chases a debt
 * on has to come from an agreement, not from arithmetic on a return time.
 */
export const NO_DUE_DATE = 'Not recorded'

export function exportOutstandingBalances(
  context: ExportContext,
  rows: readonly OutstandingBalance[],
): ExportFile {
  const body = rows.map((row) => [
    csvText(row.customer_name),
    csvText(row.reference),
    csvText(row.vehicle_plate),
    csvText(row.invoice_number ?? 'Not invoiced'),
    csvText(row.status),
    csvMoney(row.balance_due_minor, row.currency),
    csvText(row.currency),
    csvText(NO_DUE_DATE),
    csvNumber(row.days_outstanding),
    csvMoney(row.total_minor, row.currency),
    csvMoney(row.amount_paid_minor, row.currency),
    csvText(row.payment_status),
    csvText(row.customer_email),
    csvText(row.customer_phone),
    csvDate(row.starts_at),
    csvDate(row.ends_at),
    row.returned_at ? csvDate(row.returned_at) : '',
    row.invoice_issued_at ? csvDate(row.invoice_issued_at) : '',
  ])

  return buildExportFile(
    context,
    'outstanding-balances',
    'Outstanding balances',
    OUTSTANDING_HEADERS,
    body,
  )
}
