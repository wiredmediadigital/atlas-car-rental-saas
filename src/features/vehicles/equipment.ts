import {
  Bluetooth,
  Camera,
  CircleParking,
  Eye,
  Flame,
  Gauge,
  KeyRound,
  MonitorSmartphone,
  Navigation,
  Power,
  Radar,
  Smartphone,
  Snowflake,
  Sun,
  Thermometer,
  TrafficCone,
  Usb,
  type LucideIcon,
} from 'lucide-react'

import type { VehicleEquipment } from '@/types/database'

/**
 * What is FITTED TO a vehicle, as one definition every screen reads.
 *
 * Seventeen features, three groups, stable snake_case identifiers that match
 * `public.vehicle_equipment` value for value. The identifier is what is stored
 * and what a filter sends; the label and the glyph are presentation and live
 * only here, so the staff form, the vehicle page, the fleet filter and the
 * public booking card cannot disagree about what "adaptive_cruise_control" is
 * called or what it looks like.
 *
 * THIS IS NOT A PRICE LIST, and nothing here may ever become one. Equipment is
 * installed on the car: it cannot be handed over separately, returned
 * separately or declined, so it is never charged for and never appears on an
 * invoice. The things that ARE charged for -- a portable satnav, a child seat,
 * an extra driver -- are optional products, have their own tables, their own
 * tax treatment and their own module, and nothing in this file touches them.
 * Built-in navigation is equipment; a satnav on the dashboard is a product.
 * Installed parking sensors are equipment; a reversing camera clipped to the
 * boot and handed over at the counter would be a product.
 *
 * NOTHING HERE IS INFERRED. A vehicle with no equipment recorded shows no
 * equipment. It is not guessed from the make, the model, the year or the
 * category -- a Clio is not assumed to have Bluetooth because most of them do,
 * because the one that does not will be the one somebody was promised.
 *
 * ADDING AN EIGHTEENTH is two lines: a value on the enum in a new migration,
 * and an entry in the group below. Removing one is not: the identifier is in
 * agencies' data.
 */

/** The three headings equipment is shown under, in the order they are shown. */
export type EquipmentGroupKey = 'comfort' | 'connectivity' | 'assistance'

export interface EquipmentFeature {
  /** The stored value. Identical to the `public.vehicle_equipment` enum label. */
  readonly value: VehicleEquipment
  /** What a person reads. Sentence case, because it sits in a list of facts. */
  readonly label: string
  /**
   * The glyph beside the label. Always decorative: every caller renders the
   * label too, so the icon is never the only thing carrying the meaning.
   */
  readonly icon: LucideIcon
}

export interface EquipmentGroup {
  readonly key: EquipmentGroupKey
  readonly title: string
  readonly features: readonly EquipmentFeature[]
}

