import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DepositSummaryRow } from '@/features/rentals/deposit-board'
import type { RentalDepositBoardEntry } from '@/types/database'

import { RentalsPage } from './RentalsPage'

interface TestState {
  rows: RentalDepositBoardEntry[]
  total: number
  isPending: boolean
  isError: boolean
  depositRows: DepositSummaryRow[]
  depositPending: boolean
  depositError: unknown
  agencyCount: number | undefined
  agencyPending: boolean
  agencyError: boolean
  canCreate: boolean
  lastListQuery: Record<string, unknown> | null
}

const state = vi.hoisted<TestState>(() => ({
  rows: [],
  total: 0,
  isPending: false,
  isError: false,
  depositRows: [],
  depositPending: false,
  depositError: null,
  agencyCount: 0,
  agencyPending: false,
  agencyError: false,
  canCreate: true,
  lastListQuery: null,
}))

vi.mock('@/features/rentals/queries', () => ({
  useRentalList: (query: Record<string, unknown>) => {
    state.lastListQuery = query
    return {
      data: {
        rows: state.rows,
        total: state.total,
        page: 1,
        pageSize: 25,
        pageCount: 1,
      },
      isPending: state.isPending,
      isError: state.isError,
      error: state.isError ? new Error('the list could not be read') : null,
      refetch: vi.fn(),
    }
  },
  useRentalSummary: () => ({
    data: { collectingToday: 0, returningToday: 0, overdue: 0, outstanding: 0 },
    isPending: false,
  }),
  useDepositSummary: () => ({
    data: state.depositRows,
    isPending: state.depositPending,
    error: state.depositError,
    refetch: vi.fn(),
  }),
  useAgencyHasRentals: () => ({
    data: state.agencyCount,
    isPending: state.agencyPending,
    isError: state.agencyError,
  }),
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({
    id: 'org-1',
    name: 'Agency',
    locale: 'en-IE',
    time_zone: 'Europe/Dublin',
    default_currency: 'EUR',
  }),
  usePermission: () => state.canCreate,
}))

vi.mock('@/features/exports/useCsvExport', () => ({
  useCsvExport: () => ({ exportNow: vi.fn(), isExporting: false }),
}))

function rental(over: Partial<RentalDepositBoardEntry> = {}): RentalDepositBoardEntry {
  return {
    id: 'rental-1',
    organization_id: 'org-1',
    reference: 'RNT-2026-00001',
    status: 'active',
    starts_at: '2034-01-01T09:00:00Z',
    ends_at: '2034-01-04T09:00:00Z',
    pickup_location: null,
    return_location: null,
    currency: 'EUR',
    total_minor: 24_000,
    amount_paid_minor: 24_000,
    balance_due_minor: 0,
    deposit_minor: 20_000,
    deposit_held_minor: 20_000,
    payment_status: 'paid',
    picked_up_at: null,
    returned_at: null,
    extension_count: 0,
    created_at: '2034-01-01T09:00:00Z',
    vehicle_id: 'vehicle-1',
    vehicle_make: 'Peugeot',
    vehicle_model: '208',
    vehicle_model_year: 2030,
    vehicle_plate: 'AB-123-CD',
    customer_id: 'customer-1',
    customer_name: 'Aoife Byrne',
    customer_type: 'individual',
    primary_driver_id: 'customer-1',
    primary_driver_name: 'Aoife Byrne',
    renter_is_not_driver: false,
    driver_count: 1,
    is_overdue: false,
    contract_version: null,
    contract_status: null,
    contract_pdf_path: null,
    contract_signed_at: null,
    deposit_required_minor: 20_000,
    deposit_collected_minor: 20_000,
    deposit_applied_minor: 0,
    deposit_refunded_minor: 0,
    deposit_outstanding_minor: 0,
    deposit_release_pending_minor: 0,
    deposit_available_minor: 20_000,
    deposit_settlement: 'held',
    ...over,
  }
}

function summary(over: Partial<DepositSummaryRow> = {}): DepositSummaryRow {
  return {
    currency: 'EUR',
    held_minor: 30_000,
    release_pending_minor: 5_000,
    outstanding_minor: 12_000,
    available_minor: 25_000,
    rentals_holding: 3,
    rentals_awaiting_return: 1,
    rentals_to_collect: 2,
    rentals_unsettled: 4,
    ...over,
  }
}

