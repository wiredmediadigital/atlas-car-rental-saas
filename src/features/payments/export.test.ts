import { describe, expect, it } from 'vitest'

import type {
  AllocationLedgerEntry,
  OutstandingBalance,
  PaymentLedgerEntry,
} from '@/types/database'

import {
  exportAllocationLedger,
  exportOutstandingBalances,
  exportPaymentLedger,
  NO_DUE_DATE,
} from './export'

/**
 * The accounting exports.
 *
 * A CSV is not just text; it is a program a spreadsheet will run, and it is
 * read by somebody who did not choose this software and has no way to check
 * the figures against the screen. Four things therefore have to hold, and
 * each has a test below:
 *
 *   * a cell that would execute as a formula is neutralised without losing a
 *     character of what it said;
 *   * money is a plain decimal with the currency in its own column, never
 *     through a locale formatter — `1.234,56` and `1,234.56` are the same
 *     amount and different files;
 *   * the available-to-assign column is the figure the screen shows, so
 *     adding the column cannot produce money the agency does not have;
 *   * a truncated file SAYS it is truncated. Somebody will add up the column.
 */

const CONTEXT = {
  agencyName: 'QA Tenant A',
  filterLabel: 'Payments still to assign',
  generatedAt: '2026-12-04T09:00:00Z',
}

