import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RentalDepositBoardEntry } from '@/types/database'

import type { RentalPage } from '../api'
import { VEHICLE_HISTORY_PAGE_SIZE } from '../vehicle-history'

import { VehicleRentalHistoryPanel } from './VehicleRentalHistoryPanel'

/**
 * The Rentals tab, from the desk's side.
 *
 * The defect these cover: a vehicle that had come back showed "No contracts
 * booked" above a sentence saying one contract referenced it, with the number
 * never shown and nothing to open. So the assertions are about what is on the
 * screen and where it goes — the contract number, the status, what the hire
 * actually cost, and a link to the contract page that already exists.
 */

const useRentalList = vi.hoisted(() => vi.fn())

vi.mock('../queries', () => ({ useRentalList }))

const VEHICLE = 'vehicle-1'

function entry(overrides: Partial<RentalDepositBoardEntry> = {}): RentalDepositBoardEntry {
  return {
    id: 'rental-1',
    organization_id: 'org-1',
    reference: 'R-0001',
    status: 'completed',
    starts_at: '2026-03-01T09:00:00Z',
    ends_at: '2026-03-05T09:00:00Z',
    pickup_location: null,
    return_location: null,
    currency: 'EUR',
    total_minor: 24_000,
    amount_paid_minor: 24_000,
    balance_due_minor: 0,
    deposit_minor: 0,
    deposit_held_minor: 0,
    payment_status: 'paid',
    picked_up_at: '2026-03-01T09:12:00Z',
    returned_at: '2026-03-05T08:40:00Z',
    extension_count: 0,
    created_at: '2026-02-20T10:00:00Z',
    vehicle_id: VEHICLE,
    vehicle_make: 'Volkswagen',
    vehicle_model: 'ID.4',
    vehicle_model_year: 2025,
    vehicle_plate: 'EV-DEMO-006',
    customer_id: 'customer-1',
    customer_name: 'Ada Lovelace',
    customer_type: 'individual',
    primary_driver_id: null,
    primary_driver_name: null,
    renter_is_not_driver: false,
    driver_count: 1,
    is_overdue: false,
    contract_version: null,
    contract_status: null,
    contract_pdf_path: null,
    contract_signed_at: null,
    deposit_required_minor: 0,
    deposit_collected_minor: 0,
    deposit_applied_minor: 0,
    deposit_refunded_minor: 0,
    deposit_outstanding_minor: 0,
    deposit_release_pending_minor: 0,
    deposit_available_minor: 0,
    deposit_settlement: 'not_required',
    ...overrides,
  }
}

function page(rows: RentalDepositBoardEntry[], overrides: Partial<RentalPage> = {}): RentalPage {
  const total = overrides.total ?? rows.length
  return {
    rows,
    total,
    page: 1,
    pageSize: VEHICLE_HISTORY_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / VEHICLE_HISTORY_PAGE_SIZE)),
    ...overrides,
  }
}

function resolved(value: RentalPage) {
  return { data: value, isPending: false, isError: false, error: null, refetch: vi.fn() }
}

function renderPanel(
  options: {
    totalAccessible?: number | null
    currentRentalId?: string | null
    nextRentalId?: string | null
  } = {},
) {
  return render(
    <MemoryRouter>
      <VehicleRentalHistoryPanel
        vehicleId={VEHICLE}
        locale="en"
        timeZone="Europe/Lisbon"
        totalAccessible={options.totalAccessible ?? null}
        currentRentalId={options.currentRentalId ?? null}
        nextRentalId={options.nextRentalId ?? null}
      />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useRentalList.mockReset()
})

describe('a vehicle with no contracts at all', () => {
  it('says nothing was ever booked, rather than offering a filter to widen', () => {
    useRentalList.mockReturnValue(resolved(page([])))

    renderPanel({ totalAccessible: 0 })

    expect(screen.getByText('No contracts yet')).toBeInTheDocument()
    expect(screen.queryByText('No contracts match these filters')).not.toBeInTheDocument()
  })
})

describe('a vehicle whose only contract is finished', () => {
  it('shows the contract number, which the tab used to withhold entirely', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    // Once in the table and once in the card list; both are rendered and the
    // viewport decides which is visible.
    expect(screen.getAllByText('R-0001').length).toBeGreaterThan(0)
  })

  it('opens the existing contract page from the contract number', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    for (const link of screen.getAllByRole('link', { name: 'Open contract R-0001' })) {
      expect(link).toHaveAttribute('href', '/rentals/rental-1')
    }
  })

  it('reports the status, the renter and the authoritative total', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0)
    expect(screen.getAllByText('€240.00').length).toBeGreaterThan(0)
  })

  it('distinguishes what actually happened from what was scheduled', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    expect(screen.getAllByText(/Collected Mar 01, 2026/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Returned Mar 05, 2026/).length).toBeGreaterThan(0)
  })

  it('says nothing about a handover that never happened', () => {
    useRentalList.mockReturnValue(
      resolved(page([entry({ status: 'cancelled', picked_up_at: null, returned_at: null })])),
    )

    renderPanel({ totalAccessible: 1 })

    expect(screen.queryByText(/Collected/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Returned/)).not.toBeInTheDocument()
  })
})

