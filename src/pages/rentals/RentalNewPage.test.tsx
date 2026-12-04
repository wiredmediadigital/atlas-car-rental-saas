import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { VehicleFleetEntry } from '@/types/database'

import { RentalNewPage } from './RentalNewPage'

/**
 * The booking wizard, driven.
 *
 * WHY THIS EXISTS. Every figure in the pricing arithmetic was right, every
 * database test passed, and the owner still could not confirm a reservation:
 * the fault was in the PAYLOAD the wizard assembled, which nothing exercised.
 * "The arithmetic is tested" and "the booking works" turned out to be
 * different claims. These drive the real component and read what it submits.
 *
 * The two sequences below are the two faults. Switching from a vehicle hired
 * by the day to one hired on a starting charge used to leave the first
 * vehicle's day rate in the payload — invisible, because a starting-charge
 * hire renders no day-rate box — and the contract refused the booking.
 * Switching between two vehicles on the same model used to reload nothing at
 * all, and priced the second vehicle at the first one's rates.
 */

const state = vi.hoisted(() => ({
  created: null as Record<string, unknown> | null,
  canNegotiate: true,
}))

const createRental = vi.hoisted(() => vi.fn())

vi.mock('@/features/rentals/queries', () => ({
  useCreateRental: () => ({ mutateAsync: createRental, isPending: false }),
  useAvailableVehicles: () => ({ data: [], isPending: false }),
  useDriverAvailability: (ids: string[]) => ({
    data: ids.map((id) => ({ customer_id: id, available: true })),
    isPending: false,
    isError: false,
  }),
  usePeriodConflicts: () => ({ data: [], isPending: false }),
}))

vi.mock('@/features/vehicles/queries', () => ({
  useVehicle: () => ({ data: undefined, isError: false }),
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({
    id: 'org-1',
    time_zone: 'UTC',
    locale: 'en-US',
    default_currency: 'USD',
  }),
  usePermission: () => state.canNegotiate,
}))

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useOrganizationSettings: () => ({
    data: { default_deposit_minor: 0, tax_rate_bps: 2000, tax_label: 'VAT' },
  }),
  useDistanceUnit: () => 'km',
  useComplianceOptions: () => ({ licenceRequired: false }),
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

/** A fleet of three, as plain buttons. The picker's own tests cover the picker. */
const FLEET: VehicleFleetEntry[] = [
  {
    vehicle_id: 'car-cheap',
    make: 'Mazda',
    model: 'Mazda3',
    registration_plate: 'DEMO-009',
    currency: 'USD',
    pricing_model: 'daily_distance',
    daily_rate_minor: 2_400,
    base_charge_minor: 0,
    distance_rate_minor: 195,
    included_distance: 0,
  } as unknown as VehicleFleetEntry,
  {
    vehicle_id: 'car-dear',
    make: 'Audi',
    model: 'A4',
    registration_plate: 'DEMO-010',
    currency: 'USD',
    pricing_model: 'daily_distance',
    daily_rate_minor: 9_000,
    base_charge_minor: 0,
    distance_rate_minor: 300,
    included_distance: 0,
  } as unknown as VehicleFleetEntry,
  {
    vehicle_id: 'van',
    make: 'Ford',
    model: 'Transit',
    registration_plate: 'DEMO-100',
    currency: 'USD',
    pricing_model: 'base_distance',
    daily_rate_minor: 0,
    base_charge_minor: 2_500,
    distance_rate_minor: 109,
    included_distance: 0,
  } as unknown as VehicleFleetEntry,
]

vi.mock('@/features/rentals/components/VehiclePicker', () => ({
  VehiclePicker: ({ onSelect }: { onSelect: (vehicle: VehicleFleetEntry) => void }) => (
    <div>
      {FLEET.map((entry) => (
        <button key={entry.vehicle_id} type="button" onClick={() => onSelect(entry)}>
          Choose {entry.registration_plate}
        </button>
      ))}
    </div>
  ),
}))

