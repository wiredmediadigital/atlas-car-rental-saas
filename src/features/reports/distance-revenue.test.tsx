import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ReportDistanceRevenueRow } from '@/types/database'

import { DistanceRevenueSection } from './components/DistanceRevenueSection'

/**
 * What the agency is shown about distance.
 *
 * The figure under test is the one WP5A spent a work package on: a hire billed
 * up front carries an estimated distance charge and, after return, a
 * reconciliation for the difference. They are two rows of ONE charge, and the
 * table must show their sum — never the estimate added to a full actual
 * figure.
 *
 * The database already asserts the arithmetic. What these assert is that the
 * screen shows the figure the database produced rather than recomputing it,
 * and that a day-rate fleet is not given a table of noughts to read.
 */

function row(overrides: Partial<ReportDistanceRevenueRow> = {}): ReportDistanceRevenueRow {
  return {
    vehicle_id: 'veh-1',
    registration_plate: 'DEMO-009',
    make: 'Mazda',
    model: 'Mazda3',
    currency: 'USD',
    pricing_model: 'daily_distance',
    distance_unit: 'km',
    distance_revenue_minor: 13_650,
    hire_revenue_minor: 7_200,
    billed_units: 70,
    estimated_minor: 7_800,
    reconciled_minor: 5_850,
    upfront_contracts: 1,
    contracts: 1,
    ...overrides,
  }
}

describe('distance revenue', () => {
  it('shows the charge once, not the estimate plus a full actual figure', () => {
    render(<DistanceRevenueSection rows={[row()]} isLoading={false} />)

    expect(screen.getByText('$136.50')).toBeInTheDocument()
    // 7,800 + 13,650. The sum §18 of the work package forbids by name.
    expect(screen.queryByText('$214.50')).not.toBeInTheDocument()
    expect(screen.getByText('70 km')).toBeInTheDocument()
  })

  it('says when a hire was billed up front, because the figure needs explaining', () => {
    render(<DistanceRevenueSection rows={[row()]} isLoading={false} />)

    expect(screen.getByText(/1 \(1 billed up front\)/)).toBeInTheDocument()
    expect(screen.getByText(/counts them once/i)).toBeInTheDocument()
  })

  it('does not explain an up-front charge that is not there', () => {
    render(
      <DistanceRevenueSection
        rows={[row({ upfront_contracts: 0, estimated_minor: 0, reconciled_minor: 0 })]}
        isLoading={false}
      />,
    )
    expect(screen.queryByText(/counts them once/i)).not.toBeInTheDocument()
  })

  it('gives a day-rate fleet a sentence rather than a table of noughts', () => {
    render(
      <DistanceRevenueSection
        rows={[row({ distance_revenue_minor: 0, billed_units: 0, upfront_contracts: 0 })]}
        isLoading={false}
      />,
    )

    expect(screen.getByText(/Nothing was charged for distance/i)).toBeInTheDocument()
    expect(screen.queryByText('DEMO-009')).not.toBeInTheDocument()
  })

  it('keeps the hire charge beside it without adding the two together', () => {
    render(<DistanceRevenueSection rows={[row()]} isLoading={false} />)

    expect(screen.getByText('$136.50')).toBeInTheDocument()
    expect(screen.getByText('$72.00')).toBeInTheDocument()
    // No total. Distance revenue and hire revenue are both charges, and a
    // column that summed them would invite comparison with the fleet report's
    // revenue figure, which is measured from payments and is not the same
    // kind of number.
    expect(screen.queryByText('$208.50')).not.toBeInTheDocument()
  })
})
