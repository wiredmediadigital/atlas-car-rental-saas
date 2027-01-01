import { describe, expect, it } from 'vitest'

import { toRow } from './api'
import { buildVehicleSchema, emptyVehicleForm } from './schemas'
import { vehicleToFormInput } from './components/VehicleForm'

/**
 * RC-UAT-004 — a vehicle's category has to survive being saved.
 *
 * THE DEFECT. Owner UAT reassigned DEMO-017 from SUV to Premium SUV. It saved
 * without error and came back SUV, every time.
 *
 * The edit form's Category field carried the category's NAME and the write
 * payload had no `category_id` key at all, so a reassignment stated new text
 * and left the authoritative relationship exactly as it was. The mirror
 * trigger, finding an identifier it had no reason to think stale, wrote that
 * category's name back over the stated one and returned. The vehicle never
 * moved.
 *
 * These are the two halves of the join the defect fell through: a row read
 * into the form keeps its identifier, and a save sends it. The database half
 * — that the trigger now recognises an explicit reassignment by name — is in
 * `supabase/tests/vehicle-categories.test.ts`.
 */

const VEHICLE = {
  make: 'Jeep',
  model: 'Grand Cherokee',
  model_year: 2024,
  registration_plate: 'DEMO-017',
  vin: null,
  color: null,
  category_id: 'cat-suv',
  deposit_minor: null,
  category: 'SUV',
  fuel_type: 'petrol' as const,
  transmission: 'automatic' as const,
  seats: 5,
  doors: 5,
  body_type: 'suv' as const,
  drivetrain: 'awd' as const,
  luggage_capacity: null,
  vehicle_equipment: [],
  odometer: 36_000,
  daily_rate_minor: 10_000,
  pricing_model: 'daily_included' as const,
  base_charge_minor: 0,
  distance_rate_minor: 190,
  included_distance: 300,
  currency: 'USD',
  public_booking_enabled: true,
  insurance_expires_on: null,
  inspection_expires_on: null,
  registration_expires_on: null,
  notes: null,
}

/** Runs form input through the schema the form itself uses. */
function parse(input: ReturnType<typeof emptyVehicleForm>) {
  return buildVehicleSchema('USD').parse(input)
}

describe('reading a vehicle into the form', () => {
  it('keeps the category identifier, which is the relationship that matters', () => {
    const input = vehicleToFormInput(VEHICLE)
    expect(input.categoryId).toBe('cat-suv')
  })

  it('does not seed the name, so a save can never ship a stale one', () => {
    // The whole defect in one assertion. A seeded name travels with every
    // save and contradicts the identifier the reader just chose.
    expect(vehicleToFormInput(VEHICLE).category).toBe('')
  })

  it('reads an uncategorized vehicle as uncategorized', () => {
    const input = vehicleToFormInput({ ...VEHICLE, category_id: null, category: null })
    expect(input.categoryId).toBe('')
  })
})

describe('what a save actually sends', () => {
  it('sends the chosen identifier, and not the name the form was opened with', () => {
    /*
     * The defect, exactly. `category` still holds "SUV" because the form was
     * opened on a vehicle in SUV and that field is no longer the one the
     * reader touches. Sending both would hand the trigger a contradiction to
     * resolve, and it resolves them in favour of the identifier — which is
     * right, and is why the stale name must not be sent beside it.
     */
    const values = parse({ ...vehicleToFormInput(VEHICLE), categoryId: 'cat-premium-suv' })
    const row = toRow(values)

    expect(row.category_id).toBe('cat-premium-suv')
    expect(row.category).toBeNull()
  })

  it('sends no name even for a vehicle opened on an existing category', () => {
    const row = toRow(parse(vehicleToFormInput(VEHICLE)))
    expect(row.category_id).toBe('cat-suv')
    expect(row.category).toBeNull()
  })

  it('sends the name when there is no identifier, which is the CSV import', () => {
    const values = parse({
      ...emptyVehicleForm('USD'),
      make: 'Kia',
      model: 'Forte',
      registrationPlate: 'IMP-1',
      odometer: '0',
      dailyRate: '64',
      category: 'Economy',
    })
    const row = toRow(values)

    expect(row.category_id).toBeNull()
    expect(row.category).toBe('Economy')
  })

  it('sends neither when the reader chooses Uncategorized', () => {
    const values = parse({ ...vehicleToFormInput(VEHICLE), categoryId: '' })
    const row = toRow(values)

    expect(row.category_id).toBeNull()
    // The stale mirror is not sent. The trigger sees a cleared identifier on a
    // vehicle that had one and moves it to Uncategorized.
    expect(row.category).toBeNull()
  })

  it('changes no commercial term while reassigning', () => {
    const before = toRow(parse(vehicleToFormInput(VEHICLE)))
    const after = toRow(parse({ ...vehicleToFormInput(VEHICLE), categoryId: 'cat-premium-suv' }))

    expect(after.daily_rate_minor).toBe(before.daily_rate_minor)
    expect(after.included_distance).toBe(before.included_distance)
    expect(after.distance_rate_minor).toBe(before.distance_rate_minor)
    expect(after.pricing_model).toBe(before.pricing_model)
    expect(after.odometer).toBe(before.odometer)
    expect(after.currency).toBe(before.currency)
  })

  it('never carries a key for a column a vehicle edit does not own', () => {
    const row = toRow(parse(vehicleToFormInput(VEHICLE)))
    // The guard that keeps Maintenance Management's column out of a vehicle
    // edit, restated here because this file adds a key to that payload.
    expect(Object.keys(row)).not.toContain('next_service_on')
    expect(Object.keys(row)).toContain('category_id')
  })
})