function renderPage(path = '/rentals') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RentalsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.rows = []
  state.total = 0
  state.isPending = false
  state.isError = false
  state.depositRows = []
  state.depositPending = false
  state.depositError = null
  state.agencyCount = 0
  state.agencyPending = false
  state.agencyError = false
  state.canCreate = true
  state.lastListQuery = null
})

const searchBox = () => screen.queryByLabelText(/search rentals/i)
const filtersButton = () => screen.queryByRole('button', { name: /filters/i })
const sortBox = () => screen.queryByLabelText(/sort rentals/i)

/*
 * The defect: the summary cards, the search box, the filters button and the
 * sort control were all rendered only when the page already had rentals to
 * describe. An agency whose contracts are all completed therefore saw an empty
 * board with no way to change the contract status — and the default status
 * hides completed contracts. The one control that would have got them out was
 * the one the empty result removed.
 */
describe('the controls are always there', () => {
  it('keeps search, filters and sort when the agency has no rentals at all', () => {
    state.agencyCount = 0
    renderPage()

    expect(searchBox()).toBeInTheDocument()
    expect(filtersButton()).toBeInTheDocument()
    expect(sortBox()).toBeInTheDocument()
  })

  it('keeps them when the agency has rentals but none are open', () => {
    state.agencyCount = 7
    renderPage()

    expect(searchBox()).toBeInTheDocument()
    expect(filtersButton()).toBeInTheDocument()
    expect(sortBox()).toBeInTheDocument()
  })

  it('keeps them when the list itself failed', () => {
    state.isError = true
    renderPage()

    expect(searchBox()).toBeInTheDocument()
    expect(filtersButton()).toBeInTheDocument()
  })

  it('offers every filter control once the panel is open, with no rentals', async () => {
    state.agencyCount = 7
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByLabelText(/contract status/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/payment state/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/security deposit/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/past its return time only/i)).toBeInTheDocument()
  })

  it('keeps the deposit summary section on an empty board', () => {
    state.agencyCount = 7
    state.depositRows = [summary()]
    renderPage()

    expect(screen.getByText(/security deposits/i)).toBeInTheDocument()
  })

  it('lets the status be changed after an empty result, without creating a rental', async () => {
    state.agencyCount = 7
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))
    await user.selectOptions(screen.getByLabelText(/contract status/i), 'completed')

    expect(state.lastListQuery?.status).toBe('completed')
  })
})

