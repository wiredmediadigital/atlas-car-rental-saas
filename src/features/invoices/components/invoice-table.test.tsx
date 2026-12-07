import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { InvoiceLedgerEntry } from '@/types/database'

import { ALLOCATION_ATTRIBUTION_NOTE } from '../ledger'
import { InvoiceTable } from './InvoiceTable'

/**
 * What a row of the document table actually claims.
 *
 * The owner's acceptance case is three documents — INV-00001, the credit note
 * CRN-00001 that cancels it, and the replacement INV-00002 — and the thing
 * that must hold across all three is that the credited invoice is still
 * there, still downloadable, and nowhere presented as money anybody will
 * collect.
 */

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

/** The credited original: issued, immutable, and not collectible. */
const fullyCredited = ledgerRow({
  id: 'invoice-credited',
  document_number: 'INV-00001',
  credit_status: 'fully_credited',
  credited_minor: 24000,
  settlement: 'not_collectible',
  outstanding_minor: 0,
})

/** The credit note that did it. */
const creditNote = ledgerRow({
  id: 'credit-note',
  kind: 'credit_note',
  document_number: 'CRN-00001',
  credits_invoice_id: 'invoice-credited',
  credit_status: 'credit_note',
  settlement: 'not_applicable',
  settlement_basis: 'none',
  outstanding_minor: 0,
})

/** The replacement, on a booking that now carries more than one invoice. */
const replacement = ledgerRow({
  id: 'invoice-replacement',
  document_number: 'INV-00002',
  settlement_basis: 'allocations',
  allocated_minor: 10000,
  settled_minor: 10000,
  outstanding_minor: 14000,
  settlement: 'part_paid',
})

function renderTable(rows: readonly InvoiceLedgerEntry[], onDownload = vi.fn()) {
  render(
    <MemoryRouter>
      <InvoiceTable rows={rows} locale="en" timeZone="UTC" onDownload={onDownload} />
    </MemoryRouter>,
  )
  return onDownload
}

function rowFor(documentNumber: string): HTMLElement {
  const cell = screen.getByText(documentNumber).closest('tr')
  if (cell === null) throw new Error(`No row for ${documentNumber}`)
  return cell
}

/** Outstanding is the tenth column, after the document's amount and paid total. */
function outstandingCell(documentNumber: string): HTMLElement {
  const cells = within(rowFor(documentNumber)).getAllByRole('cell')
  const outstanding = cells[9]
  if (outstanding === undefined) {
    throw new Error(
      `Row for ${documentNumber} has ${cells.length} cells, so there is no ninth to read`,
    )
  }
  return outstanding
}

describe('a fully credited invoice', () => {
  it('is named as not collectible rather than as paid', () => {
    renderTable([fullyCredited])

    expect(within(rowFor('INV-00001')).getByText('Fully credited — not collectible')).toBeTruthy()
    expect(within(rowFor('INV-00001')).queryByText('Paid')).toBeNull()
  })

  it('keeps its own lifecycle and credit status apart', () => {
    renderTable([fullyCredited])
    const row = within(rowFor('INV-00001'))

    expect(row.getByText('Issued')).toBeTruthy()
    expect(row.getByText('Fully credited')).toBeTruthy()
  })

  it('contributes no figure to what is outstanding', () => {
    renderTable([fullyCredited])

    expect(outstandingCell('INV-00001').textContent).toBe('—')
  })

  it('stays accessible: the document is still downloadable', () => {
    renderTable([fullyCredited])

    expect(
      within(rowFor('INV-00001')).getByRole('button', { name: /Download INV-00001/ }),
    ).toBeTruthy()
  })
})

describe('a credit note', () => {
  it('is typed as a credit note and claims no settlement state', () => {
    renderTable([creditNote])
    const row = within(rowFor('CRN-00001'))

    // Once, in the Type column. The credit badge does not repeat it.
    expect(row.getAllByText('Credit note')).toHaveLength(1)
    expect(row.queryByText('Unpaid')).toBeNull()
    expect(row.queryByText('Paid')).toBeNull()
    expect(row.queryByText('Part paid')).toBeNull()
    expect(outstandingCell('CRN-00001').textContent).toBe('—')
  })
})

describe('an outstanding figure attributed from allocations', () => {
  it('says so beside the number', () => {
    renderTable([replacement])

    expect(outstandingCell('INV-00002').textContent).toContain(ALLOCATION_ATTRIBUTION_NOTE)
  })

  it('leaves the plainly attributable figure unqualified', () => {
    renderTable([ledgerRow()])

    expect(outstandingCell('INV-00001').textContent).not.toContain('allocations')
  })
})

describe('the table itself', () => {
  it('heads every column it shows', () => {
    renderTable([ledgerRow()])

    for (const heading of [
      'Document',
      'Type',
      'Customer',
      'Rental',
      'Issued',
      'Status',
      'Settlement',
      'Amount',
      'Paid',
      'Outstanding',
    ]) {
      expect(screen.getByRole('columnheader', { name: heading })).toBeTruthy()
    }
  })

  it('links a document to the booking it documents', () => {
    renderTable([ledgerRow()])

    expect(screen.getByRole('link', { name: 'RNT-0042' }).getAttribute('href')).toBe(
      '/rentals/rental-1',
    )
  })

  it('offers no PDF for a draft, which has no document to render yet', () => {
    renderTable([ledgerRow({ status: 'draft', document_number: null })])

    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull()
  })

  it('hands the row back when the PDF is asked for', async () => {
    const onDownload = renderTable([ledgerRow()])

    await userEvent.click(screen.getByRole('button', { name: /Download INV-00001/ }))

    expect(onDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'invoice-1' }))
  })

  it('shows placeholder rows while loading, and no document rows', () => {
    render(
      <MemoryRouter>
        <InvoiceTable rows={[]} locale="en" timeZone="UTC" isLoading onDownload={vi.fn()} />
      </MemoryRouter>,
    )

    expect(screen.queryByText('INV-00001')).toBeNull()
    // Six placeholders plus the header row.
    expect(screen.getAllByRole('row')).toHaveLength(7)
  })
})
