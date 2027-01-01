import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { VehicleFormValues } from '../schemas'

import { VehicleForm, vehicleToFormInput } from './VehicleForm'

/**
 * The security deposit box, on the screen -- RD-UAT-005-01 and -03.
 *
 * WHAT THE OWNER SAW. A vehicle carrying a $750 override was told:
 *
 *     "Leave empty to inherit $750.00 from this vehicle."
 *
 * A vehicle cannot inherit from itself. The field was handed
 * `rental_resolve_deposit_requirement`, which resolves the EFFECTIVE
 * requirement -- the vehicle's own override first -- and then described that
 * answer with the word "inherit". The sentence was not merely clumsy: it told
 * an agency that emptying the box would leave the deposit where it was, when
 * emptying the box is precisely what gives it away.
 *
 * It read the same way for an explicit zero, which is worse, because zero and
 * empty are the two states the whole feature exists to keep apart.
 *
 * WHAT THIS FILE CHECKS. That the box opens holding the SAVED override rather
 * than a placeholder; that the sentence beneath it describes the FALLBACK and
 * names the level the fallback comes from; that there is an unambiguous way
 * back to inheriting; and that none of it ever says a vehicle inherits from
 * itself.
 *
 * The persistence half -- that the value survives the round trip to the
 * database -- is `supabase/tests/vehicle-edit-persistence.test.ts`, which
 * reads the row out of the real view and sends the real payload. This file is
 * only about what a person is told.
 */

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useDistanceUnit: () => 'km',
}))

const box = (label: string) => new RegExp(`^${label.replace(/[()]/g, '\\$&')}\\*?$`)

const BASE_VEHICLE = {
  make: 'Hyundai',
  model: 'Elantra',
  model_year: 2024,
  registration_plate: 'DEMO-003',
  vin: null,
  color: 'White',
  category_id: 'cat-economy',
  category: 'Economy',
  deposit_minor: null as number | null,
  fuel_type: 'petrol' as const,
  transmission: 'automatic' as const,
  seats: 5,
  doors: 5,
  body_type: null,
  drivetrain: null,
  luggage_capacity: null,
  vehicle_equipment: [],
  odometer: 8_500,
  daily_rate_minor: 5_000,
  currency: 'USD',
  public_booking_enabled: false,
  insurance_expires_on: null,
  inspection_expires_on: null,
  registration_expires_on: null,
  notes: null,
}

/** The staging fixture: the agency asks $500, Economy asks $1,000. */
const ECONOMY_FALLBACK = { amountMinor: 100_000, source: 'category' }
const AGENCY_FALLBACK = { amountMinor: 50_000, source: 'agency' }

