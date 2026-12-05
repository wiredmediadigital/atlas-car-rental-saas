import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  AllocationLedgerEntry,
  MoneySummaryRow,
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
 *
 * WHY THE COMPACT LISTS ARE MOCKED AWAY. Each tab renders a table and a card
 * list, and the breakpoint that hides one of them is CSS a test environment
 * does not apply. Both would mount, every figure would appear twice, and the
 * assertions would become about which copy a query found rather than about
 * the screen. The compact lists have their own tests.
 *
 * WHY MOST TESTS RENDER NO SUMMARY CARDS. The cards carry the same amounts as
 * the tables, which is the point of them; leaving them out of the table tests
 * keeps each assertion about one place the figure appears.
 */

const state = vi.hoisted(() => ({
  canCreate: true,
  canUpdate: true,
  isPending: false,
  isError: false,
  summary: [] as MoneySummaryRow[],
  payments: [] as PaymentLedgerEntry[],
  outstanding: [] as OutstandingBalance[],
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

const SUMMARY_USD: MoneySummaryRow = {
  currency: 'USD',
  assignable_minor: 30_000,
  assignable_payments: 1,
  assignable_customers: 1,
  outstanding_minor: 18_000,
  outstanding_rentals: 1,
  allocated_minor: 18_000,
  allocation_count: 1,
}

const SUMMARY_EUR: MoneySummaryRow = {
  currency: 'EUR',
  assignable_minor: 10_000,
  assignable_payments: 2,
  assignable_customers: 2,
  outstanding_minor: 4_000,
  outstanding_rentals: 3,
  allocated_minor: 2_500,
  allocation_count: 4,
}

function query<T>(rows: T[]) {
  return {
    data: state.isPending
      ? undefined
      : { rows, total: rows.length, page: 1, pageSize: 25, pageCount: 1 },
    isPending: state.isPending,
    isError: state.isError,
    error: state.isError ? new Error('The connection was lost.') : null,
    refetch: vi.fn(),
  }
}

vi.mock('@/features/payments/queries', () => ({
  usePaymentLedger: () => query(state.payments),
  useAllocationLedger: () => query(ALLOCATIONS),
  useOutstandingBalances: () => query(state.outstanding),
  useMoneySummary: () => ({
    data: state.isPending ? undefined : state.summary,
    isPending: state.isPending,
    isError: state.isError,
    error: state.isError ? new Error('The connection was lost.') : null,
    refetch: vi.fn(),
  }),
  useAllocatableInvoices: () => ({ data: [OWING], isPending: false }),
  useAccountBalance: () => ({ data: [], isPending: false }),
  useAllocatePayment: () => ({ mutateAsync: allocate, isPending: false }),
  useReverseAllocation: () => ({ mutateAsync: reverse, isPending: false }),
}))

vi.mock('@/features/payments/components/PaymentLedgerCardList', () => ({
  PaymentLedgerCardList: () => null,
}))
vi.mock('@/features/payments/components/AllocationLedgerCardList', () => ({
  AllocationLedgerCardList: () => null,
}))
vi.mock('@/features/payments/components/OutstandingCardList', () => ({
  OutstandingCardList: () => null,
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

const toastApi = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  toast: vi.fn(),
  dismiss: vi.fn(),
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => toastApi }
})

vi.mock('@/components/ui/toast/toast-context', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => toastApi }
})

function renderPage() {
  return render(
    <MemoryRouter>
      <PaymentsPage />
    </MemoryRouter>,
  )
}

async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('tab', { name }))
}

beforeEach(() => {
  state.canCreate = true
  state.canUpdate = true
  state.isPending = false
  state.isError = false
  state.summary = []
  state.payments = [PAYMENT]
  state.outstanding = [OWING]
  allocate.mockClear()
  reverse.mockClear()
})

