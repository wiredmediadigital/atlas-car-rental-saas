import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { FinancialOverview, type FinancialOverviewProps } from './FinancialOverview'
import { RentalTabs, isRentalTab } from './RentalTabs'
import type { TaxDocumentFacts } from '@/features/taxes/types'

const useRentalExpenseSummary = vi.hoisted(() => vi.fn())
vi.mock('@/features/expenses/queries', () => ({ useRentalExpenseSummary }))

/**
 * The strip exists to agree with the books, so the test that matters is that
 * it reports the database's figures and derives nothing of its own.
 */
function renderOverview(
  over: Partial<FinancialOverviewProps> = {},
  costs: { data?: unknown[]; isError?: boolean } = { data: [] },
) {
  useRentalExpenseSummary.mockReturnValue({ isPending: false, isError: false, ...costs })
  return render(
    <FinancialOverview
      rentalId="rental-1"
      currency="EUR"
      locale="en"
      totalMinor={36_000}
      amountPaidMinor={20_000}
      balanceDueMinor={16_000}
      depositHeldMinor={30_000}
      canViewCosts={false}
      {...over}
    />,
  )
}

describe('FinancialOverview', () => {
  it('keeps financial labels readable and labels recorded tax as original rental tax', () => {
    const taxFacts: TaxDocumentFacts = {
      document_version: 1,
      contract: 'charge_level_v2',
      tax_treatment: 'taxable',
      allocation_available: true,
      legacy: null,
      components: [
        {
          tax_id: 'vat',
          tax_version_id: 'vat-v1',
          tax_code: 'vat',
          display_name: 'VAT',
          rate_ppm: 200_000,
          registration_identifier: null,
          taxable_base_minor: 10_000,
          tax_minor: 2_000,
        },
      ],
      total_tax_minor: 2_000,
    }
    renderOverview({ customerObligationCreditMinor: 1200, taxFacts })

    expect(screen.getByText('Customer credits applied')).toBeInTheDocument()
    expect(screen.getByText('Adjusted rental total')).toBeInTheDocument()
    expect(screen.getByText('Original rental charge tax')).toBeInTheDocument()
    expect(
      screen.getByText(/Tax adjustments recorded by customer credit notes/i),
    ).toBeInTheDocument()
    expect(screen.getByText('Rental charges').className).not.toContain('truncate')
  })

  it('reports the rental total and what has been paid against it', () => {
    renderOverview()

    expect(screen.getByText('€360.00')).toBeTruthy()
    // With nothing applied from the deposit, what the customer paid IS the
    // total settled, and the strip says it once rather than twice.
    expect(screen.getByText('Paid by customer').parentElement?.textContent).toContain('€200.00')
    expect(screen.queryByText('Total settled')).toBeNull()
  })

  it('shows an unpaid balance as outstanding and no credit', () => {
    renderOverview({ balanceDueMinor: 16_000 })

    const outstanding = screen.getByText('Outstanding').parentElement
    const credit = screen.getByText('Customer credit').parentElement
    expect(outstanding?.textContent).toContain('€160.00')
    expect(credit?.textContent).toContain('€0.00')
  })

  it('shows an overpayment as credit and nothing outstanding', () => {
    /*
     * balance_due_minor is one signed column. A negative balance is money the
     * customer is owed, and reporting it as a debt of minus one hundred euros
     * is the sort of thing a renter reads as being chased for a refund.
     */
    renderOverview({ balanceDueMinor: -10_000 })

    const outstanding = screen.getByText('Outstanding').parentElement
    const credit = screen.getByText('Customer credit').parentElement
    expect(outstanding?.textContent).toContain('€0.00')
    expect(credit?.textContent).toContain('€100.00')
    expect(credit?.textContent).toMatch(/overpaid/i)
  })

  it('distinguishes original charges from a standalone obligation-reducing customer credit', () => {
    renderOverview({
      totalMinor: 118_491,
      customerObligationCreditMinor: 1_200,
      amountPaidMinor: 118_491,
      balanceDueMinor: -1_200,
    })

    expect(screen.getByText('Rental charges').parentElement?.textContent).toContain('€1,184.91')
    expect(screen.getByText('Customer credits applied').parentElement?.textContent).toContain(
      '−€12.00',
    )
    expect(screen.getByText('Adjusted rental total').parentElement?.textContent).toContain(
      '€1,172.91',
    )
    expect(screen.getByText('Customer credit').parentElement?.textContent).toContain('€12.00')
  })

  it('keeps the deposit out of the total', () => {
    renderOverview({ depositHeldMinor: 30_000 })

    const deposit = screen.getByText('Deposit still held').parentElement
    expect(deposit?.textContent).toContain('€300.00')
    expect(deposit?.textContent).toMatch(/not part of the total/i)
  })

  it('hides agency costs from staff who may not see them', () => {
    renderOverview({ canViewCosts: false })

    expect(screen.queryByText('Agency costs')).toBeNull()
  })

  it('shows agency costs separately from what the customer pays', () => {
    renderOverview(
      { canViewCosts: true },
      { data: [{ currency: 'EUR', total_minor: 4_500, expense_count: 2 }] },
    )

    const costs = screen.getByText('Agency costs').parentElement
    expect(costs?.textContent).toContain('€45.00')
    expect(costs?.textContent).toContain('2 recorded')
  })

  it('says when the costs could not be read instead of reporting zero', () => {
    renderOverview({ canViewCosts: true }, { data: undefined, isError: true })

    const costs = screen.getByText('Agency costs').parentElement
    expect(costs?.textContent).toMatch(/could not be read/i)
  })

  it('shows recorded individual tax facts without recomputing the rental total', () => {
    const taxFacts: TaxDocumentFacts = {
      document_version: 1,
      contract: 'charge_level_v2',
      tax_treatment: 'multiple',
      allocation_available: true,
      legacy: null,
      components: [
        {
          tax_id: 'gst',
          tax_version_id: 'gst-v1',
          tax_code: 'gst',
          display_name: 'GST',
          rate_ppm: 50_000,
          registration_identifier: null,
          taxable_base_minor: 10_000,
          tax_minor: 500,
        },
        {
          tax_id: 'qst',
          tax_version_id: 'qst-v1',
          tax_code: 'qst',
          display_name: 'QST',
          rate_ppm: 99_750,
          registration_identifier: null,
          taxable_base_minor: 10_000,
          tax_minor: 998,
        },
      ],
      total_tax_minor: 1_498,
    }
    renderOverview({ taxFacts })

    expect(screen.getByRole('region', { name: 'Tax breakdown' })).toHaveTextContent('GST (5%)')
    expect(screen.getByRole('region', { name: 'Tax breakdown' })).toHaveTextContent('QST (9.975%)')
    expect(screen.getByRole('region', { name: 'Tax breakdown' })).toHaveTextContent('€5.00')
    expect(screen.getByRole('region', { name: 'Tax breakdown' })).toHaveTextContent('€9.98')
  })

  it('does not call a selected migrated tax unallocated when frozen line facts exist', () => {
    const taxFacts: TaxDocumentFacts = {
      document_version: 1,
      contract: 'charge_level_v2',
      tax_treatment: 'taxable',
      allocation_available: true,
      legacy: null,
      components: [
        {
          tax_id: 'migrated-tax',
          tax_version_id: 'migrated-tax-v1',
          tax_code: 'legacy',
          display_name: 'VAT',
          rate_ppm: 200_000,
          registration_identifier: null,
          taxable_base_minor: 30_000,
          tax_minor: 6_000,
        },
      ],
      total_tax_minor: 6_000,
    }

    renderOverview({ taxFacts })

    const breakdown = screen.getByRole('region', { name: 'Tax breakdown' })
    expect(breakdown).toHaveTextContent('VAT (20%)')
    expect(breakdown).not.toHaveTextContent(/line allocation unavailable/i)
    expect(breakdown).not.toHaveTextContent(/historical line-level tax allocation/i)
  })
})

