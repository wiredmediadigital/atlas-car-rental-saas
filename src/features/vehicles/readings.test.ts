import { describe, expect, it } from 'vitest'

import {
  describeReadingSource,
  hasAnyReading,
  hasReading,
  resolveVehicleReadings,
  type VehicleReadingReturn,
  type VehicleReadingVehicle,
} from './readings'

/**
 * Which number a handover screen is allowed to show, and which it is not.
 *
 * The rules under test are the owner's, and each one exists because the
 * opposite is a plausible thing for this code to do by accident:
 *
 *  - an absent reading is absent, not 0 and not 100;
 *  - a recorded 0 is a reading somebody took, and survives every falsy test;
 *  - a reading belongs to ONE vehicle, and a rental that has changed vehicle
 *    must not lend the new one the old one's numbers;
 *  - a reading belongs to ONE agency;
 *  - the latest reading is the latest ACTUAL one, not the latest row created.
 *
 * `resolveVehicleReadings` is pure, so every rule can be stated as rows in and
 * readings out. The query that feeds it is a filter over the same conditions;
 * the filtering is repeated in the resolver precisely so that a dropped
 * `.eq()` could not turn into another vehicle's fuel gauge on screen.
 */

const VEHICLE: VehicleReadingVehicle = {
  id: 'vehicle-1',
  organization_id: 'org-1',
  odometer: 54_120,
  odometer_updated_at: '2026-11-02T09:30:00.000Z',
}

function aReturn(overrides: Partial<VehicleReadingReturn> = {}): VehicleReadingReturn {
  return {
    id: 'rental-1',
    organization_id: 'org-1',
    vehicle_id: 'vehicle-1',
    status: 'completed',
    returned_at: '2026-11-02T09:30:00.000Z',
    return_fuel_percent: 45,
    ...overrides,
  }
}

describe('the odometer a vehicle is checked out against', () => {
  it("reads the vehicle's own recorded mileage and says where it came from", () => {
    const readings = resolveVehicleReadings({ vehicle: VEHICLE, returns: [] })

    expect(readings.odometer).toEqual({
      value: 54_120,
      recordedAt: '2026-11-02T09:30:00.000Z',
      source: 'vehicle_record',
    })
    expect(describeReadingSource(readings.odometer.source)).toBe("the vehicle's fleet record")
  })

  it('keeps the mileage when nothing has ever stamped it', () => {
    // A vehicle added with its mileage and not moved since. The reading is
    // real; only the timestamp is missing, and the timestamp is not invented.
    const readings = resolveVehicleReadings({
      vehicle: { ...VEHICLE, odometer_updated_at: null },
      returns: [],
    })

    expect(readings.odometer.value).toBe(54_120)
    expect(readings.odometer.recordedAt).toBeNull()
  })

  it('reports a brand-new vehicle on zero as a reading of zero', () => {
    const readings = resolveVehicleReadings({
      vehicle: { ...VEHICLE, odometer: 0, odometer_updated_at: null },
      returns: [],
    })

    expect(readings.odometer.value).toBe(0)
    expect(hasReading(readings.odometer)).toBe(true)
  })
})

describe('missing readings are not fabricated', () => {
  it('reports no percentage at all when no return ever recorded one', () => {
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [aReturn({ return_fuel_percent: null })],
    })

    expect(readings.energyPercent.value).toBeNull()
    expect(readings.energyPercent.value).not.toBe(0)
    expect(readings.energyPercent.value).not.toBe(100)
    expect(readings.energyPercent.source).toBeNull()
    expect(readings.energyPercent.recordedAt).toBeNull()
    expect(hasReading(readings.energyPercent)).toBe(false)
  })

  it('reports nothing at all when the vehicle has no rental history', () => {
    const readings = resolveVehicleReadings({ vehicle: VEHICLE, returns: [] })

    expect(readings.energyPercent.value).toBeNull()
    expect(hasAnyReading(readings)).toBe(true) // the odometer is still known
  })

  it('does not invent an odometer when the row carries none', () => {
    const readings = resolveVehicleReadings({
      vehicle: { ...VEHICLE, odometer: null },
      returns: [],
    })

    expect(readings.odometer.value).toBeNull()
    expect(readings.odometer.source).toBeNull()
  })
})

describe('a recorded zero is a reading', () => {
  it('returns a recorded 0% as 0% and not as an absence', () => {
    // The classic falsy bug: `fuel || null`, `fuel ? show : hide`, `fuel ?? 100`.
    // A vehicle handed back empty is a fact the desk wrote down, and it is the
    // one reading a customer is most likely to argue about.
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [aReturn({ return_fuel_percent: 0 })],
    })

    expect(readings.energyPercent.value).toBe(0)
    expect(readings.energyPercent.source).toBe('rental_return')
    expect(hasReading(readings.energyPercent)).toBe(true)
  })

  it('prefers a recorded 0% over an older non-zero reading', () => {
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [
        aReturn({ id: 'older', returned_at: '2026-10-01T08:00:00.000Z', return_fuel_percent: 80 }),
        aReturn({ id: 'newer', returned_at: '2026-11-02T09:30:00.000Z', return_fuel_percent: 0 }),
      ],
    })

    expect(readings.energyPercent.value).toBe(0)
    expect(readings.energyPercent.recordedAt).toBe('2026-11-02T09:30:00.000Z')
  })
})

