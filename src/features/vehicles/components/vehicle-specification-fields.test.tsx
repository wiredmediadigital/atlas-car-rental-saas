import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { VehicleForm, vehicleToFormInput } from './VehicleForm'

/**
 * Specifications and equipment on the staff vehicle form, driven as a person
 * drives it.
 *
 * THE TEST THAT MATTERS MOST is the compatibility one near the bottom: open a
 * vehicle that predates all of this, correct its colour, save, and check that
 * nothing was asked for and nothing was lost. An agency with four hundred
 * vehicles already in the product must not be stopped from fixing a typo until
 * it has classified a body shape on every one of them.
 *
 * The rest is the shape of the promise: staff can select AND deselect, what is
 * stored does not depend on the order boxes were ticked in, nought bags is a
 * value the form will accept because the column will, and the seventeen
 * checkboxes are reachable and announced as a grouped set rather than as
 * seventeen unrelated boxes in a row.
 */

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useDistanceUnit: () => 'km',
}))

/** A box by its label, anchored, with the required marker optional. */
const box = (label: string) => new RegExp(`^${label.replace(/[()]/g, '\\$&')}\\*?$`)

/**
 * A vehicle added before any of this existed: no body type, no drivetrain, no
 * luggage figure, no equipment. This is every row an agency already has.
 */
const LEGACY_VEHICLE = {
  make: 'Renault',
  model: 'Clio',
  model_year: 2019,
  registration_plate: 'OLD-001',
  vin: null,
  color: 'Red',
  /*
   * An identifier AND the mirror, because that is the only state a vehicle
   * can be in: `app.set_vehicle_category_mirror` keeps the two in step on
   * every write, and `supabase/tests/vehicle-categories.test.ts` asserts no
   * row in the fleet disagrees. A fixture carrying a name with no identifier
   * would be modelling a row the database cannot hold.
   */
  category_id: 'cat-economy',
  deposit_minor: null,
  category: 'Economy',
  fuel_type: 'petrol' as const,
  transmission: 'manual' as const,
  seats: 5,
  doors: 5,
  body_type: null,
  drivetrain: null,
  luggage_capacity: null,
  vehicle_equipment: [],
  odometer: 88_000,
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

const EQUIPPED_VEHICLE = {
  ...LEGACY_VEHICLE,
  registration_plate: 'NEW-001',
  body_type: 'suv' as const,
  drivetrain: 'awd' as const,
  luggage_capacity: 4,
  vehicle_equipment: ['bluetooth', 'reversing_camera'],
}

function renderForm(
  defaultValues?: Parameters<typeof VehicleForm>[0]['defaultValues'],
  categories?: Parameters<typeof VehicleForm>[0]['categories'],
) {
  const onSubmit = vi.fn()
  render(
    <VehicleForm
      currency="USD"
      submitLabel="Save vehicle"
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      {...(defaultValues ? { defaultValues } : {})}
      {...(categories ? { categories } : {})}
    />,
  )
  return { onSubmit }
}

async function fillIdentity(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(box('Make')), 'Mazda')
  await user.type(screen.getByLabelText(box('Model')), 'Mazda3')
  await user.type(screen.getByLabelText(box('Registration plate')), 'DEMO-901')
  await user.type(screen.getByLabelText(box('Daily rate')), '30')
}

