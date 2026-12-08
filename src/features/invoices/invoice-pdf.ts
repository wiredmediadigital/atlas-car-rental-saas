import type { DocumentProps } from '@react-pdf/renderer'
import { createElement, type ReactElement } from 'react'

import type { CreditNoteSnapshot, InvoiceSnapshot } from './snapshot'

/**
 * Turning an invoice or a credit note into PDF bytes.
 *
 * Kept apart from the components so each document stays a pure function of
 * its snapshot and can be rendered in Node by the test suite. Both the
 * renderer and the components are imported dynamically: @react-pdf is a large
 * dependency and nobody should download a PDF engine to look at a list of
 * invoices.
 */

export interface InvoiceRenderInput {
  snapshot: InvoiceSnapshot
  documentNumber: string
  issuedAt: string | null
  isVoid?: boolean
  statusLabel?: string
  creditedMinor?: number
  paidMinor?: number
}

export async function invoiceElement(
  input: InvoiceRenderInput,
): Promise<ReactElement<DocumentProps>> {
  const { InvoiceDocument } = await import('./invoice-document')
  return createElement(InvoiceDocument, input) as unknown as ReactElement<DocumentProps>
}

export async function renderInvoicePdf(input: InvoiceRenderInput): Promise<Blob> {
  const [{ pdf }, element] = await Promise.all([
    import('@react-pdf/renderer'),
    invoiceElement(input),
  ])
  return pdf(element).toBlob()
}

export interface CreditNoteRenderInput {
  snapshot: CreditNoteSnapshot
  documentNumber: string
  issuedAt: string | null
}

export async function creditNoteElement(
  input: CreditNoteRenderInput,
): Promise<ReactElement<DocumentProps>> {
  const { CreditNoteDocument } = await import('./invoice-document')
  return createElement(CreditNoteDocument, input) as unknown as ReactElement<DocumentProps>
}

export async function renderCreditNotePdf(input: CreditNoteRenderInput): Promise<Blob> {
  const [{ pdf }, element] = await Promise.all([
    import('@react-pdf/renderer'),
    creditNoteElement(input),
  ])
  return pdf(element).toBlob()
}

/**
 * A filename an agency would recognise in their downloads folder.
 *
 * The document number already identifies the document uniquely within the
 * agency, so nothing else is added — a name with a timestamp in it produces a
 * second copy of the same invoice every time somebody clicks download.
 */
export function invoiceFileName(documentNumber: string): string {
  const safe = documentNumber.replace(/[^A-Za-z0-9-]/g, '')
  return `${safe === '' ? 'invoice' : safe}.pdf`
}
