import type { RentalPricingModel } from '@/types/database'

/**
 * Usage-based rental pricing.
 *
 * THE DATABASE IS THE AUTHORITY. `public.rental_distance_charge_minor` works
 * out what a rental's distance comes to, and `app.post_rental_distance_charge`
 * posts it when the vehicle comes back. Everything here is the twin of that
 * arithmetic, so the quote on screen before the hire and the breakdown on
 * screen after it are not guesses — and the test suite asserts the two against
 * each other on the same inputs, exactly as `billableDays()` and
 * `public.rental_billable_days()` are already held together.
 *
 * Nothing in this file is ever posted. An estimate is a conversation; the
 * charge is what the odometer said.
 *
 * ONE RATE, NOT TWO. "Distance rate" and "excess distance rate" are the same
 * number seen through whether an allowance exists. With no allowance every
 * unit is billable; with one, only the excess is. Two fields would let an
 * agency configure a contradiction, and no model uses both.
 *
 * UNITS ARE THE AGENCY'S. Odometer readings are stored units interpreted
 * through `organization_settings.distance_unit`, and nothing anywhere in Pevvy
 * converts between kilometres and miles. The rental snapshots the unit so a
 * later settings change cannot reinterpret an agreed contract.
 */

/** The agreed terms a rental carries, and a vehicle offers. */
export interface DistancePricingTerms {
  readonly pricingModel: RentalPricingModel
  readonly dailyRateMinor: number
  readonly baseChargeMinor: number
  readonly distanceRateMinor: number
  readonly includedDistance: number
}

export const PRICING_MODELS: readonly RentalPricingModel[] = [
  'daily',
  'base_distance',
  'daily_distance',
  'daily_included',
  'base_included',
]

export function isRentalPricingModel(value: string): value is RentalPricingModel {
  return (PRICING_MODELS as readonly string[]).includes(value)
}

/** What the agency picks from. Plain words, because this is a commercial choice. */
export const PRICING_MODEL_LABELS: Readonly<Record<RentalPricingModel, string>> = {
  daily: 'Daily rate, unlimited distance',
  base_distance: 'Starting charge, plus distance',
  daily_distance: 'Daily rate, plus distance',
  daily_included: 'Daily rate, with distance included each day',
  base_included: 'Starting charge, with distance included',
}

export const PRICING_MODEL_HINTS: Readonly<Record<RentalPricingModel, string>> = {
  daily: 'What most passenger hire uses. Drive as far as you like.',
  base_distance:
    'One charge to take the vehicle, then every unit driven. Common for vans and trucks.',
  daily_distance: 'A rate for the days and a rate for the distance.',
  daily_included: 'An allowance for each day of the hire; anything beyond it is charged.',
  base_included: 'One charge, one allowance for the whole hire; anything beyond it is charged.',
}

/** Whether a model charges for the days, the start, the distance, an allowance. */
export function pricingModelUses(model: RentalPricingModel): {
  readonly dailyRate: boolean
  readonly baseCharge: boolean
  readonly distanceRate: boolean
  readonly includedDistance: boolean
} {
  return {
    dailyRate: model === 'daily' || model === 'daily_distance' || model === 'daily_included',
    baseCharge: model === 'base_distance' || model === 'base_included',
    distanceRate: model !== 'daily',
    includedDistance: model === 'daily_included' || model === 'base_included',
  }
}

/**
 * The distance included in the agreed price.
 *
 * Accumulates across the hire under `daily_included` — 200 a day for two days
 * is 400 — and applies once under `base_included`, however long the hire runs.
 * That difference is the whole distinction between the two models, and it is
 * also what an extension must not get wrong: extending a daily hire buys more
 * allowance, extending a one-charge hire does not.
 *
 * Twin of `public.rental_distance_allowance`.
 */
export function distanceAllowance(
  model: RentalPricingModel,
  includedDistance: number,
  billableDays: number,
): number {
  const included = Math.max(0, Math.trunc(Number(includedDistance) || 0))
  const days = Math.max(0, Math.trunc(Number(billableDays) || 0))

  if (model === 'daily_included') return included * days
  if (model === 'base_included') return included
  return 0
}

