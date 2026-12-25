import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { VehicleReadings } from '@/features/vehicles/readings'

/**
 * The readings a desk sees, and the readings a desk records.
 *
 * These are two different things and this file exists because the dialog used
 * to blur them. The odometer box opened pre-filled with a historical reading,
 * so the fastest way through the dialog was to confirm a number nobody had
 * looked at; the percentage box showed a greyed-out "100", which on a screen
 * reads as a value already there. Both are gone. What was last written down is
 * shown as a note, and what is true now is typed -- or copied across
 * deliberately, and then still editable.
 *
 * Nothing here tests the database. The refusals the server makes are made
 * again on screen so the desk hears them before the round trip; the server
 * keeps making them.
 */

type Mutation = { mutateAsync: (input: CheckoutInput) => Promise<void>; isPending: boolean }
type CheckoutInput = {
  odometer: number
  fuelPercent: number | null
  notes: string | null
  at: string
  quoteId?: string
}
type PreviewInput = { enabled: boolean; odometer: number | null; reprice: boolean }

const { checkIn, checkOut, mutateAsync, preview } = vi.hoisted(() => ({
  checkIn: vi.fn<() => Mutation>(),
  checkOut: vi.fn<() => Mutation>(),
  mutateAsync: vi.fn<(input: CheckoutInput) => Promise<void>>(),
  preview: vi.fn<(input: PreviewInput) => unknown>(),
}))

vi.mock('../queries', () => ({
  useCheckInRental: () => checkIn(),
  useCheckOutRental: () => checkOut(),
  useDistanceReconciliation: () => ({ data: undefined, isPending: false }),
  useEarlyHandoverPreview: (input: PreviewInput) => preview(input),
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { HandoverDialog } from './HandoverDialog'

function readings(overrides: Partial<VehicleReadings> = {}): VehicleReadings {
  return {
    vehicleId: 'vehicle-1',
    organizationId: 'org-1',
    odometer: {
      value: 54_120,
      recordedAt: '2026-11-02T09:30:00.000Z',
      source: 'vehicle_record',
    },
    energyPercent: {
      value: 45,
      recordedAt: '2026-11-02T09:30:00.000Z',
      source: 'rental_return',
    },
    ...overrides,
  }
}

const QUOTE = {
  quote_id: 'quote-1',
  scheduled_start: '2099-12-17T09:00:00.000Z',
  actual_handover_at: '2099-12-16T09:00:00.000Z',
  original_billable_days: 3,
  revised_billable_days: 4,
  original_total_minor: 67_162,
  revised_total_minor: 69_000,
  original_base_hire_minor: 33_000,
  revised_base_hire_minor: 33_000,
  original_subtotal_minor: 50_000,
  revised_subtotal_minor: 52_000,
  original_tax_minor: 17_162,
  revised_tax_minor: 19_000,
  original_tax_facts: {
    components: [],
    total_tax_minor: 0,
    allocation_available: true,
    legacy: null,
  },
  revised_tax_facts: {
    components: [],
    total_tax_minor: 0,
    allocation_available: true,
    legacy: null,
  },
  original_settlement: {
    rental_charges_minor: 0,
    customer_credit_minor: 0,
    adjusted_obligation_minor: 0,
    payments_minor: 0,
    outstanding_minor: 0,
    available_customer_credit_minor: 0,
  },
  revised_settlement: {
    rental_charges_minor: 0,
    customer_credit_minor: 0,
    adjusted_obligation_minor: 0,
    payments_minor: 0,
    outstanding_minor: 0,
    available_customer_credit_minor: 0,
  },
  deposit_position: { held_minor: 0 },
  credit_note_tax_facts: [],
  invoice_guidance: null,
  current_invoice: null,
  protection_accepted: false,
  optional_products: [],
  original_optional_products: [],
}

type DialogProps = Partial<React.ComponentProps<typeof HandoverDialog>>

function renderDialog(props: DialogProps = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <HandoverDialog
        open
        onOpenChange={vi.fn()}
        rentalId="rental-1"
        phase="pickup"
        timeZone="UTC"
        distanceUnit="km"
        currentOdometer={null}
        fuelType="petrol"
        locale="en-US"
        currency="USD"
        startsAt="2026-01-17T09:00:00.000Z"
        currentDailyRateMinor={11_000}
        {...props}
      />
    </QueryClientProvider>,
  )
}

/**
 * Answer the protection question so a test about readings can reach them.
 *
 * Every hand-over carries a decision now, and the button stays disabled until
 * one is made -- deliberately, so nobody hands a vehicle over without asking.
 * These fixtures configure no protection package, so "not offered" is both the
 * only answer available and the honest one for a test about odometers.
 */
async function recordProtection(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/customer.s decision/i), 'not_applicable')
}

