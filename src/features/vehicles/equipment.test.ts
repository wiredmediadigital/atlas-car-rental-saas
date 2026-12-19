import { describe, expect, it } from 'vitest'

import {
  EQUIPMENT_FEATURES,
  EQUIPMENT_GROUPS,
  EQUIPMENT_VALUES,
  equipmentIcon,
  equipmentLabel,
  equipmentSummary,
  isVehicleEquipment,
  normaliseEquipment,
  recordedEquipment,
  recordedEquipmentByGroup,
} from './equipment'

/**
 * The equipment catalogue, which every screen reads and nothing else defines.
 *
 * What is actually being protected here is a set of promises about what a
 * person will be shown, not the contents of an array:
 *
 *   - a feature is never invented and never guessed;
 *   - a value this build does not know is DROPPED rather than printed raw at
 *     a customer, because a later migration can add one;
 *   - an absence is never rendered as a claim -- there is no wall of crosses;
 *   - what is stored does not depend on the order somebody ticked boxes in.
 *
 * The identifiers are also a contract with `public.vehicle_equipment`. They
 * are in agencies' data, so a rename here is a migration, not a refactor.
 */

/** The enum, written out a second time on purpose: this is the other opinion. */
const STORED_VALUES = [
  'air_conditioning',
  'climate_control',
  'heated_seats',
  'keyless_entry',
  'push_button_start',
  'sunroof',
  'bluetooth',
  'apple_carplay',
  'android_auto',
  'usb_charging',
  'built_in_navigation',
  'cruise_control',
  'adaptive_cruise_control',
  'reversing_camera',
  'parking_sensors',
  'blind_spot_monitoring',
  'lane_departure_warning',
]

describe('the catalogue', () => {
  it('offers seventeen features in three groups', () => {
    expect(EQUIPMENT_FEATURES).toHaveLength(17)
    expect(EQUIPMENT_GROUPS.map((group) => group.key)).toEqual([
      'comfort',
      'connectivity',
      'assistance',
    ])
  })

  it('uses exactly the identifiers the database stores', () => {
    // A rename here is a rename of data that already exists in agencies'
    // vehicles, which is a migration rather than a tidy-up.
    expect([...EQUIPMENT_VALUES].sort()).toEqual([...STORED_VALUES].sort())
  })

  it('gives every feature a readable name and a glyph', () => {
    for (const feature of EQUIPMENT_FEATURES) {
      expect(feature.label.trim().length).toBeGreaterThan(0)
      // Never the identifier shown raw: nobody at a counter should read
      // "adaptive_cruise_control" off a screen.
      expect(feature.label).not.toContain('_')
      // A Lucide icon is a forwardRef object, not a bare function.
      expect(feature.icon).toBeDefined()
    }
  })

  it('names no feature twice', () => {
    expect(new Set(EQUIPMENT_VALUES).size).toBe(EQUIPMENT_VALUES.length)
    expect(new Set(EQUIPMENT_FEATURES.map((f) => f.label)).size).toBe(EQUIPMENT_FEATURES.length)
  })

  it('separates built-in navigation from anything that could be hired out', () => {
    /*
     * THE COMMERCIAL BOUNDARY, stated as a label. Built-in navigation is the
     * screen in the dashboard and is part of the car; a portable satnav is an
     * optional product with a daily price. The word "built-in" is what stops a
     * renter reading this chip as the thing they are about to be charged for.
     */
    expect(equipmentLabel('built_in_navigation')).toBe('Built-in navigation')
  })
})