vi.mock('@/features/rentals/components/CustomerPicker', () => ({
  CustomerPicker: ({ onSelect }: { onSelect: (customer: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onSelect({ customer_id: 'cust-1', display_name: 'Mark John' })}
    >
      Choose Mark John
    </button>
  ),
}))

vi.mock('@/features/rentals/components/AddChargeForm', () => ({
  AddChargeForm: () => null,
}))

beforeEach(() => {
  state.created = null
  state.canNegotiate = true
  createRental.mockReset()
  createRental.mockImplementation((input: Record<string, unknown>) => {
    state.created = input
    return Promise.resolve({ id: 'rental-1' })
  })
})

function open() {
  return render(
    <MemoryRouter>
      <RentalNewPage />
    </MemoryRouter>,
  )
}

/** Walks the wizard to Pricing, having chosen `plate` along the way. */
async function reachPricing(user: ReturnType<typeof userEvent.setup>, ...plates: string[]) {
  open()
  await user.click(screen.getByRole('button', { name: 'Continue' }))

  for (const plate of plates) {
    await user.click(screen.getByRole('button', { name: `Choose ${plate}` }))
  }
  await user.click(screen.getByRole('button', { name: 'Continue' }))

  /*
   * Renter first, then the driver if the wizard still asks. It usually does
   * not: the renter is offered as the primary driver when they are free,
   * which is the convenience the page is built around.
   */
  const pickers = () => screen.queryAllByRole('button', { name: 'Choose Mark John' })
  await user.click(pickers()[0]!)
  const remaining = pickers()
  if (remaining.length > 0) await user.click(remaining[0]!)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}

describe('the pricing the wizard inherits', () => {
  it('shows the chosen vehicle own terms, not a form to retype them', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')

    expect(screen.getByText('Daily rate, plus distance')).toBeInTheDocument()
    // Twice: in the pricing panel, and on the chosen-vehicle card beside it.
    expect(screen.getAllByText(/\$24\.00\/day \+ \$1\.95\/km/).length).toBeGreaterThan(0)
    // No rate boxes until somebody deliberately negotiates.
    expect(screen.queryByLabelText(/Daily rate/)).not.toBeInTheDocument()
  })

  it('reloads the whole price list when the vehicle changes model', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009', 'DEMO-100')

    expect(screen.getByText('Starting charge, plus distance')).toBeInTheDocument()
    expect(screen.getAllByText(/\$25\.00 starting charge \+ \$1\.09\/km/).length).toBeGreaterThan(0)
  })

  it('reloads it when the vehicle keeps the same model', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009', 'DEMO-010')

    // The defect: these two are indistinguishable to a reload keyed on the
    // model, and the second was priced at the first one's rates.
    expect(screen.getAllByText(/\$90\.00\/day \+ \$3\.00\/km/).length).toBeGreaterThan(0)
  })
})

describe('what the wizard submits', () => {
  async function bookVan(user: ReturnType<typeof userEvent.setup>, ...plates: string[]) {
    await reachPricing(user, ...plates)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
  }

  it('sends no day rate for a hire priced on a starting charge', async () => {
    const user = userEvent.setup()
    // The sequence the owner hit: a day-rate car first, then the van.
    await bookVan(user, 'DEMO-009', 'DEMO-100')

    expect(state.created).toMatchObject({
      pricingModel: 'base_distance',
      dailyRateMinor: 0,
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
      includedDistance: 0,
    })
  })

  it('sends the second vehicle own rates, not the first one', async () => {
    const user = userEvent.setup()
    await bookVan(user, 'DEMO-009', 'DEMO-010')

    expect(state.created).toMatchObject({
      pricingModel: 'daily_distance',
      dailyRateMinor: 9_000,
      distanceRateMinor: 300,
    })
  })

  it('sends a key, so a retry is the same booking', async () => {
    const user = userEvent.setup()
    await bookVan(user, 'DEMO-100')

    expect(typeof state.created?.idempotencyKey).toBe('string')
    expect(String(state.created?.idempotencyKey)).toHaveLength(36)
  })

  it('sends no hire charge: that is the database to work out', async () => {
    const user = userEvent.setup()
    await bookVan(user, 'DEMO-100')

    expect(state.created?.lines).toEqual([])
  })
})

describe('negotiating a rate', () => {
  it('is offered to a manager and not to the desk', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    expect(
      screen.getByRole('button', { name: 'Override pricing for this rental' }),
    ).toBeInTheDocument()
  })

  it('is not offered when the permission is absent', async () => {
    state.canNegotiate = false
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    expect(
      screen.queryByRole('button', { name: 'Override pricing for this rental' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/A manager can agree a different price/)).toBeInTheDocument()
  })

  it('opens only the boxes the model uses, and says so is negotiated', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.click(screen.getByRole('button', { name: 'Override pricing for this rental' }))

    const panel = screen.getByText('Negotiated pricing for this rental').closest('div')!
    expect(within(panel).getByLabelText(/Daily rate/)).toBeInTheDocument()
    expect(within(panel).queryByLabelText(/Starting charge/)).not.toBeInTheDocument()
  })

  it('puts the vehicle own rates back, on request', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.click(screen.getByRole('button', { name: 'Override pricing for this rental' }))

    const field = screen.getByLabelText(/Daily rate/)
    await user.clear(field)
    await user.type(field, '20')
    expect(screen.getByText('Negotiated for this rental')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset to vehicle pricing' }))
    expect(screen.queryByText('Negotiated for this rental')).not.toBeInTheDocument()
    // Twice: in the pricing panel, and on the chosen-vehicle card beside it.
    expect(screen.getAllByText(/\$24\.00\/day \+ \$1\.95\/km/).length).toBeGreaterThan(0)
  })
})

describe('a hire that bills its estimate up front', () => {
  it('will not be confirmed without one, and says why', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByRole('button', { name: /Confirm reservation/ })).toBeDisabled()
    expect(screen.getByText(/This hire needs an estimated distance/)).toBeInTheDocument()
  })

  it('accepts a deliberate zero', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.type(screen.getByLabelText(/Estimated distance/), '0')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByRole('button', { name: /Confirm reservation/ })).toBeEnabled()
  })

  it('does not ask a starting-charge hire for one before confirming', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-100')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByRole('button', { name: /Confirm reservation/ })).toBeEnabled()
  })
})
