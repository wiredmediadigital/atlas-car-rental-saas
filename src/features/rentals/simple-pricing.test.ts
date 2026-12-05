import { describe, expect, it } from 'vitest'

import {
  configurationFromTerms,
  isWithdrawnPricingModel,
  pricingModelFor,
  termsFromConfiguration,
} from './vehicle-pricing'
import { billableDistance, describePricing, distanceChargeMinor } from './distance-pricing'

/**
 * The preview sentence is `describePricing`, the function the booking page and
 * the rental wizard already use. There is deliberately no second one for the
 * simplified configuration: two functions describing one vehicle is how a
 * price ends up advertised one way and charged another.
 */
const describeConfiguration = (
  config: Parameters<typeof termsFromConfiguration>[0],
  unit: string,
  money: (minor: number) => string,
) => describePricing(termsFromConfiguration(config), unit, money)

/**
 * The simplified pricing architecture, and the owner's own acceptance figures.
 *
 * WHAT CHANGED AND WHAT DID NOT. The five-model selector is withdrawn from new
 * configuration; the three remaining shapes are CONFIGURATIONS of one daily
 * rate, not three engines. They are stored as the existing enum values,
 * because historical contracts are written in them and this programme does not
 * rewrite history to tidy a vocabulary.
 *
 * The arithmetic is deliberately NOT reimplemented here. These cases drive
 * `distanceChargeMinor`, the function the database and the browser already
 * share, because the one thing worse than a wrong figure is two functions that
 * disagree about it.
 */

const money = (minor: number) => `$${(minor / 100).toFixed(2)}`

describe('three configurations, one architecture', () => {
  it('stores unlimited distance as the plain daily model', () => {
    const config = {
      dailyRateMinor: 3_000,
      unlimitedDistance: true,
      includedPerDay: 0,
      excessRateMinor: 0,
    }
    expect(pricingModelFor(config)).toBe('daily')

    const terms = termsFromConfiguration(config)
    expect(terms.dailyRateMinor).toBe(3_000)
    // Normalised away, not merely ignored: the shape constraint requires it.
    expect(terms.distanceRateMinor).toBe(0)
    expect(terms.includedDistance).toBe(0)
    expect(terms.baseChargeMinor).toBe(0)
  })

  it('stores a zero allowance as daily-plus-distance', () => {
    const config = {
      dailyRateMinor: 3_000,
      unlimitedDistance: false,
      includedPerDay: 0,
      excessRateMinor: 195,
    }
    expect(pricingModelFor(config)).toBe('daily_distance')
    expect(termsFromConfiguration(config).distanceRateMinor).toBe(195)
  })

  it('stores a positive allowance as daily-with-an-allowance', () => {
    const config = {
      dailyRateMinor: 3_000,
      unlimitedDistance: false,
      includedPerDay: 200,
      excessRateMinor: 195,
    }
    expect(pricingModelFor(config)).toBe('daily_included')

    const terms = termsFromConfiguration(config)
    expect(terms.includedDistance).toBe(200)
    expect(terms.distanceRateMinor).toBe(195)
  })

  it('clears the allowance and the excess rate when distance is unlimited', () => {
    // An operator who sets an allowance and then ticks unlimited must not
    // leave a stale figure behind: the constraint refuses it, and the screen
    // should show what will be stored.
    const terms = termsFromConfiguration({
      dailyRateMinor: 3_000,
      unlimitedDistance: true,
      includedPerDay: 200,
      excessRateMinor: 195,
    })
    expect(terms.includedDistance).toBe(0)
    expect(terms.distanceRateMinor).toBe(0)
  })

  it('reads every configuration back as it was set', () => {
    for (const config of [
      { dailyRateMinor: 3_000, unlimitedDistance: true, includedPerDay: 0, excessRateMinor: 0 },
      { dailyRateMinor: 3_000, unlimitedDistance: false, includedPerDay: 0, excessRateMinor: 195 },
      {
        dailyRateMinor: 3_000,
        unlimitedDistance: false,
        includedPerDay: 200,
        excessRateMinor: 195,
      },
    ]) {
      expect(configurationFromTerms(termsFromConfiguration(config))).toEqual(config)
    }
  })
})

