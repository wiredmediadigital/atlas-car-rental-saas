import type { InvoiceRow } from './api'
import { invoiceFileName, renderCreditNotePdf, renderInvoicePdf } from './invoice-pdf'
import { fetchInvoiceLedgerEntry } from './api'

/**
 * Producing the file a person actually receives.
 *
 * The PDF is rendered on demand from the frozen snapshot rather than stored.
 * Two reasons, and the second is the important one:
 *
 *  - The snapshot already is the document. A stored file would be a second
 *    copy that has to be kept in step with it, and the first time they
 *    diverge the customer is holding the wrong one.
 *  - A stored file is a copy of a customer's name and address sitting in
 *    object storage, which account closure would then have to find and
 *    delete. Rendering on demand leaves nothing to purge.
 */

/** Same name every time, so downloading twice does not make two files. */
export function creditNoteFileName(documentNumber: string): string {
  return invoiceFileName(documentNumber)
}

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

/** The PDF's single status line follows the same lifecycle precedence as the invoice panel. */
export function invoicePdfStatusLabel(
  invoice: Pick<InvoiceRow, 'status' | 'credit_status' | 'settlement'>,
): string {
  if (invoice.status === 'void') return 'Voided'
  if (invoice.credit_status === 'fully_credited') return 'Fully credited'
  if (invoice.credit_status === 'partly_credited') return 'Partially credited'
  if (invoice.settlement === 'paid') return 'Issued / Paid'
  if (invoice.settlement === 'part_paid') return 'Issued / Part paid'
  if (invoice.settlement === 'unpaid') return 'Issued / Unpaid'
  return 'Issued'
}

/**
 * Renders a document and hands it to the browser.
 *
 * The settlement figures are read fresh rather than taken from the row,
 * because what is still owed moves every time a payment is taken and the
 * person downloading is usually downloading it to chase exactly that.
 */
export async function downloadDocument(invoice: InvoiceRow): Promise<void> {
  const documentNumber = invoice.document_number ?? 'draft'

  if (invoice.kind === 'credit_note') {
    const blob = await renderCreditNotePdf({
      snapshot: invoice.snapshot,
      documentNumber,
      issuedAt: invoice.issued_at,
    })
    saveBlob(blob, creditNoteFileName(documentNumber))
    return
  }

  const ledger = await fetchInvoiceLedgerEntry(invoice.id)
  const blob = await renderInvoicePdf({
    snapshot: invoice.snapshot,
    documentNumber,
    issuedAt: invoice.issued_at,
    isVoid: ledger.status === 'void',
    statusLabel: invoicePdfStatusLabel(ledger),
    creditedMinor: ledger.credited_minor,
    paidMinor: ledger.settled_minor,
  })
  saveBlob(blob, invoiceFileName(documentNumber))
}