describe('reading a value this build may not know', () => {
  it('recognises a value from the catalogue', () => {
    expect(isVehicleEquipment('bluetooth')).toBe(true)
  })

  it('refuses anything else, including a near miss', () => {
    expect(isVehicleEquipment('blue_tooth')).toBe(false)
    expect(isVehicleEquipment('')).toBe(false)
    expect(isVehicleEquipment(null)).toBe(false)
    expect(isVehicleEquipment(42)).toBe(false)
  })

  it('has no label or glyph for an unknown value, rather than inventing one', () => {
    // A later migration can add an eighteenth value. An older build must show
    // nothing for it, not `heated_steering_wheel` printed at a customer.
    expect(equipmentLabel('heated_steering_wheel')).toBeNull()
    expect(equipmentIcon('heated_steering_wheel')).toBeNull()
  })
})

describe('what a vehicle has recorded', () => {
  it('returns nothing when nothing is recorded', () => {
    expect(recordedEquipment([])).toEqual([])
    expect(recordedEquipment(null)).toEqual([])
    expect(recordedEquipment(undefined)).toEqual([])
  })

  it('returns features in catalogue order, not the order they were stored', () => {
    const features = recordedEquipment(['reversing_camera', 'air_conditioning', 'bluetooth'])

    // Two vehicles with the same equipment read the same way round, whichever
    // order somebody happened to tick the boxes in.
    expect(features.map((feature) => feature.value)).toEqual([
      'air_conditioning',
      'bluetooth',
      'reversing_camera',
    ])
  })

  it('drops a value it cannot name', () => {
    const features = recordedEquipment(['bluetooth', 'teleporter'])
    expect(features.map((feature) => feature.value)).toEqual(['bluetooth'])
  })

  it('groups what is recorded and omits the groups with nothing in them', () => {
    const groups = recordedEquipmentByGroup(['air_conditioning'])

    // One feature recorded is one heading, not three headings two of which
    // say nothing.
    expect(groups).toHaveLength(1)
    expect(groups[0]!.key).toBe('comfort')
    expect(groups[0]!.features.map((feature) => feature.value)).toEqual(['air_conditioning'])
  })

  it('never reports a feature as absent', () => {
    /*
     * THERE IS NO WALL OF CROSSES, and this is the test that says so. An
     * unticked box means "nobody ticked it", which covers both "the car has
     * not got it" and "nobody has been round the car" -- the column cannot
     * tell those apart. Rendering a cross would turn missing information into
     * a claim somebody repeats to a customer.
     */
    const groups = recordedEquipmentByGroup(['bluetooth'])
    const shown = groups.flatMap((group) => group.features.map((feature) => feature.value))

    expect(shown).toEqual(['bluetooth'])
    expect(shown).not.toContain('sunroof')
  })
})

describe('a one-line summary', () => {
  it('says nothing at all when there is nothing to say', () => {
    // Null rather than an empty list, so a caller cannot render an empty
    // element with its own margins around nothing.
    expect(equipmentSummary([])).toBeNull()
    expect(equipmentSummary(null)).toBeNull()
  })

  it('names the first few and counts the rest', () => {
    const summary = equipmentSummary(
      ['air_conditioning', 'bluetooth', 'sunroof', 'cruise_control', 'parking_sensors'],
      3,
    )

    expect(summary!.labels).toEqual(['Air conditioning', 'Sunroof', 'Bluetooth'])
    expect(summary!.remaining).toBe(2)
  })

  it('counts nothing remaining when everything fits', () => {
    expect(equipmentSummary(['bluetooth'], 3)!.remaining).toBe(0)
  })
})

describe('what gets stored', () => {
  it('stores catalogue order, whatever order the boxes were ticked in', () => {
    expect(normaliseEquipment(['sunroof', 'air_conditioning'])).toEqual([
      'air_conditioning',
      'sunroof',
    ])
  })

  it('stores a feature once however many times it was offered', () => {
    expect(normaliseEquipment(['bluetooth', 'bluetooth'])).toEqual(['bluetooth'])
  })

  it('stores nothing it cannot name', () => {
    expect(normaliseEquipment(['bluetooth', 'warp_drive'])).toEqual(['bluetooth'])
  })

  it('stores an empty selection as an empty list', () => {
    expect(normaliseEquipment([])).toEqual([])
  })
})
