import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { VehicleFleetEntry } from '@/types/database'

const availability = vi.hoisted(() => ({ data: [] as string[], isPending: false }))
const fleet = vi.hoisted(() => ({
  data: { rows: [] as VehicleFleetEntry[], count: 0 },
  isPending: false,
}))

vi.mock('../queries', () => ({ useAvailableVehicles: () => availability }))
vi.mock('@/features/vehicles/queries', () => ({ useVehicleList: () => fleet }))

const { VehiclePicker } = await import('./VehiclePicker')

/**
 * RC-UAT-013 and the gap the last handback named.
 *
 * The category filters in reservation selection and availability search were
 * deployed to staging with NO AUTOMATED ASSERTION of any kind. The previous
 * engineering handback said so in those words and asked the owner to look
 * harder at them during UAT. Owner UAT then passed them on a sample, which is
 * evidence about five vehicles rather than about the rule.
 *
 * THE RULE IS THAT THE FILTER NARROWS AND NEVER WIDENS. Availability is
 * decided by `vehicles_available_between` — one function, called by both
 * screens with the same arguments — and the category filter is applied to
 * what it returned. A filter that could add a vehicle would be a second
 * availability engine wearing a dropdown, and the one on screen would be the
 * one staff believed.
 */

function vehicle(
  id: string,
  make: string,
  model: string,
  overrides: Partial<VehicleFleetEntry> = {},
): VehicleFleetEntry {
  return {
    vehicle_id: id,
    organization_id: 'org-1',
    make,
    model,
    registration_plate: id.toUpperCase(),
    category_id: null,
    category_name: null,
    category_display_order: null,
    archived_at: null,
    daily_rate_minor: 6_500,
    currency: 'USD',
    ...(overrides as object),
  } as VehicleFleetEntry
}

const ELANTRA = vehicle('elantra', 'Hyundai', 'Elantra', {
  category_id: 'cat-economy',
  category_name: 'Economy',
  category_display_order: 10,
})
const COROLLA = vehicle('corolla', 'Toyota', 'Corolla', {
  category_id: 'cat-economy',
  category_name: 'Economy',
  category_display_order: 10,
})
const CHEROKEE = vehicle('cherokee', 'Jeep', 'Grand Cherokee', {
  category_id: 'cat-suv',
  category_name: 'SUV',
  category_display_order: 20,
})
const SENTRA = vehicle('sentra', 'Nissan', 'Sentra', {
  category_id: 'cat-economy',
  category_name: 'Economy',
  category_display_order: 10,
})
const UNCLASSED = vehicle('unclassed', 'Fiat', 'Panda')

function renderPicker() {
  return render(
    <MemoryRouter>
      <VehiclePicker
        from="2026-12-29T09:00:00.000Z"
        to="2027-01-01T09:00:00.000Z"
        selectedId={null}
        onSelect={vi.fn()}
        locale="en-US"
      />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  availability.data = []
  availability.isPending = false
  fleet.data = { rows: [], count: 0 }
  fleet.isPending = false
})

