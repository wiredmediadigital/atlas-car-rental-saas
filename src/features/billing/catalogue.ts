import type { BillingPlanRow } from '@/types/database'

import { tierKeyOfPlan, tierOfPlanKey, VEHICLE_TIERS, type Tier } from './tiers'

/**
 * The sellable catalogue, read as a ladder rather than as a list.
 *
 * The Billing page used to render whatever `billing_available_plans` returned,
 * one card per row: six near-identical cards, three of them the same three
 * tiers billed yearly. This module turns those rows into the thing an owner is
 * actually choosing between — a tier — and keeps the cadence as a separate
 * choice, which is how the price list is organised and how the marketing page
 * has always presented it.
 *
 * NOTHING HERE INVENTS A PLAN. A tier with no row for a cadence is reported as
 * not sold on that cadence; it is never filled in from the other cadence, never
 * divided out of the yearly price, and never dropped so the gap goes unseen.
 *
 * WHY THE NAME IS NOT THE CATALOGUE'S. `display_name` is a Stripe price
 * nickname — free text an operator typed into a dashboard. It is where "stater
 * monthly" came from, and where the inconsistent capitalisation came from. The
 * nickname cannot be corrected from here: it is the payment provider's own
 * data and this release changes no provider configuration. So the page shows
 * the ladder's name for the tier the plan KEY names, and falls back to the
 * nickname only for a key this ladder cannot name. A plan nobody authored is
 * never given a name it was not sold with.
 */

export type Cadence = 'monthly' | 'yearly'

export const CADENCES: readonly Cadence[] = ['monthly', 'yearly']

export const CADENCE_LABELS: Readonly<Record<Cadence, string>> = {
  monthly: 'Monthly',
  yearly: 'Yearly',
}

/** How a price on that cadence is read beside the amount. */
export const CADENCE_PHRASES: Readonly<Record<Cadence, string>> = {
  monthly: 'per month',
  yearly: 'per year',
}

const MONTHS_PER_YEAR = 12

/**
 * The cadence a plan is billed on, or `null` for one this page has no column
 * for. Stripe allows "every 3 months" and the table allows an interval count up
 * to 12; such a plan is a real plan, and showing it under "Monthly" would be a
 * price beside the wrong word.
 */
export function cadenceOf(plan: BillingPlanRow): Cadence | null {
  if (plan.interval_count !== 1) return null
  if (plan.billing_interval === 'month') return 'monthly'
  if (plan.billing_interval === 'year') return 'yearly'
  return null
}

/**
 * The name shown for a plan: the ladder's name for the tier its key names, or
 * the catalogue's own nickname for a key the ladder does not know.
 */
export function planLabel(plan: BillingPlanRow): string {
  return tierOfPlanKey(plan.plan_key)?.label ?? plan.display_name
}

/** One rung: a tier, and the plans sold for it on each cadence. */
export interface TierOffer {
  readonly tier: Tier
  readonly monthly: BillingPlanRow | null
  readonly yearly: BillingPlanRow | null
}

export function planOf(offer: TierOffer, cadence: Cadence): BillingPlanRow | null {
  return cadence === 'monthly' ? offer.monthly : offer.yearly
}

/**
 * The ladder, smallest tier first, with the catalogue's own order deciding
 * which row wins if a deployment sells two plans for one tier and cadence.
 *
 * A tier with no plan at all is left out: it is not being sold.
 */
export function tierOffers(plans: readonly BillingPlanRow[]): TierOffer[] {
  return VEHICLE_TIERS.map((tier) => {
    const mine = plans.filter((plan) => tierKeyOfPlan(plan.plan_key) === tier.key)
    return {
      tier,
      monthly: mine.find((plan) => cadenceOf(plan) === 'monthly') ?? null,
      yearly: mine.find((plan) => cadenceOf(plan) === 'yearly') ?? null,
    }
  }).filter((offer) => offer.monthly !== null || offer.yearly !== null)
}

/** The offer holding a plan key, for naming the plan an agency is already on. */
export function offerOfPlanKey(
  offers: readonly TierOffer[],
  planKey: string | null,
): TierOffer | undefined {
  if (!planKey) return undefined
  const key = tierKeyOfPlan(planKey)
  return offers.find((offer) => offer.tier.key === key)
}

/** What a year costs on the monthly plan: twelve payments, stated as one. */
export function annualTotalMinor(monthly: BillingPlanRow): number {
  return monthly.amount_minor * MONTHS_PER_YEAR
}

/**
 * A yearly price expressed per month, for comparison with the monthly price.
 *
 * Rounded, and therefore APPROXIMATE: $590 a year is $49.1666… a month and no
 * exact figure exists. The caller says "about" beside it; twelve times this
 * number is not the yearly price and is never presented as though it were.
 */
export function monthlyEquivalentMinor(yearly: BillingPlanRow): number {
  return Math.round(yearly.amount_minor / MONTHS_PER_YEAR)
}

export interface AnnualSaving {
  /** Whole percent, floored: a true 16.67% is stated as 16%, never 17%. */
  readonly percent: number
  readonly amountMinor: number
  readonly currency: string
}

/**
 * What paying yearly saves on one tier, or `null` when there is no comparison
 * to make: a cadence missing, a currency that differs between the two, a
 * nonsense amount, or a yearly price that is not actually cheaper.
 *
 * Floored rather than rounded, exactly as the public pricing page floors it:
 * the two claims are about the same prices and must not differ by a point.
 */
