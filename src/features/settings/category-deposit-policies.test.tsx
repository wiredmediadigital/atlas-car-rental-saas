import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import { CategoryDepositPolicies } from './components/CategoryDepositPolicies'

const setVehicleCategoryDeposit = vi.hoisted(() => vi.fn())
const useVehicleCategories = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())

vi.mock('@/features/vehicles/categories', () => ({ setVehicleCategoryDeposit }))
vi.mock('@/features/vehicles/queries', () => ({
  useVehicleCategories,
  vehicleKeys: { categories: (id: string) => ['vehicles', id, 'categories'] },
}))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))

/** The agency's own categories, never a worked example. */
const CATEGORIES = [
  {
    id: 'cat-economy',
    name: 'Economy',
    code: null,
    description: null,
    image_path: null,
    display_order: 0,
    archived_at: null,
    vehicle_count: 4,
    active_vehicle_count: 4,
    deposit_minor: 25_000,
    effective_deposit_minor: 25_000,
  },
  {
    id: 'cat-suv',
    name: 'Premium SUV',
    code: null,
    description: null,
    image_path: null,
    display_order: 1,
    archived_at: null,
    vehicle_count: 1,
    active_vehicle_count: 1,
    deposit_minor: null,
    effective_deposit_minor: 50_000,
  },
]

function renderPolicies({ canEdit = true, categories = CATEGORIES } = {}) {
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  useVehicleCategories.mockReturnValue({ data: categories, isPending: false })
  setVehicleCategoryDeposit.mockResolvedValue({})

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <CategoryDepositPolicies canEdit={canEdit} agencyDefaultMinor={50_000} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('category deposit policies', () => {
  it('lists the agency own categories rather than any worked example', () => {
    renderPolicies()

    expect(screen.getByText('Economy')).toBeInTheDocument()
    expect(screen.getByText('Premium SUV')).toBeInTheDocument()
  })

  it('shows an inherited category as inheriting, with the figure it inherits', () => {
    renderPolicies()

    expect(screen.getByText(/inherited €500\.00/i)).toBeInTheDocument()
  })

  it('shows a configured category as set here', () => {
    renderPolicies()

    expect(screen.getByText(/set here/i)).toBeInTheDocument()
  })

  it('leaves an inherited box empty rather than showing a zero', () => {
    renderPolicies()

    // The defect this guards against: rendering `?? 0` would put "0.00" in the
    // box and the next save would write an explicit zero deposit.
    expect(screen.getByLabelText(/premium suv deposit/i)).toHaveValue('')
  })

  it('shows the effective amount for every category', () => {
    renderPolicies()

    // One line per category, so there are as many as there are categories.
    expect(screen.getAllByText(/effective/i)).toHaveLength(2)
    expect(screen.getAllByText(/€250\.00|€500\.00/).length).toBeGreaterThan(0)
  })

  /*
   * The distinction the whole feature rests on. Clearing the box must send
   * null, and typing 0 must send 0. A single `parseMoneyToMinor('') ?? 0`
   * anywhere in this path collapses the two.
   */
  it('sends null when an override is cleared, restoring inheritance', async () => {
    renderPolicies()
    const user = userEvent.setup()
    const box = screen.getByLabelText(/economy deposit/i)

    await user.clear(box)
    await user.tab()

    await waitFor(() => expect(setVehicleCategoryDeposit).toHaveBeenCalledWith('cat-economy', null))
  })

  it('sends zero when zero is typed, which is not the same thing', async () => {
    renderPolicies()
    const user = userEvent.setup()
    const box = screen.getByLabelText(/premium suv deposit/i)

    await user.type(box, '0')
    await user.tab()

    await waitFor(() => expect(setVehicleCategoryDeposit).toHaveBeenCalledWith('cat-suv', 0))
  })

  it('sends an explicit amount in minor units', async () => {
    renderPolicies()
    const user = userEvent.setup()
    const box = screen.getByLabelText(/premium suv deposit/i)

    await user.type(box, '1000')
    await user.tab()

    await waitFor(() => expect(setVehicleCategoryDeposit).toHaveBeenCalledWith('cat-suv', 100_000))
  })

  it('offers Clear only where there is an override to clear', () => {
    renderPolicies()

    // Economy is configured, Premium SUV inherits.
    expect(screen.getAllByRole('button', { name: /clear/i })).toHaveLength(1)
  })

  it('refuses an unreadable amount without sending anything', async () => {
    renderPolicies()
    const user = userEvent.setup()
    const box = screen.getByLabelText(/premium suv deposit/i)

    await user.type(box, 'abc')
    await user.tab()

    expect(await screen.findByText(/enter a deposit amount/i)).toBeInTheDocument()
    expect(setVehicleCategoryDeposit).not.toHaveBeenCalled()
  })

  it('does not send on blur when nothing was edited', async () => {
    renderPolicies()
    const user = userEvent.setup()

    await user.click(screen.getByLabelText(/economy deposit/i))
    await user.tab()

    expect(setVehicleCategoryDeposit).not.toHaveBeenCalled()
  })

  it('is read-only without permission', () => {
    renderPolicies({ canEdit: false })

    expect(screen.getByLabelText(/economy deposit/i)).toBeDisabled()
    expect(screen.queryByRole('button', { name: /clear/i })).not.toBeInTheDocument()
  })

  it('says so when the agency has no categories, rather than inventing some', () => {
    renderPolicies({ categories: [] })

    expect(screen.getByText(/no vehicle categories yet/i)).toBeInTheDocument()
  })
})