describe('the summary cards', () => {
  it('states the agency total for each currency and never adds them together', () => {
    state.summary = [SUMMARY_USD, SUMMARY_EUR]
    renderPage()

    expect(screen.getByText('Across the agency · USD')).toBeInTheDocument()
    expect(screen.getByText('Across the agency · EUR')).toBeInTheDocument()
    expect(screen.getByText('€100.00')).toBeInTheDocument()

    // $400.00 — the two assignable totals added — is the figure that must
    // never appear. The product holds no exchange rate, so there is no such
    // amount of money.
    expect(screen.queryByText('$400.00')).not.toBeInTheDocument()
  })

  it('counts the payments and customers behind the money available to assign', () => {
    state.summary = [SUMMARY_USD]
    renderPage()

    expect(screen.getByText('1 payment · 1 customer')).toBeInTheDocument()
  })

  it('opens the outstanding list from the outstanding card', async () => {
    const user = userEvent.setup()
    state.summary = [SUMMARY_USD]
    renderPage()

    await user.click(screen.getByRole('button', { name: /bookings that still owe/ }))

    expect(screen.getByRole('tab', { name: 'Outstanding' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByLabelText('Which bookings')).toBeInTheDocument()
  })

  it('opens the allocations list filtered to what still stands', async () => {
    const user = userEvent.setup()
    state.summary = [SUMMARY_USD]
    renderPage()

    await user.click(screen.getByRole('button', { name: /allocations that still stand/ }))

    expect(screen.getByRole('tab', { name: 'Allocations' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByLabelText('What to show')).toHaveValue('standing')
  })

  it('shows nothing rather than a row of confident zeroes when there is no money yet', () => {
    state.summary = []
    renderPage()

    expect(screen.queryByText(/Across the agency/)).not.toBeInTheDocument()
  })

  it('says so, with a way back, when the agency totals could not be read', () => {
    state.isError = true
    renderPage()

    expect(screen.getByText('The agency totals could not be loaded')).toBeInTheDocument()
  })
})

describe('the payments tab', () => {
  it('shows what is still to assign, and offers to assign it', () => {
    renderPage()

    expect(screen.getByRole('columnheader', { name: 'Available to assign' })).toBeInTheDocument()
    expect(screen.getByText('To assign')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument()
  })

  it('names what each row is, and whether cash moved at all', () => {
    state.payments = [
      { ...PAYMENT, rental_id: 'rent-1', rental_reference: 'R-0001', direction: 'outbound' },
    ]
    renderPage()

    expect(screen.getByText('Refund')).toBeInTheDocument()
    expect(screen.getByText('Cash movement')).toBeInTheDocument()
  })

  it('marks a deposit being applied as an internal movement, not a receipt', () => {
    state.payments = [
      {
        ...PAYMENT,
        rental_id: 'rent-1',
        rental_reference: 'R-0001',
        direction: 'outbound',
        deposit_transfer_id: 'transfer-1',
      },
    ]
    renderPage()

    expect(screen.getByText('Deposit applied')).toBeInTheDocument()
    expect(screen.getByText('Internal movement')).toBeInTheDocument()
  })

  it('reads the available column off allocatable_minor, not unallocated_minor', () => {
    // MP-024: the receipt was never allocated, so `unallocated_minor` is the
    // whole $300. Only $120 of the balance behind it is unclaimed, and that
    // is the figure the operator may act on.
    state.payments = [
      { ...PAYMENT, allocatable_minor: 12_000, allocation_status: 'part_allocated' },
    ]
    renderPage()

    expect(screen.getByText('$120.00')).toBeInTheDocument()
    expect(screen.getAllByText('$300.00')).toHaveLength(1)
  })

  it('offers no assign button on a balance an earlier receipt already claims', () => {
    state.payments = [
      {
        ...PAYMENT,
        allocatable_minor: 0,
        is_allocatable: false,
        allocation_status: 'counted_elsewhere',
      },
    ]
    renderPage()

    expect(screen.getByText('Counted on another receipt')).toBeInTheDocument()
    expect(screen.getByText('this balance is offered on an earlier receipt')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument()
  })

  it('never offers to void a payment from this screen', () => {
    renderPage()

    // MP-025: voiding one leg of an allocation bypassed controlled reversal.
    // The only void control in the product is on a booking's own payments,
    // where the database now guards it.
    expect(screen.queryByRole('button', { name: /void/i })).not.toBeInTheDocument()
  })

  it('offers nothing to a user who may not take payments', () => {
    state.canCreate = false
    renderPage()

    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument()
  })

  it('says so, with a way back, when the ledger could not be read', () => {
    state.isError = true
    renderPage()

    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0)
  })

  it('shows the table under a skeleton rather than an empty state while loading', () => {
    state.isPending = true
    renderPage()

    expect(screen.queryByText('No payments yet')).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Available to assign' })).toBeInTheDocument()
  })

  it('says so when nothing matches', () => {
    state.payments = []
    renderPage()

    expect(screen.getByText('No payments match these filters')).toBeInTheDocument()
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
  it('shows a reversal as a reversal, and keeps the reason in its own column', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Allocations')

    expect(screen.getByRole('columnheader', { name: 'Reversal reason' })).toBeInTheDocument()
    expect(screen.getByText('Reversal')).toBeInTheDocument()
    expect(screen.getByText('Applied to the wrong booking')).toBeInTheDocument()
    // A reversal carries its sign, so the pair sums to nothing.
    expect(screen.getByText('-$50.00')).toBeInTheDocument()
  })

  it('offers to reverse only a decision that still stands', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Allocations')

    // One of the two rows stands; the other is itself a reversal.
    expect(screen.getAllByRole('button', { name: 'Reverse' })).toHaveLength(1)
  })

  it('will not reverse without a reason', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Allocations')
    await user.click(screen.getByRole('button', { name: 'Reverse' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Reverse' })).toBeDisabled()

    await user.type(within(dialog).getByLabelText('Why'), 'Wrong booking')
    expect(within(dialog).getByRole('button', { name: 'Reverse' })).toBeEnabled()
  })

  it('says so, with a way back, when the history could not be read', async () => {
    const user = userEvent.setup()
    state.isError = true
    renderPage()
    await openTab(user, 'Allocations')

    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0)
  })

  it('shows the table under a skeleton rather than an empty state while loading', async () => {
    const user = userEvent.setup()
    state.isPending = true
    renderPage()
    await openTab(user, 'Allocations')

    expect(screen.queryByText('Nothing has been assigned')).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Reversal reason' })).toBeInTheDocument()
  })
})

describe('the outstanding tab', () => {
  it('keeps a finished hire that still owes money', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getByText('$180.00')).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
  })

  it('shows how long the balance has stood, and no due date it could not know', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getByText('30 days')).toBeInTheDocument()
    // `outstanding_balances` carries no agreed payment date, and the end of
    // the hire is not one. The column says so rather than deriving a date an
    // agency would then chase somebody over.
    expect(screen.getByRole('columnheader', { name: 'Due date' })).toBeInTheDocument()
    expect(screen.getByText('Not recorded')).toBeInTheDocument()
  })

  it('separates the page subtotal from the agency total', async () => {
    const user = userEvent.setup()
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getByText(/owing on this page/)).toBeInTheDocument()
    expect(screen.getByText(/the whole agency/)).toBeInTheDocument()
  })

  it('says a booking was never invoiced rather than leaving the cell blank', async () => {
    const user = userEvent.setup()
    state.outstanding = [
      { ...OWING, invoice_id: null, invoice_number: null, invoice_issued_at: null },
    ]
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getByText('Not invoiced')).toBeInTheDocument()
  })

  it('says so, with a way back, when the list could not be read', async () => {
    const user = userEvent.setup()
    state.isError = true
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0)
  })

  it('says so when nothing is owing', async () => {
    const user = userEvent.setup()
    state.outstanding = []
    renderPage()
    await openTab(user, 'Outstanding')

    expect(screen.getByText('Nothing is owing')).toBeInTheDocument()
  })
})
