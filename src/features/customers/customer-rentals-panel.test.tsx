import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CustomerRentalsPanel } from './components/CustomerRentalsPanel'

const useCustomerRentals = vi.hoisted(() => vi.fn())
vi.mock('./queries', () => ({ useCustomerRentals }))

const compliance = { timeZone: 'Europe/Dublin', dueSoonDays: 30 } as never

const rental = (over: Record<string, unknown> = {}) => ({
  id: 'r-1',
  reference: 'RNT-2026-00001',
  status: 'completed',
  payment_status: 'paid',
  starts_at: '2026-02-01T10:00:00Z',
  ends_at: '2026-02-05T10:00:00Z',
  vehicle_make: 'Toyota',
  vehicle_model: 'Camry',
  currency: 'EUR',
  total_minor: 50_000,
  adjusted_obligation_minor: 50_000,
  balance_due_minor: 0,
  ...over,
})

function renderPanel(rentals: unknown[]) {
  useCustomerRentals.mockReturnValue({ data: rentals, isPending: false })
  render(
    <MemoryRouter>
      <CustomerRentalsPanel customerId="cus-1" compliance={compliance} locale="en-IE" />
    </MemoryRouter>,
  )
}

beforeEach(() => vi.clearAllMocks())

/*
 * RD-1, section 5.4: "Draft quotations must not be represented as confirmed
 * customer obligations." Every row used to be labelled "Current obligation",
 * a draft included, which states something about a customer that is not true.
 */
describe('a draft is a quotation, not an obligation', () => {
  it('calls a draft quoted', () => {
    renderPanel([rental({ status: 'draft', payment_status: 'unpaid' })])

    expect(screen.getByText(/quoted/i)).toBeInTheDocument()
    expect(screen.queryByText(/current obligation/i)).not.toBeInTheDocument()
  })

  it('calls a confirmed reservation an obligation', () => {
    renderPanel([rental({ status: 'reserved', payment_status: 'unpaid' })])

    expect(screen.getByText(/current obligation/i)).toBeInTheDocument()
    expect(screen.queryByText(/quoted/i)).not.toBeInTheDocument()
  })

  it('states no outstanding amount against a draft', () => {
    // Nobody owes anything on a quotation they have not agreed to.
    renderPanel([rental({ status: 'draft', balance_due_minor: 50_000 })])

    expect(screen.queryByText(/outstanding/i)).not.toBeInTheDocument()
  })

  it('states the outstanding amount on a confirmed contract that owes money', () => {
    renderPanel([rental({ status: 'active', balance_due_minor: 12_500 })])

    expect(screen.getByText(/outstanding/i)).toBeInTheDocument()
    expect(screen.getByText(/€125\.00/)).toBeInTheDocument()
  })

  it('states no outstanding line when nothing is owed', () => {
    renderPanel([rental({ status: 'completed', balance_due_minor: 0 })])

    expect(screen.queryByText(/outstanding/i)).not.toBeInTheDocument()
  })
})

describe('the lifecycle status and the payment status are different questions', () => {
  it('shows both on a confirmed contract', () => {
    renderPanel([rental({ status: 'active', payment_status: 'partially_paid' })])

    // "Where is the car" and "has it been paid for" are not one fact.
    // The lifecycle label for `active` is "Out".
    expect(screen.getByText(/^out$/i)).toBeInTheDocument()
    expect(screen.getByText(/part/i)).toBeInTheDocument()
  })

  it('shows no payment status on a draft', () => {
    renderPanel([rental({ status: 'draft', payment_status: 'unpaid' })])

    expect(screen.getByText(/draft/i)).toBeInTheDocument()
    expect(screen.queryByText(/unpaid/i)).not.toBeInTheDocument()
  })

  it('keeps every lifecycle state visible rather than filtering any out', () => {
    renderPanel([
      rental({ id: 'a', reference: 'RNT-A', status: 'draft' }),
      rental({ id: 'b', reference: 'RNT-B', status: 'reserved' }),
      rental({ id: 'c', reference: 'RNT-C', status: 'active' }),
      rental({ id: 'd', reference: 'RNT-D', status: 'completed' }),
      rental({ id: 'e', reference: 'RNT-E', status: 'cancelled' }),
    ])

    for (const reference of ['RNT-A', 'RNT-B', 'RNT-C', 'RNT-D', 'RNT-E']) {
      expect(screen.getByRole('link', { name: reference })).toBeInTheDocument()
    }
  })
})
