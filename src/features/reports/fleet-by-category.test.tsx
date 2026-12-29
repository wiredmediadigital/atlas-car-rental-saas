import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ReportFleetByCategoryRow } from '@/types/database'

import { FleetByCategoryTable } from './components/FleetByCategoryTable'

/**
 * F-11, on screen.
 *
 * The arithmetic is the server's and is asserted against the vehicle-level
 * reports in `supabase/tests/fleet-reporting-by-category.test.ts`. What is
 * checked here is what the screen does with it: that a class with no name is
 * named rather than left blank, and that money the server has flagged as
 * unsummable is not shown as a total anyway.
 */
const row = (over: Partial<ReportFleetByCategoryRow> = {}): ReportFleetByCategoryRow => ({
  category_id: 'cat-1',
  category_name: 'Intermediate',
  category_code: 'INT',
  category_display_order: 10,
  vehicles: 2,
  currency: 'EUR',
  currency_conflict: false,
  rental_revenue_minor: 120_000,
  vehicle_expense_minor: 10_000,
  rental_expense_minor: 5_000,
  direct_expense_minor: 15_000,
  operating_contribution_minor: 105_000,
  financing_cash_minor: 0,
  financing_cost_minor: 0,
  financing_cost_complete: true,
  after_financing_minor: 105_000,
  outstanding_minor: 0,
  hires_started: 4,
  hires_completed: 3,
  distance_units: 900,
  in_service_days: 40,
  rented_days: 10,
  maintenance_days: 2,
  available_days: 38,
  calendar_utilisation_bps: 2500,
  available_utilisation_bps: 2632,
  maintenance_jobs: 1,
  maintenance_cost_minor: 4_000,
  ...over,
})

const rowFor = (name: string) => screen.getByText(name).closest('tr')!

describe('the fleet by class', () => {
  it('shows the money and the days a class actually produced', () => {
    render(<FleetByCategoryTable rows={[row()]} locale="en-GB" />)

    const line = rowFor('Intermediate')
    expect(within(line).getByText('€1,200.00')).toBeInTheDocument()
    expect(within(line).getByText('€1,050.00')).toBeInTheDocument()
    expect(within(line).getByText('INT')).toBeInTheDocument()
  })

  it('names the class with no class rather than leaving a blank', () => {
    render(
      <FleetByCategoryTable
        rows={[row(), row({ category_id: null, category_name: null, category_code: null })]}
        locale="en-GB"
      />,
    )

    // Dropping these vehicles would make the classes add up to less than the
    // fleet, which is the kind of report nobody notices is wrong.
    expect(screen.getByText('Uncategorized')).toBeInTheDocument()
  })

  it('refuses to total money across two currencies', () => {
    render(<FleetByCategoryTable rows={[row({ currency_conflict: true })]} locale="en-GB" />)

    const line = rowFor('Intermediate')
    expect(within(line).queryByText('€1,200.00')).not.toBeInTheDocument()
    expect(screen.getByText(/more than one currency/i)).toBeInTheDocument()
  })

  it('still reports the days and the utilisation when the money cannot be added', () => {
    render(<FleetByCategoryTable rows={[row({ currency_conflict: true })]} locale="en-GB" />)

    // Time is countable whatever the money is denominated in, and losing it
    // would hide the thing a mixed-currency fleet most needs to see.
    const line = rowFor('Intermediate')
    expect(within(line).getByText('25%')).toBeInTheDocument()
  })

  it('says so plainly when there is nothing in the window', () => {
    render(<FleetByCategoryTable rows={[]} locale="en-GB" />)
    expect(screen.getByText(/no vehicle was in service/i)).toBeInTheDocument()
  })
})