describe('a vehicle with several historical contracts', () => {
  const rows = [
    entry({
      id: 'rental-3',
      reference: 'R-0003',
      status: 'reserved',
      picked_up_at: null,
      returned_at: null,
    }),
    entry({ id: 'rental-2', reference: 'R-0002', status: 'active', returned_at: null }),
    entry({ id: 'rental-1', reference: 'R-0001' }),
  ]

  it('lists every one of them, not just the live ones', () => {
    useRentalList.mockReturnValue(resolved(page(rows)))

    renderPanel({ totalAccessible: 3 })

    for (const reference of ['R-0001', 'R-0002', 'R-0003']) {
      expect(screen.getAllByText(reference).length).toBeGreaterThan(0)
    }
  })

  it('marks the live commitments so a row is not read as a second contract', () => {
    useRentalList.mockReturnValue(resolved(page(rows)))

    renderPanel({ totalAccessible: 3, currentRentalId: 'rental-2', nextRentalId: 'rental-3' })

    expect(screen.getAllByText('Out now').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Next booking').length).toBeGreaterThan(0)
  })

  it('shows a cancelled contract rather than dropping it', () => {
    useRentalList.mockReturnValue(
      resolved(page([entry({ id: 'rental-4', reference: 'R-0004', status: 'cancelled' })])),
    )

    renderPanel({ totalAccessible: 1 })

    expect(screen.getAllByText('Cancelled').length).toBeGreaterThan(0)
    expect(screen.getAllByText('R-0004').length).toBeGreaterThan(0)
  })
})

describe('the counts', () => {
  it('states the whole accessible history while nothing is filtered', () => {
    useRentalList.mockReturnValue(resolved(page([entry()], { total: 7, pageCount: 1 })))

    renderPanel({ totalAccessible: 7 })

    expect(screen.getByText(/7 in all/)).toBeInTheDocument()
  })

  it('separates the filtered count from the whole once a filter is on', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([entry()], { total: 1 })))

    renderPanel({ totalAccessible: 7 })

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Contract status'), 'completed')

    expect(screen.getByText('1 of 7 contracts match these filters.')).toBeInTheDocument()
  })

  it('names the current page separately from both', () => {
    useRentalList.mockReturnValue(resolved(page([entry()], { total: 24, page: 2, pageCount: 3 })))

    renderPanel({ totalAccessible: 24 })

    expect(screen.getByText(/Page 2 of 3 · 24 contracts/)).toBeInTheDocument()
  })
})

describe('the query the panel actually runs', () => {
  it('asks only for this vehicle, every status, newest first', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    expect(useRentalList).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicleId: VEHICLE,
        status: 'all',
        sort: 'starting_desc',
        page: 1,
        pageSize: VEHICLE_HISTORY_PAGE_SIZE,
      }),
    )
  })

  it('sends the chosen status to the server rather than filtering the page', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Contract status'), 'cancelled')

    expect(useRentalList).toHaveBeenLastCalledWith(
      expect.objectContaining({ vehicleId: VEHICLE, status: 'cancelled' }),
    )
  })

  it('sends a date range as bounds on the scheduled collection', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.type(screen.getByLabelText('Collected from'), '2026-02-01')

    expect(useRentalList).toHaveBeenLastCalledWith(
      expect.objectContaining({ startsFrom: '2026-02-01' }),
    )
  })

  it('sends a search term, and returns to the first page when it changes', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([entry()], { total: 24, page: 3, pageCount: 3 })))

    renderPanel({ totalAccessible: 24 })

    await user.type(screen.getByLabelText('Search this vehicle’s contracts'), 'R-0001')

    // The field is debounced, so the term reaches the query a moment after the
    // last keystroke rather than on every one of them.
    await waitFor(() =>
      expect(useRentalList).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'R-0001', page: 1 }),
      ),
    )
  })

  it('pages the server rather than loading the history into the browser', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([entry()], { total: 24, page: 1, pageCount: 3 })))

    renderPanel({ totalAccessible: 24 })

    await user.click(screen.getByRole('button', { name: /Next/ }))

    expect(useRentalList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
  })
})

describe('when the filters match nothing', () => {
  it('says so, and offers the way back, instead of claiming the vehicle has no history', async () => {
    const user = userEvent.setup()
    useRentalList.mockReturnValue(resolved(page([])))

    renderPanel({ totalAccessible: 7 })

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Contract status'), 'draft')

    expect(screen.getByText('No contracts match these filters')).toBeInTheDocument()
    expect(screen.queryByText('No contracts yet')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show the whole history' }))
    expect(useRentalList).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'all' }))
  })
})

describe('while it is loading, and when it fails', () => {
  it('shows placeholder rows rather than an empty history', () => {
    useRentalList.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })

    renderPanel({ totalAccessible: 3 })

    expect(screen.queryByText('No contracts yet')).not.toBeInTheDocument()
  })

  it('says the contracts could not be read, and offers to try again', async () => {
    const user = userEvent.setup()
    const refetch = vi.fn()
    useRentalList.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error('network down'),
      refetch,
    })

    renderPanel({ totalAccessible: 3 })

    expect(screen.getByText('This vehicle’s contracts could not be loaded')).toBeInTheDocument()
    // Never an empty history: an unread list and an empty one are different
    // answers, and only one of them is about the vehicle.
    expect(screen.queryByText('No contracts yet')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
  })
})

describe('the table itself', () => {
  it('names its columns, so the history is readable without colour or position', () => {
    useRentalList.mockReturnValue(resolved(page([entry()])))

    renderPanel({ totalAccessible: 1 })

    const table = screen.getByRole('table')
    for (const column of ['Contract', 'Renter', 'Scheduled', 'Total', 'Payment']) {
      expect(within(table).getByRole('columnheader', { name: column })).toBeInTheDocument()
    }
  })
})
