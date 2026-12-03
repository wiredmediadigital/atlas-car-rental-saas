import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import type { InvoiceRow } from '../api'

/**
 * What the desk is shown, and what it is not offered.
 *
 * Two of these matter beyond the rendering. A draft must not display a
 * number, because a number printed before it is taken is a number somebody
 * writes down and then cannot find. And the correction controls must not
 * appear for a role that cannot use them: the database refuses, correctly,
 * but a button that exists only to produce an error is worse than no button.
 */

const issueMutate = vi.fn()

vi.mock('../queries', () => ({
  useRentalInvoices: () => ({ data: invoices, isPending: false }),
  useIssueInvoice: () => ({ mutateAsync: issueMutate, isPending: false }),
  useVoidInvoice: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreditInvoice: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

let invoices: InvoiceRow[] = []

function makeInvoice(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: 'invoice-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    kind: 'invoice',
    status: 'issued',
    document_number: 'INV-00042',
    credits_invoice_id: null,
    version: 1,
    snapshot: {},
    currency: 'EUR',
    subtotal_minor: 20000,
    discount_minor: 0,
    tax_minor: 4000,
    total_minor: 24000,
    tax_rate_bps: 2000,
    tax_label: 'VAT',
    deposit_held_minor: 0,
    issue_idempotency_key: null,
    issued_at: '2041-03-01T10:00:00Z',
    issued_by: null,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    created_by: null,
    created_at: '2041-03-01T10:00:00Z',
    updated_at: '2041-03-01T10:00:00Z',
    ...overrides,
  }
}

async function renderPanel(props: Partial<Record<string, unknown>> = {}) {
  const { InvoicePanel } = await import('./InvoicePanel')
  return render(
    <ToastProvider>
      <InvoicePanel
        rentalId="rental-1"
        canIssue
        canCorrect
        locale="en"
        timeZone="UTC"
        {...(props as Record<string, never>)}
      />
    </ToastProvider>,
  )
}

describe('the invoice panel', () => {
  it('invites the desk to issue one when there is none', async () => {
    invoices = []
    await renderPanel()

    expect(screen.getByText(/No invoice yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Issue invoice/i })).toBeInTheDocument()
  })

  it('shows an issued invoice by its number and total', async () => {
    invoices = [makeInvoice()]
    await renderPanel()

    expect(screen.getByText('INV-00042')).toBeInTheDocument()
    expect(screen.getByText(/240\.00/)).toBeInTheDocument()
    expect(screen.getByText('Issued')).toBeInTheDocument()
  })

  it('shows a draft as a draft, with no number', async () => {
    invoices = [makeInvoice({ status: 'draft', document_number: null, issued_at: null })]
    await renderPanel()

    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText(/Not yet numbered/)).toBeInTheDocument()
    expect(screen.queryByText(/INV-/)).not.toBeInTheDocument()
  })

  it('offers no PDF for a draft, because there is no document yet', async () => {
    invoices = [makeInvoice({ status: 'draft', document_number: null, issued_at: null })]
    await renderPanel()

    expect(screen.queryByRole('button', { name: /PDF/i })).not.toBeInTheDocument()
  })

  it('marks a voided invoice and keeps its number on screen', async () => {
    invoices = [
      makeInvoice({
        status: 'void',
        voided_at: '2041-03-02T10:00:00Z',
        void_reason: 'Wrong customer',
      }),
    ]
    await renderPanel()

    expect(screen.getByText('Void')).toBeInTheDocument()
    expect(screen.getByText('INV-00042')).toBeInTheDocument()
    expect(screen.getByText(/Wrong customer/)).toBeInTheDocument()
  })

  it('names a credit note as one', async () => {
    invoices = [
      makeInvoice({
        id: 'note-1',
        kind: 'credit_note',
        document_number: 'CRN-00003',
        credits_invoice_id: 'invoice-1',
      }),
    ]
    await renderPanel()

    expect(screen.getByText('Credit note')).toBeInTheDocument()
    expect(screen.getByText('CRN-00003')).toBeInTheDocument()
  })
})

describe('what a role is not offered', () => {
  it('hides issuing from somebody who cannot issue', async () => {
    invoices = []
    await renderPanel({ canIssue: false, unavailableReason: 'Your role cannot issue invoices.' })

    expect(screen.queryByRole('button', { name: /Issue invoice/i })).not.toBeInTheDocument()
    expect(screen.getByText(/Your role cannot issue invoices/i)).toBeInTheDocument()
  })

  it('hides void and credit from somebody who cannot correct', async () => {
    invoices = [makeInvoice()]
    await renderPanel({ canCorrect: false })

    expect(screen.queryByRole('button', { name: /^Void$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Credit$/i })).not.toBeInTheDocument()
    // Reading and downloading stay available: seeing what was sent is not a
    // manager's privilege.
    expect(screen.getByRole('button', { name: /PDF/i })).toBeInTheDocument()
  })

  it('offers no correction on a credit note, which is already a correction', async () => {
    invoices = [
      makeInvoice({ kind: 'credit_note', document_number: 'CRN-00003', credits_invoice_id: 'x' }),
    ]
    await renderPanel({ canCorrect: true })

    expect(screen.queryByRole('button', { name: /^Credit$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Void$/i })).not.toBeInTheDocument()
  })
})