describe('RentalTabs', () => {
  it('marks only the open tab as selected', () => {
    render(<RentalTabs tab="financials" onChange={vi.fn()} />)

    expect(screen.getByRole('tab', { name: /financials/i }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(screen.getByRole('tab', { name: /overview/i }).getAttribute('aria-selected')).toBe(
      'false',
    )
  })

  it('offers exactly the four approved sections, and no Activity tab', () => {
    render(<RentalTabs tab="overview" onChange={vi.fn()} />)

    const names = screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(names).toEqual(['Overview', 'Financials', 'Inspections', 'Documents'])
  })

  it('reports the tab the desk chose', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RentalTabs tab="overview" onChange={onChange} />)

    await user.click(screen.getByRole('tab', { name: /documents/i }))

    expect(onChange).toHaveBeenCalledWith('documents')
  })

  it('treats an unknown tab in the address bar as Overview', () => {
    expect(isRentalTab('activity')).toBe(false)
    expect(isRentalTab(null)).toBe(false)
    expect(isRentalTab('financials')).toBe(true)
  })
})

/*
 * WP5-UI-02. The strip showed one figure called "Payments received" with the
 * hint "Deposits excluded". Applying a deposit to a charge settles it, so the
 * inbound leg counts towards amount_paid_minor -- correctly. But the customer
 * did not pay that money a second time, and calling the sum "payments
 * received" counts an internal transfer as a new external receipt.
 */
