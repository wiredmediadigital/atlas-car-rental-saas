import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { InvoiceLedgerEntry, InvoiceSummaryRow } from '@/types/database'

import { InvoicesPage } from './InvoicesPage'

/**
 * The page as a whole: what it says about money before anybody reads a row.
 *
 * The cards are agency-wide totals from the database and the table is a
 * filtered page, so the two must never be confused for one another — and two
 * currencies must never be confused for one figure. The rest of this file is
 * the three states a list can be in and nobody tests: loading, empty, failed.
 */

const useInvoiceLedger = vi.hoisted(() => vi.fn())
const useInvoiceSummary = vi.hoisted(() => vi.fn())

vi.mock('@/features/invoices/queries', () => ({ useInvoiceLedger, useInvoiceSummary }))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({
    id: 'org-1',
    name: 'Agency',
    locale: 'en',
    time_zone: 'UTC',
  }),
}))

vi.mock('@/features/exports/useCsvExport', () => ({
  useCsvExport: () => ({ exportNow: () => Promise.resolve(), isExporting: false }),
}))

/*
 * The PDF path is exercised by the invoice renderer's own tests. Mocked here
 * so this file does not drag the document renderer in through an import it
 * never calls.
 */
vi.mock('@/features/invoices/api', () => ({
  fetchInvoiceDocument: vi.fn(),
  fetchInvoiceLedgerForExport: vi.fn(),
}))
vi.mock('@/features/invoices/download', () => ({ downloadDocument: vi.fn() }))

function ledgerRow(over: Partial<InvoiceLedgerEntry> = {}): InvoiceLedgerEntry {
  return {
    id: 'invoice-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    kind: 'invoice',
    status: 'issued',
    document_number: 'INV-00001',
    credits_invoice_id: null,
    version: 1,
    currency: 'EUR',
    subtotal_minor: 20000,
    discount_minor: 0,
    tax_minor: 4000,
    total_minor: 24000,
    deposit_held_minor: 0,
    issued_at: '2026-11-20T09:00:00Z',
    voided_at: null,
    void_reason: null,
    created_at: '2026-11-20T09:00:00Z',
    rental_reference: 'RNT-0042',
    rental_status: 'completed',
    customer_id: 'customer-1',
    customer_name: 'Jane Smith',
    customer_type: 'individual',
    credited_minor: 0,
    allocated_minor: 0,
    rental_paid_minor: 0,
    settlement_basis: 'rental_payments',
    settled_minor: 0,
    outstanding_minor: 24000,
    credit_status: 'none',
    settlement: 'unpaid',
    ...over,
  }
}

function summaryRow(over: Partial<InvoiceSummaryRow> = {}): InvoiceSummaryRow {
  return {
    currency: 'EUR',
    invoices_issued: 2,
    invoices_total_minor: 48000,
    credit_notes_issued: 1,
    credit_notes_total_minor: 24000,
    net_invoiced_minor: 24000,
    outstanding_minor: 14000,
    outstanding_documents: 1,
    ...over,
  }
}

function ledgerResult(rows: InvoiceLedgerEntry[]) {
  return {
    data: { rows, total: rows.length, page: 1, pageSize: 25, pageCount: 1 },
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <InvoicesPage />
      </ToastProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useInvoiceLedger.mockReturnValue(ledgerResult([ledgerRow()]))
  useInvoiceSummary.mockReturnValue({ data: [summaryRow()], isPending: false })
})

describe('the summary cards', () => {
  it('names the currency and the scope they cover', () => {
    renderPage()

    const totals = screen.getByRole('region', { name: 'Invoicing totals' })
    expect(
      within(totals).getByText('EUR · every document on file, not the filtered list below'),
    ).toBeTruthy()
  })

  it('reports invoices issued, credit notes issued and the net', () => {
    renderPage()
    const totals = within(screen.getByRole('region', { name: 'Invoicing totals' }))

    expect(totals.getByText('Invoices issued · 2')).toBeTruthy()
    expect(totals.getByText('Credit notes issued · 1')).toBeTruthy()
    expect(totals.getByText('Net invoiced in EUR')).toBeTruthy()
  })

  it('gives each currency its own group and never adds them together', () => {
    useInvoiceSummary.mockReturnValue({
      data: [
        summaryRow({ currency: 'EUR', net_invoiced_minor: 24000 }),
        summaryRow({
          currency: 'MAD',
          invoices_total_minor: 300000,
          credit_notes_total_minor: 150000,
          net_invoiced_minor: 150000,
        }),
      ],
      isPending: false,
    })
    renderPage()

    const totals = within(screen.getByRole('region', { name: 'Invoicing totals' }))
    expect(totals.getByText('Net invoiced in EUR')).toBeTruthy()
    expect(totals.getByText('Net invoiced in MAD')).toBeTruthy()

    // Each currency's figures stay inside that currency's own group, and no
    // fourth tile anywhere holds the two added together.
    const euros = within(totals.getByText(/^EUR ·/).parentElement!)
    const dirhams = within(totals.getByText(/^MAD ·/).parentElement!)

    expect(euros.getAllByText(/240\.00/).length).toBeGreaterThan(0)
    expect(euros.queryByText(/1,500\.00/)).toBeNull()
    expect(dirhams.getAllByText(/1,500\.00/).length).toBeGreaterThan(0)
    expect(dirhams.queryByText(/240\.00/)).toBeNull()
    expect(totals.queryByText(/1,740/)).toBeNull()
  })

  it('shows nothing at all before anything has been invoiced', () => {
    useInvoiceSummary.mockReturnValue({ data: [], isPending: false })
    renderPage()

    expect(screen.queryByRole('region', { name: 'Invoicing totals' })).toBeNull()
  })
})

describe('the list', () => {
  it('shows the documents and the search box', () => {
    renderPage()

    // Twice: the desktop table and the compact list are both in the document,
    // one of them hidden by a breakpoint that jsdom does not apply.
    expect(screen.getAllByText('INV-00001').length).toBeGreaterThan(0)
    expect(screen.getByRole('searchbox', { name: 'Search invoices and credit notes' })).toBeTruthy()
  })

  it('offers an export of what is on screen', () => {
    renderPage()

    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy()
  })

  it('says where the first invoice comes from when there are none', () => {
    useInvoiceLedger.mockReturnValue(ledgerResult([]))
    renderPage()

    expect(screen.getByText('No invoices yet')).toBeTruthy()
    // Nothing to filter and nothing to export, so neither is offered.
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Export' }).hasAttribute('disabled')).toBe(true)
  })

  it('renders placeholders rather than an empty list while loading', () => {
    useInvoiceLedger.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    renderPage()

    expect(screen.queryByText('No invoices yet')).toBeNull()
    expect(screen.queryAllByText('INV-00001')).toHaveLength(0)
  })

  it('explains a failure in place and offers to try again', () => {
    const refetch = vi.fn()
    useInvoiceLedger.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error('The documents could not be read'),
      refetch,
    })
    renderPage()

    // The failure is explained in place, in the card, rather than emptying
    // the page or leaving a list that silently shows nothing.
    expect(screen.getByText('This could not be loaded')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText('No invoices yet')).toBeNull()
  })
})