function renderEditor(
  depositMinor: number | null,
  depositFallback: { amountMinor: number; source: string } | null = ECONOMY_FALLBACK,
) {
  // Typed, so the assertions below read the parsed values rather than `any`.
  const onSubmit = vi.fn<(values: VehicleFormValues) => void>()
  render(
    <VehicleForm
      currency="USD"
      defaultValues={vehicleToFormInput({ ...BASE_VEHICLE, deposit_minor: depositMinor })}
      categories={[{ id: 'cat-economy', name: 'Economy' }]}
      currentCategoryName="Economy"
      depositFallback={depositFallback}
      submitLabel="Save changes"
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  return { onSubmit, field: screen.getByLabelText(box('Security deposit override')) }
}

/**
 * The sentence under the box, whatever it currently says.
 *
 * Read through `aria-describedby`, which is what actually reaches a screen
 * reader, rather than by walking up the DOM -- a layout change would silently
 * turn a walk into a test that asserts nothing.
 */
function hint(): string {
  const field = screen.getByLabelText(box('Security deposit override'))
  const id = field.getAttribute('aria-describedby')
  if (!id) throw new Error('The deposit field describes itself to nobody.')
  return document.getElementById(id)?.textContent ?? ''
}

describe('a vehicle that carries its own deposit override', () => {
  it('opens with the saved figure in the box, not in the placeholder', () => {
    const { field } = renderEditor(75_000)
    expect(field).toHaveValue('750.00')
    // And the inherited figure is NOT what the box holds.
    expect(field).not.toHaveValue('1000.00')
  })

  /*
   * THE DEFECT, as a string. This is the sentence the owner reported, and it
   * must never be producible again from any state of this field.
   */
  it('never says the vehicle inherits from itself', () => {
    renderEditor(75_000)
    expect(hint()).not.toMatch(/from this vehicle/i)
    expect(hint()).not.toMatch(/inherit \$750\.00/i)
  })

  it('names what clearing the override would fall back to, and where it comes from', () => {
    renderEditor(75_000)
    expect(hint()).toMatch(/Clear the vehicle override to inherit \$1,000\.00 from its category/i)
  })

  it('says the agency default when the vehicle has no category policy above it', () => {
    renderEditor(75_000, AGENCY_FALLBACK)
    expect(hint()).toMatch(/inherit \$500\.00 from the agency default/i)
  })

  it('still describes the deposit as set on the vehicle when nothing is known below it', () => {
    renderEditor(75_000, null)
    expect(hint()).toMatch(/set on the vehicle itself/i)
    expect(hint()).not.toMatch(/from this vehicle/i)
  })
})

describe('a vehicle that requires no deposit at all', () => {
  /*
   * ZERO IS A SAVED VALUE AND MUST LOOK LIKE ONE. Before this remediation the
   * zero vehicle got the same "leave empty to inherit $0.00 from this
   * vehicle" sentence, which reads as though the box were already empty --
   * the one reading that makes an agency clear it.
   */
  it('shows the zero as an actual value', () => {
    const { field } = renderEditor(0)
    expect(field).toHaveValue('0.00')
  })

  it('describes it as configured on the vehicle rather than as inherited', () => {
    renderEditor(0)
    expect(hint()).toMatch(/set on the vehicle itself/i)
    expect(hint()).not.toMatch(/from this vehicle/i)
  })
})

describe('a vehicle that inherits its deposit', () => {
  it('opens with an empty box and the inherited figure as the placeholder', () => {
    const { field } = renderEditor(null)
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', '1000.00')
  })

  it('says what leaving it empty inherits, and that 0 is a different statement', () => {
    renderEditor(null)
    expect(hint()).toMatch(/Leave empty to inherit \$1,000\.00 from its category/i)
    expect(hint()).toMatch(/Enter 0 to require no deposit/i)
  })
})

describe('going back to inheriting', () => {
  /*
   * Section 4.3 asks for an explicit Clear action or an equally unambiguous
   * existing one. Deleting the characters works and always did, but "delete
   * the characters" is not an instruction anybody should have to infer when
   * the competing reading of an empty box is "requires nothing".
   */
  it('offers a Clear action only while there is an override to clear', () => {
    renderEditor(null)
    expect(screen.queryByRole('button', { name: /^Clear$/ })).toBeNull()
  })

  it('offers it when one is set', () => {
    renderEditor(75_000)
    expect(screen.getByRole('button', { name: /^Clear$/ })).toBeInTheDocument()
  })

  it('empties the box, and the sentence goes back to describing inheritance', async () => {
    const user = userEvent.setup()
    const { field, onSubmit } = renderEditor(75_000)

    await user.click(screen.getByRole('button', { name: /^Clear$/ }))

    await waitFor(() => expect(field).toHaveValue(''))
    expect(hint()).toMatch(/Leave empty to inherit \$1,000\.00 from its category/i)
    expect(screen.queryByRole('button', { name: /^Clear$/ })).toBeNull()
    /*
     * And it did NOT save. A button inside a form submits it unless it says
     * otherwise, and a Clear that silently committed the whole vehicle would
     * be a worse version of the defect it exists to prevent.
     */
    expect(onSubmit).not.toHaveBeenCalled()
  })

  /*
   * And clearing submits NULL rather than 0. A Clear action that wrote a zero
   * would be the original defect with a button on it.
   */
  it('submits an inheriting vehicle, not a zero-deposit one', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderEditor(75_000)

    await user.click(screen.getByRole('button', { name: /^Clear$/ }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0].depositOverride).toBeNull()
  })

  it('submits a typed zero as zero, which is not the same thing', async () => {
    const user = userEvent.setup()
    const { onSubmit, field } = renderEditor(null)

    await user.type(field, '0')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0].depositOverride).toBe(0)
  })

  /*
   * THE CASE THE WHOLE REMEDIATION IS ABOUT. Open the editor on a vehicle
   * with an override, touch nothing, save. The override has to come back out
   * of the form unchanged -- which it cannot do if the box was never seeded
   * with it.
   */
  it('submits an untouched override unchanged', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderEditor(75_000)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0].depositOverride).toBe(75_000)
  })

  it('submits an untouched zero unchanged', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderEditor(0)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0].depositOverride).toBe(0)
  })

  /*
   * And the category goes with it. The form states an identifier and never a
   * name, which is what `toRow` then declines to send at all -- the other
   * half of RD-UAT-005-02, proved against a real trigger in
   * `supabase/tests/vehicle-edit-persistence.test.ts`.
   */
  it('submits the category identifier and no category name', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderEditor(75_000)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0].categoryId).toBe('cat-economy')
    expect(onSubmit.mock.calls[0]![0].category).toBeNull()
  })
})