/**
 * Distance that is actually charged for.
 *
 * Never below zero: a hire driven less than its allowance is not a credit.
 * Always zero under `daily`, where distance is not priced at all.
 *
 * Twin of `public.rental_billable_distance`.
 */
export function billableDistance(
  model: RentalPricingModel,
  actualDistance: number,
  includedDistance: number,
  billableDays: number,
): number {
  if (model === 'daily') return 0
  const actual = Math.max(0, Math.trunc(Number(actualDistance) || 0))
  return Math.max(0, actual - distanceAllowance(model, includedDistance, billableDays))
}

/**
 * What the distance comes to, in minor units.
 *
 * Integer units times integer minor units. The product is exact, so no
 * rounding is reached and no floating point is involved — which is the reason
 * the rate is held as minor units per distance unit rather than as a decimal.
 *
 * Twin of `public.rental_distance_charge_minor`.
 */
export function distanceChargeMinor(
  model: RentalPricingModel,
  actualDistance: number,
  includedDistance: number,
  billableDays: number,
  distanceRateMinor: number,
): number {
  const rate = Math.max(0, Math.trunc(Number(distanceRateMinor) || 0))
  return billableDistance(model, actualDistance, includedDistance, billableDays) * rate
}

/** The time-based part of the hire: days at a rate, or one starting charge. */
export function timeChargeMinor(terms: DistancePricingTerms, billableDays: number): number {
  const uses = pricingModelUses(terms.pricingModel)
  if (uses.baseCharge) return Math.max(0, Math.trunc(Number(terms.baseChargeMinor) || 0))
  const days = Math.max(0, Math.trunc(Number(billableDays) || 0))
  return days * Math.max(0, Math.trunc(Number(terms.dailyRateMinor) || 0))
}

/**
 * A rental's distance position, for display.
 *
 * `actualDistance` is null until the vehicle is back. That is the difference
 * the screen has to keep visible: before the return there is an ESTIMATE, and
 * an estimate is not a charge. After it there is a figure that has been posted
 * to the books.
 */
export interface DistancePosition {
  readonly model: RentalPricingModel
  readonly allowance: number
  /** Null when the vehicle has not come back, or no reading was taken. */
  readonly actualDistance: number | null
  readonly billableDistance: number
  readonly chargeMinor: number
  readonly rateMinor: number
  readonly unit: string
  /** True while the figures come from an estimate rather than the odometer. */
  readonly isEstimate: boolean
  /** True when distance is priced at all. */
  readonly isUsageBased: boolean
  /** True when distance is priced and nobody has said how far. */
  readonly isUnknown: boolean
}

export function distancePosition(input: {
  readonly terms: DistancePricingTerms
  readonly billableDays: number
  readonly unit: string
  readonly pickupOdometer?: number | null
  readonly returnOdometer?: number | null
  readonly estimatedDistance?: number | null
}): DistancePosition {
  const { terms, billableDays, unit } = input
  const isUsageBased = terms.pricingModel !== 'daily'

  const hasReadings =
    input.pickupOdometer !== null &&
    input.pickupOdometer !== undefined &&
    input.returnOdometer !== null &&
    input.returnOdometer !== undefined

  const actual = hasReadings
    ? Math.max(0, Number(input.returnOdometer) - Number(input.pickupOdometer))
    : null

  const estimated =
    input.estimatedDistance === null || input.estimatedDistance === undefined
      ? null
      : Math.max(0, Math.trunc(Number(input.estimatedDistance)))

  // The odometer wins the moment it exists. Before that the estimate stands in,
  // clearly marked; with neither, the charge is simply not yet knowable and
  // must not be shown as zero.
  const basis = actual ?? estimated

  return {
    model: terms.pricingModel,
    allowance: distanceAllowance(terms.pricingModel, terms.includedDistance, billableDays),
    actualDistance: actual,
    billableDistance:
      basis === null
        ? 0
        : billableDistance(terms.pricingModel, basis, terms.includedDistance, billableDays),
    chargeMinor:
      basis === null
        ? 0
        : distanceChargeMinor(
            terms.pricingModel,
            basis,
            terms.includedDistance,
            billableDays,
            terms.distanceRateMinor,
          ),
    rateMinor: terms.distanceRateMinor,
    unit,
    isEstimate: actual === null && estimated !== null,
    isUsageBased,
    isUnknown: isUsageBased && basis === null,
  }
}

