import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { InvoiceLedgerEntry } from '@/types/database'

import type { InvoiceRow } from './api'
import { downloadDocument } from './download'

const mocks = vi.hoisted(() => ({
  fetchInvoiceDetail: vi.fn(),
  fetchInvoiceDocument: vi.fn(),
  fetchInvoiceLedgerEntry: vi.fn(),
  renderCreditNotePdf: vi.fn(),
  renderInvoicePdf: vi.fn(),
}))

vi.mock('./api', () => ({
  fetchInvoiceDetail: mocks.fetchInvoiceDetail,
  fetchInvoiceDocument: mocks.fetchInvoiceDocument,
  fetchInvoiceLedgerEntry: mocks.fetchInvoiceLedgerEntry,
}))

vi.mock('./invoice-pdf', () => ({
  creditNoteFileName: (documentNumber: string) => `${documentNumber}.pdf`,
  invoiceFileName: (documentNumber: string) => `${documentNumber}.pdf`,
  renderCreditNotePdf: mocks.renderCreditNotePdf,
  renderInvoicePdf: mocks.renderInvoicePdf,
}))

const invoice = {
  id: 'invoice-22',
  organization_id: 'org-1',
  rental_id: 'rental-1',
  kind: 'invoice',
  status: 'issued',
  document_number: 'INV-00022',
  issued_at: '2041-03-01T10:00:00Z',
  snapshot: {},
} as InvoiceRow

function ledger(overrides: Partial<InvoiceLedgerEntry> = {}): InvoiceLedgerEntry {
  return {
    id: invoice.id,
    organization_id: invoice.organization_id,
    rental_id: invoice.rental_id,
    kind: 'invoice',
    status: 'issued',
    document_number: invoice.document_number,
    credits_invoice_id: null,
    version: 1,
    currency: 'USD',
    subtotal_minor: 44000,
    discount_minor: 0,
    tax_minor: 8800,
    total_minor: 52800,
    deposit_held_minor: 0,
    issued_at: '2041-03-01T10:00:00Z',
    voided_at: null,
    void_reason: null,
    created_at: '2041-03-01T10:00:00Z',
    rental_reference: 'RNT-2026-00016',
    rental_status: 'completed',
    customer_id: 'customer-1',
    customer_name: 'TEST MARY',
    customer_type: 'individual',
    credited_minor: 0,
    allocated_minor: 0,
    rental_paid_minor: 0,
    settlement_basis: 'rental_payments',
    settled_minor: 0,
    outstanding_minor: 52800,
    credit_status: 'none',
    settlement: 'unpaid',
    ...overrides,
  }
}

describe('invoice PDF settlement inputs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetchInvoiceDocument.mockResolvedValue(invoice)
    // The old path returned this rental-level figure. The PDF must not use it
    // when the document ledger supplies a different settlement amount.
    mocks.fetchInvoiceDetail.mockResolvedValue({
      credited_minor: 0,
      paid_minor: 52800,
    })
    mocks.renderInvoicePdf.mockResolvedValue(new Blob(['pdf']))
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test'),
      revokeObjectURL: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  it.each([
    ['unpaid', ledger(), 0, 0, 'Issued / Unpaid'],
    [
      'partially paid',
      ledger({ settlement: 'part_paid', settlement_basis: 'allocations', settled_minor: 39600 }),
      0,
      39600,
      'Issued / Part paid',
    ],
    [
      'fully paid',
      ledger({ settlement: 'paid', settled_minor: 52800, outstanding_minor: 0 }),
      0,
      52800,
      'Issued / Paid',
    ],
    [
      'overpaid replacement',
      ledger({
        total_minor: 10000,
        subtotal_minor: 10000,
        tax_minor: 0,
        rental_reference: 'RNT-2026-00019',
        document_number: 'INV-00029',
        rental_paid_minor: 24000,
        settled_minor: 10000,
        outstanding_minor: 0,
        settlement: 'paid',
      }),
      0,
      10000,
      'Issued / Paid',
    ],
    [
      'partially credited',
      ledger({
        credited_minor: 6000,
        credit_status: 'partly_credited',
        settlement: 'part_paid',
        settlement_basis: 'allocations',
        settled_minor: 39600,
        outstanding_minor: 7200,
      }),
      6000,
      39600,
      'Partially credited',
    ],
    [
      'fully credited',
      ledger({
        credited_minor: 52800,
        credit_status: 'fully_credited',
        settlement: 'not_collectible',
        settlement_basis: 'none',
        settled_minor: 0,
        outstanding_minor: 0,
      }),
      52800,
      0,
      'Fully credited',
    ],
    [
      'replacement invoice',
      ledger({
        id: 'invoice-23',
        document_number: 'INV-00023',
        settlement: 'part_paid',
        settlement_basis: 'allocations',
        settled_minor: 39600,
        outstanding_minor: 13200,
      }),
      0,
      39600,
      'Issued / Part paid',
    ],
    [
      'voided invoice',
      ledger({
        status: 'void',
        settlement: 'not_applicable',
        settlement_basis: 'none',
        settled_minor: 0,
        outstanding_minor: 0,
      }),
      0,
      0,
      'Voided',
    ],
  ] as const)(
    'uses the authoritative ledger for a %s document',
    async (_name, row, credited, paid, statusLabel) => {
      mocks.fetchInvoiceLedgerEntry.mockResolvedValue(row)

      await downloadDocument(invoice)

      expect(mocks.fetchInvoiceLedgerEntry).toHaveBeenCalledWith(invoice.id)
      expect(mocks.fetchInvoiceDetail).not.toHaveBeenCalled()
      expect(mocks.renderInvoicePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          creditedMinor: credited,
          paidMinor: paid,
          statusLabel,
          isVoid: row.status === 'void',
        }),
      )
    },
  )
})