describe('the category filter in reservation selection', () => {
  it('offers only vehicles availability already returned', () => {
    fleet.data = { rows: [ELANTRA, COROLLA, CHEROKEE, SENTRA], count: 4 }
    // The desk's Nissan Sentra is in the fleet and is NOT free for these
    // dates. It must not appear, with or without a filter.
    availability.data = ['elantra', 'corolla', 'cherokee']
    renderPicker()

    expect(screen.getByText(/Elantra/)).toBeInTheDocument()
    expect(screen.getByText(/Corolla/)).toBeInTheDocument()
    expect(screen.getByText(/Cherokee/)).toBeInTheDocument()
    expect(screen.queryByText(/Sentra/)).not.toBeInTheDocument()
  })

  it('narrows to one category, and never beyond what was free', async () => {
    const user = userEvent.setup()
    fleet.data = { rows: [ELANTRA, COROLLA, CHEROKEE, SENTRA], count: 4 }
    availability.data = ['elantra', 'corolla', 'cherokee']
    renderPicker()

    await user.selectOptions(screen.getByLabelText(/Category/), 'cat-economy')

    expect(screen.getByText(/Elantra/)).toBeInTheDocument()
    expect(screen.getByText(/Corolla/)).toBeInTheDocument()
    expect(screen.queryByText(/Cherokee/)).not.toBeInTheDocument()
    // THE ASSERTION THAT MATTERS. The Sentra is Economy and unavailable.
    // Choosing Economy must not bring it back.
    expect(screen.queryByText(/Sentra/)).not.toBeInTheDocument()
  })

  it('offers only the categories that actually have something free', () => {
    fleet.data = { rows: [ELANTRA, CHEROKEE, SENTRA], count: 3 }
    availability.data = ['elantra', 'cherokee']
    renderPicker()

    const select = within(screen.getByLabelText(/Category/))
    expect(select.getByRole('option', { name: 'Any category' })).toBeInTheDocument()
    expect(select.getByRole('option', { name: 'Economy' })).toBeInTheDocument()
    expect(select.getByRole('option', { name: 'SUV' })).toBeInTheDocument()
  })

  it('offers Uncategorized as a real choice rather than hiding those vehicles', async () => {
    const user = userEvent.setup()
    fleet.data = { rows: [ELANTRA, UNCLASSED], count: 2 }
    availability.data = ['elantra', 'unclassed']
    renderPicker()

    expect(screen.getByText(/Panda/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/Category/), 'none')
    expect(screen.getByText(/Panda/)).toBeInTheDocument()
    expect(screen.queryByText(/Elantra/)).not.toBeInTheDocument()
  })

  it('returns everything free when the filter is cleared', async () => {
    const user = userEvent.setup()
    fleet.data = { rows: [ELANTRA, CHEROKEE], count: 2 }
    availability.data = ['elantra', 'cherokee']
    renderPicker()

    await user.selectOptions(screen.getByLabelText(/Category/), 'cat-suv')
    expect(screen.queryByText(/Elantra/)).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/Category/), '')
    expect(screen.getByText(/Elantra/)).toBeInTheDocument()
    expect(screen.getByText(/Cherokee/)).toBeInTheDocument()
  })

  it('never offers a retired vehicle, even one availability returned', () => {
    fleet.data = {
      rows: [ELANTRA, vehicle('retired', 'Opel', 'Astra', { archived_at: '2026-01-01T00:00:00Z' })],
      count: 2,
    }
    availability.data = ['elantra', 'retired']
    renderPicker()

    expect(screen.queryByText(/Astra/)).not.toBeInTheDocument()
  })

  it('says nothing in that category is free, rather than showing an empty list', async () => {
    /*
     * The SUV is in the fleet and is not free, so SUV is not among the
     * categories offered. Economy and Uncategorized are. Choosing
     * Uncategorized when the only free uncategorized car has just been taken
     * must explain itself rather than render an empty panel.
     */
    const user = userEvent.setup()
    fleet.data = { rows: [ELANTRA, UNCLASSED], count: 2 }
    availability.data = ['elantra', 'unclassed']
    const view = renderPicker()

    await user.selectOptions(screen.getByLabelText(/Category/), 'none')
    expect(screen.getByText(/Panda/)).toBeInTheDocument()

    // The uncategorized car is taken between one render and the next.
    availability.data = ['elantra']
    view.rerender(
      <MemoryRouter>
        <VehiclePicker
          from="2026-12-29T09:00:00.000Z"
          to="2027-01-01T09:00:00.000Z"
          selectedId={null}
          onSelect={vi.fn()}
          locale="en-US"
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Nothing in that category is free for these dates')).toBeInTheDocument()
    expect(
      screen.getByText(/Choose "Any category" to see everything that is free/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Panda/)).not.toBeInTheDocument()
  })

  it('offers no filter at all when there is only one category to choose', () => {
    fleet.data = { rows: [ELANTRA, COROLLA], count: 2 }
    availability.data = ['elantra', 'corolla']
    renderPicker()

    // A dropdown with one option is furniture, not a choice.
    expect(screen.queryByLabelText(/Category/)).not.toBeInTheDocument()
    expect(screen.getByText(/Elantra/)).toBeInTheDocument()
    expect(screen.getByText(/Corolla/)).toBeInTheDocument()
  })
})
