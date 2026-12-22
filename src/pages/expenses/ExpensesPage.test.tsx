import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReportExpenseRow } from '@/types/database'

import { ExpensesPage } from './ExpensesPage'

const state = vi.hoisted(() => ({ breakdownRows: [] as ReportExpenseRow[] }))

vi.mock('@/features/expenses/queries', () => ({
  useExpenseBreakdown: () => ({ data: state.breakdownRows, isPending: false }),
  useExpenseCategories: () => ({ data: [], isPending: false }),
  useExpenseList: () => ({ data: undefined, isPending: true }),
  useExpenseSummary: () => ({ data: [], isPending: false }),
  useExpenseVendors: () => ({ data: [], isPending: false }),
}))

vi.mock('@/features/expenses/api', () => ({
  EXPENSE_SORTS: { date: true },
  fetchExpensesForExport: vi.fn(),
}))

vi.mock('@/features/exports/useCsvExport', () => ({
  useCsvExport: () => ({ exportNow: vi.fn(), isExporting: false }),
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', name: 'Agency', locale: 'en-US', time_zone: 'UTC' }),
  usePermission: () => true,
}))

function LocationProbe() {
  const location = useLocation()
  return <output aria-label="Current query string">{location.search}</output>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/expenses']}>
      <ExpensesPage />
      <LocationProbe />
    </MemoryRouter>,
  )
}

function group(overrides: Partial<ReportExpenseRow> = {}): ReportExpenseRow {
  return {
    dimension_id: 'cat-fuel',
    dimension_key: null,
    dimension_label: 'Fuel and charging',
    dimension_archived: false,
    currency: 'USD',
    gross_minor: 128500,
    tax_minor: 0,
    net_minor: 128500,
    expense_count: 4,
    last_incurred_on: '2026-12-20',
    ...overrides,
  }
}

beforeEach(() => {
  state.breakdownRows = [group()]
})

describe('expense breakdown URL filters', () => {
  it('writes a selected category to the expense register URL', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: /Fuel and charging/ }))

    expect(screen.getByLabelText('Current query string')).toHaveTextContent('category=cat-fuel')
  })

  it('writes a selected allocation to the expense register URL', async () => {
    state.breakdownRows = [
      group({ dimension_id: null, dimension_key: 'vehicle', dimension_label: 'Vehicle' }),
    ]
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Allocation' }))
    await user.click(screen.getByRole('button', { name: /Vehicle/ }))

    expect(screen.getByLabelText('Current query string')).toHaveTextContent('allocation=vehicle')
  })

  it('writes a selected supplier to the expense register URL', async () => {
    state.breakdownRows = [group({ dimension_id: 'vendor-1', dimension_label: 'Atlas Garage' })]
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Supplier' }))
    await user.click(screen.getByRole('button', { name: /Atlas Garage/ }))

    expect(screen.getByLabelText('Current query string')).toHaveTextContent('vendor=vendor-1')
  })
})