function payment(overrides: Partial<PaymentLedgerEntry> = {}): PaymentLedgerEntry {
  return {
    id: 'pay-1',
    organization_id: 'org-1',
    customer_id: 'cust-1',
    customer_name: 'Noor Haddad',
    customer_type: 'individual',
    rental_id: null,
    rental_reference: null,
    rental_status: null,
    direction: 'inbound',
    purpose: 'rental_charge',
    method: 'bank_transfer',
    amount_minor: 123_456,
    currency: 'USD',
    paid_at: '2026-12-01T10:00:00Z',
    reference: 'TRF-88',
    notes: null,
    voided_at: null,
    void_reason: null,
    deposit_transfer_id: null,
    settles_line_item_id: null,
    allocated_minor: 0,
    unallocated_minor: 123_456,
    allocatable_minor: 123_456,
    is_allocatable: true,
    allocation_status: 'unallocated',
    recorded_by: null,
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

function allocation(overrides: Partial<AllocationLedgerEntry> = {}): AllocationLedgerEntry {
  return {
    id: 'alloc-1',
    organization_id: 'org-1',
    payment_id: 'pay-1',
    invoice_id: 'inv-1',
    amount_minor: 18_000,
    currency: 'USD',
    reverses_allocation_id: null,
    reversal_reason: null,
    is_reversal: false,
    reversed_by_allocation_id: null,
    reversed_at: null,
    is_effective: true,
    invoice_number: 'INV-0007',
    invoice_kind: 'invoice',
    invoice_status: 'issued',
    invoice_total_minor: 18_000,
    rental_id: 'rent-1',
    rental_reference: 'R-0001',
    rental_status: 'completed',
    customer_id: 'cust-1',
    customer_name: 'Noor Haddad',
    paid_at: '2026-12-01T10:00:00Z',
    method: 'bank_transfer',
    payment_reference: 'TRF-88',
    created_by: null,
    created_at: '2026-12-02T10:00:00Z',
    ...overrides,
  }
}

function balance(overrides: Partial<OutstandingBalance> = {}): OutstandingBalance {
  return {
    rental_id: 'rent-1',
    organization_id: 'org-1',
    reference: 'R-0001',
    status: 'completed',
    currency: 'USD',
    total_minor: 18_000,
    amount_paid_minor: 0,
    balance_due_minor: 18_000,
    payment_status: 'unpaid',
    starts_at: '2026-11-01T09:00:00Z',
    ends_at: '2026-11-04T09:00:00Z',
    returned_at: '2026-11-04T10:00:00Z',
    is_finished: true,
    is_overdue: false,
    days_outstanding: 30,
    customer_id: 'cust-1',
    customer_name: 'Noor Haddad',
    customer_type: 'individual',
    customer_email: 'noor@example.test',
    customer_phone: null,
    invoice_id: 'inv-1',
    invoice_number: 'INV-0007',
    invoice_status: 'issued',
    invoice_issued_at: '2026-11-04T12:00:00Z',
    vehicle_id: 'veh-1',
    vehicle_plate: 'DEMO-009',
    ...overrides,
  }
}

describe('the payments export', () => {
  it('writes money as a plain decimal with the currency beside it', () => {
    const file = exportPaymentLedger(CONTEXT, [payment()])

    expect(file.contents).toContain('1234.56')
    expect(file.contents).toContain('USD')
    // Never a thousands separator or a currency symbol: both are locale
    // decisions, and this file is read by a machine in another country.
    expect(file.contents).not.toContain('$1,234.56')
  })

  it('neutralises a cell a spreadsheet would execute, without losing what it said', () => {
    const file = exportPaymentLedger(CONTEXT, [
      payment({ customer_name: '=HYPERLINK("http://evil.test","Click")' }),
    ])

    expect(file.contents).toContain("'=HYPERLINK")
    expect(file.contents).toContain('evil.test')
  })

  it('names what each row is, and whether cash moved at all', () => {
    const file = exportPaymentLedger(CONTEXT, [
      payment({ deposit_transfer_id: 'transfer-1', direction: 'outbound', rental_id: 'rent-1' }),
    ])
    const row = file.contents.split('\n').find((line) => line.includes('TRF-88'))

    expect(row).toContain('Deposit applied')
    expect(row).toContain('Internal')
  })

  it('exports what may be assigned, not what was merely never allocated', () => {
    // MP-024: the receipt was never allocated, but the balance behind it is
    // already claimed by an earlier one. A file carrying $1,234.56 here would
    // offer money twice to anybody adding the column.
    const file = exportPaymentLedger(CONTEXT, [
      payment({ allocatable_minor: 0, allocation_status: 'counted_elsewhere' }),
    ])
    const row = file.contents.split('\n').find((line) => line.includes('TRF-88'))

    expect(row).toContain('Counted on another receipt')
    expect(row).toContain('0.00')
    expect(file.contents).toContain('Available to assign')
  })

  it('carries its provenance, so a figure cannot be misremembered later', () => {
    const file = exportPaymentLedger(CONTEXT, [payment()])

    expect(file.contents).toContain('QA Tenant A')
    expect(file.contents).toContain('Payments')
    expect(file.contents).toContain('Payments still to assign')
    expect(file.contents).toContain('2026-12-04T09:00:00Z')
    expect(file.filename).toBe('payments-2026-12-04.csv')
  })

  it('says so when it stops short, rather than handing over a short file quietly', () => {
    const file = exportPaymentLedger({ ...CONTEXT, truncated: true }, [payment()])

    expect(file.contents).toContain('row limit')
  })
})

describe('the allocations export', () => {
  it('keeps the audit trail: the reversal, its sign and its reason', () => {
    const file = exportAllocationLedger(CONTEXT, [
      allocation({
        amount_minor: -5_000,
        is_reversal: true,
        is_effective: false,
        reversal_reason: 'Applied to the wrong booking',
      }),
    ])

    expect(file.contents).toContain('-50.00')
    expect(file.contents).toContain('Reversal')
    expect(file.contents).toContain('Applied to the wrong booking')
  })

  it('separates a decision that stands from one that was reversed', () => {
    const standing = exportAllocationLedger(CONTEXT, [allocation()])
    const reversed = exportAllocationLedger(CONTEXT, [
      allocation({ is_effective: false, reversed_at: '2026-12-03T10:00:00Z' }),
    ])

    expect(standing.contents).toContain('Stands')
    expect(reversed.contents).toContain('Reversed')
  })
})

describe('the outstanding balances export', () => {
  it('carries the contact details collection actually needs', () => {
    const file = exportOutstandingBalances(CONTEXT, [balance()])

    expect(file.contents).toContain('R-0001')
    expect(file.contents).toContain('noor@example.test')
    expect(file.contents).toContain('INV-0007')
    expect(file.contents).toContain('180.00')
    expect(file.contents).toContain('30')
  })

  it('says a booking was never invoiced rather than leaving the cell blank', () => {
    const file = exportOutstandingBalances(CONTEXT, [
      balance({ invoice_id: null, invoice_number: null, invoice_issued_at: null }),
    ])

    expect(file.contents).toContain('Not invoiced')
  })

  it('refuses to invent a due date', () => {
    const file = exportOutstandingBalances(CONTEXT, [balance()])
    const lines = file.contents.trim().split('\n')
    const headers = lines[lines.length - 2]!.split(',')
    const row = lines[lines.length - 1]!.split(',')

    // The hire ended on the 4th of November; that is not a date anybody agreed
    // to pay by, and deriving one would be a fiction the agency then chases
    // people over.
    expect(row[headers.indexOf('Due date')]).toBe(NO_DUE_DATE)
  })

  it('includes a finished hire, which is the one most likely to go uncollected', () => {
    const file = exportOutstandingBalances(CONTEXT, [
      balance({ status: 'completed', is_finished: true }),
    ])

    expect(file.contents).toContain('completed')
  })
})
