import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import type {
  ReportRentalOperationsRow,
  ReportRentalValueRow,
  ReportSeriesRow,
} from '@/types/database'

import { PerformanceChart } from './components/PerformanceChart'
import { RentalsSection } from './components/OperationsSections'

/**
 * What the reporting workspace SAYS about the figures it shows.
 *
 * RD-UAT-006, owner UAT 2027-01-01. Three findings, and none of them was an
 * arithmetic error. A rate was divided correctly and described wrongly; a card
 * headed "Right now" listed three figures measured over the selected period;
 * and a chart of the current month drew the days that have not happened yet
 * flat on the baseline, which reads as a month of no business.
 *
 * The figures are the server's and are asserted in `supabase/tests`. What is
 * asserted here is the sentence printed under each one, because the sentence
 * is what the owner actually read.
 */

const operations = (over: Partial<ReportRentalOperationsRow> = {}): ReportRentalOperationsRow => ({
  created: 57,
  confirmed: 54,
  started: 30,
  picked_up: 19,
  returned: 17,
  completed: 16,
  cancelled: 18,
  returned_late: 2,
  active_now: 4,
  reserved_now: 20,
  avg_billable_days: 4.44,
  avg_actual_hours: 26.79,
  extensions: 12,
  cancellation_bps: 3214,
  ...over,
})

const values: ReportRentalValueRow[] = [
  {
    currency: 'USD',
    completed_total_minor: 500_000,
    revenue_minor: 1_574_629,
  } as ReportRentalValueRow,
]

function renderRentals() {
  return render(
    <MemoryRouter>
      <RentalsSection
        operations={operations()}
        values={values}
        currency="USD"
        locale="en-US"
        isLoading={false}
      />
    </MemoryRouter>,
  )
}

describe('the cancellation rate says what it divided by', () => {
  it('does not describe the denominator as the two figures above added together', () => {
    renderRentals()

    const line = screen.getByText('Cancellation rate').closest('div')!
    expect(line.textContent).not.toMatch(/confirmed plus cancelled/i)
  })

  it('says the denominator is distinct bookings, counted once', () => {
    renderRentals()

    const line = screen.getByText('Cancellation rate').closest('div')!
    expect(line.textContent).toMatch(/distinct bookings/i)
    expect(line.textContent).toMatch(/counts once/i)
  })

  it('still shows the rate the server computed, unchanged', () => {
    renderRentals()

    // 18 cancellations over 56 distinct bookings. NOT 18/72.
    expect(screen.getByText('32.1%')).toBeInTheDocument()
  })
})

/** The card a heading belongs to: the first ancestor that also holds its list. */
function cardFor(title: string): HTMLElement {
  let node: HTMLElement | null = screen.getByText(title)
  while (node && node.querySelector('dl') === null) node = node.parentElement
  if (node === null) throw new Error(`No card found for ${title}`)
  return node
}

describe('current state and period figures are under their own headings', () => {
  it('keeps only the two genuinely current figures under Right now', () => {
    renderRentals()

    const card = cardFor('Right now')
    expect(within(card).getByText('Out with customers')).toBeInTheDocument()
    expect(within(card).getByText('Reserved')).toBeInTheDocument()
    expect(within(card).queryByText('Rental cash received')).not.toBeInTheDocument()
    expect(within(card).queryByText('Contracted value completed')).not.toBeInTheDocument()
    expect(within(card).queryByText('Average time out')).not.toBeInTheDocument()
  })

  it('puts the period figures under a heading that says they are period figures', () => {
    renderRentals()

    const card = cardFor('Over the selected period')
    expect(within(card).getByText('Rental cash received')).toBeInTheDocument()
    expect(within(card).getByText('Contracted value completed')).toBeInTheDocument()
    expect(within(card).getByText('Average time out')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------

const series = (days: string[]): ReportSeriesRow[] =>
  days.map((day, index) => ({
    bucket_start: day,
    // The first bucket carries money so the chart has something to draw:
    // a chart of nothing but zeroes shows its own empty state, which is a
    // different thing from the future-dates question these tests ask.
    rental_revenue_minor: index === 0 ? 50_000 : 0,
    operating_expense_minor: 0,
    operating_result_minor: index === 0 ? 50_000 : 0,
    financing_cash_minor: 0,
  }))

function chart(rows: ReportSeriesRow[], now?: Date) {
  return render(
    <PerformanceChart
      series={rows}
      currency="USD"
      locale="en-US"
      timeZone="UTC"
      granularity="day"
      now={now}
    />,
  )
}

describe('a day that has not happened is not a day of no business', () => {
  it('draws nothing for buckets that have not begun', () => {
    chart(
      series(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']),
      new Date('2027-01-02T18:00:00Z'),
    )

    const rows = screen.getAllByRole('row')
    // Header plus the two buckets that have begun.
    expect(rows).toHaveLength(3)
    expect(screen.getByText('Jan 01, 2027')).toBeInTheDocument()
    expect(screen.getByText('Jan 02, 2027')).toBeInTheDocument()
    expect(screen.queryByText('Jan 03, 2027')).not.toBeInTheDocument()
  })

  it('keeps the bucket containing today, because money taken today is in it', () => {
    chart(series(['2027-01-01', '2027-01-02']), new Date('2027-01-02T00:05:00Z'))

    expect(screen.getByText('Jan 02, 2027')).toBeInTheDocument()
  })

  it('leaves a window that has wholly elapsed exactly as it was', () => {
    chart(series(['2026-12-29', '2026-12-30', '2026-12-31']), new Date('2027-01-05T12:00:00Z'))

    expect(screen.getAllByRole('row')).toHaveLength(4)
  })

  it('draws every bucket when no clock is supplied', () => {
    chart(series(['2027-01-01', '2027-01-02', '2027-01-03']))

    expect(screen.getAllByRole('row')).toHaveLength(4)
  })

  it('calls the money cash received rather than revenue', () => {
    chart(series(['2026-12-01']), new Date('2027-01-05T12:00:00Z'))

    // Twice: the legend swatch, and the visually hidden table's column head.
    expect(screen.getAllByText('Cash received')).toHaveLength(2)
    expect(screen.queryAllByText('Revenue')).toHaveLength(0)
  })
})