/**
 * The category's suggested model, for a vehicle being added.
 *
 * A SUGGESTION, and only ever that: it is offered when nobody has chosen yet,
 * it is never applied to a vehicle that already has a model, and changing a
 * category never rewrites a model somebody set on purpose. An agency running
 * passenger cars and a moving truck should not have the truck's pricing forced
 * on the cars, nor the cars' on the truck.
 *
 * The categories are free text, so this matches loosely and shrugs when it
 * does not recognise a word. A wrong guess that the operator has to undo is
 * worse than no guess.
 */
const CATEGORY_SUGGESTIONS: readonly (readonly [RegExp, RentalPricingModel])[] = [
  [/\b(moving|box|luton|removal)\b/i, 'base_included'],
  [/\b(truck|lorry|hgv|tipper|flatbed)\b/i, 'base_distance'],
  [/\b(van|cargo|panel|transit|pickup|pick-up|ute)\b/i, 'daily_included'],
  [/\b(car|saloon|sedan|hatchback|suv|estate|coupe|convertible|mpv|minivan)\b/i, 'daily'],
  [/\b(economy|compact|midsize|mid-size|luxury|premium|standard|full-size)\b/i, 'daily'],
]

export function suggestedPricingModel(
  category: string | null | undefined,
): RentalPricingModel | null {
  const text = (category ?? '').trim()
  if (text === '') return null
  for (const [pattern, model] of CATEGORY_SUGGESTIONS) {
    if (pattern.test(text)) return model
  }
  return null
}

/**
 * How a price is advertised, in one place.
 *
 * The vehicle form, the fleet list, the public booking page, the quote and the
 * rental agreement all have to say the same thing about the same vehicle. Five
 * hand-written versions is how "$25 starting charge" ends up displayed as
 * "$25/day" on one screen — which is not a cosmetic difference but a false
 * price, and the one the work package named specifically.
 *
 * `formatAmount` is injected rather than imported so this stays usable from
 * the Edge Function's shared code, which has no access to the browser's
 * locale.
 */
export function describePricing(
  terms: DistancePricingTerms,
  unit: string,
  formatAmount: (minor: number) => string,
): string {
  const rate = formatAmount(terms.distanceRateMinor)
  const perUnit = `${rate}/${unit}`

  switch (terms.pricingModel) {
    case 'daily':
      return `${formatAmount(terms.dailyRateMinor)}/day — unlimited distance`
    case 'base_distance':
      return `${formatAmount(terms.baseChargeMinor)} starting charge + ${perUnit}`
    case 'daily_distance':
      return `${formatAmount(terms.dailyRateMinor)}/day + ${perUnit}`
    case 'daily_included':
      return `${formatAmount(terms.dailyRateMinor)}/day — ${terms.includedDistance} ${unit}/day included, then ${perUnit}`
    case 'base_included':
      return `${formatAmount(terms.baseChargeMinor)} starting charge — ${terms.includedDistance} ${unit} included, then ${perUnit}`
  }
}

/**
 * The sentence an agreement needs: that the final figure is not yet known.
 *
 * Returned as null for a daily hire, where the price IS the price and a
 * caveat would be noise that teaches people to skip the caveats.
 */
export function usageCaveat(model: RentalPricingModel, unit: string): string | null {
  if (model === 'daily') return null
  return `The distance charge is worked out from the odometer when the vehicle comes back, so the final total depends on how far it is driven. Distances are in ${unit}.`
}