beforeEach(() => {
  mutateAsync.mockReset()
  mutateAsync.mockResolvedValue(undefined)
  checkOut.mockReturnValue({ mutateAsync, isPending: false })
  checkIn.mockReturnValue({ mutateAsync, isPending: false })
  preview.mockImplementation((input: PreviewInput) => ({
    data: input.enabled && input.odometer !== null ? QUOTE : undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn().mockResolvedValue({ data: QUOTE }),
  }))
})

// -----------------------------------------------------------------------------
// §21-13, §21-17: what the dialog opens with
// -----------------------------------------------------------------------------

describe('a check-out opens with the readings shown and the boxes empty', () => {
  it('shows the last recorded readings as a reference, not as inputs', () => {
    renderDialog({ readings: readings() })

    const reference = screen.getByRole('region', { name: 'Last recorded readings' })
    expect(within(reference).getByText('54,120 km')).toBeInTheDocument()
    expect(within(reference).getByText('45%')).toBeInTheDocument()

    // And the boxes the desk types into are empty, so nothing historical can be
    // confirmed by somebody who did not look at the vehicle.
    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('')
    expect(screen.getByLabelText(/Fuel \(%\)/)).toHaveValue('')
  })

  it('offers no 100% default or placeholder on the percentage box', () => {
    // It used to carry placeholder="100". A greyed-out 100 reads as a full
    // tank already recorded; an unrecorded percentage is saved as null.
    renderDialog({ readings: readings() })

    const fuel = screen.getByLabelText(/Fuel \(%\)/)
    expect(fuel).not.toHaveAttribute('placeholder')
    expect(fuel).toHaveValue('')
  })

  it('refuses to submit a historical reading nobody re-entered', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await recordProtection(user)
    await user.click(screen.getByRole('button', { name: 'Hand over' }))

    expect(mutateAsync).not.toHaveBeenCalled()
    expect(await screen.findByText('Record the odometer reading.')).toBeInTheDocument()
  })

  it('still records a hand-over the desk actually typed', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54200')
    await user.type(screen.getByLabelText(/Fuel \(%\)/), '80')
    await recordProtection(user)
    await user.click(screen.getByRole('button', { name: 'Hand over' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ odometer: 54_200, fuelPercent: 80 }),
      ),
    )
  })

  it('records a reading with no percentage as no percentage', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54200')
    await recordProtection(user)
    await user.click(screen.getByRole('button', { name: 'Hand over' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ fuelPercent: null })),
    )
  })
})

// -----------------------------------------------------------------------------
// §21-9, §21-10: absent and zero readings in the reference panel
// -----------------------------------------------------------------------------

describe('what the reference panel says about readings it does not have', () => {
  it('says a missing percentage is not recorded rather than showing a number', () => {
    renderDialog({
      readings: readings({ energyPercent: { value: null, recordedAt: null, source: null } }),
    })

    const reference = screen.getByRole('region', { name: 'Last recorded readings' })
    expect(within(reference).getByText('Not recorded')).toBeInTheDocument()
    expect(within(reference).queryByText('100%')).not.toBeInTheDocument()
    expect(within(reference).queryByText('0%')).not.toBeInTheDocument()
  })

  it('shows a recorded 0% as 0%', () => {
    renderDialog({
      readings: readings({
        energyPercent: {
          value: 0,
          recordedAt: '2026-11-02T09:30:00.000Z',
          source: 'rental_return',
        },
      }),
    })

    const reference = screen.getByRole('region', { name: 'Last recorded readings' })
    expect(within(reference).getByText('0%')).toBeInTheDocument()
    expect(within(reference).queryByText('Not recorded')).not.toBeInTheDocument()
  })

  it('tells the desk to look at the vehicle when the readings could not be loaded', () => {
    renderDialog({ readings: null, readingsUnavailable: true })

    expect(screen.getByText('Previous readings are unavailable')).toBeInTheDocument()
  })
})

// -----------------------------------------------------------------------------
// §21-11, §21-12: using the last recorded readings
// -----------------------------------------------------------------------------

