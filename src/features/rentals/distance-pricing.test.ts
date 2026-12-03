import { describe, expect, it } from 'vitest'

import type { RentalPricingModel } from '@/types/database'

import {
  PRICING_MODELS,
  PRICING_MODEL_LABELS,
  billableDistance,
  distanceAllowance,
  distanceChargeMinor,
  distancePosition,
  isRentalPricingModel,
  pricingModelUses,
  suggestedPricingModel,
  timeChargeMinor,
  type DistancePricingTerms,
} from './distance-pricing'

const terms = (over: Partial<DistancePricingTerms> = {}): DistancePricingTerms => ({
  pricingModel: 'daily',
  dailyRateMinor: 0,
  baseChargeMinor: 0,
  distanceRateMinor: 0,
  includedDistance: 0,
  ...over,
})

/**
 * The five worked examples, as money.
 *
 * These are the figures the work package specified, and they are checked here
 * against the same arithmetic the database runs. The database asserts them too
 * — in its own migration — so a disagreement between the two shows up twice.
 */
describe('the five pricing models', () => {
  it('A — a daily rate with unlimited distance charges nothing for distance', () => {
    const t = terms({ pricingModel: 'daily', dailyRateMinor: 7_500 })
    expect(timeChargeMinor(t, 2)).toBe(15_000)
    expect(distanceChargeMinor('daily', 300, 0, 2, 0)).toBe(0)
  })

  it('A — and charges nothing for distance however far the vehicle went', () => {
    // The point of "unlimited": a rate left over from another model must not
    // start billing because somebody drove a long way.
    expect(distanceChargeMinor('daily', 999_999, 0, 2, 109)).toBe(0)
  })

  it('B — a starting charge applies once per rental, not once per day', () => {
    const t = terms({
      pricingModel: 'base_distance',
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
    })
    expect(timeChargeMinor(t, 1)).toBe(2_500)
    expect(timeChargeMinor(t, 2)).toBe(2_500)
    expect(timeChargeMinor(t, 9)).toBe(2_500)
    expect(distanceChargeMinor('base_distance', 150, 0, 2, 109)).toBe(16_350)
  })

  it('C — a daily rate plus distance charges both', () => {
    const t = terms({
      pricingModel: 'daily_distance',
      dailyRateMinor: 2_500,
      distanceRateMinor: 109,
    })
    expect(timeChargeMinor(t, 2)).toBe(5_000)
    expect(distanceChargeMinor('daily_distance', 150, 0, 2, 109)).toBe(16_350)
    expect(timeChargeMinor(t, 2) + distanceChargeMinor('daily_distance', 150, 0, 2, 109)).toBe(
      21_350,
    )
  })

  it('D — a daily allowance accumulates across the hire', () => {
    expect(distanceAllowance('daily_included', 200, 2)).toBe(400)
    expect(billableDistance('daily_included', 550, 200, 2)).toBe(150)
    expect(distanceChargeMinor('daily_included', 550, 200, 2, 35)).toBe(5_250)
  })

  it('E — a one-time allowance does not accumulate', () => {
    expect(distanceAllowance('base_included', 100, 1)).toBe(100)
    expect(distanceAllowance('base_included', 100, 5)).toBe(100)
    expect(billableDistance('base_included', 180, 100, 1)).toBe(80)
    expect(distanceChargeMinor('base_included', 180, 100, 1, 75)).toBe(6_000)
  })
})

describe('the allowance boundary', () => {
  it('charges nothing below the allowance', () => {
    expect(billableDistance('daily_included', 399, 200, 2)).toBe(0)
  })

  it('charges nothing at exactly the allowance', () => {
    // The off-by-one that would quietly bill every customer who drove their
    // full allowance and no further.
    expect(billableDistance('daily_included', 400, 200, 2)).toBe(0)
    expect(distanceChargeMinor('daily_included', 400, 200, 2, 35)).toBe(0)
  })

  it('charges the first unit over', () => {
    expect(billableDistance('daily_included', 401, 200, 2)).toBe(1)
    expect(distanceChargeMinor('daily_included', 401, 200, 2, 35)).toBe(35)
  })

  it('never turns unused allowance into a credit', () => {
    expect(billableDistance('daily_included', 10, 200, 2)).toBe(0)
    expect(distanceChargeMinor('daily_included', 10, 200, 2, 35)).toBe(0)
  })
})

describe('zero and nonsense inputs', () => {
  it('treats a zero-distance rental as legitimate, not missing', () => {
    expect(billableDistance('daily_distance', 0, 0, 2)).toBe(0)
    expect(distanceChargeMinor('daily_distance', 0, 0, 2, 109)).toBe(0)
  })

  it('never produces a negative charge from a negative distance', () => {
    // The odometer constraint refuses this in the database; nothing here may
    // turn it into money owed back either.
    expect(billableDistance('daily_distance', -500, 0, 2)).toBe(0)
    expect(distanceChargeMinor('daily_distance', -500, 0, 2, 109)).toBe(0)
  })

  it('ignores a negative rate rather than crediting the customer', () => {
    expect(distanceChargeMinor('daily_distance', 100, 0, 1, -109)).toBe(0)
  })

  it('reads string amounts, which is how postgrest returns bigints', () => {
    expect(distanceChargeMinor('daily_distance', '150' as never, 0, 2, '109' as never)).toBe(16_350)
  })
})

