import { EQUIPMENT_FEATURES } from '@/features/vehicles/equipment'
import { BODY_TYPE_OPTIONS } from '@/features/vehicles/specifications'

import type { PublicVehicle } from './api'

/**
 * Narrowing an agency's fleet on the public page, in the browser.
 *
 * IN THE BROWSER ON PURPOSE. The page already holds every vehicle the server
 * was willing to publish for these dates; filtering that list locally asks the
 * boundary nothing new, adds no parameter a forged request could put something
 * in, and keeps the whole public surface at the two calls it has always been.
 * Pushing these into the Edge Function would buy a round trip per tick of a
 * checkbox and a wider API for no benefit on a fleet a page can hold.
 *
 * WHAT IT STILL DOES NOT SAY. There is no count of the fleet, no count of what
 * is free and no "3 of 9 match": the whole list is already on the page and
 * dimming part of it would publish a utilisation figure the server refuses to.
 * The page shows the cars that match and says nothing about how many did not.
 */

export interface FleetRefinement {
  /** A stored body-type identifier, or null for any. */
  readonly bodyType: string | null
  /** Stored equipment identifiers. A vehicle must have ALL of them. */
  readonly equipment: readonly string[]
}

export const NO_REFINEMENT: FleetRefinement = { bodyType: null, equipment: [] }

export function isRefined(refinement: FleetRefinement): boolean {
  return refinement.bodyType !== null || refinement.equipment.length > 0
}

/**
 * The vehicles that match, in the order the server sent them.
 *
 * A vehicle whose body type is UNRECORDED does not match a body-type filter,
 * and that is the honest answer rather than a harsh one: including it would be
 * showing a visitor who asked for an estate a car nobody has said is one.
 */
export function refineVehicles(
  vehicles: readonly PublicVehicle[],
  refinement: FleetRefinement,
): PublicVehicle[] {
  return vehicles.filter((vehicle) => {
    if (refinement.bodyType !== null && vehicle.bodyType !== refinement.bodyType) return false
    return refinement.equipment.every((feature) => vehicle.equipment.includes(feature))
  })
}

/**
 * The body types worth offering: the ones this agency's own fleet actually
 * has, in catalogue order.
 *
 * Offering all nine on a page showing four hatchbacks would be eight ways to
 * empty the page, which is a worse experience than no filter. An agency that
 * has recorded nothing gets no body-type control at all.
 */
export function availableBodyTypes(
  vehicles: readonly PublicVehicle[],
): readonly { readonly value: string; readonly label: string }[] {
  const present = new Set(vehicles.map((vehicle) => vehicle.bodyType))
  return BODY_TYPE_OPTIONS.filter((option) => present.has(option.value))
}

/** The same, for equipment: only features somebody on this page actually has. */
export function availableEquipment(vehicles: readonly PublicVehicle[]) {
  const present = new Set(vehicles.flatMap((vehicle) => vehicle.equipment))
  return EQUIPMENT_FEATURES.filter((feature) => present.has(feature.value))
}
