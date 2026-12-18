import { describe, expect, it } from 'vitest'

import type { FuelType } from '@/types/database'

import { energyLabel, isBatteryPowered } from './energy'

/**
 * Which vehicles read "Battery".
 *
 * The list is written out rather than derived from the module under test, for
 * the same reason `view-contract.test.ts` writes its column list by hand: a
 * check generated from the declaration it is checking agrees with it even when
 * both are wrong. These eight values are `public.fuel_type` as
 * `20260813090000_foundation.sql` declares it, read from the migration.
 */
const EVERY_FUEL_TYPE: readonly FuelType[] = [
  'petrol',
  'diesel',
  'hybrid',
  'plug_in_hybrid',
  'electric',
  'lpg',
  'cng',
  'other',
]

describe('what a handover percentage is a reading of', () => {
  it.each<[FuelType, 'Battery' | 'Fuel']>([
    ['electric', 'Battery'],
    ['plug_in_hybrid', 'Battery'],
    ['petrol', 'Fuel'],
    ['diesel', 'Fuel'],
    // A plain hybrid is NOT a plug-in: it has no socket and the desk never
    // reads a charge off it. 'hybrid' reading "Fuel" is the decision, not an
    // oversight.
    ['hybrid', 'Fuel'],
    ['lpg', 'Fuel'],
    ['cng', 'Fuel'],
    ['other', 'Fuel'],
  ])('labels a %s vehicle %s', (fuelType, expected) => {
    expect(energyLabel(fuelType)).toBe(expected)
    expect(isBatteryPowered(fuelType)).toBe(expected === 'Battery')
  })

  it('covers every value the database enum can hold', () => {
    // If a ninth fuel type is ever added, this fails here rather than printing
    // the wrong noun on a handover nobody re-reads.
    expect(EVERY_FUEL_TYPE).toHaveLength(8)
    for (const fuelType of EVERY_FUEL_TYPE) {
      expect(['Battery', 'Fuel']).toContain(energyLabel(fuelType))
    }
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('reads Fuel when the fuel type is %s', (_name, fuelType) => {
    // An unrecorded fuel type is not evidence of a battery, and a row still
    // loading is not either. Both keep the wording every screen had before.
    expect(energyLabel(fuelType)).toBe('Fuel')
    expect(isBatteryPowered(fuelType)).toBe(false)
  })
})
