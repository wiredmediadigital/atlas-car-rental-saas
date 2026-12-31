import { VEHICLE_TIERS, type Tier } from './tiers'

/**
 * Usage against what a plan actually allows.
 *
 * TWO ALLOWANCES EXIST, and this module knows of no others. The database
 * authors `plan_vehicle_limits.vehicle_limit` and
 * `plan_vehicle_limits.allows_public_booking`, and enforces both at the write.
 * Nothing limits team members, nothing limits rentals, customers, reports or
 * exports, and nothing else in the product asks a plan for permission. So this
 * page shows two allowances and says the rest is included — which is true —
 * rather than inventing a ladder of features to make three cards look
 * different from each other.
 *
 * THE LIMIT IS THE SERVER'S NUMBER. `vehicle_limit_status` returns the limit
 * the database would enforce, which already includes any per-agency override,
 * and the count it would compare. The tier's authored allowance is used only to
 * say what a plan an agency is NOT on would allow. Where the two disagree, the
 * agency has an override and the page says so instead of correcting the server.
 */

export type AllowanceState = 'unknown' | 'unlimited' | 'within' | 'at_limit' | 'over'

export interface Allowance {
  readonly used: number
  /** The enforced ceiling, or `null` when nothing is enforced. */
  readonly limit: number | null
  /** False while the ceiling has not been read, or could not be. */
  readonly known: boolean
}

export function allowanceState(allowance: Allowance): AllowanceState {
  if (!allowance.known) return 'unknown'
  if (allowance.limit === null) return 'unlimited'
  if (allowance.used > allowance.limit) return 'over'
  if (allowance.used >= allowance.limit) return 'at_limit'
  return 'within'
}

/**
 * How many more are allowed, or `null` when the question has no answer —
 * nothing is enforced, or the ceiling is not known. Never negative: an agency
 * over its ceiling has no remaining capacity, and "−3 remaining" is not a
 * number anybody acts on.
 */
export function remainingOf(allowance: Allowance): number | null {
  if (!allowance.known || allowance.limit === null) return null
  return Math.max(0, allowance.limit - allowance.used)
}

/** How far over the ceiling, or `null` when it is not over one. */
export function overBy(allowance: Allowance): number | null {
  if (allowanceState(allowance) !== 'over' || allowance.limit === null) return null
  return allowance.used - allowance.limit
}

/**
 * The bar's fill, 0–100. Clamped at both ends, so an over-limit agency reads a
 * full bar and the number beside it carries the overage. A limit of zero never
 * divides: it is full by definition.
 */
export function percentUsed(allowance: Allowance): number {
  if (!allowance.known || allowance.limit === null) return 0
  if (allowance.limit <= 0) return 100
  return Math.max(0, Math.min(100, Math.round((allowance.used / allowance.limit) * 100)))
}

/**
 * The sentence beside the bar. Written per state, because "3 of 5 used" and
 * "3 used, no limit" and "3 used" are three different facts and a template
 * cannot tell them apart.
 */
export function allowanceSummary(allowance: Allowance, noun: string, plural: string): string {
  const used = `${allowance.used} ${allowance.used === 1 ? noun : plural}`
  switch (allowanceState(allowance)) {
    case 'unknown':
      return `${used}. We could not read your allowance.`
    case 'unlimited':
      return `${used}. Your plan does not limit this.`
    case 'over': {
      const over = overBy(allowance)
      return `${used} of ${allowance.limit}. That is ${over} over your allowance.`
    }
    case 'at_limit':
      return `${used} of ${allowance.limit}. You have reached your allowance.`
    case 'within': {
      const left = remainingOf(allowance)
      return `${used} of ${allowance.limit}. ${left} ${left === 1 ? noun : plural} remaining.`
    }
  }
}

/**
 * One thing a plan either includes or does not.
 *
 * `included: null` is NOT "excluded": it is "we do not know what this plan
 * includes", which is the honest answer for a key the ladder has no row for
 * and for an agency with no plan at all.
 */
export interface Entitlement {
  readonly key: string
  readonly label: string
  readonly description: string
  readonly included: boolean | null
}

/**
 * What a tier includes. Two rows, because two are enforced; the third line of
 * the comparison says the rest is in every plan, and is not a per-tier claim.
 */
export function entitlementsOfTier(tier: Tier | undefined): Entitlement[] {
  return [
    {
      key: 'vehicles',
      label: 'Vehicles in service',
      description: 'Unarchived vehicles this plan allows.',
      included: tier === undefined ? null : true,
    },
    {
      key: 'public_booking',
      label: 'Public booking page',
      description: 'Take booking requests from your own website.',
      included: tier === undefined ? null : tier.publicBooking,
    },
  ]
}

/** The allowance figure a tier's own card states, before any override. */
export function tierAllowanceText(tier: Tier): string {
  return `${tier.limit} ${tier.limit === 1 ? 'vehicle' : 'vehicles'}`
}

/** What `vehicle_limit_status` reports, as the Vehicles feature reads it. */
export interface VehicleLimitReading {
  limit: number | null
  count: number
  tier: string | null
}

export interface DerivedAllowance {
  readonly allowance: Allowance
  readonly note: string | null
}

/**
 * The fleet allowance, from the server's own numbers.
 *
 * The count comes from the limit reading rather than from the billing
 * overview: both are true, but only one of them is the number the database
 * would compare, and showing a count from one source against a ceiling from
 * another is how "5 of 5" appears beside an Add button that works.
 *
 * WHERE THE CEILING DISAGREES WITH THE PLAN, the agency has an operator-set
 * override. The page says so rather than correcting the server: the override is
 * what will be enforced, and an owner who reads the plan's number and plans
 * around it would be wrong.
 */
export function vehicleAllowance(
  reading: VehicleLimitReading | undefined,
  fallbackCount: number,
): DerivedAllowance {
  if (!reading) {
    return { allowance: { used: fallbackCount, limit: null, known: false }, note: null }
  }

  const allowance: Allowance = { used: reading.count, limit: reading.limit, known: true }
  const tier = VEHICLE_TIERS.find((candidate) => candidate.key === reading.tier)

  if (reading.limit !== null && tier !== undefined && tier.limit !== reading.limit) {
    return {
      allowance,
      note: `Set for your agency. ${tier.label} allows ${tierAllowanceText(tier)}.`,
    }
  }

  return { allowance, note: null }
}

/**
 * The team allowance. Nothing in the database limits members, so this is a
 * count with no ceiling — stated as such rather than left to look like a limit
 * nobody has written down yet.
 */
export function memberAllowance(activeMembers: number): Allowance {
  return { used: activeMembers, limit: null, known: true }
}
