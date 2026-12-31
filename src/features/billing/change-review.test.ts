import { describe, expect, it } from 'vitest'

import type { BillingOverviewRow, BillingPlanRow } from '@/types/database'

import { capacityOf, reviewChange } from './change-review'
import { VEHICLE_TIERS } from './tiers'

/**
 * What an owner is told before a plan change starts.
 *
 * The rule running through all of it: state what is known exactly, and name
 * what is not. Two list prices are known. The provider's prorated charge is
 * not, and no arithmetic here produces it.
 */

const tier = (key: string) => VEHICLE_TIERS.find((candidate) => candidate.key === key)

function plan(over: Partial<BillingPlanRow> & { plan_key: string }): BillingPlanRow {
  return {
    display_name: over.plan_key,
    description: null,
    currency: 'usd',
    amount_minor: 11900,
    billing_interval: 'month',
    interval_count: 1,
    entitlements: {},
    is_current: false,
    ...over,
  }
}

function overview(over: Partial<BillingOverviewRow> = {}): BillingOverviewRow {
  return {
    access_state: 'normal',
    platform_configured: true,
    stripe_configured: true,
    catalog_configured: true,
    mode: 'test',
    has_customer: true,
    billing_email: 'owner@example.com',
    subscription_id: 'sub_1',
    status: 'active',
    plan_key: 'pro_monthly',
    plan_name: 'pro monthly',
    currency: 'usd',
    amount_minor: 11900,
    billing_interval: 'month',
    interval_count: 1,
    current_period_start: null,
    current_period_end: null,
    cancel_scheduled: false,
    cancel_effective_at: null,
    canceled_at: null,
    ended_at: null,
    trial_end: null,
    payment_failed_at: null,
    latest_invoice_status: null,
    synced_at: null,
    pending_checkout: false,
    pending_checkout_at: null,
    active_members: 4,
    active_vehicles: 12,
    ...over,
  }
}

const FLEET = { limit: 20, count: 12, tier: 'pro' }

// -----------------------------------------------------------------------------
describe('the two prices', () => {
  it('names both plans by the ladder, not by the catalogue nickname', () => {
    const review = reviewChange(
      overview(),
      plan({ plan_key: 'business_monthly', display_name: 'Business monthly', amount_minor: 19900 }),
      FLEET,
    )

    expect(review.from?.label).toBe('Pro')
    expect(review.to.label).toBe('Business')
  })

  it('states the difference between two list prices on the same cycle', () => {
    const review = reviewChange(
      overview(),
      plan({ plan_key: 'business_monthly', amount_minor: 19900 }),
      FLEET,
    )

    expect(review.difference).toEqual({
      amountMinor: 8000,
      currency: 'usd',
      direction: 'more',
      cadence: 'monthly',
    })
  })

  it('says a downgrade costs less, in the same shape', () => {
    const review = reviewChange(
      overview(),
      plan({ plan_key: 'starter_monthly', amount_minor: 5900 }),
      FLEET,
    )

    expect(review.difference?.direction).toBe('less')
    expect(review.difference?.amountMinor).toBe(6000)
  })

  /*
   * $119 a month and $1,190 a year do not differ by a number: they are two
   * different periods. Subtracting them would produce a figure that is not
   * about anything.
   */
  it('computes no difference across two different cycles', () => {
    const review = reviewChange(
      overview(),
      plan({ plan_key: 'pro_yearly', amount_minor: 119000, billing_interval: 'year' }),
      FLEET,
    )

    expect(review.change).toBe('interval')
    expect(review.difference).toBeNull()
    expect(review.to.cadence).toBe('yearly')
  })

  it('computes no difference across two currencies', () => {
    const review = reviewChange(
      overview(),
      plan({ plan_key: 'business_monthly', currency: 'eur', amount_minor: 19900 }),
      FLEET,
    )

    expect(review.difference).toBeNull()
  })

  it('has nothing to compare against for a first subscription', () => {
    const review = reviewChange(
      overview({
        status: null,
        plan_key: null,
        plan_name: null,
        amount_minor: null,
        currency: null,
        billing_interval: null,
      }),
      plan({ plan_key: 'pro_monthly' }),
      FLEET,
    )

    expect(review.from).toBeNull()
    expect(review.difference).toBeNull()
    expect(review.change).toBe('switch')
  })
})

// -----------------------------------------------------------------------------
describe('whether the fleet fits', () => {
  it('fits when the count is inside the allowance', () => {
    expect(capacityOf(tier('business'), FLEET, tier('pro'))).toEqual({
      kind: 'fits',
      limit: 50,
      count: 12,
    })
  })

  it('names the surplus when it does not', () => {
    expect(capacityOf(tier('starter'), FLEET, tier('pro'))).toEqual({
      kind: 'exceeds',
      limit: 5,
      count: 12,
      surplus: 7,
    })
  })

  /*
   * An operator-set ceiling replaces the plan's and survives a plan change, so
   * the target plan's allowance is not the number that would be enforced. A
   * verdict computed from it would be a verdict about the wrong number.
   */
  it('refuses to judge when the agency has a ceiling of its own', () => {
    const verdict = capacityOf(tier('starter'), { limit: 3, count: 2, tier: 'pro' }, tier('pro'))

    expect(verdict.kind).toBe('unknown')
    expect(verdict.kind === 'unknown' && verdict.reason).toMatch(
      /set for it rather than by its plan/,
    )
  })

  it('refuses to judge a plan it holds no allowance for', () => {
    expect(capacityOf(undefined, FLEET, tier('pro')).kind).toBe('unknown')
  })

  it('refuses to judge before the fleet has been read', () => {
    expect(capacityOf(tier('starter'), undefined, tier('pro')).kind).toBe('unknown')
  })
})

// -----------------------------------------------------------------------------
describe('what the change takes away and adds', () => {
  it('names an entitlement that is definitely lost', () => {
    const review = reviewChange(overview(), plan({ plan_key: 'starter_monthly' }), FLEET)

    expect(review.featuresLost.map((feature) => feature.key)).toEqual(['public_booking'])
    expect(review.featuresGained).toEqual([])
  })

  it('names one that is definitely gained', () => {
    const review = reviewChange(
      overview({ plan_key: 'starter_monthly', plan_name: 'stater monthly' }),
      plan({ plan_key: 'pro_monthly' }),
      { limit: 5, count: 2, tier: 'starter' },
    )

    expect(review.featuresGained.map((feature) => feature.key)).toEqual(['public_booking'])
    expect(review.featuresLost).toEqual([])
  })

  it('names nothing when the entitlements are the same', () => {
    const review = reviewChange(overview(), plan({ plan_key: 'business_monthly' }), FLEET)

    expect(review.featuresLost).toEqual([])
    expect(review.featuresGained).toEqual([])
  })

  /*
   * "You will lose X" about a plan whose entitlements we do not hold is a
   * sentence that could be false, and it would be read as a fact.
   */
  it('claims no loss or gain where either side is unknown', () => {
    const fromUnknown = reviewChange(
      overview({ plan_key: 'enterprise_monthly' }),
      plan({ plan_key: 'starter_monthly' }),
      FLEET,
    )
    const toUnknown = reviewChange(overview(), plan({ plan_key: 'enterprise_monthly' }), FLEET)

    expect(fromUnknown.featuresLost).toEqual([])
    expect(fromUnknown.featuresGained).toEqual([])
    expect(toUnknown.featuresLost).toEqual([])
    expect(toUnknown.featuresGained).toEqual([])
  })
})
