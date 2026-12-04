import {
  type DistancePricingTerms,
  pricingModelUses,
  PRICING_MODEL_LABELS,
} from './distance-pricing'

import type { RentalPricingModel } from '@/types/database'

/**
 * The vehicle is where pricing is configured, and the rental inherits it.
 *
 * WHY THIS FILE EXISTS. The booking wizard used to hold five loose pricing
 * fields and copy them from the vehicle one at a time, each behind its own
 * "has the desk touched this yet" latch. Two of those latches disagreed:
 * the pricing terms were re-copied whenever the chosen vehicle's MODEL
 * differed from the one on screen, while the daily rate was copied only while
 * its box was still empty. Switching from a vehicle hired by the day to one
 * hired on a starting charge therefore reloaded the model and the starting
 * charge and left the previous vehicle's day rate sitting in state — invisible,
 * because a starting-charge hire does not show a day-rate box.
 *
 * The contract then refused the booking: `rentals_pricing_model_shape` requires
 * a starting-charge rental to carry a day rate of zero. The desk saw "The
 * agreed pricing on this contract does not add up", with no field on the screen
 * to correct. Switching between two vehicles on the SAME model had the mirror
 * failure and no error at all: the second vehicle's rates were never copied,
 * so the booking was quietly priced on the first vehicle's rates.
 *
 * Both faults are the same mistake — five fields, five lifetimes. Here the
 * agreed terms are one value with one lifetime, normalised through one
 * function that states the database's shape contract exactly once.
 *
 * THE DATABASE STILL DECIDES. `app.normalise_rental_pricing()` applies the same
 * normalisation to every insert, whatever the client sends, and
 * `rentals_pricing_model_shape` refuses what neither caught. This is the twin
 * that keeps the desk from meeting those refusals, not a replacement for them.
 */

/** Just enough of a vehicle to price a rental from it. */
export interface VehiclePricingSource {
  readonly pricing_model: RentalPricingModel
  readonly daily_rate_minor: number | null
  readonly base_charge_minor: number | null
  readonly distance_rate_minor: number | null
  readonly included_distance: number | null
  readonly currency: string | null
}

function whole(value: number | null | undefined): number {
  const n = Math.trunc(Number(value) || 0)
  return n > 0 ? n : 0
}

/**
 * The agreed terms with every field the model does not use set to zero.
 *
 * This is the database's shape contract written once in TypeScript:
 *
 *   daily           — no starting charge, no distance rate, no allowance
 *   base_distance   — no day rate, no allowance
 *   daily_distance  — no starting charge, no allowance
 *   daily_included  — no starting charge
 *   base_included   — no day rate
 *
 * A figure that belongs to another model is not a smaller mistake than a wrong
 * figure: it is a contract that means two things at once, which is why the
 * constraint refuses it rather than ignoring it.
 */
export function normalisePricingTerms(terms: DistancePricingTerms): DistancePricingTerms {
  const uses = pricingModelUses(terms.pricingModel)
  return {
    pricingModel: terms.pricingModel,
    dailyRateMinor: uses.dailyRate ? whole(terms.dailyRateMinor) : 0,
    baseChargeMinor: uses.baseCharge ? whole(terms.baseChargeMinor) : 0,
    distanceRateMinor: uses.distanceRate ? whole(terms.distanceRateMinor) : 0,
    includedDistance: uses.includedDistance ? whole(terms.includedDistance) : 0,
  }
}

/** The terms a vehicle offers, normalised. What a new rental starts from. */
export function inheritedPricingTerms(vehicle: VehiclePricingSource): DistancePricingTerms {
  return normalisePricingTerms({
    pricingModel: vehicle.pricing_model,
    dailyRateMinor: whole(vehicle.daily_rate_minor),
    baseChargeMinor: whole(vehicle.base_charge_minor),
    distanceRateMinor: whole(vehicle.distance_rate_minor),
    includedDistance: whole(vehicle.included_distance),
  })
}