describe('the six empty results', () => {
  it('invites a first contract when the agency has none', () => {
    state.agencyCount = 0
    renderPage()

    expect(screen.getByText(/write your first rental contract/i)).toBeInTheDocument()
  })

  it('says so, and offers a way through, when there is history but nothing open', () => {
    state.agencyCount = 7
    renderPage()

    expect(screen.getByText(/no open contracts right now/i)).toBeInTheDocument()
    expect(screen.getByText(/7 contracts/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /view all rentals/i })).toBeInTheDocument()
    // Never the first-contract invitation: this agency has contracts.
    expect(screen.queryByText(/write your first rental contract/i)).not.toBeInTheDocument()
  })

  it('names the search when a search matched nothing', () => {
    state.agencyCount = 7
    renderPage('/rentals?q=nothingmatches')

    expect(screen.getByText(/no contract matches that search/i)).toBeInTheDocument()
  })

  it('names the filters when filters matched nothing', () => {
    state.agencyCount = 7
    renderPage('/rentals?status=cancelled&payment=outstanding')

    expect(screen.getByText(/no contract matches these filters/i)).toBeInTheDocument()
  })

  it('names the deposit condition when a deposit filter matched nothing', () => {
    state.agencyCount = 7
    renderPage('/rentals?deposit=authorized')

    expect(screen.getByText(/no contract matches .*return authorized/i)).toBeInTheDocument()
  })

  it('names the available condition the same way', () => {
    state.agencyCount = 7
    renderPage('/rentals?deposit=available')

    expect(screen.getByText(/no contract matches .*available deposit/i)).toBeInTheDocument()
  })

  it('offers a way out of the deposit filter alone from an empty deposit result', async () => {
    state.agencyCount = 7
    renderPage('/rentals?deposit=authorized&q=byrne')

    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: /clear deposit filter/i })[0]!)

    expect(state.lastListQuery?.deposit).toBe('all')
    expect(state.lastListQuery?.search).toBe('byrne')
  })

  it('keeps clear-all as the separate way to reset everything', async () => {
    state.agencyCount = 7
    renderPage('/rentals?deposit=authorized&q=byrne')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /clear all filters/i }))

    expect(state.lastListQuery?.deposit).toBe('all')
    expect(state.lastListQuery?.search).toBe('')
  })

  it('never reports a failed query as an empty one', () => {
    state.isError = true
    renderPage()

    expect(screen.queryByText(/write your first rental contract/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/no open contracts/i)).not.toBeInTheDocument()
  })

  it('refuses to guess when the agency history check itself failed', () => {
    state.agencyError = true
    state.agencyCount = undefined
    renderPage()

    expect(screen.getByText(/history could not be read/i)).toBeInTheDocument()
    expect(screen.queryByText(/write your first rental contract/i)).not.toBeInTheDocument()
  })

  it('offers "view all rentals" from the history-check failure too', () => {
    state.agencyError = true
    state.agencyCount = undefined
    renderPage()

    expect(screen.getByRole('button', { name: /view all rentals/i })).toBeInTheDocument()
  })

  it('tells a staff member without create permission who to ask', () => {
    state.agencyCount = 0
    state.canCreate = false
    renderPage()

    expect(screen.getByText(/ask a manager or administrator/i)).toBeInTheDocument()
  })
})

describe('a deposit question outlives the hire', () => {
  it('widens the contract status so completed and cancelled rentals are found', () => {
    renderPage('/rentals?deposit=held')
    expect(state.lastListQuery?.status).toBe('all')
  })

  it('leaves an explicitly chosen status alone', () => {
    renderPage('/rentals?deposit=held&status=completed')
    expect(state.lastListQuery?.status).toBe('completed')
  })

  it('says so in the filter panel rather than leaving it to be discovered', async () => {
    renderPage('/rentals?deposit=held')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByText(/showing every contract status/i)).toBeInTheDocument()
  })

  it('passes the deposit condition to the query', () => {
    renderPage('/rentals?deposit=authorized')
    expect(state.lastListQuery?.deposit).toBe('authorized')
  })

  it('widens the status for the available filter as well', () => {
    renderPage('/rentals?deposit=available')
    expect(state.lastListQuery?.status).toBe('all')
    expect(state.lastListQuery?.deposit).toBe('available')
  })

  it('shows the status the query is actually running under', async () => {
    /*
     * The inconsistency owner acceptance reported: the selector said "Open
     * contracts" while the deposit filter was quietly searching every status,
     * so the control on screen described a query that was not being run.
     */
    renderPage('/rentals?deposit=held')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByLabelText(/contract status/i)).toHaveValue('all')
  })

  it('shows the chosen status, not the widened one, when the desk chose', async () => {
    renderPage('/rentals?deposit=held&status=completed')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByLabelText(/contract status/i)).toHaveValue('completed')
  })

  it('shows the default status when no deposit question is being asked', async () => {
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByLabelText(/contract status/i)).toHaveValue('live')
  })

  it('counts the widened status as part of the deposit filter, not as a second one', async () => {
    /*
     * One choice by the desk is one filter. Counting the widening it caused
     * as another would tell somebody two filters are set when they set one,
     * and leave them hunting for the second.
     */
    renderPage('/rentals?deposit=held')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))

    expect(screen.getByLabelText(/contract status/i)).toHaveValue('all')
    expect(screen.getByRole('button', { name: /^filters/i })).toHaveTextContent(/^Filters\s*1$/)
  })

  it('narrows back down when a status is chosen by hand', async () => {
    renderPage('/rentals?deposit=held')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /filters/i }))
    await user.selectOptions(screen.getByLabelText(/contract status/i), 'live')

    expect(state.lastListQuery?.status).toBe('live')
    expect(state.lastListQuery?.deposit).toBe('held')
  })
})

