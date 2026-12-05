import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  AllocationLedgerEntry,
  OutstandingBalance,
  PaymentLedgerEntry,
} from '@/types/database'

import { PaymentsPage } from './PaymentsPage'

/**
 * The money screens, driven.
 *
 * WHY A PAGE TEST AND NOT ONLY DATABASE TESTS. WP5A taught this product the
 * difference the hard way: every figure in the pricing arithmetic was right,
 * every database test passed, and a booking still could not be confirmed,
 * because nothing exercised the payload the screen assembled. Allocation has
 * the same shape of risk — the database refuses an over-allocation, but a
 * screen that offers one and only learns it was wrong after the operator has
 * committed is still a broken screen.
 *
 * So these drive the real components and read what they send.
 */

const state = vi.hoisted(() => ({
  canCreate: true,
  canUpdate: true,
}))

const allocate = vi.hoisted(() => vi.fn().mockResolvedValue('allocation-1'))
const reverse = vi.hoisted(() => vi.fn().mockResolvedValue('allocation-2'))

const PAYMENT: PaymentLedgerEntry = {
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
  amount_minor: 30_000,
  currency: 'USD',
  paid_at: '2026-12-01T10:00:00Z',
  reference: 'TRF-88',
  notes: null,
  voided_at: null,
  void_reason: null,
  deposit_transfer_id: null,
  settles_line_item_id: null,
  allocated_minor: 0,
  unallocated_minor: 30_000,
  allocatable_minor: 30_000,
  is_allocatable: true,
  allocation_status: 'unallocated',
  recorded_by: null,
  created_at: '2026-12-01T10:00:00Z',
}

/** The customer owes less than they paid — the ceiling that matters. */
const OWING: OutstandingBalance = {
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
}

const ALLOCATIONS: AllocationLedgerEntry[] = [
  {
    id: 'alloc-1',
    organization_id: 'org-1',
    payment_id: 'pay-9',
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
  },
  {
    id: 'alloc-2',
    organization_id: 'org-1',
    payment_id: 'pay-9',
    invoice_id: 'inv-2',
    amount_minor: -5_000,
    currency: 'USD',
    reverses_allocation_id: 'alloc-3',
    reversal_reason: 'Applied to the wrong booking',
    is_reversal: true,
    reversed_by_allocation_id: null,
    reversed_at: null,
    is_effective: false,
    invoice_number: 'INV-0008',
    invoice_kind: 'invoice',
    invoice_status: 'issued',
    invoice_total_minor: 5_000,
    rental_id: 'rent-2',
    rental_reference: 'R-0002',
    rental_status: 'completed',
    customer_id: 'cust-1',
    customer_name: 'Noor Haddad',
    paid_at: '2026-12-01T10:00:00Z',
    method: 'bank_transfer',
    payment_reference: 'TRF-88',
    created_by: null,
    created_at: '2026-12-03T10:00:00Z',
  },
]

function page<T>(rows: T[]) {
  return {
    data: { rows, total: rows.length, page: 1, pageSize: 25, pageCount: 1 },
    isPending: false,
  }
}

vi.mock('@/features/payments/queries', () => ({
  usePaymentLedger: () => page([PAYMENT]),
  useAllocationLedger: () => page(ALLOCATIONS),
  useOutstandingBalances: () => page([OWING]),
  useAllocatableInvoices: () => ({ data: [OWING], isPending: false }),
  useAccountBalance: () => ({ data: [], isPending: false }),
  useAllocatePayment: () => ({ mutateAsync: allocate, isPending: false }),
  useReverseAllocation: () => ({ mutateAsync: reverse, isPending: false }),
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({
    id: 'org-1',
    name: 'QA Tenant A',
    time_zone: 'UTC',
    locale: 'en-US',
    default_currency: 'USD',
  }),
  usePermission: (permission: string) =>
    permission === 'payments.create' ? state.canCreate : state.canUpdate,
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useToast: () => ({ success: vi.fn(), error: vi.fn(), toast: vi.fn(), dismiss: vi.fn() }),
  }
})

function renderPage() {
  return render(
    <MemoryRouter>
      <PaymentsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.canCreate = true
  state.canUpdate = true
  allocate.mockClear()
  reverse.mockClear()
})

describe('the payments tab', () => {
  it('shows what is still to assign, and offers to assign it', () => {
    renderPage()

    expect(screen.getByText('$300.00')).toBeInTheDocument()
    expect(screen.getByText('To assign')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument()
  })

  it('offers nothing to a user who may not take payments', () => {
    state.canCreate = false
    renderPage()

    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument()
  })
})

describe('assigning a payment', () => {
  it('defaults to the lower of what is left and what the booking owes', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Assign' }))
    await user.selectOptions(screen.getByLabelText('Booking'), 'inv-1')

    // $300 is unassigned and the booking owes $180. Defaulting to the payment
    // would overpay the booking by $120.
    expect(screen.getByLabelText('Amount')).toHaveValue('180.00')
  })

  it('refuses an amount above what the booking owes, before it is submitted', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Assign' }))
    await user.selectOptions(screen.getByLabelText('Booking'), 'inv-1')

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '200')

    expect(screen.getByText(/only owes \$180\.00/i)).toBeInTheDocument()

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Assign' })).toBeDisabled()
    expect(allocate).not.toHaveBeenCalled()
  })

  it('sends the amount, the invoice and a fresh idempotency key', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Assign' }))
    await user.selectOptions(screen.getByLabelText('Booking'), 'inv-1')

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))

    expect(allocate).toHaveBeenCalledTimes(1)
    const sent = allocate.mock.calls[0]![0] as Record<string, unknown>
    expect(sent.paymentId).toBe('pay-1')
    expect(sent.invoiceId).toBe('inv-1')
    expect(sent.amountMinor).toBe(18_000)
    expect(typeof sent.idempotencyKey).toBe('string')
    expect(sent.idempotencyKey).not.toBe('')
  })
})

describe('the allocations tab', () => {
  it('shows a reversal as a reversal, and keeps the reason', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Allocations' }))

    expect(screen.getByText('Reversal')).toBeInTheDocument()
    expect(screen.getByText(/Applied to the wrong booking/)).toBeInTheDocument()
    // A reversal carries its sign, so the pair sums to nothing.
    expect(screen.getByText('-$50.00')).toBeInTheDocument()
  })

  it('offers to reverse only a decision that still stands', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Allocations' }))

    // One of the two rows stands; the other is itself a reversal.
    expect(screen.getAllByRole('button', { name: 'Reverse' })).toHaveLength(1)
  })

  it('will not reverse without a reason', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Allocations' }))
    await user.click(screen.getByRole('button', { name: 'Reverse' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Reverse' })).toBeDisabled()

    await user.type(within(dialog).getByLabelText('Why'), 'Wrong booking')
    expect(within(dialog).getByRole('button', { name: 'Reverse' })).toBeEnabled()
  })
})

describe('the outstanding tab', () => {
  it('keeps a finished hire that still owes money', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Outstanding' }))

    expect(screen.getByText('$180.00')).toBeInTheDocument()
    expect(screen.getByText('Hire finished')).toBeInTheDocument()
    expect(screen.getByText(/30 days outstanding/)).toBeInTheDocument()
  })
})