describe('what the customer is told', () => {
  it('says each configuration the way the owner wrote it', () => {
    const unit = 'km'
    expect(
      describeConfiguration(
        { dailyRateMinor: 3_000, unlimitedDistance: true, includedPerDay: 0, excessRateMinor: 0 },
        unit,
        money,
      ),
    ).toBe('$30.00/day — unlimited distance')

    expect(
      describeConfiguration(
        {
          dailyRateMinor: 3_000,
          unlimitedDistance: false,
          includedPerDay: 0,
          excessRateMinor: 195,
        },
        unit,
        money,
      ),
    ).toBe('$30.00/day + $1.95/km')

    expect(
      describeConfiguration(
        {
          dailyRateMinor: 3_000,
          unlimitedDistance: false,
          includedPerDay: 200,
          excessRateMinor: 195,
        },
        unit,
        money,
      ),
    ).toBe('$30.00/day — 200 km/day included, then $1.95/km')
  })
})

describe('the starting charge is withdrawn, not deleted', () => {
  it('refuses the two starting-charge models for anything new', () => {
    expect(isWithdrawnPricingModel('base_distance')).toBe(true)
    expect(isWithdrawnPricingModel('base_included')).toBe(true)
  })

  it('leaves the three daily configurations available', () => {
    for (const model of ['daily', 'daily_distance', 'daily_included'] as const) {
      expect(isWithdrawnPricingModel(model)).toBe(false)
    }
  })
})

/**
 * The owner's acceptance examples, at $30 a day over three days with 20% VAT.
 *
 * Stated as the arithmetic the product performs, through the shared functions,
 * so a change to either has to argue with the owner's figures rather than with
 * a number this file invented.
 */
describe('the owner’s financial examples', () => {
  const DAYS = 3
  const DAILY = 3_000
  const EXCESS = 195
  const hire = DAILY * DAYS
  const withTax = (minor: number) => minor + Math.round(minor * 0.2)

  it('A — unlimited distance: $90 hire, $18 tax, $108, and no distance charge', () => {
    expect(hire).toBe(9_000)
    expect(withTax(hire)).toBe(10_800)

    // Whatever is driven.
    for (const driven of [0, 70, 5_000]) {
      expect(distanceChargeMinor('daily', driven, 0, DAYS, 0)).toBe(0)
    }
  })

  it('B — zero allowance at $1.95: 40 km estimated is $78, total $201.60', () => {
    const estimated = distanceChargeMinor('daily_distance', 40, 0, DAYS, EXCESS)
    expect(estimated).toBe(7_800)
    expect(withTax(hire + estimated)).toBe(20_160)
  })

  it('B — settled at 70 km: $136.50, total $271.80, a further $70.20', () => {
    const actual = distanceChargeMinor('daily_distance', 70, 0, DAYS, EXCESS)
    expect(actual).toBe(13_650)

    const finalTotal = withTax(hire + actual)
    expect(finalTotal).toBe(27_180)
    expect(finalTotal - 20_160).toBe(7_020)
  })

  it('C — 200 km/day included: 600 km allowed, 500 km driven costs nothing', () => {
    expect(billableDistance('daily_included', 500, 200, DAYS)).toBe(0)
    expect(distanceChargeMinor('daily_included', 500, 200, DAYS, EXCESS)).toBe(0)
    expect(withTax(hire)).toBe(10_800)
  })

  it('C — settled at 700 km: 100 km over, $195, total $342, a further $234', () => {
    expect(billableDistance('daily_included', 700, 200, DAYS)).toBe(100)

    const actual = distanceChargeMinor('daily_included', 700, 200, DAYS, EXCESS)
    expect(actual).toBe(19_500)

    const finalTotal = withTax(hire + actual)
    expect(finalTotal).toBe(34_200)
    expect(finalTotal - 10_800).toBe(23_400)
  })

  it('a negative reconciliation: estimated above actual gives money back', () => {
    const estimated = distanceChargeMinor('daily_distance', 100, 0, DAYS, EXCESS)
    const actual = distanceChargeMinor('daily_distance', 40, 0, DAYS, EXCESS)

    expect(estimated).toBe(19_500)
    expect(actual).toBe(7_800)
    // The adjustment is signed, and it is the difference, never a second
    // charge of the whole actual figure.
    expect(actual - estimated).toBe(-11_700)
  })
})