describe('the agency deposit summary', () => {
  it('shows the four figures across every contract', () => {
    state.depositRows = [summary()]
    state.rows = [rental()]
    state.total = 1
    renderPage()

    expect(screen.getByText('Held')).toBeInTheDocument()
    expect(screen.getByText('Authorized, unpaid')).toBeInTheDocument()
    expect(screen.getByText('Still to collect')).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
  })

  it('says the totals ignore the filters below', () => {
    state.depositRows = [summary()]
    renderPage()

    expect(screen.getByText(/agency-wide/i)).toBeInTheDocument()
  })

  it('never answers a failed query with zeros', () => {
    state.depositError = new Error('could not be read')
    renderPage()

    expect(screen.getByText(/could not be read/i)).toBeInTheDocument()
    expect(
      screen.getByText(/deliberately left blank rather than shown as zero/i),
    ).toBeInTheDocument()
  })

  it('keeps two currencies apart instead of adding them together', () => {
    state.depositRows = [
      summary({ currency: 'EUR', held_minor: 30_000 }),
      summary({ currency: 'USD', held_minor: 50_000 }),
    ]
    renderPage()

    expect(screen.getByText('EUR')).toBeInTheDocument()
    expect(screen.getByText('USD')).toBeInTheDocument()
    expect(screen.getByText('€300.00')).toBeInTheDocument()
    expect(screen.getByText('$500.00')).toBeInTheDocument()
    // The sum of the two would be a figure true of neither.
    expect(screen.queryByText('€800.00')).not.toBeInTheDocument()
  })

  it('filters the list from a summary card', async () => {
    state.depositRows = [summary()]
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /held/i }))

    expect(state.lastListQuery?.deposit).toBe('held')
  })

  it('opens the rentals behind the available figure', async () => {
    /*
     * Owner acceptance asked for this. "Available" was inert on the grounds
     * that it is a subtraction; it is also a set of contracts -- the ones
     * still holding money nobody has promised back -- and a manager looking
     * at the figure wants to know which they are.
     */
    state.depositRows = [summary()]
    renderPage()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /available/i }))

    expect(state.lastListQuery?.deposit).toBe('available')
  })

  it('marks the available card as the selected one while it is filtering', () => {
    state.depositRows = [summary()]
    renderPage('/rentals?deposit=available')

    expect(screen.getByRole('button', { name: /available/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('leaves a zero available figure inert rather than opening an empty list', () => {
    state.depositRows = [summary({ available_minor: 0 })]
    renderPage()

    expect(screen.getByText('Available').closest('button')).toBeNull()
  })

  it('offers to clear just the deposit filter, in those words', async () => {
    state.depositRows = [summary()]
    renderPage('/rentals?deposit=held&q=byrne')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /clear deposit filter/i }))

    expect(state.lastListQuery?.deposit).toBe('all')
    // An unrelated filter the desk set by hand survives it.
    expect(state.lastListQuery?.search).toBe('byrne')
  })

  it('restores the default contract scope when the deposit filter is cleared', async () => {
    state.depositRows = [summary()]
    renderPage('/rentals?deposit=held')

    expect(state.lastListQuery?.status).toBe('all')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /clear deposit filter/i }))

    expect(state.lastListQuery?.status).toBe('live')
  })

  it('keeps an explicitly chosen status when the deposit filter is cleared', async () => {
    state.depositRows = [summary()]
    renderPage('/rentals?deposit=held&status=completed')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /clear deposit filter/i }))

    expect(state.lastListQuery?.status).toBe('completed')
  })

  it('says plainly when there is nothing held anywhere', () => {
    state.depositRows = []
    renderPage()

    expect(screen.getByText(/nothing held, nothing promised back/i)).toBeInTheDocument()
  })
})

describe('the export', () => {
  it('is offered when the view has rows', () => {
    state.rows = [rental()]
    state.total = 1
    renderPage()

    expect(screen.getByRole('button', { name: /export/i })).toBeEnabled()
  })

  it('is disabled when this view has nothing in it', () => {
    state.agencyCount = 7
    renderPage()

    expect(screen.getByRole('button', { name: /export/i })).toBeDisabled()
  })
})