describe('what the customer paid, and what came from the deposit', () => {
  it('separates the two rather than calling both a payment received', () => {
    renderOverview({ amountPaidMinor: 24_000, depositAppliedMinor: 9_000 })

    expect(screen.getByText('Paid by customer')).toBeInTheDocument()
    expect(screen.getByText('Applied from deposit')).toBeInTheDocument()
    expect(screen.getByText('Total settled')).toBeInTheDocument()
    expect(screen.queryByText('Payments received')).not.toBeInTheDocument()
  })

  it('subtracts the applied deposit from what the customer handed over', () => {
    renderOverview({ amountPaidMinor: 24_000, depositAppliedMinor: 9_000 })

    expect(screen.getByText('€150.00')).toBeInTheDocument() // paid by customer
    expect(screen.getByText('€90.00')).toBeInTheDocument() // applied from deposit
    expect(screen.getByText('€240.00')).toBeInTheDocument() // total settled
  })

  it('keeps the total settled equal to the rental amount paid', () => {
    // The existing balance arithmetic must be untouched by the relabelling.
    renderOverview({ amountPaidMinor: 24_000, depositAppliedMinor: 9_000 })
    const settled = screen.getByText('Total settled').parentElement
    expect(settled?.textContent).toContain('€240.00')
  })

  it('says nothing about an applied deposit when none was applied', () => {
    renderOverview({ amountPaidMinor: 24_000, depositAppliedMinor: 0 })

    expect(screen.queryByText('Applied from deposit')).not.toBeInTheDocument()
    expect(screen.getByText('Paid by customer')).toBeInTheDocument()
  })

  it('never shows a negative figure if the applied amount somehow exceeds the paid', () => {
    renderOverview({ amountPaidMinor: 5_000, depositAppliedMinor: 9_000 })
    expect(screen.queryByText(/-€/)).not.toBeInTheDocument()
  })
})

/*
 * DR-D R4.3. The strip has a conditional metric list, so its length changes
 * from rental to rental. Fixed column counts meant that whenever the count
 * left a remainder of one, the last metric -- always Agency costs -- sat alone
 * on a row of its own. Auto-placement fills the final row instead. jsdom does
 * not lay anything out, so what is proved here is that placement is no longer
 * pinned to a fixed column count and that nothing was dropped from the strip
 * while changing it.
 */
describe('financial summary placement across metric counts', () => {
  function metricStrip(container: HTMLElement): HTMLElement {
    const strip = container.querySelector('dl.grid')
    if (!strip) throw new Error('financial summary strip not found')
    return strip as HTMLElement
  }

  it('places metrics by available width rather than a fixed column count', () => {
    const { container } = renderOverview()
    const className = metricStrip(container).className

    expect(className).toContain('auto-fit')
    expect(className).not.toContain('lg:grid-cols-4')
    expect(className).not.toContain('2xl:grid-cols-5')
  })

  it.each([
    ['the shortest strip', { canViewCosts: false, customerObligationCreditMinor: 0 }],
    ['a strip with agency costs', { canViewCosts: true, customerObligationCreditMinor: 0 }],
    [
      'a strip with credits and costs',
      { canViewCosts: true, customerObligationCreditMinor: 5_000 },
    ],
  ])('keeps every conditional metric visible in %s', (_label, over) => {
    const { container } = renderOverview(over)
    const strip = metricStrip(container)

    expect(strip.childElementCount).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('Rental charges')).toBeInTheDocument()
    if (over.canViewCosts) {
      expect(screen.getByText('Agency costs')).toBeInTheDocument()
    }
  })
})
