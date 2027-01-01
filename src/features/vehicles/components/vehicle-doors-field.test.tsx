import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { VehicleForm, vehicleToFormInput } from './VehicleForm'

/**
 * The doors field on the staff vehicle form, driven as a person drives it.
 *
 * The field is new; the column is not. `public.vehicles.doors` shipped with
 * the fleet and the public booking card has printed it since, so until now an
 * agency could see the number on its own booking page and had no screen on
 * which to set or correct it.
 *
 * The test that matters most here is the last one: open an existing vehicle,
 * change something else, save, and check the doors are still there. That is
 * the MP-016 shape -- a field fed from a read model that did not return its
 * column opens blank and saves the blank over a real value -- and it is what
 * 20261226100000 exists to prevent.
 */

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useDistanceUnit: () => 'km',
}))

/** A box by its label, anchored, with the required marker optional. */
const box = (label: string) => new RegExp(`^${label.replace(/[()]/g, '\\$&')}\\*?$`)

const EXISTING_VEHICLE = {
  make: 'Renault',
  model: 'Clio',
  model_year: 2023,
  registration_plate: 'DEMO-010',
  vin: null,
  color: null,
  category_id: null,
  deposit_minor: null,
  category: null,
  fuel_type: 'diesel' as const,
  transmission: 'manual' as const,
  seats: 5,
  doors: 3,
  body_type: null,
  drivetrain: null,
  luggage_capacity: null,
  vehicle_equipment: [],
  odometer: 42_000,
  daily_rate_minor: 3_000,
  pricing_model: 'daily' as const,
  base_charge_minor: 0,
  distance_rate_minor: 0,
  included_distance: 0,
  currency: 'USD',
  public_booking_enabled: false,
  insurance_expires_on: null,
  inspection_expires_on: null,
  registration_expires_on: null,
  notes: null,
}

function renderForm(defaultValues?: Parameters<typeof VehicleForm>[0]['defaultValues']) {
  const onSubmit = vi.fn()
  render(
    <VehicleForm
      currency="USD"
      submitLabel="Save vehicle"
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      {...(defaultValues ? { defaultValues } : {})}
    />,
  )
  return { onSubmit }
}

async function fillIdentity(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(box('Make')), 'Mazda')
  await user.type(screen.getByLabelText(box('Model')), 'Mazda3')
  await user.type(screen.getByLabelText(box('Registration plate')), 'DEMO-009')
  await user.type(screen.getByLabelText(box('Daily rate')), '30')
}

describe('recording how many doors a vehicle has', () => {
  it('offers the field beside Seats', () => {
    renderForm()

    expect(screen.getByLabelText(box('Doors'))).toBeInTheDocument()
    expect(screen.getByLabelText(box('Seats'))).toBeInTheDocument()
  })

  it('submits what was typed', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Doors')), '5')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ doors: 5 })
  })

  it('submits null when the field is left blank', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ doors: null })
  })

  it('refuses nought on the screen rather than at the database', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Doors')), '0')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Doors must be at least 1.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('reopens an existing vehicle with its doors, and saving keeps them', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm(vehicleToFormInput(EXISTING_VEHICLE))

    // Blank here is the regression: the field would be empty and the save
    // below would write null over a real 3.
    expect(screen.getByLabelText(box('Doors'))).toHaveValue('3')

    await user.clear(screen.getByLabelText(box('Colour')))
    await user.type(screen.getByLabelText(box('Colour')), 'Blue')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ doors: 3, color: 'Blue' })
  })
})
