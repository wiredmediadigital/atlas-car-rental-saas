import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type {
  AllocationLedgerEntry,
  OutstandingBalance,
  PaymentLedgerEntry,
} from '@/types/database'

import { AllocationLedgerCardList } from './AllocationLedgerCardList'
import { OutstandingCardList } from './OutstandingCardList'
import { PaymentLedgerCardList } from './PaymentLedgerCardList'

/**
 * The compact layouts, which are a different shape and the same rules.
 *
 * A narrow screen is where a product quietly loses its guarantees: the
 * columns go, and with them the reason a control was gated. These pin the
 * two that matter — the available figure is still `allocatable_minor`, and
 * the reversal reason is still on the card — so the phone layout cannot drift
 * away from the table it stands in for.
 */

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

const ALLOCATION: AllocationLedgerEntry = {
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
}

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

function renderIn(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe('the compact payment list', () => {
  it('offers what may be assigned, not what was merely never allocated', () => {
    renderIn(
      <PaymentLedgerCardList
        payments={[{ ...PAYMENT, allocatable_minor: 12_000, allocation_status: 'part_allocated' }]}
        locale="en-US"
        timeZone="UTC"
        canAllocate
        onAllocate={vi.fn()}
      />,
    )

    expect(screen.getByText('$120.00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument()
  })

  it('withholds the assign control on a balance an earlier receipt claims', () => {
    renderIn(
      <PaymentLedgerCardList
        payments={[
          {
            ...PAYMENT,
            allocatable_minor: 0,
            is_allocatable: false,
            allocation_status: 'counted_elsewhere',
          },
        ]}
        locale="en-US"
        timeZone="UTC"
        canAllocate
        onAllocate={vi.fn()}
      />,
    )

    expect(screen.getByText('Counted on another receipt')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument()
  })

  it('marks an internal movement so it is not read as a receipt', () => {
    renderIn(
      <PaymentLedgerCardList
        payments={[{ ...PAYMENT, direction: 'outbound', deposit_transfer_id: 'transfer-1' }]}
        locale="en-US"
        timeZone="UTC"
        canAllocate={false}
        onAllocate={vi.fn()}
      />,
    )

    expect(screen.getByText(/Deposit applied/)).toBeInTheDocument()
    expect(screen.getByText('Internal')).toBeInTheDocument()
  })
})

describe('the compact allocation list', () => {
  it('keeps the reversal reason on the card', () => {
    renderIn(
      <AllocationLedgerCardList
        allocations={[
          {
            ...ALLOCATION,
            amount_minor: -5_000,
            is_reversal: true,
            is_effective: false,
            reversal_reason: 'Applied to the wrong booking',
          },
        ]}
        locale="en-US"
        timeZone="UTC"
        canReverse
        onReverse={vi.fn()}
      />,
    )

    expect(screen.getByText('Applied to the wrong booking')).toBeInTheDocument()
    expect(screen.getByText('Reversal')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reverse' })).not.toBeInTheDocument()
  })

  it('offers to reverse a decision that still stands', () => {
    renderIn(
      <AllocationLedgerCardList
        allocations={[ALLOCATION]}
        locale="en-US"
        timeZone="UTC"
        canReverse
        onReverse={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Reverse' })).toBeInTheDocument()
  })
})

describe('the compact outstanding list', () => {
  it('says how long the balance has stood', () => {
    renderIn(<OutstandingCardList balances={[OWING]} locale="en-US" />)

    expect(screen.getByText(/30 days outstanding/)).toBeInTheDocument()
  })

  it('says a booking was never invoiced', () => {
    renderIn(
      <OutstandingCardList
        balances={[{ ...OWING, invoice_id: null, invoice_number: null }]}
        locale="en-US"
      />,
    )

    expect(screen.getByText('Not invoiced')).toBeInTheDocument()
  })
})
