import type { BillingOverviewRow, BillingPlanRow } from '@/types/database'

import { cadenceOf, changeOf, planLabel, type Cadence, type PlanChange } from './catalogue'
import { tierOfPlanKey, type Tier } from './tiers'
import type { Entitlement, VehicleLimitReading } from './usage'
import { entitlementsOfTier } from './usage'

/**
 * What an owner is told before a plan change is started.
 *
 * WHY A REVIEW AT ALL. The old page changed the subscription on one click of a
 * card. The two things that click decides — what the agency will be charged and
 * what the agency will be allowed — were on different parts of the screen, and
 * one of them (the allowance) was not on the screen at all. This module
 * assembles both, from the same catalogue rows the cards are drawn from.
 *
 * WHAT IT REFUSES TO SAY. It does not estimate the provider's charge. A plan
 * change mid-period is prorated by Stripe against the days used and the credit
 * remaining; the difference computed here is the difference between two list
 * prices and is labelled as that. The effective date is the provider's to
 * state, and until the provider has stated it this review says so.
 *
 * NOTHING HERE CHANGES ANYTHING. It reads rows. The server re-checks every
 * entitlement it describes, and refuses the change if the check fails — the
 * review is a courtesy before that refusal, never a substitute for it.
 */

export interface ReviewPrice {
  readonly label: string
  readonly amountMinor: number
  readonly currency: string
  readonly cadence: Cadence | null
  readonly planKey: string
}

export interface PriceDifference {
  readonly amountMinor: number
  readonly currency: string
  readonly direction: 'more' | 'less'
  readonly cadence: Cadence
}

/**
 * Whether the fleet fits the plan being proposed.
 *
 * `unknown` is a real answer and the common one for an agency with an
 * operator-set ceiling: the plan's allowance is not what would be enforced, so
 * comparing against it would be a verdict about the wrong number.
 */
export type CapacityVerdict =
  | { readonly kind: 'fits'; readonly limit: number; readonly count: number }
  | {
      readonly kind: 'exceeds'
      readonly limit: number
      readonly count: number
      readonly surplus: number
    }
  | { readonly kind: 'unknown'; readonly reason: string }

export interface SubscriptionChangeReview {
  readonly change: PlanChange
  /** Absent for a first subscription: there is nothing to compare against. */
  readonly from: ReviewPrice | null
  readonly to: ReviewPrice
  /** Only when both sides are the same currency AND the same cadence. */
  readonly difference: PriceDifference | null
  readonly capacity: CapacityVerdict
  readonly featuresLost: readonly Entitlement[]
  readonly featuresGained: readonly Entitlement[]
}

function priceOfOverview(overview: BillingOverviewRow): ReviewPrice | null {
  if (
    overview.plan_key === null ||
    overview.amount_minor === null ||
    overview.currency === null ||
    overview.billing_interval === null
  ) {
    return null
  }

  const cadence =
    (overview.interval_count ?? 1) !== 1
      ? null
      : overview.billing_interval === 'month'
        ? 'monthly'
        : overview.billing_interval === 'year'
          ? 'yearly'
          : null

  return {
    label: tierOfPlanKey(overview.plan_key)?.label ?? overview.plan_name ?? overview.plan_key,
    amountMinor: overview.amount_minor,
    currency: overview.currency,
    cadence,
    planKey: overview.plan_key,
  }
}

function priceOfPlan(plan: BillingPlanRow): ReviewPrice {
  return {
    label: planLabel(plan),
    amountMinor: plan.amount_minor,
    currency: plan.currency,
    cadence: cadenceOf(plan),
    planKey: plan.plan_key,
  }
}

function differenceOf(from: ReviewPrice | null, to: ReviewPrice): PriceDifference | null {
  if (!from) return null
  if (from.cadence === null || from.cadence !== to.cadence) return null
  if (from.currency.toLowerCase() !== to.currency.toLowerCase()) return null
  if (from.amountMinor === to.amountMinor) return null

  const delta = to.amountMinor - from.amountMinor
  return {
    amountMinor: Math.abs(delta),
    currency: to.currency,
    direction: delta > 0 ? 'more' : 'less',
    cadence: to.cadence,
  }
}

/**
 * Does the fleet fit the proposed plan?
 *
 * Answered only where the proposed plan's allowance is the number that would
 * actually be enforced. Two cases say so instead of guessing: a tier this page
 * has no allowance for, and an agency whose current ceiling already differs
 * from its plan's (an operator override, which survives a plan change and would
 * go on deciding).
 */
export function capacityOf(
  targetTier: Tier | undefined,
  reading: VehicleLimitReading | undefined,
  currentTier: Tier | undefined,
): CapacityVerdict {
  if (!targetTier) {
    return { kind: 'unknown', reason: 'We hold no vehicle allowance for that plan.' }
  }
  if (!reading) {
    return { kind: 'unknown', reason: 'We could not read how many vehicles you have.' }
  }
  if (reading.limit !== null && currentTier !== undefined && currentTier.limit !== reading.limit) {
    return {
      kind: 'unknown',
      reason:
        'Your agency has a vehicle ceiling set for it rather than by its plan, so the plan allowance below is not what would be enforced.',
    }
  }

  const count = reading.count
  if (count > targetTier.limit) {
    return {
      kind: 'exceeds',
      limit: targetTier.limit,
      count,
      surplus: count - targetTier.limit,
    }
  }
  return { kind: 'fits', limit: targetTier.limit, count }
}

/**
 * The whole review for one proposed plan.
 *
 * `plan` is a catalogue row — the same row the card was drawn from — so the
 * price reviewed and the price offered cannot differ.
 */
export function reviewChange(
  overview: BillingOverviewRow,
  plan: BillingPlanRow,
  reading: VehicleLimitReading | undefined,
): SubscriptionChangeReview {
  const from = priceOfOverview(overview)
  const to = priceOfPlan(plan)

  const currentTier = tierOfPlanKey(overview.plan_key)
  const targetTier = tierOfPlanKey(plan.plan_key)

  const current = entitlementsOfTier(currentTier)
  const target = entitlementsOfTier(targetTier)

  /*
   * Only a definite loss or a definite gain is named. An entitlement that is
   * unknown on either side is neither, because "you will lose X" about a plan
   * whose entitlements we do not hold is a sentence that could be false.
   */
  const lost = target.filter((entitlement) => {
    const before = current.find((candidate) => candidate.key === entitlement.key)
    return before?.included === true && entitlement.included === false
  })
  const gained = target.filter((entitlement) => {
    const before = current.find((candidate) => candidate.key === entitlement.key)
    return before?.included === false && entitlement.included === true
  })

  return {
    change: changeOf(overview.plan_key, plan.plan_key),
    from,
    to,
    difference: differenceOf(from, to),
    capacity: capacityOf(targetTier, reading, currentTier),
    featuresLost: lost,
    featuresGained: gained,
  }
}