describe('using the last recorded readings', () => {
  it('is not offered when there is nothing recorded to use', () => {
    renderDialog({ readings: null })

    expect(screen.queryByRole('button', { name: 'Use last recorded readings' })).toBeNull()
  })

  it('copies only the values that exist and leaves the rest empty', async () => {
    const user = userEvent.setup()
    renderDialog({
      readings: readings({ energyPercent: { value: null, recordedAt: null, source: null } }),
    })

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))

    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('54120')
    // Nothing was recorded, so nothing is filled in. An unavailable reading is
    // left for somebody to go and take.
    expect(screen.getByLabelText(/Fuel \(%\)/)).toHaveValue('')
  })

  it('copies a recorded 0% rather than treating it as nothing to copy', async () => {
    const user = userEvent.setup()
    renderDialog({
      readings: readings({
        energyPercent: {
          value: 0,
          recordedAt: '2026-11-02T09:30:00.000Z',
          source: 'rental_return',
        },
      }),
    })

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))

    expect(screen.getByLabelText(/Fuel \(%\)/)).toHaveValue('0')
  })

  it('leaves copied readings editable, and saves the edit', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))
    const odometer = screen.getByLabelText(/Odometer \(km\)/)
    await user.clear(odometer)
    await user.type(odometer, '54999')

    await recordProtection(user)
    await user.click(screen.getByRole('button', { name: 'Hand over' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ odometer: 54_999 })),
    )
  })

  it('does not overwrite a reading already typed without a second, deliberate press', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54777')
    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))

    // Still what the desk typed. The copy asks first.
    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('54777')
    expect(screen.getByText(/would replace what you have already typed/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Keep what I typed' }))
    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('54777')

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))
    await user.click(screen.getByRole('button', { name: 'Replace what I typed' }))
    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('54120')
  })
})

// -----------------------------------------------------------------------------
// §21-14: invalid actual readings
// -----------------------------------------------------------------------------

describe('an actual reading the server would refuse', () => {
  it('says so before the round trip when the odometer goes backwards', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54000')

    expect(
      await screen.findByText(/below the vehicle's last recorded mileage of 54,120 km/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
  })

  it('refuses a percentage outside 0-100', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54200')
    await user.type(screen.getByLabelText(/Fuel \(%\)/), '120')

    expect(
      await screen.findByText('Enter a whole percentage between 0 and 100, or leave it empty.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
  })

  it('accepts a percentage that fell since the last reading', async () => {
    // A tank empties and a battery discharges. There is no monotonic rule on a
    // percentage and this makes sure nobody adds one.
    const user = userEvent.setup()
    renderDialog({ readings: readings() })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54200')
    await user.type(screen.getByLabelText(/Fuel \(%\)/), '5')
    await recordProtection(user)
    await user.click(screen.getByRole('button', { name: 'Hand over' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ fuelPercent: 5 })),
    )
  })

  it('refuses to go on when the vehicle changed underneath the open dialog', async () => {
    const view = renderDialog({ readings: readings(), vehicleId: 'vehicle-1' })

    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <HandoverDialog
          open
          onOpenChange={vi.fn()}
          rentalId="rental-1"
          phase="pickup"
          timeZone="UTC"
          distanceUnit="km"
          currentOdometer={null}
          fuelType="petrol"
          readings={readings()}
          vehicleId="vehicle-2"
          locale="en-US"
          currency="USD"
          startsAt="2026-01-17T09:00:00.000Z"
          currentDailyRateMinor={11_000}
        />
      </QueryClientProvider>,
    )

    expect(await screen.findByText('The vehicle on this rental changed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
  })
})

// -----------------------------------------------------------------------------
// §21-18: the early handover keeps every safeguard
// -----------------------------------------------------------------------------

describe('an early handover', () => {
  it('withdraws an accepted quote when the readings are copied over it', async () => {
    /*
     * `rental_early_handover_confirm` hands `q.odometer` and `q.fuel_percent`
     * -- the readings STORED ON THE QUOTE -- to `rental_check_out`. A quote
     * accepted against one set of readings must not be confirmed against
     * another, so copying the last recorded readings has to withdraw the
     * acceptance exactly as typing does.
     */
    const user = userEvent.setup()
    renderDialog({ readings: readings(), startsAt: '2099-12-17T09:00:00.000Z' })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54777')
    await recordProtection(user)
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')

    const accept = await screen.findByRole('checkbox', {
      name: /I accept this revised schedule and financial preview/,
    })
    await user.click(accept)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled())

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))
    await user.click(screen.getByRole('button', { name: 'Replace what I typed' }))

    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
    expect(
      screen.getByRole('checkbox', {
        name: /I accept this revised schedule and financial preview/,
      }),
    ).not.toBeChecked()
  })

  it('still requires the pricing choice, the preview and the explicit acceptance', async () => {
    const user = userEvent.setup()
    renderDialog({ readings: readings(), startsAt: '2099-12-17T09:00:00.000Z' })

    await user.click(screen.getByRole('button', { name: 'Use last recorded readings' }))
    // A copied reading is still a reading on an early handover: nothing is
    // confirmable until the schedule change has been priced and accepted.
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
    expect(screen.getByLabelText(/Agreed hire price/)).toHaveValue('')
    expect(screen.getByText('This changes the agreed rental schedule')).toBeInTheDocument()
  })
})

