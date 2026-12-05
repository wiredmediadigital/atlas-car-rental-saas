import { describe, expect, it } from 'vitest'

import type { InvoiceLedgerEntry } from '@/types/database'

import {
  ALLOCATION_ATTRIBUTION_NOTE,
  EMPTY_INVOICE_FILTERS,
  countActiveFilters,
  creditBadge,
  documentTypeLabel,
  invoiceFilterLabel,
  lifecycleBadge,
  presentOutstanding,
  searchClause,
  settlementBadge,
} from './ledger'

/**
 * The rules that decide what a financial document says about itself.
 *
 * These are here rather than only behind a rendered table because they are
 * the claims that matter: a fully credited invoice is not collectible, a
 * figure attributed from allocations is qualified, and two currencies are
 * never one. A component test proves the markup; these prove the arithmetic
 * of the sentence the markup carries.
 */

type OutstandingSource = Pick<
  InvoiceLedgerEntry,
  'kind' | 'status' | 'settlement' | 'settlement_basis' | 'outstanding_minor'
>

function document(over: Partial<OutstandingSource> = {}): OutstandingSource {
  return {
    kind: 'invoice',
    status: 'issued',
    settlement: 'unpaid',
    settlement_basis: 'rental_payments',
    outstanding_minor: 24000,
    ...over,
  }
}

describe('searching the document ledger', () => {
  it('searches the number, the customer and the booking reference together', () => {
    expect(searchClause('INV-00001')).toBe(
      'document_number.ilike.%INV-00001%,customer_name.ilike.%INV-00001%,rental_reference.ilike.%INV-00001%',
    )
  })

  it('strips the characters PostgREST would read as clause separators', () => {
    // A comma left in would split the `or=` value and produce a filter the
    // person never asked for.
    expect(searchClause('Smith, (Jane)')).toBe(
      'document_number.ilike.%Smith   Jane%,customer_name.ilike.%Smith   Jane%,rental_reference.ilike.%Smith   Jane%',
    )
  })

  it('asks for no filter at all when the box is empty', () => {
    expect(searchClause('')).toBeNull()
    expect(searchClause('   ')).toBeNull()
  })
})

describe('what each status is called', () => {
  it('names the three lifecycle states', () => {
    expect(lifecycleBadge('draft').label).toBe('Draft')
    expect(lifecycleBadge('issued').label).toBe('Issued')
    expect(lifecycleBadge('void').label).toBe('Voided')
  })

  it('says nothing about credit when nothing has been credited', () => {
    expect(creditBadge('none')).toBeNull()
    expect(creditBadge('partly_credited')?.label).toBe('Partly credited')
    expect(creditBadge('fully_credited')?.label).toBe('Fully credited')
    expect(creditBadge('credit_note')?.label).toBe('Credit note')
  })

  it('names a fully credited invoice as not collectible, not as paid', () => {
    expect(settlementBadge('not_collectible')?.label).toBe('Fully credited — not collectible')
    expect(settlementBadge('not_collectible')?.tone).not.toBe('positive')
  })

  it('claims no settlement state for a document that has none', () => {
    expect(settlementBadge('not_applicable')).toBeNull()
  })

  it('distinguishes an invoice from a credit note by name', () => {
    expect(documentTypeLabel('invoice')).toBe('Invoice')
    expect(documentTypeLabel('credit_note')).toBe('Credit note')
  })
})

describe('what a document still has outstanding', () => {
  it('reports the figure plainly when the booking has one invoice', () => {
    expect(presentOutstanding(document())).toEqual({ amountMinor: 24000, note: null })
  })

  it('qualifies a figure that was attributed from allocations', () => {
    expect(presentOutstanding(document({ settlement_basis: 'allocations' }))).toEqual({
      amountMinor: 24000,
      note: ALLOCATION_ATTRIBUTION_NOTE,
    })
  })

  it('states no figure for an invoice credited in full', () => {
    // Not zero. A zero in a money column reads as settled, which claims a
    // payment that never happened.
    const credited = presentOutstanding(
      document({ settlement: 'not_collectible', outstanding_minor: 0 }),
    )

    expect(credited.amountMinor).toBeNull()
    expect(credited.note).toBe('Credited in full')
  })

  it('states no figure for a credit note, a draft or a voided document', () => {
    const creditNote = document({
      kind: 'credit_note',
      settlement: 'not_applicable',
      settlement_basis: 'none',
      outstanding_minor: 0,
    })
    const draft = document({
      status: 'draft',
      settlement: 'not_applicable',
      settlement_basis: 'none',
      outstanding_minor: 0,
    })
    const voided = document({
      status: 'void',
      settlement: 'not_applicable',
      settlement_basis: 'none',
      outstanding_minor: 0,
    })

    expect(presentOutstanding(creditNote)).toEqual({ amountMinor: null, note: 'Credit note' })
    expect(presentOutstanding(draft)).toEqual({ amountMinor: null, note: 'Not yet issued' })
    expect(presentOutstanding(voided)).toEqual({ amountMinor: null, note: 'Voided' })
  })
})

describe('describing the current view for an export', () => {
  it('says everything when nothing is filtered', () => {
    expect(invoiceFilterLabel(EMPTY_INVOICE_FILTERS)).toBe('Invoices and credit notes')
  })

  it('carries each narrowing into the sentence', () => {
    const label = invoiceFilterLabel({
      ...EMPTY_INVOICE_FILTERS,
      status: 'issued',
      kind: 'invoice',
      settlement: 'unpaid',
      search: 'INV-00001',
      issuedFrom: '2026-11-01',
      issuedTo: '2026-11-30',
    })

    expect(label).toBe(
      'Issued invoices unpaid matching "INV-00001" issued from 2026-11-01 issued up to 2026-11-30',
    )
  })

  it('counts the filters that are narrowing, and not the search term', () => {
    expect(countActiveFilters(EMPTY_INVOICE_FILTERS)).toBe(0)
    expect(countActiveFilters({ ...EMPTY_INVOICE_FILTERS, search: 'anything' })).toBe(0)
    expect(
      countActiveFilters({
        ...EMPTY_INVOICE_FILTERS,
        kind: 'invoice',
        settlement: 'unpaid',
        issuedFrom: '2026-11-01',
      }),
    ).toBe(3)
  })
})