export function annualSavingOf(offer: TierOffer): AnnualSaving | null {
  const { monthly, yearly } = offer
  if (!monthly || !yearly) return null
  if (monthly.currency.toLowerCase() !== yearly.currency.toLowerCase()) return null
  if (!(monthly.amount_minor > 0) || !(yearly.amount_minor > 0)) return null
  if (!Number.isFinite(monthly.amount_minor) || !Number.isFinite(yearly.amount_minor)) return null

  const payingMonthly = annualTotalMinor(monthly)
  const saved = payingMonthly - yearly.amount_minor
  if (saved <= 0) return null

  return {
    percent: Math.floor((saved * 100) / payingMonthly),
    amountMinor: saved,
    currency: yearly.currency,
  }
}

/**
 * The saving that holds for EVERY tier shown: the smallest of them, and `null`
 * as soon as one tier cannot be compared. A badge on the Yearly control speaks
 * for all three cards, so it may not be computed from the two that happen to be
 * comparable.
 */
export function ladderSavingPercent(offers: readonly TierOffer[]): number | null {
  if (offers.length === 0) return null
  const savings = offers.map(annualSavingOf)
  if (savings.some((saving) => saving === null)) return null
  return Math.min(...savings.map((saving) => (saving as AnnualSaving).percent))
}

/** Which cadences the catalogue sells at all. Fixed order, not payload order. */
export function cadencesOffered(offers: readonly TierOffer[]): Cadence[] {
  return CADENCES.filter((cadence) => offers.some((offer) => planOf(offer, cadence) !== null))
}

/**
 * How a move from the current plan to this one should be described.
 *
 * `interval` is the case the old six-card list could not express at all: Pro
 * monthly to Pro yearly is neither an upgrade nor a downgrade, and calling it
 * either is how an owner comes to believe their allowance is about to change.
 */
export type PlanChange = 'current' | 'upgrade' | 'downgrade' | 'interval' | 'switch'

function tierIndex(planKey: string | null): number {
  if (!planKey) return -1
  const key = tierKeyOfPlan(planKey)
  return VEHICLE_TIERS.findIndex((tier) => tier.key === key)
}

export function changeOf(currentPlanKey: string | null, targetPlanKey: string): PlanChange {
  if (currentPlanKey !== null && currentPlanKey === targetPlanKey) return 'current'
  const from = tierIndex(currentPlanKey)
  const to = tierIndex(targetPlanKey)
  if (from < 0 || to < 0) return 'switch'
  if (from === to) return 'interval'
  return to > from ? 'upgrade' : 'downgrade'
}

export const CHANGE_LABELS: Readonly<Record<PlanChange, string>> = {
  current: 'Current plan',
  upgrade: 'Upgrade to this plan',
  downgrade: 'Move to this plan',
  interval: 'Switch billing cycle',
  switch: 'Switch to this plan',
}

/**
 * Something about the catalogue that stops the page comparing plans truthfully.
 *
 * Reported, not hidden. A deployment selling Pro yearly and not Starter yearly
 * has a real gap in its price list, and an owner looking at a Yearly view that
 * silently dropped a tier would conclude the tier had been withdrawn.
 */
export type CatalogueLimitation =
  | { readonly kind: 'unnamed_tier'; readonly planKeys: readonly string[] }
  | { readonly kind: 'unsupported_cadence'; readonly planKeys: readonly string[] }
  | { readonly kind: 'cadence_gap'; readonly cadence: Cadence; readonly tiers: readonly string[] }
  | { readonly kind: 'mixed_currency'; readonly currencies: readonly string[] }

export function catalogueLimitations(plans: readonly BillingPlanRow[]): CatalogueLimitation[] {
  const limitations: CatalogueLimitation[] = []

  const unnamed = plans.filter((plan) => tierOfPlanKey(plan.plan_key) === undefined)
  if (unnamed.length > 0) {
    limitations.push({ kind: 'unnamed_tier', planKeys: unnamed.map((plan) => plan.plan_key) })
  }

  const odd = plans.filter(
    (plan) => tierOfPlanKey(plan.plan_key) !== undefined && cadenceOf(plan) === null,
  )
  if (odd.length > 0) {
    limitations.push({ kind: 'unsupported_cadence', planKeys: odd.map((plan) => plan.plan_key) })
  }

  const offers = tierOffers(plans)
  for (const cadence of cadencesOffered(offers)) {
    const missing = offers
      .filter((offer) => planOf(offer, cadence) === null)
      .map((offer) => offer.tier.label)
    if (missing.length > 0) limitations.push({ kind: 'cadence_gap', cadence, tiers: missing })
  }

  const currencies = [...new Set(plans.map((plan) => plan.currency.toUpperCase()))].sort()
  if (currencies.length > 1) limitations.push({ kind: 'mixed_currency', currencies })

  return limitations
}

function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** One limitation, as a sentence rather than a code. */
export function describeLimitation(limitation: CatalogueLimitation): string {
  switch (limitation.kind) {
    case 'unnamed_tier': {
      const one = limitation.planKeys.length === 1
      return `${list(limitation.planKeys)} ${one ? 'is a plan' : 'are plans'} this page holds no allowances for, so ${one ? 'it is' : 'they are'} left out of the comparison.`
    }
    case 'unsupported_cadence': {
      const one = limitation.planKeys.length === 1
      return `${list(limitation.planKeys)} ${one ? 'is' : 'are'} billed on a cycle this page does not show, so ${one ? 'it is' : 'they are'} not compared here.`
    }
    case 'cadence_gap':
      return `${list(limitation.tiers)} ${limitation.tiers.length === 1 ? 'is' : 'are'} not sold ${limitation.cadence === 'yearly' ? 'yearly' : 'monthly'}.`
    case 'mixed_currency':
      return `Plans are priced in ${list(limitation.currencies)}, so the prices here cannot be compared with each other.`
  }
}
