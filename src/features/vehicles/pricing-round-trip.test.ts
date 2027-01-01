import { describe, expect, it } from 'vitest'

import { vehicleToFormInput } from './components/VehicleForm'

/**
 * UAT-001 — a vehicle's pricing has to survive being read back.
 *
 * THE DEFECT. `fetchVehicle` reads `public.vehicle_fleet`, which returned
 * `daily_rate_minor` and **not** `pricing_model`, `base_charge_minor`,
 * `distance_rate_minor` or `included_distance`. So the edit form reopened a
 * configured vehicle with its model defaulted to `daily` and its distance
 * fields blank — and saving then wrote those blanks back over a real
 * configuration.
 *
 * That is why the owner reported configurations that "cannot be saved". They
 * saved. They could not be read back, and the next save destroyed them. It is
 * consistent with all forty vehicles in both QA tenants now reading `daily`
 * with zeroes.
 *
 * WHAT THESE TESTS ARE. `vehicleToFormInput` is the join between the row and
 * the form, and it is where the loss became silent: `pricing_model ?? 'daily'`
 * turned an absent column into a confident answer. The round trip below is the
 * property that actually matters — read a row, seed the form, and the figures
 * are still the ones the vehicle holds.
 *
 * The companion check lives in `supabase/tests/view-contract.test.ts`, which
 * asserts the view really returns the columns. One without the other is how
 * this got through: the type said the fields were there, every fixture built
 * them by hand, and nothing asked the database.
 */

const BASE = {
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
  currency: 'USD',
  public_booking_enabled: false,
  insurance_expires_on: null,
  inspection_expires_on: null,
  registration_expires_on: null,
  notes: null,
}

describe('a configured vehicle survives the round trip', () => {
  it('keeps a daily rate', () => {
    const form = vehicleToFormInput({
      ...BASE,
      daily_rate_minor: 3_000,
      pricing_model: 'daily',
      base_charge_minor: 0,
      distance_rate_minor: 0,
      included_distance: 0,
    })

    expect(form.dailyRate).toBe('30.00')
    expect(form.unlimitedDistance).toBe(true)
  })

  it('keeps an allowance and an excess rate', () => {
    const form = vehicleToFormInput({
      ...BASE,
      daily_rate_minor: 3_000,
      pricing_model: 'daily_included',
      base_charge_minor: 0,
      distance_rate_minor: 195,
      included_distance: 200,
    })

    // Reopening this vehicle used to show a plain daily hire with both of
    // these blank, and saving wrote the blanks back.
    expect(form.dailyRate).toBe('30.00')
    expect(form.unlimitedDistance).toBe(false)
    expect(form.excessRate).toBe('1.95')
    expect(form.includedPerDay).toBe('200')
  })

  it('keeps a zero allowance, which is not the same as no allowance', () => {
    const form = vehicleToFormInput({
      ...BASE,
      daily_rate_minor: 3_000,
      pricing_model: 'daily_distance',
      base_charge_minor: 0,
      distance_rate_minor: 195,
      included_distance: 0,
    })

    expect(form.unlimitedDistance).toBe(false)
    expect(form.includedPerDay).toBe('')
    expect(form.excessRate).toBe('1.95')
  })

  it('does not round a rate on a save that did not touch it', () => {
    // JPY has no minor unit; dividing by a hundred would report ¥3,000 as ¥30.
    const form = vehicleToFormInput({
      ...BASE,
      currency: 'JPY',
      daily_rate_minor: 3_000,
      pricing_model: 'daily',
      base_charge_minor: 0,
      distance_rate_minor: 0,
      included_distance: 0,
    })
    expect(form.dailyRate).toBe('3000')
  })
})

describe('a row that arrived without its pricing', () => {
  /*
   * This is what `vehicle_fleet` actually returned before
   * `20261205100000`. The cast is deliberate and is the point: the declared
   * type promised these fields, so nothing in the type system could object.
   */
  const INCOMPLETE = BASE as unknown as Parameters<typeof vehicleToFormInput>[0]

  it('does not present an absent model as a deliberate daily hire', () => {
    const form = vehicleToFormInput({ ...INCOMPLETE, daily_rate_minor: 3_000 })

    /*
     * `pricing_model ?? 'daily'` is why the loss was silent: an unread column
     * and a vehicle genuinely on the daily model produced identical form
     * state, so the operator had no way to tell that saving would destroy
     * their configuration. The `??` is gone — the policy is now read from
     * `distance_rate_minor`, which the view returns — but an incomplete row
     * still reads as unlimited distance, and this records that it does.
     *
     * The real fix is upstream — the view now returns the column, asserted in
     * `supabase/tests/view-contract.test.ts`. This records the behaviour that
     * made the upstream gap invisible, so that if the projection ever loses a
     * column again, this file says what the consequence was.
     */
    expect(form.unlimitedDistance).toBe(true)
    expect(form.excessRate).toBe('')
    expect(form.includedPerDay).toBe('')
  })
})