describe('recording what a vehicle is', () => {
  it('offers body type, drivetrain and luggage beside the other specifications', () => {
    renderForm()

    expect(screen.getByLabelText(box('Body type'))).toBeInTheDocument()
    expect(screen.getByLabelText(box('Drivetrain'))).toBeInTheDocument()
    expect(screen.getByLabelText(box('Luggage capacity'))).toBeInTheDocument()
  })

  it('keeps Category as its own question, chosen from the agency own list', () => {
    /*
     * Category is the agency's commercial class and has its own box, separate
     * from body type. It used to be free text with a hint reading
     * "Economy, SUV, Van…", which invited an agency to type a body shape into
     * the box meant for its commercial class. It is now CHOSEN from the
     * agency's own categories, which is what stops one fleet carrying "SUV"
     * and "Suv" as two classes.
     *
     * No categories are passed here, so the only option is Uncategorized --
     * which is a working state, not a failure.
     */
    renderForm()

    const category = screen.getByLabelText(box('Category'))
    expect(category).toBeInTheDocument()
    expect(category.tagName).toBe('SELECT')
    expect(within(category).getByRole('option', { name: 'Uncategorized' })).toBeInTheDocument()
    expect(screen.queryByText(/Economy, SUV, Van/)).not.toBeInTheDocument()
  })

  it('offers the agency own categories to choose from', () => {
    renderForm(undefined, [
      { id: 'cat-1', name: 'Economy' },
      { id: 'cat-2', name: 'SUV' },
    ])

    // Scoped to the Category box: "SUV" is also a body type, two boxes along,
    // which is the very confusion these two fields exist to keep apart.
    const category = within(screen.getByLabelText(box('Category')))
    expect(category.getByRole('option', { name: 'Uncategorized' })).toBeInTheDocument()
    expect(category.getByRole('option', { name: 'Economy' })).toBeInTheDocument()
    expect(category.getByRole('option', { name: 'SUV' })).toBeInTheDocument()
  })

  it('offers each category by its identifier, not by its name', () => {
    /*
     * RC-UAT-004. The option's VALUE is what a save sends. While it was the
     * name, a reassignment stated text and left `category_id` untouched, and
     * the mirror trigger wrote the old name straight back over the new one --
     * which is how DEMO-017 kept returning to SUV.
     */
    renderForm(undefined, [
      { id: 'cat-1', name: 'Economy' },
      { id: 'cat-2', name: 'SUV' },
    ])

    const category = within(screen.getByLabelText(box('Category')))
    expect(category.getByRole('option', { name: 'Economy' })).toHaveValue('cat-1')
    expect(category.getByRole('option', { name: 'SUV' })).toHaveValue('cat-2')
    expect(category.getByRole('option', { name: 'Uncategorized' })).toHaveValue('')
  })

  it('submits the chosen category identifier', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm(undefined, [
      { id: 'cat-1', name: 'Economy' },
      { id: 'cat-2', name: 'SUV' },
    ])

    await fillIdentity(user)
    await user.selectOptions(screen.getByLabelText(box('Category')), 'cat-2')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ categoryId: 'cat-2' })
  })

  it('submits Uncategorized as no category at all', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm(undefined, [{ id: 'cat-1', name: 'Economy' }])

    await fillIdentity(user)
    await user.selectOptions(screen.getByLabelText(box('Category')), '')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ categoryId: null })
  })

  it('submits the structured specifications that were chosen', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.selectOptions(screen.getByLabelText(box('Body type')), 'estate')
    await user.selectOptions(screen.getByLabelText(box('Drivetrain')), '4wd')
    await user.type(screen.getByLabelText(box('Luggage capacity')), '5')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      bodyType: 'estate',
      drivetrain: '4wd',
      luggageCapacity: 5,
    })
  })

  it('submits nothing recorded when nothing was chosen', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // Null, not a default. Nothing is inferred from the make or the model.
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      bodyType: null,
      drivetrain: null,
      luggageCapacity: null,
      equipment: [],
    })
  })

  it('accepts nought bags, because a car with no boot is a real vehicle', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Luggage capacity')), '0')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // 0 and blank are different answers: one is "it carries nothing", the
    // other is "nobody has said".
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ luggageCapacity: 0 })
  })

  it('refuses an absurd luggage figure on the screen rather than at the database', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Luggage capacity')), '500')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Luggage capacity looks too large.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('still refuses nought seats and nought doors', async () => {
    // The helper gained a floor parameter for luggage. Seats and doors keep
    // the floor of 1 they were given, and this says so.
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.type(screen.getByLabelText(box('Seats')), '0')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    expect(await screen.findByText('Seats must be at least 1.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('recording what is fitted to a vehicle', () => {
  it('groups the seventeen features under headings a person can navigate by', () => {
    renderForm()

    for (const heading of [
      'Comfort and convenience',
      'Connectivity and entertainment',
      'Driving assistance',
    ]) {
      expect(screen.getByRole('group', { name: heading })).toBeInTheDocument()
    }

    // Every feature is a real labelled checkbox, not a div somebody can click.
    expect(screen.getByRole('checkbox', { name: /Adaptive cruise control/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Built-in navigation/ })).toBeInTheDocument()
  })

  it('puts each feature in the group it belongs to', () => {
    renderForm()

    const assistance = screen.getByRole('group', { name: 'Driving assistance' })
    expect(
      within(assistance).getByRole('checkbox', { name: /Parking sensors/ }),
    ).toBeInTheDocument()
    expect(within(assistance).queryByRole('checkbox', { name: /Sunroof/ })).toBeNull()
  })

  it('submits what was ticked, in catalogue order rather than click order', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillIdentity(user)
    await user.click(screen.getByRole('checkbox', { name: /Reversing camera/ }))
    await user.click(screen.getByRole('checkbox', { name: /Air conditioning/ }))
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // Stable order, so two identically equipped vehicles store identical rows
    // and a round trip through the form does not churn a column.
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      equipment: ['air_conditioning', 'reversing_camera'],
    })
  })

  it('lets staff take a feature back off a vehicle', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm(vehicleToFormInput(EQUIPPED_VEHICLE))

    const camera = screen.getByRole('checkbox', { name: /Reversing camera/ })
    expect(camera).toBeChecked()

    await user.click(camera)
    expect(camera).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // Removal has to reach the save, not just the screen: a deselection that
    // never leaves the browser is a fix that silently did not happen.
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ equipment: ['bluetooth'] })
  })

  it('lets staff clear every feature at once', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm(vehicleToFormInput(EQUIPPED_VEHICLE))

    await user.click(screen.getByRole('checkbox', { name: /Bluetooth/ }))
    await user.click(screen.getByRole('checkbox', { name: /Reversing camera/ }))
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ equipment: [] })
  })

  it('carries no price, rate or charge anywhere near a feature', () => {
    /*
     * THE COMMERCIAL BOUNDARY, on the screen a person actually uses.
     * Equipment is bolted to the car and travels with it; the chargeable
     * things an agency hands over -- a satnav, a child seat -- are optional
     * products with their own module. A currency symbol appearing in this
     * card would be the first step towards billing for a sunroof.
     */
    renderForm()

    const section = screen.getByRole('group', { name: 'Comfort and convenience' })
    const card = section.closest('div[class*="space-y"]')?.parentElement
    expect(card).not.toBeNull()
    expect(card!.textContent ?? '').not.toMatch(/[$€£]/)
    expect(card!.textContent ?? '').not.toMatch(/per day|price|charge/i)
  })
})