/** Whether the agreed terms are the vehicle's, or something negotiated. */
export function pricingTermsDiffer(a: DistancePricingTerms, b: DistancePricingTerms): boolean {
  const left = normalisePricingTerms(a)
  const right = normalisePricingTerms(b)
  return (
    left.pricingModel !== right.pricingModel ||
    left.dailyRateMinor !== right.dailyRateMinor ||
    left.baseChargeMinor !== right.baseChargeMinor ||
    left.distanceRateMinor !== right.distanceRateMinor ||
    left.includedDistance !== right.includedDistance
  )
}

/**
 * Whether an estimated distance has to be given before this can be confirmed.
 *
 * Only `daily_distance`, and only because that model now bills the estimate
 * up front (WP5A §9). The others charge distance from the odometer when the
 * vehicle comes back, so an estimate there is a courtesy and its absence is
 * not a gap in the contract.
 *
 * A deliberate zero is an answer. A blank is not, and must never be read as
 * one: a hire confirmed with a missing estimate would silently bill nothing
 * for distance and then surprise the customer with the whole of it at return.
 */
export function requiresEstimatedDistance(model: RentalPricingModel): boolean {
  return model === 'daily_distance'
}

/** The fields a model asks somebody to fill in, in the order they are shown. */
export interface PricingField {
  readonly key: 'dailyRate' | 'baseCharge' | 'distanceRate' | 'includedDistance'
  readonly label: string
  readonly hint: string
}

export function pricingFieldsFor(model: RentalPricingModel, unit: string): readonly PricingField[] {
  const uses = pricingModelUses(model)
  const fields: PricingField[] = []

  if (uses.dailyRate) {
    fields.push({
      key: 'dailyRate',
      label: 'Daily rate',
      hint: 'Charged for every day of the hire. A started day is charged in full.',
    })
  }
  if (uses.baseCharge) {
    fields.push({
      key: 'baseCharge',
      label: 'Starting charge',
      hint: 'Charged once to take the vehicle, however many days the hire runs.',
    })
  }
  if (uses.distanceRate) {
    fields.push({
      key: 'distanceRate',
      label: uses.includedDistance ? 'Rate beyond the allowance' : 'Distance rate',
      hint: `Per ${unit}.`,
    })
  }
  if (uses.includedDistance) {
    fields.push({
      key: 'includedDistance',
      label:
        model === 'daily_included'
          ? `Included each day (${unit})`
          : `Included in the hire (${unit})`,
      hint:
        model === 'daily_included'
          ? 'Accumulates over the hire: more days, more allowance.'
          : 'One allowance for the whole hire, however many days it runs.',
    })
  }

  return fields
}

/**
 * A plain sentence explaining what the model means for the money.
 *
 * Longer than the one-line hint on the vehicle form on purpose: the vehicle
 * form is where somebody who already knows the five models picks one, and this
 * is where somebody at the desk finds out what they are about to agree to. The
 * difference between a charge per day and a charge per hire is the one the
 * work package named, so each sentence says which it is.
 */
export const PRICING_MODEL_EXPLANATIONS: Readonly<Record<RentalPricingModel, string>> = {
  daily: 'The day rate is charged for every day of the hire. Distance is not charged at all.',
  base_distance:
    'The starting charge is charged once for the hire, however many days it runs, and every unit driven is charged on top.',
  daily_distance:
    'The day rate is charged for every day of the hire, and distance is charged as well. The estimate is billed up front and reconciled against the odometer when the vehicle comes back.',
  daily_included:
    'The day rate is charged for every day of the hire, and each day carries its own included distance. More days buy more allowance; anything beyond the total is charged.',
  base_included:
    'The starting charge is charged once for the hire, however many days it runs, with one included distance for the whole hire. More days do not buy more allowance.',
}

export function describePricingModel(model: RentalPricingModel): string {
  return `${PRICING_MODEL_LABELS[model]}. ${PRICING_MODEL_EXPLANATIONS[model]}`
}
