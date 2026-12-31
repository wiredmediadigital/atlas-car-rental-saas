import { describe, expect, it } from 'vitest'

import { VEHICLE_TIERS } from './tiers'
import {
  allowanceState,
  allowanceSummary,
  entitlementsOfTier,
  memberAllowance,
  overBy,
  percentUsed,
  remainingOf,
  tierAllowanceText,
  vehicleAllowance,
  type Allowance,
} from './usage'

/**
 * Usage against an allowance, and the four ways that goes wrong: no allowance
 * exists, the allowance has not been read, the agency is exactly at it, and the
 * agency is past it. Each of those is a different sentence, and a page that
 * renders one template for all four says something false in three of them.
 */

const allowance = (used: number, limit: number | null, known = true): Allowance => ({
  used,
  limit,
  known,
})

// -----------------------------------------------------------------------------
describe('which state an allowance is in', () => {
  it('separates unknown from unlimited, because they are not the same fact', () => {
    expect(allowanceState(allowance(3, null, false))).toBe('unknown')
    expect(allowanceState(allowance(3, null, true))).toBe('unlimited')
  })

  it('separates at the limit from over it', () => {
    expect(allowanceState(allowance(4, 5))).toBe('within')
    expect(allowanceState(allowance(5, 5))).toBe('at_limit')
    expect(allowanceState(allowance(6, 5))).toBe('over')
  })
})

// -----------------------------------------------------------------------------
describe('how much is left', () => {
  it('counts down to zero and never below it', () => {
    expect(remainingOf(allowance(2, 5))).toBe(3)
    expect(remainingOf(allowance(5, 5))).toBe(0)
    // "−3 remaining" is not a number anybody acts on.
    expect(remainingOf(allowance(8, 5))).toBe(0)
  })

  it('has no answer where nothing is enforced or nothing was read', () => {
    expect(remainingOf(allowance(2, null))).toBeNull()
    expect(remainingOf(allowance(2, null, false))).toBeNull()
  })

  it('names the overage separately, because that is the number to act on', () => {
    expect(overBy(allowance(8, 5))).toBe(3)
    expect(overBy(allowance(5, 5))).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('the bar', () => {
  it('fills in proportion, and clamps at both ends', () => {
    expect(percentUsed(allowance(1, 5))).toBe(20)
    expect(percentUsed(allowance(5, 5))).toBe(100)
    expect(percentUsed(allowance(50, 5))).toBe(100)
  })

  /*
   * A bar at zero beside fourteen vehicles is a lie that looks like a fact, so
   * the component draws no bar at all in these two states. This number exists
   * only so that it is never mistaken for a measurement.
   */
  it('is zero where there is nothing to measure', () => {
    expect(percentUsed(allowance(14, null))).toBe(0)
    expect(percentUsed(allowance(14, null, false))).toBe(0)
  })

  it('does not divide by a limit of zero', () => {
    expect(percentUsed(allowance(0, 0))).toBe(100)
  })
})

// -----------------------------------------------------------------------------
describe('the sentence beside the bar', () => {
  it('counts what is left when there is room', () => {
    expect(allowanceSummary(allowance(3, 5), 'vehicle', 'vehicles')).toBe(
      '3 vehicles of 5. 2 vehicles remaining.',
    )
  })

  it('says the allowance is reached rather than "0 remaining"', () => {
    expect(allowanceSummary(allowance(5, 5), 'vehicle', 'vehicles')).toBe(
      '5 vehicles of 5. You have reached your allowance.',
    )
  })

  it('says how far over, not how far left', () => {
    expect(allowanceSummary(allowance(8, 5), 'vehicle', 'vehicles')).toBe(
      '8 vehicles of 5. That is 3 over your allowance.',
    )
  })

  it('says a plan does not limit this, rather than showing a ceiling', () => {
    expect(allowanceSummary(allowance(4, null), 'member', 'members')).toBe(
      '4 members. Your plan does not limit this.',
    )
  })

  it('admits when the allowance was not read', () => {
    expect(allowanceSummary(allowance(4, null, false), 'vehicle', 'vehicles')).toBe(
      '4 vehicles. We could not read your allowance.',
    )
  })

  it('agrees in number for one', () => {
    expect(allowanceSummary(allowance(1, 5), 'vehicle', 'vehicles')).toContain('1 vehicle of 5')
    expect(allowanceSummary(allowance(4, 5), 'vehicle', 'vehicles')).toContain(
      '1 vehicle remaining',
    )
  })
})

// -----------------------------------------------------------------------------
describe('the fleet allowance', () => {
  it("takes both numbers from the server's reading, not from two sources", () => {
    const derived = vehicleAllowance({ limit: 20, count: 12, tier: 'pro' }, 99)

    expect(derived.allowance).toEqual({ used: 12, limit: 20, known: true })
    expect(derived.note).toBeNull()
  })

  it('is unknown, not unlimited, before the reading arrives', () => {
    const derived = vehicleAllowance(undefined, 7)

    expect(derived.allowance).toEqual({ used: 7, limit: null, known: false })
    expect(allowanceState(derived.allowance)).toBe('unknown')
  })

  it('reports no limit where the database enforces none', () => {
    const derived = vehicleAllowance({ limit: null, count: 7, tier: null }, 7)
    expect(allowanceState(derived.allowance)).toBe('unlimited')
  })

  /*
   * An operator-set ceiling replaces the plan's. Showing the plan's number
   * would be showing a figure nothing will enforce, and an owner planning a
   * fleet around it would be wrong.
   */
  it("says so when the ceiling is the agency's rather than the plan's", () => {
    const derived = vehicleAllowance({ limit: 3, count: 2, tier: 'starter' }, 2)

    expect(derived.allowance.limit).toBe(3)
    expect(derived.note).toBe('Set for your agency. Starter allows 5 vehicles.')
  })

  it('says nothing extra when the ceiling is exactly what the plan allows', () => {
    expect(vehicleAllowance({ limit: 5, count: 2, tier: 'starter' }, 2).note).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('the team allowance', () => {
  it('is a count with no ceiling, because nothing limits members', () => {
    expect(memberAllowance(6)).toEqual({ used: 6, limit: null, known: true })
    expect(allowanceState(memberAllowance(6))).toBe('unlimited')
  })
})

// -----------------------------------------------------------------------------
describe('what a tier includes', () => {
  const starter = VEHICLE_TIERS.find((tier) => tier.key === 'starter')!
  const pro = VEHICLE_TIERS.find((tier) => tier.key === 'pro')!

  it('reads the public booking entitlement off the ladder', () => {
    const forStarter = entitlementsOfTier(starter).find((e) => e.key === 'public_booking')
    const forPro = entitlementsOfTier(pro).find((e) => e.key === 'public_booking')

    expect(forStarter?.included).toBe(false)
    expect(forPro?.included).toBe(true)
  })

  /*
   * No plan is not a plan that excludes the feature, and only one of those two
   * is fixed by subscribing.
   */
  it('answers "not known" without a plan, never "no"', () => {
    for (const entitlement of entitlementsOfTier(undefined)) {
      expect(entitlement.included).toBeNull()
    }
  })

  it('states the allowance in words that agree in number', () => {
    expect(tierAllowanceText(starter)).toBe('5 vehicles')
    expect(tierAllowanceText({ ...starter, limit: 1 })).toBe('1 vehicle')
  })
})