describe('a vehicle that predates all of this', () => {
  it('opens, edits and saves without being asked for a single new specification', async () => {
    /*
     * THE COMPATIBILITY GUARANTEE. Four hundred vehicles are already in the
     * product with none of these columns filled in. Correcting a colour on one
     * of them must not become a classification exercise, and must not quietly
     * write anything into the four new columns either.
     */
    const user = userEvent.setup()
    const { onSubmit } = renderForm(vehicleToFormInput(LEGACY_VEHICLE))

    expect(screen.getByLabelText(box('Body type'))).toHaveValue('')
    expect(screen.getByLabelText(box('Drivetrain'))).toHaveValue('')
    expect(screen.getByLabelText(box('Luggage capacity'))).toHaveValue('')
    expect(screen.getByRole('checkbox', { name: /Bluetooth/ })).not.toBeChecked()

    await user.clear(screen.getByLabelText(box('Colour')))
    await user.type(screen.getByLabelText(box('Colour')), 'Blue')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      color: 'Blue',
      // Everything it had, kept.
      seats: 5,
      doors: 5,
      // The IDENTIFIER is what a save carries. The name is the database's
      // projection of it and is never sent -- RC-UAT-004.
      categoryId: 'cat-economy',
      category: null,
      // Everything it did not have, still not had.
      bodyType: null,
      drivetrain: null,
      luggageCapacity: null,
      equipment: [],
    })
  })

  it('reopens a classified vehicle with its specification, and saving keeps it', async () => {
    /*
     * THE UAT-001 SHAPE, for four more columns. A field fed from a read model
     * that does not return its column opens BLANK and the next save -- about
     * the colour, about anything -- writes the blank back over a real value.
     */
    const user = userEvent.setup()
    const { onSubmit } = renderForm(vehicleToFormInput(EQUIPPED_VEHICLE))

    expect(screen.getByLabelText(box('Body type'))).toHaveValue('suv')
    expect(screen.getByLabelText(box('Drivetrain'))).toHaveValue('awd')
    expect(screen.getByLabelText(box('Luggage capacity'))).toHaveValue('4')
    expect(screen.getByRole('checkbox', { name: /Bluetooth/ })).toBeChecked()

    await user.clear(screen.getByLabelText(box('Colour')))
    await user.type(screen.getByLabelText(box('Colour')), 'Grey')
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      color: 'Grey',
      bodyType: 'suv',
      drivetrain: 'awd',
      luggageCapacity: 4,
      equipment: ['bluetooth', 'reversing_camera'],
    })
  })

  it('keeps a recorded nought bags through a reopen and a save', async () => {
    // `vehicle.luggage_capacity ? ... : ''` would turn this into a blank
    // meaning "nobody has said" on the next unrelated save.
    const user = userEvent.setup()
    const { onSubmit } = renderForm(
      vehicleToFormInput({ ...EQUIPPED_VEHICLE, luggage_capacity: 0 }),
    )

    expect(screen.getByLabelText(box('Luggage capacity'))).toHaveValue('0')

    await user.click(screen.getByRole('button', { name: 'Save vehicle' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ luggageCapacity: 0 })
  })

  it('drops a stored feature this build has never heard of rather than crashing', () => {
    // A later migration can add an eighteenth value; an older build must open
    // the vehicle, not fall over on it.
    const input = vehicleToFormInput({
      ...EQUIPPED_VEHICLE,
      vehicle_equipment: ['bluetooth', 'heated_steering_wheel'],
    })
    expect(input.equipment).toEqual(['bluetooth'])
  })
})

describe('fitting the equipment controls on a telephone', () => {
  /*
   * As above: jsdom cannot measure, so this asserts the layout contract --
   * one column on a narrow screen, more where there is room -- rather than
   * pretending to have measured anything.
   */
  it('lays the features out in one column on a narrow screen and more on a wide one', () => {
    renderForm()

    const group = screen.getByRole('group', { name: 'Comfort and convenience' })
    const grid = group.querySelector('div')!
    expect(grid.className).toContain('grid')
    expect(grid.className).toContain('sm:grid-cols-2')
    expect(grid.className).toContain('lg:grid-cols-3')
    // No unprefixed grid-cols-N: the base is the single column a phone gets.
    expect(grid.className).not.toMatch(/(^| )grid-cols-\d/)
  })

  it('gives every equipment checkbox a label a pointer and a screen reader share', () => {
    renderForm()

    // The whole chip is the label, so the hit target is the chip rather than a
    // 14px box -- and the accessible name is the same text either way.
    const bluetooth = screen.getByRole('checkbox', { name: /Bluetooth/ })
    expect(bluetooth.closest('label')).not.toBeNull()
    expect(bluetooth.closest('label')!.textContent).toContain('Bluetooth')
  })
})