// -----------------------------------------------------------------------------
// §21-19: the return keeps the check-out baseline
// -----------------------------------------------------------------------------

describe('a return', () => {
  it('shows the check-out readings as the baseline and a later reading separately', () => {
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      checkoutEnergyPercent: 45,
      checkoutRecordedAt: '2026-11-02T09:30:00.000Z',
      currentOdometer: 54_120,
      readings: readings({
        odometer: {
          value: 54_500,
          recordedAt: '2026-11-05T10:00:00.000Z',
          source: 'vehicle_record',
        },
      }),
    })

    const baseline = screen.getByRole('region', { name: 'At check-out' })
    expect(within(baseline).getByText('54,120 km')).toBeInTheDocument()
    expect(within(baseline).getByText('45%')).toBeInTheDocument()

    // The later reading is shown, clearly as something else. It does not
    // replace the number the return is measured against.
    const latest = screen.getByRole('region', { name: 'Latest recorded readings' })
    expect(within(latest).getByText('54,500 km')).toBeInTheDocument()
  })

  it('does not repeat the baseline as a second panel when nothing moved since', () => {
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      checkoutEnergyPercent: 45,
      checkoutRecordedAt: '2026-11-02T09:30:00.000Z',
      currentOdometer: 54_120,
      readings: readings(),
    })

    expect(screen.getByRole('region', { name: 'At check-out' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Latest recorded readings' })).toBeNull()
  })

  it('opens the return boxes empty rather than pre-filled with the check-out reading', () => {
    // It used to open on the collection odometer, so confirming the dialog
    // without looking recorded a journey of zero kilometres.
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      currentOdometer: 54_120,
      readings: readings(),
    })

    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('')
  })

  it('refuses a return reading below the check-out reading', async () => {
    const user = userEvent.setup()
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      currentOdometer: 54_120,
      readings: readings(),
    })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54000')

    expect(
      await screen.findByText(
        /cannot be below the 54,120 km recorded when the vehicle was handed over/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record return' })).toBeDisabled()
  })

  it('offers no copy action: a return reading is read off the vehicle', () => {
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      currentOdometer: 54_120,
      readings: readings(),
    })

    expect(screen.queryByRole('button', { name: 'Use last recorded readings' })).toBeNull()
  })

  it('records the return the desk typed', async () => {
    const user = userEvent.setup()
    renderDialog({
      phase: 'return',
      checkoutOdometer: 54_120,
      currentOdometer: 54_120,
      readings: readings(),
    })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54890')
    await user.type(screen.getByLabelText(/Fuel \(%\)/), '30')
    await user.click(screen.getByRole('button', { name: 'Record return' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ odometer: 54_890, fuelPercent: 30 }),
      ),
    )
  })
})

// -----------------------------------------------------------------------------
// §21-5: the word and the glyph follow the vehicle
// -----------------------------------------------------------------------------

describe('a battery vehicle', () => {
  it('labels both the reference and the input Battery', () => {
    renderDialog({ fuelType: 'electric', readings: readings() })

    const reference = screen.getByRole('region', { name: 'Last recorded readings' })
    expect(within(reference).getByText('Battery (%)')).toBeInTheDocument()
    expect(screen.getByLabelText('Battery (%)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Fuel (%)')).toBeNull()
  })

  it('leaves a plain hybrid reading Fuel', () => {
    renderDialog({ fuelType: 'hybrid', readings: readings() })

    expect(screen.getByLabelText('Fuel (%)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Battery (%)')).toBeNull()
  })
})
