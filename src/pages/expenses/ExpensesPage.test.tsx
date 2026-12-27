import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ExpenseLedgerEntry, ExpenseSummaryRow, ReportExpenseRow } from '@/types/database'

import { ExpensesPage } from './ExpensesPage'

type ExpenseListState = {
  data?: {
    rows: ExpenseLedgerEntry[]
    total: number
    page: number
    pageSize: number
    pageCount: number
  }
  isPending: boolean
  isError: boolean
}

const state = vi.hoisted(
  (): {
    breakdownRows: ReportExpenseRow[]
    list: ExpenseListState
    summary: ExpenseSummaryRow[]
  } => ({
    breakdownRows: [],
    list: { isPending: true, isError: false },
    summary: [],
  }),
)

vi.mock('@/features/expenses/queries', () => ({
  useExpenseBreakdown: () => ({ data: state.breakdownRows, isPending: false }),
  useExpenseCategories: () => ({ data: [], isPending: false }),
  useExpenseList: () => state.list,
  useExpenseSummary: () => ({ data: state.summary, isPending: false }),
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

function cost(over: Partial<ExpenseLedgerEntry> = {}): ExpenseLedgerEntry {
  return {
    id: 'exp-1',
    organization_id: 'org-1',
    incurred_on: '2026-12-19',
    description: 'CLEANING',
    amount_minor: 2000,
    tax_amount_minor: 0,
    tax_label: null,
    currency: 'USD',
    status: 'recorded',
    allocation: 'vehicle',
    payment_method: null,
    reference: 'INV-09111',
    category_name: 'Cleaning',
    vendor_name: 'CLEARNING INC',
    vehicle_plate: 'DEMO-008',
    rental_reference: null,
    attachment_count: 0,
    ...over,
  } as unknown as ExpenseLedgerEntry
}

function summaryRow(over: Partial<ExpenseSummaryRow> = {}): ExpenseSummaryRow {
  return {
    currency: 'USD',
    total_minor: 32000,
    overhead_minor: 10000,
    vehicle_minor: 17000,
    rental_minor: 5000,
    tax_minor: 0,
    expense_count: 4,
    voided_count: 0,
    ...over,
  }
}

function loaded(rows: ExpenseLedgerEntry[], total = rows.length, pageSize = 25) {
  state.list = {
    data: { rows, total, page: 1, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    isPending: false,
    isError: false,
  }
}

beforeEach(() => {
  state.breakdownRows = [group()]
  state.list = { isPending: true, isError: false }
  state.summary = []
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

/*
 * W2-UAT-UX04. The cards count the reporting period; the register counts what
 * the filters matched. Both were true and the page never said which was which,
 * so a register of two costs under a month of four read as a fault.
 */
describe('reporting-period totals against the filtered register', () => {
  it('names the period the summary covers and says filters do not move it', async () => {
    state.summary = [summaryRow()]
    loaded([cost()])
    renderPage()

    expect(
      await screen.findByText(/the whole period\. Search and filters narrow the register below/i),
    ).toBeInTheDocument()
  })

  it('counts the matches and subtotals them when the whole match is on the page', async () => {
    state.summary = [summaryRow()]
    loaded([cost(), cost({ id: 'exp-3', description: 'Rental valet', amount_minor: 5000 })], 2)
    render(
      <MemoryRouter initialEntries={['/expenses?q=cleaning']}>
        <ExpensesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Filtered register')).toBeInTheDocument()
    expect(screen.getByText(/2 matching costs/)).toBeInTheDocument()
    expect(screen.getByText(/\$70\.00/)).toBeInTheDocument()
  })

  it('refuses to subtotal a page of a longer list, and says why', async () => {
    state.summary = [summaryRow()]
    loaded([cost()], 60)
    render(
      <MemoryRouter initialEntries={['/expenses?q=cleaning']}>
        <ExpensesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/60 matching costs/)).toBeInTheDocument()
    expect(
      screen.getByText(/subtotal is shown once every match fits on one page in a single currency/i),
    ).toBeInTheDocument()
  })

  it('refuses to add two currencies together', async () => {
    state.summary = [summaryRow()]
    loaded([cost(), cost({ id: 'exp-9', currency: 'EUR', amount_minor: 1000 })], 2)
    render(
      <MemoryRouter initialEntries={['/expenses?q=cleaning']}>
        <ExpensesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/2 matching costs/)).toBeInTheDocument()
    expect(
      screen.getByText(/subtotal is shown once every match fits on one page in a single currency/i),
    ).toBeInTheDocument()
  })

  it('says nothing about a filtered register when nothing is filtered', async () => {
    state.summary = [summaryRow()]
    loaded([cost()])
    renderPage()

    await screen.findByRole('table')
    expect(screen.queryByText('Filtered register')).toBeNull()
  })
})

/*
 * W2-UAT-UX03 and W2-UAT-UX05. The search box advertised four of the six
 * fields it searches, and the register was the only surface calling the
 * allocation "Allocated to" while the form, the filters and the help all said
 * "Belongs to".
 */
describe('the expense workspace says what it does', () => {
  it('names every field the search covers, in the label and the placeholder', async () => {
    state.summary = [summaryRow()]
    loaded([cost()])
    renderPage()

    const box = await screen.findByRole('searchbox', {
      name: /description, supplier, reference, vehicle plate, contract or category/i,
    })
    expect(box).toHaveAttribute(
      'placeholder',
      'Search description, supplier, reference, plate or category',
    )
  })

  it('lets the search control use the desktop width it was previously denied', async () => {
    state.summary = [summaryRow()]
    loaded([cost()])
    renderPage()

    const box = await screen.findByRole('searchbox', { name: /description, supplier/i })
    const wrapper = box.parentElement
    // Narrow screens keep the old behaviour; the wider breakpoints are new.
    expect(wrapper).toHaveClass('w-full', 'sm:max-w-sm', 'lg:max-w-md', 'xl:max-w-xl')
  })

  it('calls the allocation the same thing in the register and in the filters', async () => {
    state.summary = [summaryRow()]
    loaded([cost()])
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByRole('columnheader', { name: 'Belongs to' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Allocated to' })).toBeNull()

    await user.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByText('Belongs to', { selector: 'span' })).toBeInTheDocument()
  })
})
