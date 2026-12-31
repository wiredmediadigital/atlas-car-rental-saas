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
  taxes: [] as { tax_id: string; display_name: string; rate_ppm: number; archived_at: null }[],
  products: [] as Record<string, unknown>[],
  defaultDepositMinor: 0,
}))

const createRental = vi.hoisted(() => vi.fn())

vi.mock('@/features/rentals/queries', () => ({
  useCreateRental: () => ({ mutateAsync: createRental, isPending: false }),
  useOptionalProducts: () => ({ data: state.products, isLoading: false, isError: false }),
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
  /*
   * RD-2. Undefined data makes the page fall back to the agency default,
   * which is what these tests have always exercised, so every existing
   * expectation about the deposit still means what it meant.
   */
  useResolvedDeposit: () => ({ data: undefined, isPending: false, isError: false }),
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

vi.mock('@/features/taxes/queries', () => ({
  useOrganizationTaxes: () => ({ data: state.taxes, isLoading: false, isError: false }),
}))

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useOrganizationSettings: () => ({
    data: {
      default_deposit_minor: state.defaultDepositMinor,
      tax_rate_bps: 2000,
      tax_label: 'VAT',
    },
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

/*
 * W2-F05 and W2-F06. The advisory reads customers.eligibility_state through
 * its own query; what this file is about is where the wizard puts it, so the
 * component is stubbed here and exercised properly in
 * rental-eligibility-advisory.test.tsx.
 */
vi.mock('@/features/customers/components/RentalEligibilityAdvisory', () => ({
  RentalEligibilityAdvisory: ({
    people,
    stage,
  }: {
    people: readonly { id: string; name: string; role: string }[]
    stage: string
  }) => (
    <div data-testid={`eligibility-advisory-${stage}`}>
      {people.map((person) => `${person.name}:${person.role}`).join('|')}
    </div>
  ),
}))

beforeEach(() => {
  state.created = null
  state.defaultDepositMinor = 0
  state.canNegotiate = true
  state.products = []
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

/**
 * UAT-003, reproduced as the owner met it.
 *
 * WHY THESE FIXTURES ARE SHAPED LIKE THIS. Every other fixture in this file
 * is an object literal cast through `as unknown as VehicleFleetEntry`, with
 * all five pricing fields present — which is precisely why 5,228 tests passed
 * while the product priced a $30 vehicle at nought. `public.vehicle_fleet`
 * returned no `pricing_model`, `base_charge_minor`, `distance_rate_minor` or
 * `included_distance` at all, and the cast asserted they were there.
 *
 * `BROKEN_ROW` is what the view actually returned. `OWNER_ROW` is DEMO-009 as
 * the database holds it: $30 a day, daily model.
 */
const BROKEN_ROW = {
  vehicle_id: 'car-broken',
  make: 'Mazda',
  model: 'Mazda3',
  registration_plate: 'DEMO-BROKEN',
  currency: 'USD',
  daily_rate_minor: 3_000,
  // pricing_model, base_charge_minor, distance_rate_minor and
  // included_distance are absent, exactly as the view left them.
} as unknown as VehicleFleetEntry

const OWNER_ROW = {
  vehicle_id: 'car-owner',
  make: 'Mazda',
  model: 'Mazda3',
  registration_plate: 'DEMO-OWNER',
  currency: 'USD',
  pricing_model: 'daily',
  daily_rate_minor: 3_000,
  base_charge_minor: 0,
  distance_rate_minor: 0,
  included_distance: 0,
} as unknown as VehicleFleetEntry

describe('a vehicle whose pricing could not be read', () => {
  it('refuses to quote it, instead of quoting nothing', async () => {
    const user = userEvent.setup()
    FLEET.push(BROKEN_ROW)
    try {
      await reachPricing(user, 'DEMO-BROKEN')

      /*
       * The defect was silence. The row had a $30 day rate; the normaliser
       * cleared it because the model was missing, and a three-day booking
       * persisted costing nothing.
       */
      /*
       * The point is not that no nought appears anywhere — a cleared rate
       * shows a subtotal of nothing, and that is honest. The point is that it
       * is no longer SILENT: the desk is told why, on the step where they
       * chose the vehicle, and the chosen-vehicle card refuses to describe a
       * price it does not have.
       */
      expect(screen.getByText(/pricing could not be read/i)).toBeInTheDocument()
      expect(screen.getByText('Pricing unavailable')).toBeInTheDocument()
    } finally {
      FLEET.pop()
    }
  })

  it('will not let it be saved as a draft or confirmed', async () => {
    const user = userEvent.setup()
    FLEET.push(BROKEN_ROW)
    try {
      await reachPricing(user, 'DEMO-BROKEN')
      await user.click(screen.getByRole('button', { name: 'Continue' }))

      // A draft that persists at nought is the defect too: RNT-2026-00010 is
      // a draft.
      expect(screen.getByRole('button', { name: /Save as draft/i })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Confirm reservation/i })).toBeDisabled()
      expect(createRental).not.toHaveBeenCalled()
    } finally {
      FLEET.pop()
    }
  })
})

describe('the owner’s own figures', () => {
  it('quotes $30 a day over three days, not nothing', async () => {
    const user = userEvent.setup()
    FLEET.push(OWNER_ROW)
    try {
      await reachPricing(user, 'DEMO-OWNER')

      expect(screen.queryByText(/pricing could not be read/i)).not.toBeInTheDocument()
      // The inherited rate is shown, which the owner reported missing.
      expect(screen.getAllByText(/\$30\.00\/day/).length).toBeGreaterThan(0)
    } finally {
      FLEET.pop()
    }
  })

  it('sends the inherited rate, so the rental cannot persist at nought', async () => {
    const user = userEvent.setup()
    FLEET.push(OWNER_ROW)
    try {
      await reachPricing(user, 'DEMO-OWNER')
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: /Save as draft/i }))

      expect(createRental).toHaveBeenCalledTimes(1)
      const sent = state.created as Record<string, unknown>
      // 3000 minor units, not 0. This is the figure RNT-2026-00010 lost.
      expect(sent.dailyRateMinor).toBe(3_000)
      expect(sent.pricingModel).toBe('daily')
    } finally {
      FLEET.pop()
    }
  })
})

describe('the pricing the wizard inherits', () => {
  it('labels base rental taxes as applying to the vehicle hire', async () => {
    const user = userEvent.setup()
    state.taxes = [{ tax_id: 'gst', display_name: 'GST', rate_ppm: 130_000, archived_at: null }]
    try {
      await reachPricing(user, 'DEMO-009')

      expect(screen.getByText('Base rental taxes')).toBeInTheDocument()
      expect(screen.getByText('Taxes applied to the vehicle hire.')).toBeInTheDocument()

      const selectors = screen.getAllByRole('checkbox', { name: /include in the tax base/i })
      expect(selectors).toHaveLength(1)
      expect(selectors[0]).toBeChecked()
      await user.click(selectors[0]!)
      expect(selectors[0]).not.toBeChecked()
    } finally {
      state.taxes = []
    }
  })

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

  it('uses the agency deposit default and does not offer a per-rental override at creation', async () => {
    /*
     * RD-2 renamed this field from "Default security deposit" to "Security
     * deposit", because it is no longer necessarily the agency default -- it
     * is whatever the policy hierarchy resolves for the chosen vehicle. The
     * behaviour asserted here is unchanged: with no resolved policy the page
     * falls back to the agency default, and creation still offers no
     * per-rental override.
     */
    state.defaultDepositMinor = 15_000
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')

    const defaultDeposit = screen.getByLabelText(/Security deposit/)
    expect(defaultDeposit).toHaveValue('$150.00')
    expect(defaultDeposit).toHaveAttribute('readonly')

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(state.created?.depositMinor).toBe(15_000)
  })

  it('submits a configured protection selection separately for server-side pricing', async () => {
    state.taxes = [{ tax_id: 'vat-id', display_name: 'VAT', rate_ppm: 200_000, archived_at: null }]
    state.products = [
      {
        id: 'protection-id',
        name: 'Vehicle Protection',
        description: null,
        charge_kind: 'insurance',
        lifecycle_class: 'full_duration_protection',
        unit_price_minor: 2500,
        currency: 'USD',
        pricing_basis: 'per_day',
        archived_at: null,
        tax_ids: ['vat-id'],
        tax_version_ids: ['vat-version'],
        tax_names: ['VAT'],
        tax_rates_ppm: [200_000],
      },
    ]
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    const protection = screen.getByRole('checkbox', { name: /Vehicle Protection/ })
    expect(protection).not.toBeChecked()
    await user.click(protection)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))

    expect(state.created?.lines).toEqual([])
    expect(state.created?.optionalProducts).toEqual([
      expect.objectContaining({
        productId: 'protection-id',
        quantity: 1,
        expectedPriceMinor: 2500,
        expectedTaxVersionIds: ['vat-version'],
      }),
    ])
    state.taxes = []
    state.products = []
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

/*
 * W2-F05 and W2-F06. The page had no reference to eligibility anywhere in its
 * 1,511 lines, so a Flagged customer was booked with no advisory and a
 * Restricted or Do-not-rent one was carried through the vehicle, the pricing
 * and the review before the server refused at confirmation.
 *
 * What is asserted here is placement and the set of people, which is this
 * page's business. Whether a Flagged customer gets an advisory and a
 * Do-not-rent one gets a refusal is the advisory's own business, and is
 * covered in rental-eligibility-advisory.test.tsx.
 */
describe('eligibility, while the booking is still being made', () => {
  it('shows the advisory at the People stage, as soon as somebody is chosen', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Choose DEMO-009' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    const advisory = screen.getByTestId('eligibility-advisory-selection')
    expect(advisory).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Choose Mark John' })[0]!)
    expect(screen.getByTestId('eligibility-advisory-selection').textContent).toContain(
      'Mark John:renter',
    )
  })

  it('shows it again on the last screen before the commitment', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByTestId('eligibility-advisory-review')).toBeInTheDocument()
  })

  it('does not name the same person twice when the renter is also the driver', async () => {
    const user = userEvent.setup()
    await reachPricing(user, 'DEMO-009')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    const text = screen.getByTestId('eligibility-advisory-review').textContent ?? ''
    expect(text.split('|').filter((entry) => entry.startsWith('Mark John'))).toHaveLength(1)
  })
})
