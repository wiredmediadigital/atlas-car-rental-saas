import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AppError } from '@/lib/supabase/errors'

import { VehicleForm, vehicleToFormInput } from './VehicleForm'

/**
 * The simplified vehicle pricing interface, driven.
 *
 * Labels are matched with `/^Label/` rather than exactly: a required `Field`
 * renders its label followed by an asterisk, and matching the whole string
 * would quietly stop finding a box the day somebody made it required.
 *
 * WHAT THE OWNER REPORTED, and what these tests are about:
 *
 *   UAT-001  alternative pricing configurations could not be saved
 *   UAT-002  a refused save produced a generic banner naming no field
 *
 * UAT-001's root cause was upstream — `public.vehicle_fleet` did not return
 * the pricing columns, so a configured vehicle reopened blank and saving wrote
 * the blanks back (`supabase/tests/view-contract.test.ts`,
 * `pricing-round-trip.test.ts`). This file covers the half that lives on the
 * screen: that an agency can express each of the three configurations, that
 * what they express is what gets submitted, and that a refusal lands on a box
 * rather than above the page.
 *
 * The form is driven as a person drives it — typing into labelled boxes and
 * pressing the button — rather than by calling the schema, because the defect
 * that started all this was in the join between a screen and its data and not
 * in arithmetic that was correct throughout.
 */

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useDistanceUnit: () => 'km',
}))

/**
 * A box by its label.
 *
 * Anchored at both ends, with the required marker optional: `/^Model/` also
 * matches "Model year", and an exact string stops finding a box the day
 * somebody makes it required.
 */
const box = (label: string) => new RegExp(`^${label.replace(/[()]/g, '\\$&')}\\*?$`)

const BASE_VEHICLE = {
  make: 'Mazda',
  model: 'Mazda3',
  model_year: 2022,
  registration_plate: 'DEMO-009',
  vin: null,
  color: null,
  category_id: null,
  deposit_minor: null,
  category: null,
  fuel_type: 'petrol' as const,
  transmission: 'automatic' as const,
  seats: 5,
  doors: 5,
  body_type: null,
  drivetrain: null,
  luggage_capacity: null,
  vehicle_equipment: [],
  odometer: 42_000,
  daily_rate_minor: 3_000,
  currency: 'USD',
  public_booking_enabled: false,
  insurance_expires_on: null,
  inspection_expires_on: null,
  registration_expires_on: null,
  notes: null,
}

function renderForm(
  overrides: {
    defaultValues?: Parameters<typeof VehicleForm>[0]['defaultValues']
    submitError?: unknown
  } = {},
) {
  const onSubmit = vi.fn()
  const view = render(
    <VehicleForm
      currency="USD"
      submitLabel="Save vehicle"
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      {...overrides}
    />,
  )
  return { onSubmit, view }
}

/** Fills the identity fields a vehicle cannot be saved without. */
async function fillIdentity(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(box('Make')), 'Mazda')
  await user.type(screen.getByLabelText(box('Model')), 'Mazda3')
  await user.type(screen.getByLabelText(box('Registration plate')), 'DEMO-009')
}

describe('the three configurations an agency can express', () => {
  it('offers no pricing model to choose: distance is the only question', () => {
    renderForm()

    expect(screen.queryByLabelText(box('Pricing model'))).toBeNull()
    expect(screen.getByLabelText(box('Daily rate'))).toBeInTheDocument()
    expect(screen.getByLabelText(box('Distance is unlimited'))).toBeInTheDocument()
  })

  it('saves a daily rate with unlimited distance', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      dailyRate: 3_000,
      pricingModel: 'daily',
      baseCharge: 0,
      distanceRate: 0,
      includedDistance: 0,
    })
  })

  it('saves an allowance with a charge beyond it', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    await user.type(screen.getByLabelText(box('Included each day (km)')), '200')
    await user.type(screen.getByLabelText(box('Charge for each additional km')), '1.95')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // UAT-001: this is the configuration the owner reported could not be saved.
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      dailyRate: 3_000,
      pricingModel: 'daily_included',
      distanceRate: 195,
      includedDistance: 200,
      baseCharge: 0,
    })
  })

  it('saves a zero allowance, which charges every unit driven', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    await user.type(screen.getByLabelText(box('Charge for each additional km')), '1.95')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      pricingModel: 'daily_distance',
      distanceRate: 195,
      includedDistance: 0,
    })
  })

  it('hides the distance boxes while distance is unlimited', async () => {
    const user = userEvent.setup()
    renderForm()

    expect(screen.queryByLabelText(box('Charge for each additional km'))).toBeNull()

    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    expect(screen.getByLabelText(box('Charge for each additional km'))).toBeInTheDocument()

    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    // Not greyed: absent. A stale figure left in a box that no longer applies
    // is exactly what the shape constraint refuses.
    expect(screen.queryByLabelText(box('Charge for each additional km'))).toBeNull()
  })

  it('tells the customer what each configuration costs, in one sentence', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    expect(screen.getByText('$30.00/day — unlimited distance')).toBeInTheDocument()

    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    await user.type(screen.getByLabelText(box('Charge for each additional km')), '1.95')
    expect(screen.getByText('$30.00/day + $1.95/km')).toBeInTheDocument()

    await user.type(screen.getByLabelText(box('Included each day (km)')), '200')
    expect(screen.getByText('$30.00/day — 200 km/day included, then $1.95/km')).toBeInTheDocument()
  })
})

