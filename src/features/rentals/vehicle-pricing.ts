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

/**
 * Just enough of a vehicle to price a rental from it.
 *
 * Every field is optional and possibly null, which is not pedantry: the type
 * used to declare `pricing_model` as always present, `public.vehicle_fleet`
 * did not return it, and TypeScript therefore asserted the opposite of the
 * truth. Declaring what a row MIGHT be missing is what lets
 * `incompletePricingSource` say so out loud.
 */
export interface VehiclePricingSource {
  readonly pricing_model?: RentalPricingModel | null
  readonly daily_rate_minor?: number | null
  readonly base_charge_minor?: number | null
  readonly distance_rate_minor?: number | null
  readonly included_distance?: number | null
  readonly currency?: string | null
}

/**
 * Whether a vehicle row is missing the pricing the product needs from it.
 *
 * WHY THIS IS NOT A SILENT DEFAULT. It used to be one. A row arriving without
 * `pricing_model` ran through `pricingModelUses(undefined)`, which says a day
 * rate is not used, so the normaliser cleared the $30 day rate it had just
 * been given. The booking then persisted as a rental costing nothing, with no
 * hire line, and nobody was told.
 *
 * A missing figure is a broken read, not a free hire. It returns the reason so
 * a caller can put it on the screen rather than guess, and `null` when the row
 * is complete.
 */
export function incompletePricingSource(vehicle: VehiclePricingSource): string | null {
  if (vehicle.pricing_model === undefined || vehicle.pricing_model === null) {
    return 'This vehicle’s pricing could not be read, so it cannot be quoted. Open the vehicle and check its pricing, then try again.'
  }

  const uses = pricingModelUses(vehicle.pricing_model)

  if (uses.dailyRate && !(Number(vehicle.daily_rate_minor) > 0)) {
    return 'This vehicle has no daily rate set. Open the vehicle and give it one before booking it.'
  }
  if (uses.baseCharge && !(Number(vehicle.base_charge_minor) > 0)) {
    return 'This vehicle has no starting charge set. Open the vehicle and give it one before booking it.'
  }
  if (uses.distanceRate && !(Number(vehicle.distance_rate_minor) > 0)) {
    return 'This vehicle charges for distance but has no rate per unit set. Open the vehicle and give it one before booking it.'
  }

  return null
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
/**
 * The vehicle's own terms, or a refusal.
 *
 * It throws rather than returning zeros, because the zeros were the defect:
 * they looked exactly like a vehicle somebody had deliberately priced at
 * nothing. Callers that can show a message should ask
 * `incompletePricingSource` first; this is the backstop for the ones that
 * cannot, and it fails loudly rather than quietly.
 */
export class IncompleteVehiclePricingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IncompleteVehiclePricingError'
  }
}

export function inheritedPricingTerms(vehicle: VehiclePricingSource): DistancePricingTerms {
  const problem = incompletePricingSource(vehicle)
  if (problem !== null) throw new IncompleteVehiclePricingError(problem)

  return normalisePricingTerms({
    pricingModel: vehicle.pricing_model as RentalPricingModel,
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

/* -------------------------------------------------------------------------- */
/* The simplified pricing architecture                                        */
/* -------------------------------------------------------------------------- */

/**
 * What an agency actually configures on a vehicle, from 2026-12-05.
 *
 * THE OWNER WITHDREW THE FIVE-MODEL SELECTOR. Every new vehicle and every new
 * rental is hired on a DAILY RATE; what varies is the distance policy, and
 * there are three of those:
 *
 *   unlimited            no distance charge, whatever is driven
 *   allowance of nought  every unit driven is charged
 *   allowance of n       n per day, accumulated over the billable days, and
 *                        only what exceeds the total is charged
 *
 * These are three CONFIGURATIONS of one architecture, not three engines. They
 * map onto the existing `rental_pricing_model` values, which stay in the
 * database because historical contracts are written in them:
 *
 *   unlimited  -> daily
 *   zero       -> daily_distance
 *   positive   -> daily_included
 *
 * `base_distance` and `base_included` — the starting-charge models — are
 * withdrawn from new configuration and new bookings. They are NOT removed:
 * existing contracts keep their agreed terms, and the enum, the columns and
 * the arithmetic all remain so those contracts can be serviced and completed.
 */
export interface SimplePricingConfiguration {
  readonly dailyRateMinor: number
  readonly unlimitedDistance: boolean
  /** Per billable day. Meaningless, and forced to nought, when unlimited. */
  readonly includedPerDay: number
  /** Charged per unit beyond the accumulated allowance. Nought when unlimited. */
  readonly excessRateMinor: number
}

/**
 * The model a simplified configuration is stored as.
 *
 * Derived rather than chosen, which is the whole point of the withdrawal: an
 * operator answers questions about their own business — "is distance
 * unlimited?", "how much is included?" — and the model is a consequence they
 * never have to learn.
 */
export function pricingModelFor(config: SimplePricingConfiguration): RentalPricingModel {
  if (config.unlimitedDistance) return 'daily'
  return config.includedPerDay > 0 ? 'daily_included' : 'daily_distance'
}

/** The simplified configuration as the five stored columns. */
export function termsFromConfiguration(config: SimplePricingConfiguration): DistancePricingTerms {
  return normalisePricingTerms({
    pricingModel: pricingModelFor(config),
    dailyRateMinor: config.dailyRateMinor,
    baseChargeMinor: 0,
    distanceRateMinor: config.unlimitedDistance ? 0 : config.excessRateMinor,
    includedDistance: config.unlimitedDistance ? 0 : config.includedPerDay,
  })
}

/** The stored columns read back as a simplified configuration. */
export function configurationFromTerms(terms: DistancePricingTerms): SimplePricingConfiguration {
  const normalised = normalisePricingTerms(terms)
  return {
    dailyRateMinor: normalised.dailyRateMinor,
    unlimitedDistance: normalised.distanceRateMinor === 0,
    includedPerDay: normalised.includedDistance,
    excessRateMinor: normalised.distanceRateMinor,
  }
}

/**
 * Whether a model is one a new vehicle or booking may still be given.
 *
 * The starting-charge models answer false. Reading, servicing and completing
 * a contract already written in one is unaffected — this governs what may be
 * CREATED, which is what the owner withdrew.
 */
export function isWithdrawnPricingModel(model: RentalPricingModel): boolean {
  return model === 'base_distance' || model === 'base_included'
}