describe('exact arithmetic', () => {
  it('multiplies integers, so no rounding is ever reached', () => {
    // $1.09 x 150 is the example that a float would render as 163.49999...
    expect(distanceChargeMinor('base_distance', 150, 0, 1, 109)).toBe(16_350)
    expect(Number.isSafeInteger(distanceChargeMinor('base_distance', 150, 0, 1, 109))).toBe(true)
  })

  it('agrees with itself over a long run of rates and distances', () => {
    for (let distance = 0; distance <= 500; distance += 7) {
      for (const rate of [1, 35, 75, 109, 129, 999]) {
        const charge = distanceChargeMinor('daily_distance', distance, 0, 1, rate)
        expect(charge).toBe(distance * rate)
        expect(Number.isInteger(charge)).toBe(true)
      }
    }
  })
})

describe('pricingModelUses', () => {
  it('names which fields each model actually uses', () => {
    expect(pricingModelUses('daily')).toEqual({
      dailyRate: true,
      baseCharge: false,
      distanceRate: false,
      includedDistance: false,
    })
    expect(pricingModelUses('base_distance')).toEqual({
      dailyRate: false,
      baseCharge: true,
      distanceRate: true,
      includedDistance: false,
    })
    expect(pricingModelUses('daily_included')).toEqual({
      dailyRate: true,
      baseCharge: false,
      distanceRate: true,
      includedDistance: true,
    })
    expect(pricingModelUses('base_included')).toEqual({
      dailyRate: false,
      baseCharge: true,
      distanceRate: true,
      includedDistance: true,
    })
  })

  it('never claims a model uses both a daily rate and a starting charge', () => {
    for (const model of PRICING_MODELS) {
      const uses = pricingModelUses(model)
      expect(uses.dailyRate && uses.baseCharge).toBe(false)
    }
  })
})

describe('distancePosition', () => {
  const usage = terms({
    pricingModel: 'daily_included',
    dailyRateMinor: 7_500,
    includedDistance: 200,
    distanceRateMinor: 35,
  })

  it('marks the figure as an estimate before the vehicle is back', () => {
    const position = distancePosition({
      terms: usage,
      billableDays: 2,
      unit: 'km',
      estimatedDistance: 550,
    })

    expect(position.isEstimate).toBe(true)
    expect(position.actualDistance).toBeNull()
    expect(position.billableDistance).toBe(150)
    expect(position.chargeMinor).toBe(5_250)
  })

  it('switches to the odometer the moment it exists, ignoring the estimate', () => {
    const position = distancePosition({
      terms: usage,
      billableDays: 2,
      unit: 'km',
      estimatedDistance: 550,
      pickupOdometer: 10_000,
      returnOdometer: 10_300,
    })

    // The estimate said 550 and would have charged 5250. The odometer says 300,
    // which is under the 400 allowance, so nothing is owed.
    expect(position.isEstimate).toBe(false)
    expect(position.actualDistance).toBe(300)
    expect(position.chargeMinor).toBe(0)
  })

  it('says it does not know, rather than saying zero', () => {
    /*
     * The distinction the screen depends on. A usage-based rental with no
     * estimate has an UNKNOWN distance charge, not a zero one, and showing a
     * confident total would be telling the customer a price that is not the
     * price.
     */
    const position = distancePosition({ terms: usage, billableDays: 2, unit: 'km' })

    expect(position.isUnknown).toBe(true)
    expect(position.isUsageBased).toBe(true)
    expect(position.chargeMinor).toBe(0)
  })

  it('is never unknown for a daily rental, which has nothing to know', () => {
    const position = distancePosition({
      terms: terms({ pricingModel: 'daily', dailyRateMinor: 7_500 }),
      billableDays: 2,
      unit: 'km',
    })

    expect(position.isUsageBased).toBe(false)
    expect(position.isUnknown).toBe(false)
  })

  it('reports the allowance so the screen can show what was included', () => {
    const position = distancePosition({ terms: usage, billableDays: 3, unit: 'mi' })
    expect(position.allowance).toBe(600)
    expect(position.unit).toBe('mi')
  })
})

describe('suggestedPricingModel', () => {
  it('suggests a one-charge model for a moving truck', () => {
    expect(suggestedPricingModel('Moving truck')).toBe('base_included')
    expect(suggestedPricingModel('Box van')).toBe('base_included')
  })

  it('suggests distance pricing for commercial vehicles', () => {
    expect(suggestedPricingModel('Cargo van')).toBe('daily_included')
    expect(suggestedPricingModel('Pickup')).toBe('daily_included')
    expect(suggestedPricingModel('Tipper truck')).toBe('base_distance')
  })

  it('leaves passenger categories on the daily model', () => {
    expect(suggestedPricingModel('Economy')).toBe('daily')
    expect(suggestedPricingModel('SUV')).toBe('daily')
    expect(suggestedPricingModel('Luxury saloon')).toBe('daily')
  })

  it('shrugs at a category it does not recognise', () => {
    // A wrong guess the operator has to undo is worse than no guess.
    expect(suggestedPricingModel('Fleet group 7')).toBeNull()
    expect(suggestedPricingModel('')).toBeNull()
    expect(suggestedPricingModel(null)).toBeNull()
    expect(suggestedPricingModel(undefined)).toBeNull()
  })
})

describe('every model has a behaviour', () => {
  it('is accepted by the guard and has a label', () => {
    for (const model of PRICING_MODELS satisfies readonly RentalPricingModel[]) {
      expect(isRentalPricingModel(model)).toBe(true)
      expect(PRICING_MODEL_LABELS[model]).toBeTruthy()
      expect(typeof distanceAllowance(model, 100, 2)).toBe('number')
      expect(typeof billableDistance(model, 100, 50, 2)).toBe('number')
    }
  })

  it('rejects anything else, so a hand-edited value cannot inject a model', () => {
    expect(isRentalPricingModel('daily; drop table')).toBe(false)
    expect(isRentalPricingModel('')).toBe(false)
  })
})
