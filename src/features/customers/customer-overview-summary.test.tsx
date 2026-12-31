import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CustomerOverviewSummary } from './components/CustomerOverviewSummary'

const useCustomerFinancialSummary = vi.hoisted(() => vi.fn())
const useCustomerAccountBalance = vi.hoisted(() => vi.fn())
const useCustomerRentals = vi.hoisted(() => vi.fn())

vi.mock('./queries', () => ({
  useCustomerFinancialSummary,
  useCustomerAccountBalance,
  useCustomerRentals,
}))

const compliance = { timeZone: 'Europe/Dublin', dueSoonDays: 30 } as never

const rental = (over: Record<string, unknown> = {}) => ({
  id: 'r-1',
  reference: 'RNT-2026-00001',
  status: 'completed',
  starts_at: '2026-02-01T10:00:00Z',
  ends_at: '2026-02-05T10:00:00Z',
  vehicle_make: 'Toyota',
  vehicle_model: 'Camry',
  ...over,
})

function renderSummary({
  finance = [] as unknown[],
  balances = [] as unknown[],
  rentals = [] as unknown[],
  isPending = false,
} = {}) {
  useCustomerFinancialSummary.mockReturnValue({ data: finance, isPending })
  useCustomerAccountBalance.mockReturnValue({ data: balances, isPending: false })
  useCustomerRentals.mockReturnValue({ data: rentals, isPending })

  render(
    <MemoryRouter>
      <CustomerOverviewSummary customerId="cus-1" compliance={compliance} locale="en-IE" />
    </MemoryRouter>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('what the overview says about rental activity', () => {
  it('leads with the live hire when there is one', () => {
    renderSummary({
      rentals: [
        rental({ id: 'r-live', reference: 'RNT-LIVE', status: 'active' }),
        rental({ id: 'r-old', reference: 'RNT-OLD' }),
      ],
    })

    expect(screen.getByText(/on hire/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'RNT-LIVE' })).toBeInTheDocument()
  })

  it('offers the next confirmed reservation when nothing is out', () => {
    renderSummary({
      rentals: [
        rental({
          id: 'r-late',
          reference: 'RNT-LATE',
          status: 'reserved',
          starts_at: '2026-09-01T10:00:00Z',
        }),
        rental({
          id: 'r-soon',
          reference: 'RNT-SOON',
          status: 'reserved',
          starts_at: '2026-04-01T10:00:00Z',
        }),
      ],
    })

    // The soonest, not merely the first in the list.
    expect(screen.getByRole('link', { name: 'RNT-SOON' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-LATE' })).not.toBeInTheDocument()
  })

  it('says plainly when there is neither', () => {
    renderSummary({ rentals: [rental()] })

    expect(screen.getByText(/no current hire and no confirmed reservation/i)).toBeInTheDocument()
  })

  /*
   * Section 5.4. A draft quotation is not a confirmed customer obligation,
   * and it is not an appointment either.
   */
  it('never presents a draft as the next reservation', () => {
    renderSummary({
      rentals: [rental({ id: 'r-draft', reference: 'RNT-DRAFT', status: 'draft' })],
    })

    expect(screen.getByText(/no current hire and no confirmed reservation/i)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-DRAFT' })).not.toBeInTheDocument()
  })

  it('counts drafts separately and says they are not contracts', () => {
    renderSummary({
      rentals: [
        rental(),
        rental({ id: 'd1', status: 'draft' }),
        rental({ id: 'd2', status: 'draft' }),
      ],
    })

    expect(screen.getByText(/1 contract in total/i)).toBeInTheDocument()
    expect(screen.getByText(/2 draft quotations/i)).toBeInTheDocument()
    expect(screen.getByText(/not counted as contracts/i)).toBeInTheDocument()
  })
})

describe('what the overview says about money', () => {
  const euro = {
    currency: 'EUR',
    rental_count: 3,
    charged_minor: 100_000,
    paid_minor: 60_000,
    outstanding_minor: 40_000,
    deposits_held_minor: 25_000,
    cancelled_count: 0,
    to_refund_minor: 0,
  }

  it('reads outstanding, deposits held and money on account', () => {
    renderSummary({
      finance: [euro],
      balances: [{ currency: 'EUR', on_account_minor: 5_000 }],
    })

    expect(screen.getByText('€400.00')).toBeInTheDocument()
    expect(screen.getByText('€250.00')).toBeInTheDocument()
    expect(screen.getByText('€50.00')).toBeInTheDocument()
  })

  /*
   * Section 5.5. Never aggregate different currencies into an unlabeled
   * total. Both reads are already per currency and both are rendered that way.
   */
  it('keeps two currencies apart and labels each', () => {
    renderSummary({
      finance: [euro, { ...euro, currency: 'GBP', outstanding_minor: 10_000 }],
      balances: [],
    })

    expect(screen.getByText('EUR')).toBeInTheDocument()
    expect(screen.getByText('GBP')).toBeInTheDocument()
    expect(screen.getByText('€400.00')).toBeInTheDocument()
    expect(screen.getByText('£100.00')).toBeInTheDocument()
  })

  it('shows money on account in a currency with no contracts', () => {
    renderSummary({
      finance: [euro],
      balances: [{ currency: 'USD', on_account_minor: 7_500 }],
    })

    // Their money, in a currency they have never hired in. Still theirs.
    expect(screen.getByText('USD')).toBeInTheDocument()
    expect(screen.getByText('$75.00')).toBeInTheDocument()
  })

  it('flags money held against a cancelled booking', () => {
    renderSummary({ finance: [{ ...euro, to_refund_minor: 15_000 }] })

    expect(screen.getByText(/cancelled booking is still held/i)).toBeInTheDocument()
  })

  it('says so when no money has moved', () => {
    renderSummary()

    expect(screen.getByText(/no money has moved for this customer/i)).toBeInTheDocument()
  })
})
