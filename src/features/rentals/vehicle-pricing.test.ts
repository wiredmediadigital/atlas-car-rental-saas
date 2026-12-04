import { describe, expect, it } from 'vitest'

import {
  describePricingModel,
  inheritedPricingTerms,
  normalisePricingTerms,
  pricingFieldsFor,
  pricingTermsDiffer,
  requiresEstimatedDistance,
  type VehiclePricingSource,
} from './vehicle-pricing'

import type { RentalPricingModel } from '@/types/database'

/**
 * The pricing contract, stated once and asserted here.
 *
 * `rentals_pricing_model_shape` and `app.normalised_rental_pricing` say the
 * same thing in the database; `supabase/tests/upfront-distance-billing.test.ts`
 * drives the payload against them. What is checked here is the half the
 * browser is responsible for, and the sequence that broke: the figures a
 * vehicle offers, and what happens to them when the chosen vehicle changes.
 */

function vehicle(over: Partial<VehiclePricingSource> = {}): VehiclePricingSource {
  return {
    pricing_model: 'daily',
    daily_rate_minor: 7_500,
    base_charge_minor: 0,
    distance_rate_minor: 0,
    included_distance: 0,
    currency: 'USD',
    ...over,
  }
}

const CAR = vehicle({
  pricing_model: 'daily_distance',
  daily_rate_minor: 2_400,
  distance_rate_minor: 195,
})
const VAN = vehicle({
  pricing_model: 'base_distance',
  daily_rate_minor: 0,
  base_charge_minor: 2_500,
  distance_rate_minor: 109,
})

describe('the figures a model uses', () => {
  const ALL: Record<RentalPricingModel, readonly string[]> = {
    daily: ['dailyRate'],
    base_distance: ['baseCharge', 'distanceRate'],
    daily_distance: ['dailyRate', 'distanceRate'],
    daily_included: ['dailyRate', 'distanceRate', 'includedDistance'],
    base_included: ['baseCharge', 'distanceRate', 'includedDistance'],
  }

  for (const [model, expected] of Object.entries(ALL) as [RentalPricingModel, string[]][]) {
    it(`${model} asks for ${expected.join(', ')}`, () => {
      expect(pricingFieldsFor(model, 'km').map((field) => field.key)).toEqual(expected)
    })

    it(`${model} keeps nothing else`, () => {
      // Every figure set, so anything surviving normalisation was deliberate.
      const normalised = normalisePricingTerms({
        pricingModel: model,
        dailyRateMinor: 2_400,
        baseChargeMinor: 2_500,
        distanceRateMinor: 195,
        includedDistance: 100,
      })
      const kept = Object.entries({
        dailyRate: normalised.dailyRateMinor,
        baseCharge: normalised.baseChargeMinor,
        distanceRate: normalised.distanceRateMinor,
        includedDistance: normalised.includedDistance,
      })
        .filter(([, value]) => value !== 0)
        .map(([key]) => key)
      expect(kept).toEqual(expected)
    })
  }

  it('refuses to carry a negative figure into a contract', () => {
    expect(
      normalisePricingTerms({
        pricingModel: 'daily',
        dailyRateMinor: -5_000,
        baseChargeMinor: 0,
        distanceRateMinor: 0,
        includedDistance: 0,
      }).dailyRateMinor,
    ).toBe(0)
  })
})

describe('what a vehicle offers', () => {
  it('is its own price list, cleaned to the shape its model allows', () => {
    expect(inheritedPricingTerms(VAN)).toEqual({
      pricingModel: 'base_distance',
      dailyRateMinor: 0,
      baseChargeMinor: 2_500,
      distanceRateMinor: 109,
      includedDistance: 0,
    })
  })

  it('survives a vehicle whose unused columns are null', () => {
    expect(
      inheritedPricingTerms({
        pricing_model: 'daily',
        daily_rate_minor: 5_000,
        base_charge_minor: null,
        distance_rate_minor: null,
        included_distance: null,
        currency: null,
      }),
    ).toEqual({
      pricingModel: 'daily',
      dailyRateMinor: 5_000,
      baseChargeMinor: 0,
      distanceRateMinor: 0,
      includedDistance: 0,
    })
  })
})

describe('changing the chosen vehicle', () => {
  /*
   * THE DEFECT THE OWNER HIT. The booking wizard reloaded the pricing model
   * and the figures belonging to it when the chosen vehicle's MODEL changed,
   * and reloaded the day rate only while its box was still empty. These two
   * sequences are what that produced.
   */

  it('a day-rate car then a starting-charge van: no day rate survives', () => {
    const first = inheritedPricingTerms(CAR)
    const second = inheritedPricingTerms(VAN)

    // What the old code submitted: the van's terms, the car's day rate.
    const asItWas = { ...second, dailyRateMinor: first.dailyRateMinor }
    expect(asItWas.dailyRateMinor).toBe(2_400)

    // Which the contract refuses — a starting-charge hire carries no day rate.
    expect(normalisePricingTerms(asItWas).dailyRateMinor).toBe(0)
    expect(second.dailyRateMinor).toBe(0)
  })

  it('two cars on one model: the second vehicle is priced as itself', () => {
    const cheap = inheritedPricingTerms(CAR)
    const dear = inheritedPricingTerms(
      vehicle({
        pricing_model: 'daily_distance',
        daily_rate_minor: 9_000,
        distance_rate_minor: 300,
      }),
    )

    // The old reload fired only when the model changed, and it did not here.
    expect(cheap.pricingModel).toBe(dear.pricingModel)
    expect(pricingTermsDiffer(cheap, dear)).toBe(true)
    expect(dear.dailyRateMinor).toBe(9_000)
    expect(dear.distanceRateMinor).toBe(300)
  })
})

describe('telling a negotiated rate from the vehicle own', () => {
  it('says no when the terms are the vehicle own', () => {
    expect(pricingTermsDiffer(inheritedPricingTerms(CAR), inheritedPricingTerms(CAR))).toBe(false)
  })

  it('says yes to a different rate', () => {
    const agreed = { ...inheritedPricingTerms(CAR), dailyRateMinor: 2_000 }
    expect(pricingTermsDiffer(agreed, inheritedPricingTerms(CAR))).toBe(true)
  })

  it('says no to a figure the model does not use, however it was left there', () => {
    // A stale starting charge on a daily-rate contract is not a negotiation.
    // It is noise, and both sides of the comparison clear it.
    const noisy = { ...inheritedPricingTerms(CAR), baseChargeMinor: 9_999 }
    expect(pricingTermsDiffer(noisy, inheritedPricingTerms(CAR))).toBe(false)
  })
})

describe('the estimate a hire needs before it can be confirmed', () => {
  it('is asked for by daily-rate-plus-distance, and by nothing else', () => {
    expect(requiresEstimatedDistance('daily_distance')).toBe(true)
    for (const model of ['daily', 'base_distance', 'daily_included', 'base_included'] as const) {
      expect(requiresEstimatedDistance(model)).toBe(false)
    }
  })
})

describe('what the desk is told a model means', () => {
  const MODELS: readonly RentalPricingModel[] = [
    'daily',
    'base_distance',
    'daily_distance',
    'daily_included',
    'base_included',
  ]

  it.each(MODELS)('%s explains itself', (model) => {
    const sentence = describePricingModel(model)
    expect(sentence.length).toBeGreaterThan(40)
    // The distinction the work package named: per day, or once per hire.
    const perDay = model === 'daily' || model === 'daily_distance' || model === 'daily_included'
    expect(sentence).toMatch(perDay ? /every day of the hire/ : /once for the hire/)
  })
})