describe('a reading belongs to one vehicle', () => {
  it('ignores a return recorded on a different vehicle', () => {
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [aReturn({ id: 'other-car', vehicle_id: 'vehicle-2', return_fuel_percent: 95 })],
    })

    expect(readings.energyPercent.value).toBeNull()
  })

  it('never reads a PICKUP percentage, which an active swap can orphan', () => {
    /*
     * The shape of the hazard, in full. `rental_swap_vehicle` moves
     * `rentals.vehicle_id` to the replacement vehicle and leaves
     * `pickup_fuel_percent` holding the reading taken on the vehicle that
     * broke down. Anything keyed on `vehicle_id` that read pickup percentages
     * would show one car's tank on another car's screen.
     *
     * The resolver's answer is that a pickup reading is not an input: the row
     * type has no pickup column, so there is nothing to get wrong. This test
     * pins that by handing it a row that carries one anyway.
     */
    const swapped = {
      ...aReturn({ returned_at: null, status: 'active', return_fuel_percent: null }),
      // The fields a swapped rental still holds, from the PREVIOUS vehicle.
      pickup_fuel_percent: 90,
      pickup_odometer: 11_000,
      picked_up_at: '2026-11-01T08:00:00.000Z',
    } as unknown as VehicleReadingReturn

    const readings = resolveVehicleReadings({ vehicle: VEHICLE, returns: [swapped] })

    expect(readings.energyPercent.value).toBeNull()
    // And the odometer still comes from the vehicle itself, which the swap
    // raised to the replacement vehicle's own reading.
    expect(readings.odometer.value).toBe(54_120)
  })

  it('ignores a rental that has not come back yet', () => {
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [aReturn({ returned_at: null, status: 'active', return_fuel_percent: 70 })],
    })

    expect(readings.energyPercent.value).toBeNull()
  })

  it.each(['draft', 'reserved', 'cancelled'])(
    'ignores a %s rental even if it carries a percentage',
    (status) => {
      // A future reservation and an abandoned draft are not readings of
      // anything, and a cancelled contract never reached the vehicle.
      const readings = resolveVehicleReadings({
        vehicle: VEHICLE,
        returns: [aReturn({ status, return_fuel_percent: 60 })],
      })

      expect(readings.energyPercent.value).toBeNull()
    },
  )
})

describe('a reading belongs to one agency', () => {
  it('ignores a row carrying another tenant', () => {
    // Row-level security is the boundary and this is not a substitute for it.
    // It is the second lock: a row that reached the browser from outside the
    // agency is refused rather than rendered.
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [aReturn({ organization_id: 'org-2', return_fuel_percent: 88 })],
    })

    expect(readings.energyPercent.value).toBeNull()
    expect(readings.organizationId).toBe('org-1')
  })
})

describe('the latest reading is the latest actual one', () => {
  it('takes the most recent return, not the last row in the list', () => {
    // Rows arrive in whatever order the query returned them. "Most recently
    // created" is not "most recently recorded" and must not be used as one.
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [
        aReturn({ id: 'b', returned_at: '2026-09-12T15:00:00.000Z', return_fuel_percent: 25 }),
        aReturn({ id: 'a', returned_at: '2026-11-02T09:30:00.000Z', return_fuel_percent: 62 }),
        aReturn({ id: 'c', returned_at: '2026-10-20T11:00:00.000Z', return_fuel_percent: 10 }),
      ],
    })

    expect(readings.energyPercent.value).toBe(62)
    expect(readings.energyPercent.recordedAt).toBe('2026-11-02T09:30:00.000Z')
  })

  it('falls back to an older recorded percentage, carrying its own timestamp', () => {
    // The latest return left the box empty. The older reading is still the
    // last thing anybody wrote down, and the date says how old it is rather
    // than presenting it as current.
    const readings = resolveVehicleReadings({
      vehicle: VEHICLE,
      returns: [
        aReturn({
          id: 'latest',
          returned_at: '2026-11-02T09:30:00.000Z',
          return_fuel_percent: null,
        }),
        aReturn({ id: 'older', returned_at: '2026-10-20T11:00:00.000Z', return_fuel_percent: 35 }),
      ],
    })

    expect(readings.energyPercent.value).toBe(35)
    expect(readings.energyPercent.recordedAt).toBe('2026-10-20T11:00:00.000Z')
  })

  it('shows the readings a completed return left behind to the next check-out', () => {
    /*
     * The round trip the owner asked to see. `rental_check_in` raises
     * `vehicles.odometer` to the return reading inside the same transaction
     * that writes `return_fuel_percent`, so the next hand-over on this vehicle
     * opens against both.
     */
    const afterReturn = resolveVehicleReadings({
      vehicle: { ...VEHICLE, odometer: 54_780, odometer_updated_at: '2026-11-09T17:05:00.000Z' },
      returns: [
        aReturn({
          id: 'just-back',
          returned_at: '2026-11-09T17:05:00.000Z',
          return_fuel_percent: 55,
        }),
        aReturn({
          id: 'previous',
          returned_at: '2026-11-02T09:30:00.000Z',
          return_fuel_percent: 45,
        }),
      ],
    })

    expect(afterReturn.odometer.value).toBe(54_780)
    expect(afterReturn.energyPercent.value).toBe(55)
    expect(afterReturn.energyPercent.recordedAt).toBe('2026-11-09T17:05:00.000Z')
  })
})

describe('how a reading describes itself', () => {
  it('words each source, and words an absence as nothing at all', () => {
    expect(describeReadingSource('rental_return')).toBe('the last recorded return')
    expect(describeReadingSource('vehicle_record')).toBe("the vehicle's fleet record")
    expect(describeReadingSource(null)).toBeNull()
  })

  it('reports no readings at all for a vehicle with neither', () => {
    const readings = resolveVehicleReadings({
      vehicle: { ...VEHICLE, odometer: null, odometer_updated_at: null },
      returns: [],
    })

    expect(hasAnyReading(readings)).toBe(false)
    expect(hasAnyReading(null)).toBe(false)
  })
})
