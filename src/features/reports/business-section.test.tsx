import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ReportBusinessSummaryRow, ReportPositionSummaryRow } from '@/types/database'

import { BusinessSection } from './components/BusinessSection'

const useFinancialSeries = vi.hoisted(() => vi.fn(() => ({ data: [], isPending: false })))
vi.mock('./queries', () => ({ useFinancialSeries }))

const summary = (over: Partial<ReportBusinessSummaryRow> = {}): ReportBusinessSummaryRow =>
  ({
    currency: 'EUR',
    is_default_currency: true,
    rental_revenue_minor: 59_000,
    rental_charges_in_minor: 105_000,
    rental_refunds_out_minor: 46_000,
    deposit_in_minor: 20_000,
    deposit_out_minor: 5_000,
    operating_expense_minor: 10_000,
    operating_expense_tax_minor: 0,
    operating_result_minor: 49_000,
    financing_cash_paid_minor: 0,
    financing_principal_minor: 0,
    financing_cost_minor: 0,
    financing_unallocated_minor: 0,
    financing_cost_complete: true,
    after_financing_minor: 49_000,
    rental_payment_count: 9,
    expense_count: 1,
    financing_payment_count: 0,
    ...over,
  }) as ReportBusinessSummaryRow

const positions = (): ReportPositionSummaryRow =>
  ({
    currency: 'EUR',
    is_default_currency: true,
    computed_at: '2026-12-31T00:00:00Z',
    outstanding_minor: 30_000,
    outstanding_rental_count: 1,
    deposits_held_minor: 15_000,
    deposits_rental_count: 1,
    remaining_principal_minor: null,
    principal_known_count: 0,
    principal_unknown_count: 0,
    financing_overdue_minor: 0,
    financing_overdue_count: 0,
  }) as ReportPositionSummaryRow

function renderSection() {
  render(
    <BusinessSection
      summary={summary()}
      previous={null}
      positions={positions()}
      currency="EUR"
      currencyCount={1}
      locale="en-IE"
      timeZone="Europe/Dublin"
      window={{ from: '2026-12-01', to: '2027-01-01' }}
      granularity="day"
      compare={false}
      isLoading={false}
    />,
  )
}

/*
 * RD-4, revenue versus cash receipts. The headline figure is rental-charge
 * payments RECEIVED, net of refunds. It was labelled "Rental revenue", which
 * on any accrual reading means charges raised — and the amount charged and
 * not yet paid is reported separately, as a position.
 */
describe('the business section says which basis each figure is on', () => {
  it('calls the headline figure cash received, not revenue', () => {
    renderSection()

    expect(screen.getByText('Rental cash received')).toBeInTheDocument()
    expect(screen.queryByText('Rental revenue')).not.toBeInTheDocument()
  })

  it('says plainly that it is not charges raised', () => {
    renderSection()

    expect(screen.getByText(/not charges raised/i)).toBeInTheDocument()
  })

  it('reports what is owed separately, as a position', () => {
    renderSection()

    expect(screen.getByText('Owed by customers')).toBeInTheDocument()
    expect(screen.getByText(/balances as at now/i)).toBeInTheDocument()
  })

  it('keeps deposits out of the cash figure and says whose money they are', () => {
    renderSection()

    expect(screen.getByText(/the customer's money, never revenue/i)).toBeInTheDocument()
  })
})

/*
 * RD-4, internal financial transfers. Both gross lines include both legs of a
 * transfer between a booking and the same customer's account. The net figure
 * is unaffected. Until the correction is authorized, the lines must say what
 * they contain rather than implying money arrived or left.
 */
describe('the gross lines admit what they include', () => {
  it('warns that charges received includes money moved off an account', () => {
    renderSection()

    expect(screen.getByText(/moved off a customer's account onto a booking/i)).toBeInTheDocument()
    expect(screen.getByText(/which is not new money/i)).toBeInTheDocument()
  })

  it('warns that refunds paid includes money moved onto an account', () => {
    renderSection()

    expect(screen.getByText(/not a refund to them/i)).toBeInTheDocument()
  })

  it('still says the net figure excludes both', () => {
    renderSection()

    expect(screen.getByText(/the cash figure above nets both out/i)).toBeInTheDocument()
  })
})
