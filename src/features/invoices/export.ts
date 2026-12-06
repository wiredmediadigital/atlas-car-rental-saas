import { csvMoney, csvText } from '@/features/reports/csv'
import {
  buildExportFile,
  csvInstant,
  type ExportContext,
  type ExportFile,
} from '@/lib/export/csv-export'
import type { InvoiceLedgerEntry } from '@/types/database'

import {
  creditBadge,
  documentTypeLabel,
  lifecycleBadge,
  presentOutstanding,
  settlementBadge,
} from './ledger'

/**
 * Taking the financial document list out of the product.
 *
 * THE FILE SAYS WHAT THE SCREEN SAYS. Same columns, same words, same three
 * separate statuses — because the person exporting is usually reconciling,
 * and a file whose "status" column folds lifecycle, credit and settlement
 * into one is a file that disagrees with the screen it came from the first
 * time an invoice is credited.
 *
 * NO OUTSTANDING FIGURE IS INVENTED. Where the records do not attribute one to
 * a document, the amount cell is empty and the Attribution column says why.
 * Writing a zero instead would claim the document is settled, which is a
 * different and much more expensive kind of wrong.
 *
 * NO INTERNAL IDENTIFIERS. A document is named by its number and a booking by
 * its reference — the things people read out loud. UUIDs mean nothing outside
 * this database and reveal its shape.
 */

const HEADERS = [
  'Document number',
  'Type',
  'Customer',
  'Rental',
  'Issued',
  'Status',
  'Credit status',
  'Settlement',
  'Currency',
  'Amount',
  'Paid',
  'Outstanding',
  'Attribution',
] as const

export function exportInvoiceLedger(
  context: ExportContext,
  rows: readonly InvoiceLedgerEntry[],
): ExportFile {
  const body = rows.map((row) => {
    const outstanding = presentOutstanding(row)
    const credit = creditBadge(row.credit_status)
    const settlement = settlementBadge(row.settlement)

    return [
      csvText(row.document_number),
      csvText(documentTypeLabel(row.kind)),
      csvText(row.customer_name),
      csvText(row.rental_reference),
      csvInstant(row.issued_at),
      csvText(lifecycleBadge(row.status).label),
      csvText(credit?.label ?? ''),
      csvText(settlement?.label ?? ''),
      csvText(row.currency),
      csvMoney(row.total_minor, row.currency),
      csvMoney(row.settled_minor, row.currency),
      outstanding.amountMinor === null ? '' : csvMoney(outstanding.amountMinor, row.currency),
      csvText(outstanding.note ?? ''),
    ]
  })

  return buildExportFile(context, 'invoices', 'Invoices and credit notes', HEADERS, body)
}