export const EQUIPMENT_GROUPS: readonly EquipmentGroup[] = [
  {
    key: 'comfort',
    title: 'Comfort and convenience',
    features: [
      { value: 'air_conditioning', label: 'Air conditioning', icon: Snowflake },
      { value: 'climate_control', label: 'Climate control', icon: Thermometer },
      { value: 'heated_seats', label: 'Heated seats', icon: Flame },
      { value: 'keyless_entry', label: 'Keyless entry', icon: KeyRound },
      { value: 'push_button_start', label: 'Push-button start', icon: Power },
      { value: 'sunroof', label: 'Sunroof', icon: Sun },
    ],
  },
  {
    key: 'connectivity',
    title: 'Connectivity and entertainment',
    features: [
      { value: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
      { value: 'apple_carplay', label: 'Apple CarPlay', icon: MonitorSmartphone },
      { value: 'android_auto', label: 'Android Auto', icon: Smartphone },
      { value: 'usb_charging', label: 'USB charging', icon: Usb },
      /*
       * BUILT-IN navigation: the screen in the dashboard, which is part of the
       * car. A portable satnav is an optional product with a daily price, and
       * the two must never be shown as the same thing to a renter.
       */
      { value: 'built_in_navigation', label: 'Built-in navigation', icon: Navigation },
    ],
  },
  {
    key: 'assistance',
    title: 'Driving assistance',
    features: [
      { value: 'cruise_control', label: 'Cruise control', icon: Gauge },
      { value: 'adaptive_cruise_control', label: 'Adaptive cruise control', icon: Radar },
      { value: 'reversing_camera', label: 'Reversing camera', icon: Camera },
      { value: 'parking_sensors', label: 'Parking sensors', icon: CircleParking },
      { value: 'blind_spot_monitoring', label: 'Blind spot monitoring', icon: Eye },
      { value: 'lane_departure_warning', label: 'Lane departure warning', icon: TrafficCone },
    ],
  },
] as const

/** Every feature, flattened, in the order the groups present them. */
export const EQUIPMENT_FEATURES: readonly EquipmentFeature[] = EQUIPMENT_GROUPS.flatMap(
  (group) => group.features,
)

/** Every stored value, in presentation order. The form and the filter read this. */
export const EQUIPMENT_VALUES: readonly VehicleEquipment[] = EQUIPMENT_FEATURES.map(
  (feature) => feature.value,
)

const BY_VALUE = new Map<string, EquipmentFeature>(
  EQUIPMENT_FEATURES.map((feature) => [feature.value, feature]),
)

/**
 * Whether a value is one this build knows.
 *
 * A database that has been given an eighteenth value by a later migration can
 * hand this build a string it has no label for. That is an ordinary state, not
 * a fault: the unknown value is dropped from what is SHOWN rather than printed
 * raw as `lane_keep_assist_v2`, and nothing throws.
 */
export function isVehicleEquipment(value: unknown): value is VehicleEquipment {
  return typeof value === 'string' && BY_VALUE.has(value)
}

/** The label for a stored value, or null when this build does not know it. */
export function equipmentLabel(value: string): string | null {
  return BY_VALUE.get(value)?.label ?? null
}

/** The glyph for a stored value, or null when this build does not know it. */
export function equipmentIcon(value: string): LucideIcon | null {
  return BY_VALUE.get(value)?.icon ?? null
}

/**
 * What is recorded on a vehicle, as features, in presentation order.
 *
 * Takes whatever the row carried -- null, an array, an array with a value this
 * build has never heard of -- and returns only features it can name. The order
 * is the catalogue's, not the row's: two vehicles with the same equipment read
 * the same way round whichever order somebody happened to tick the boxes in.
 */
export function recordedEquipment(
  stored: readonly string[] | null | undefined,
): readonly EquipmentFeature[] {
  if (stored === null || stored === undefined) return []
  const present = new Set(stored)
  return EQUIPMENT_FEATURES.filter((feature) => present.has(feature.value))
}

/**
 * The same, grouped, with empty groups dropped.
 *
 * Dropping the empty ones is the whole point of this function: a vehicle with
 * only air conditioning recorded shows one heading and one chip, not three
 * headings two of which say nothing. NO FEATURE IS EVER RENDERED AS ABSENT --
 * there is no wall of crosses, because an unticked box means "not recorded"
 * just as often as it means "not fitted", and a cross is a claim.
 */
export function recordedEquipmentByGroup(
  stored: readonly string[] | null | undefined,
): readonly EquipmentGroup[] {
  if (stored === null || stored === undefined) return []
  const present = new Set(stored)
  return EQUIPMENT_GROUPS.map((group) => ({
    ...group,
    features: group.features.filter((feature) => present.has(feature.value)),
  })).filter((group) => group.features.length > 0)
}

/**
 * A short line of equipment for somewhere with one line to spare.
 *
 * Returns null rather than an empty string when there is nothing to say, so a
 * caller writes `line === null ? null : <p>{line}</p>` and cannot end up
 * rendering an empty paragraph with its own margins.
 */
export function equipmentSummary(
  stored: readonly string[] | null | undefined,
  limit = 4,
): { readonly labels: readonly string[]; readonly remaining: number } | null {
  const features = recordedEquipment(stored)
  if (features.length === 0) return null
  return {
    labels: features.slice(0, limit).map((feature) => feature.label),
    remaining: Math.max(0, features.length - limit),
  }
}

/**
 * The stored form of a selection: known values only, catalogue order, no
 * duplicates.
 *
 * Every write goes through this. Without it the array saved depends on the
 * order boxes were ticked in, two vehicles with identical equipment compare
 * unequal, and a round trip through the form reorders a column for no reason
 * anybody can see in a diff.
 */
export function normaliseEquipment(selected: readonly string[]): VehicleEquipment[] {
  const chosen = new Set(selected)
  return EQUIPMENT_VALUES.filter((value) => chosen.has(value))
}