describe('what the form refuses to let through', () => {
  it('names the field when distance is charged at no rate', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    await user.type(screen.getByLabelText(box('Included each day (km)')), '200')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    // A vehicle that looks like it bills for mileage and bills nothing is the
    // sort of thing nobody notices until a month's takings are short.
    expect(
      await screen.findByText(
        'Enter what each unit beyond the allowance costs, or make distance unlimited.',
      ),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('will not publish a vehicle that has no price', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '0')
    await user.click(screen.getByLabelText(box('Show on the public booking page')))
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(
      await screen.findByText(
        'A vehicle on the public booking page needs a daily rate. Give it one, or take it off the page.',
      ),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('lets a vehicle hired by distance onto the booking page', async () => {
    // `vehicles_public_booking_daily_only` was dropped by 20261203100600 once
    // the booking page could quote every arrangement. The form went on
    // refusing it for a while after the database had stopped.
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByLabelText(box('Distance is unlimited')))
    await user.type(screen.getByLabelText(box('Charge for each additional km')), '1.95')
    await user.click(screen.getByLabelText(box('Show on the public booking page')))
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      pricingModel: 'daily_distance',
      publicBookingEnabled: true,
    })
  })
})

describe('UAT-002: a refusal from the server lands on its field', () => {
  it('puts a pricing refusal on the box it is about', async () => {
    renderForm({
      // A vehicle that charges for distance, so the box the refusal is about
      // is on screen to receive it.
      defaultValues: vehicleToFormInput({
        ...BASE_VEHICLE,
        pricing_model: 'daily_distance',
        base_charge_minor: 0,
        distance_rate_minor: 195,
        included_distance: 0,
      }),
      submitError: new AppError('validation', 'The distance terms do not go together.', {
        field: 'excessRate',
      }),
    })

    // Not a banner above a form of thirty boxes: the message is on the box,
    // which is the difference between an error and an instruction.
    const field = await screen.findByLabelText(box('Charge for each additional km'))
    expect(field).toHaveAccessibleDescription(
      expect.stringContaining('The distance terms do not go together.'),
    )
  })

  it('puts a duplicate plate on the plate', async () => {
    renderForm({
      submitError: new AppError(
        'conflict',
        'A vehicle with the registration plate DEMO-009 is already in your fleet.',
        { field: 'registrationPlate' },
      ),
    })

    const field = await screen.findByLabelText(box('Registration plate'))
    expect(field).toHaveAccessibleDescription(expect.stringContaining('already in your fleet'))
  })

  it('keeps a refusal that is about nothing on the page at the top', async () => {
    // A lapsed subscription is not about a box, and marking one for it would
    // be a confident lie about where to look.
    renderForm({
      submitError: new AppError('permission', 'You do not have permission to do that.'),
    })

    expect(await screen.findByText('You do not have permission to do that.')).toBeInTheDocument()
  })
})

describe('a vehicle on a withdrawn arrangement', () => {
  const LEGACY = vehicleToFormInput({
    ...BASE_VEHICLE,
    daily_rate_minor: 0,
    pricing_model: 'base_distance',
    base_charge_minor: 12_000,
    distance_rate_minor: 109,
    included_distance: 0,
  })

  it('shows the terms and leaves them alone', () => {
    renderForm({ defaultValues: LEGACY })

    expect(
      screen.getByText('This vehicle is on a pricing arrangement that has been withdrawn'),
    ).toBeInTheDocument()
    // The figures it was agreed on, said in the words a customer would read.
    expect(screen.getByText('$120.00 starting charge + $1.09/km')).toBeInTheDocument()
    expect(screen.getByLabelText(box('Daily rate'))).toBeDisabled()
    expect(screen.queryByLabelText(box('Distance is unlimited'))).toBeNull()
  })

  it('submits the agreed terms unchanged when something else is edited', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({ defaultValues: LEGACY })

    await user.type(screen.getByLabelText(box('Colour')), 'Blue')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // The whole point of a withdrawal rather than a migration: correcting a
    // colour must not convert somebody's pricing behind their back.
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      color: 'Blue',
      pricingModel: 'base_distance',
      baseCharge: 12_000,
      distanceRate: 109,
      dailyRate: 0,
    })
  })

  it('converts only when somebody asks it to', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({ defaultValues: LEGACY })

    await user.click(screen.getByRole('button', { name: 'Move it to a daily rate' }))

    // The distance terms it already had are kept; the starting charge goes.
    expect(screen.getByLabelText(box('Charge for each additional km'))).toHaveValue('1.09')
    // It was priced by the hire, so it has no day rate yet. Giving it one is
    // the whole of what converting asks of the agency.
    await user.clear(screen.getByLabelText(box('Daily rate')))
    await user.type(screen.getByLabelText(box('Daily rate')), '30')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      pricingModel: 'daily_distance',
      dailyRate: 3_000,
      baseCharge: 0,
      distanceRate: 109,
    })
  })
})
