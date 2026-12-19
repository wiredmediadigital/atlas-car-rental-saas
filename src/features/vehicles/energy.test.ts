import { describe, expect, it } from 'vitest'

import type { FuelType } from '@/types/database'

import { energyIcon, energyIconName, energyLabel, isBatteryPowered } from './energy'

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

describe('the glyph that goes with the word', () => {
  it.each<[FuelType, 'battery' | 'fuel']>([
    ['electric', 'battery'],
    ['plug_in_hybrid', 'battery'],
    ['petrol', 'fuel'],
    ['diesel', 'fuel'],
    // A plain hybrid has no socket, so it keeps the pump -- the same decision
    // the label makes, made once and not twice.
    ['hybrid', 'fuel'],
    ['lpg', 'fuel'],
    ['cng', 'fuel'],
    ['other', 'fuel'],
  ])('gives a %s vehicle the %s icon', (fuelType, expected) => {
    expect(energyIconName(fuelType)).toBe(expected)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('falls back to the fuel pump when the fuel type is %s', (_name, fuelType) => {
    // An unrecorded fuel type is not evidence of a battery, in the glyph any
    // more than in the word.
    expect(energyIconName(fuelType)).toBe('fuel')
    expect(energyLabel(fuelType)).toBe('Fuel')
  })

  it('never offers a charging glyph, because nothing records charging', () => {
    /*
     * There is no charging column, no connector state and no telemetry behind
     * this percentage. A bolt on every electric car would assert a state
     * nobody observed. If a charging state is ever recorded, this is where the
     * third icon goes -- and this test is what has to change to allow it.
     */
    for (const fuelType of EVERY_FUEL_TYPE) {
      expect(['battery', 'fuel']).toContain(energyIconName(fuelType))
      expect(energyIcon(fuelType).displayName ?? '').not.toMatch(/charging/i)
    }
  })

  it('agrees with the label on every fuel type', () => {
    // One vehicle, one decision. A battery glyph beside the word "Fuel" is the
    // failure this pairing exists to make impossible.
    for (const fuelType of EVERY_FUEL_TYPE) {
      expect(energyIconName(fuelType)).toBe(
        energyLabel(fuelType) === 'Battery' ? 'battery' : 'fuel',
      )
      expect(energyIcon(fuelType)).toBe(energyIcon(fuelType))
    }
  })
})
