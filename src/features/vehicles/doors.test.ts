import { describe, expect, it } from 'vitest'

import { vehicleToFormInput } from './components/VehicleForm'
import { buildVehicleSchema, emptyVehicleForm } from './schemas'

/**
 * The staff form's `doors` field, end to end through the mapping.
 *
 * WHY THIS FILE EXISTS. `public.vehicles.doors` shipped with the fleet and the
 * public booking card has printed it ever since, but no staff screen could set
 * it. Adding the field is the easy half. The half that goes wrong is the one
 * `pricing-round-trip.test.ts` already records for `pricing_model`: a form fed
 * from a read model that does not return the column opens BLANK on a vehicle
 * that has a value, and saving the untouched form writes the blank back. That
 * is MP-016, and it is why 20261226100000 had to add `doors` to
 * `public.vehicle_fleet` before this field could exist.
 *
 * Two halves are checked here and a third in `supabase/tests/view-contract.test.ts`:
 *   - the number survives row -> form -> values without becoming null;
 *   - the client refuses what the database's CHECK would refuse, with a
 *     sentence rather than a constraint violation;
 *   - (there) the view actually returns the column.
 */

const NOW = new Date('2027-06-15T12:00:00Z')

const ROW = {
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

describe('a vehicle’s doors survive the round trip', () => {
  it('reads a stored count back into the form', () => {
    expect(vehicleToFormInput(ROW).doors).toBe('5')
  })

  it('reads an unrecorded count back as blank, not as nought', () => {
    // Blank and 0 are different answers: blank is "nobody has said", and 0 is
    // a claim the database refuses. The form must not turn one into the other.
    expect(vehicleToFormInput({ ...ROW, doors: null }).doors).toBe('')
  })

  it('does not null a real value on the way back out', () => {
    /*
     * THE REGRESSION. Open an existing vehicle, change nothing, save. Before
     * the view returned `doors`, the field arrived undefined, rendered blank,
     * and parsed back to null -- overwriting a real 5 with nothing, silently,
     * on an edit about something else entirely.
     */
    const schema = buildVehicleSchema('USD', NOW)
    const reopened = vehicleToFormInput(ROW)

    const parsed = schema.parse(reopened)

    expect(parsed.doors).toBe(5)
    expect(parsed.seats).toBe(5)
  })
})

describe('the doors field refuses what the database would refuse', () => {
  const schema = buildVehicleSchema('USD', NOW)
  const valid = {
    ...emptyVehicleForm('USD'),
    make: 'Renault',
    model: 'Clio',
    registrationPlate: '12-a-34567',
    odometer: '42150',
    dailyRate: '350',
  }

  it('accepts a blank count', () => {
    expect(schema.parse({ ...valid, doors: '' }).doors).toBeNull()
  })

  it.each(['1', '5', '9'])('accepts %s', (doors) => {
    expect(schema.parse({ ...valid, doors }).doors).toBe(Number(doors))
  })

  it('refuses nought, which the CHECK would have refused as a raw error', () => {
    /*
     * THE LATENT GAP. `optionalWholeNumber` bounded only the ceiling, so '0'
     * passed the form, reached `check (doors between 1 and 9)` and came back
     * as a Postgres constraint string on a screen with no field highlighted.
     */
    const result = schema.safeParse({ ...valid, doors: '0' })
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('Doors must be at least 1.')
  })

  it('refuses nought seats too, which had the identical gap', () => {
    // `vehicles.seats` is `check (seats between 1 and 99)`. Fixing the floor
    // for Doors alone would have left the same raw error one field to the left.
    const result = schema.safeParse({ ...valid, seats: '0' })
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain('Seats must be at least 1.')
  })

  it('refuses a tenth door, which is the database’s ceiling', () => {
    expect(schema.safeParse({ ...valid, doors: '10' }).success).toBe(false)
  })

  it('refuses anything that is not a whole number', () => {
    for (const doors of ['4.5', '-1', 'five']) {
      expect(schema.safeParse({ ...valid, doors }).success, doors).toBe(false)
    }
  })
})
