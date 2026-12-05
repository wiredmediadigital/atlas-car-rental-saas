import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { OutstandingBalance, PaymentLedgerEntry } from '@/types/database'

import { exportOutstandingBalances, exportPaymentLedger, EXPORT_ROW_LIMIT } from './export'

/**
 * The accounting exports.
 *
 * A CSV is not just text; it is a program a spreadsheet will run, and it is
 * read by somebody who did not choose this software and has no way to check
 * the figures against the screen. Three things therefore have to hold, and
 * each has a test below:
 *
 *   * a cell that would execute as a formula is neutralised without losing a
 *     character of what it said;
 *   * money is a plain decimal with the currency in its own column, never
 *     through a locale formatter — `1.234,56` and `1,234.56` are the same
 *     amount and different files;
 *   * a truncated file SAYS it is truncated. Somebody will add up the column.
 */

const fetchPaymentLedger = vi.hoisted(() => vi.fn())
const fetchOutstandingBalances = vi.hoisted(() => vi.fn())

vi.mock('./api', () => ({
  fetchPaymentLedger,
  fetchAllocationLedger: vi.fn(),
  fetchOutstandingBalances,
}))

const CONTEXT = { agencyName: 'QA Tenant A', generatedAt: '2026-12-04T09:00:00Z' }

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

/** One page of results, as the api returns them. */
function onePage<T>(rows: T[], total = rows.length) {
  return { rows, total, page: 1, pageSize: 100, pageCount: 1 }
}

beforeEach(() => {
  fetchPaymentLedger.mockReset()
  fetchOutstandingBalances.mockReset()
})

describe('the payments export', () => {
  it('writes money as a plain decimal with the currency beside it', async () => {
    fetchPaymentLedger.mockResolvedValue(onePage([payment()]))

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)

    expect(result.csv).toContain('1234.56')
    expect(result.csv).toContain('USD')
    // Never a thousands separator or a currency symbol: both are locale
    // decisions, and this file is read by a machine in another country.
    expect(result.csv).not.toContain('$1,234.56')
    expect(result.rowCount).toBe(1)
  })

  it('neutralises a cell a spreadsheet would execute, without losing what it said', async () => {
    fetchPaymentLedger.mockResolvedValue(
      onePage([payment({ customer_name: '=HYPERLINK("http://evil.test","Click")' })]),
    )

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)

    expect(result.csv).toContain("'=HYPERLINK")
    expect(result.csv).toContain('evil.test')
  })

  it('marks an internal deposit transfer, which is neither received nor refunded', async () => {
    fetchPaymentLedger.mockResolvedValue(onePage([payment({ deposit_transfer_id: 'transfer-1' })]))

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)
    const row = result.csv.split('\n').find((line) => line.includes('TRF-88'))

    expect(row).toContain('Yes')
  })

  it('carries its provenance, so a figure cannot be misremembered later', async () => {
    fetchPaymentLedger.mockResolvedValue(onePage([payment()]))

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)

    expect(result.csv).toContain('QA Tenant A')
    expect(result.csv).toContain('Payments')
    expect(result.csv).toContain('2026-12-04T09:00:00Z')
    expect(result.csv).toContain('Rows in this file: 1')
  })

  it('pages through the whole result, not only what is on screen', async () => {
    const full = Array.from({ length: 100 }, (_, index) => payment({ id: `pay-${index}` }))
    fetchPaymentLedger
      .mockResolvedValueOnce({ rows: full, total: 150, page: 1, pageSize: 100, pageCount: 2 })
      .mockResolvedValueOnce({
        rows: full.slice(0, 50),
        total: 150,
        page: 2,
        pageSize: 100,
        pageCount: 2,
      })

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)

    expect(fetchPaymentLedger).toHaveBeenCalledTimes(2)
    expect(result.rowCount).toBe(150)
    expect(result.truncated).toBe(false)
  })

  it('says so when it stops short, rather than handing over a short file quietly', async () => {
    const full = Array.from({ length: 100 }, (_, index) => payment({ id: `pay-${index}` }))
    fetchPaymentLedger.mockResolvedValue({
      rows: full,
      total: EXPORT_ROW_LIMIT + 1,
      page: 1,
      pageSize: 100,
      pageCount: 60,
    })

    const result = await exportPaymentLedger({ organizationId: 'org-1' }, CONTEXT)

    expect(result.truncated).toBe(true)
    expect(result.rowCount).toBe(EXPORT_ROW_LIMIT)
    expect(result.csv).toContain('TRUNCATED')
  })
})

describe('the outstanding balances export', () => {
  it('carries the contact details collection actually needs', async () => {
    fetchOutstandingBalances.mockResolvedValue(onePage([balance()]))

    const result = await exportOutstandingBalances({ organizationId: 'org-1' }, CONTEXT)

    expect(result.csv).toContain('R-0001')
    expect(result.csv).toContain('noor@example.test')
    expect(result.csv).toContain('INV-0007')
    expect(result.csv).toContain('180.00')
    expect(result.csv).toContain('30')
  })

  it('includes a finished hire, which is the one most likely to go uncollected', async () => {
    fetchOutstandingBalances.mockResolvedValue(
      onePage([balance({ status: 'completed', is_finished: true })]),
    )

    const result = await exportOutstandingBalances(
      { organizationId: 'org-1', scope: 'finished' },
      CONTEXT,
    )

    expect(result.csv).toContain('completed')
    expect(result.rowCount).toBe(1)
  })
})
