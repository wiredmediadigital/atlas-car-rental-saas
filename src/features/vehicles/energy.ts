import { BatteryMedium, Fuel, type LucideIcon } from 'lucide-react'

import type { FuelType } from '@/types/database'

/**
 * What the handover reading on a vehicle is actually a reading OF.
 *
 * `rentals.pickup_fuel_percent` and `rentals.return_fuel_percent` hold a
 * percentage and nothing more. On a petrol van that percentage is a tank; on an
 * electric car it is a battery, and a desk that has just read 42% off a dashboard
 * showing a battery icon should not be asked to type it into a box labelled
 * "Fuel". The number, the column and the units are unchanged -- only the word is
 * chosen from the vehicle in front of the person.
 *
 * NOTHING HERE IS STORED. There is no battery capacity, no kWh, no range and no
 * state-of-charge column, and this file is not the place one would go. It is a
 * label and a predicate.
 */

/**
 * The fuel types whose handover reading is a battery.
 *
 * A plug-in hybrid has both a battery and a tank, and is listed here anyway:
 * there is one percentage column, the battery is the reading that varies between
 * handovers on these vehicles, and one word has to be chosen. Split the column
 * before splitting the label.
 */
const BATTERY_FUEL_TYPES = new Set<FuelType>(['electric', 'plug_in_hybrid'])

/** True when this vehicle's handover percentage describes a battery. */
export function isBatteryPowered(fuelType: FuelType | null | undefined): boolean {
  return fuelType !== null && fuelType !== undefined && BATTERY_FUEL_TYPES.has(fuelType)
}

/**
 * The noun for this vehicle's handover reading.
 *
 * An unknown or unrecorded fuel type reads "Fuel", which is what every screen
 * said before this existed: an absent answer must not invent a battery.
 */
export function energyLabel(fuelType: FuelType | null | undefined): 'Battery' | 'Fuel' {
  return isBatteryPowered(fuelType) ? 'Battery' : 'Fuel'
}

// -----------------------------------------------------------------------------
// The glyph beside the word
// -----------------------------------------------------------------------------

/**
 * The icon that goes with the label.
 *
 * It lives here, beside `energyLabel`, so a screen cannot end up showing a
 * battery glyph next to the word "Fuel". One vehicle, one decision, one import.
 *
 * NO CHARGING ICON IS EVER RETURNED. `BatteryCharging` means a vehicle is
 * plugged in and taking charge right now. Nothing in this schema records that:
 * there is no charging column, no connector state and no telemetry feed behind
 * this percentage, so an electric car sitting on a forecourt would wear a
 * charging bolt for no reason other than its fuel type. A charging glyph may be
 * introduced only where an actual charging state is known, and today there is
 * nowhere that is true.
 *
 * The icon is decorative in every current caller: the word "Fuel" or "Battery"
 * is always rendered beside it, so the glyph is never the only thing carrying
 * the meaning.
 */
export type EnergyIconName = 'battery' | 'fuel'

/** The icon's name, as a plain string a test can assert without rendering. */
export function energyIconName(fuelType: FuelType | null | undefined): EnergyIconName {
  return isBatteryPowered(fuelType) ? 'battery' : 'fuel'
}

/** The Lucide component for this vehicle's handover reading. */
export function energyIcon(fuelType: FuelType | null | undefined): LucideIcon {
  return isBatteryPowered(fuelType) ? BatteryMedium : Fuel
}
