import { describe, expect, it } from 'vitest'

import {
  availableActions,
  EMPTY_DEPOSIT_POSITION,
  settlementLabel,
  settlementTone,
  spendableNow,
  suggestedCollection,
  type DepositPosition,
  type DepositSettlement,
  bindingApplyLimit,
  checkoutDepositReadiness,
  refundRoute,
} from './deposits'

const position = (over: Partial<DepositPosition> = {}): DepositPosition => ({
  ...EMPTY_DEPOSIT_POSITION,
  ...over,
})

/*
 * The defect this replaces: the dialog suggested `agreed - held`, so the held
 * balance falling — which is exactly what a deduction or a refund does on
 * purpose — made the system ask the desk to collect the deposit again.
 */
describe('suggestedCollection', () => {
  it('asks for the full deposit when none has been collected', () => {
    expect(
      suggestedCollection(position({ required_minor: 20_000, outstanding_minor: 20_000 })),
    ).toBe(20_000)
  })

  it('asks for the remainder after a partial collection', () => {
    expect(
      suggestedCollection(
        position({ required_minor: 20_000, collected_minor: 8_000, outstanding_minor: 12_000 }),
      ),
    ).toBe(12_000)
  })

  it('asks for nothing once the deposit is fully collected', () => {
    expect(
      suggestedCollection(
        position({
          required_minor: 20_000,
          collected_minor: 20_000,
          held_minor: 20_000,
          outstanding_minor: 0,
        }),
      ),
    ).toBe(0)
  })

  it('does not ask again after a full refund', () => {
    // held is 0 here. The old sum would have suggested 20,000.
    expect(
      suggestedCollection(
        position({
          required_minor: 20_000,
          collected_minor: 20_000,
          refunded_minor: 20_000,
          held_minor: 0,
          outstanding_minor: 0,
        }),
      ),
    ).toBe(0)
  })

  it('does not ask again after a full deduction', () => {
    expect(
      suggestedCollection(
        position({
          required_minor: 20_000,
          collected_minor: 20_000,
          applied_minor: 20_000,
          held_minor: 0,
          outstanding_minor: 0,
        }),
      ),
    ).toBe(0)
  })

  it('does not ask again after a partial deduction and a partial refund', () => {
    expect(
      suggestedCollection(
        position({
          required_minor: 20_000,
          collected_minor: 20_000,
          applied_minor: 12_000,
          refunded_minor: 8_000,
          held_minor: 0,
          outstanding_minor: 0,
        }),
      ),
    ).toBe(0)
  })

  it('still asks for the shortfall when a part-collected deposit was then applied', () => {
    // Collected 8,000 of 20,000 and spent 5,000 of it. 12,000 was never
    // collected and is still outstanding; the 5,000 spent is not.
    expect(
      suggestedCollection(
        position({
          required_minor: 20_000,
          collected_minor: 8_000,
          applied_minor: 5_000,
          held_minor: 3_000,
          outstanding_minor: 12_000,
        }),
      ),
    ).toBe(12_000)
  })

  it('asks for nothing when no deposit is required', () => {
    expect(suggestedCollection(position())).toBe(0)
  })
})

describe('spendableNow', () => {
  it('is the held balance when nothing is committed', () => {
    expect(spendableNow(position({ held_minor: 20_000, available_minor: 20_000 }))).toBe(20_000)
  })

  it('excludes funds already authorized for release', () => {
    expect(
      spendableNow(
        position({ held_minor: 20_000, release_pending_minor: 12_000, available_minor: 8_000 }),
      ),
    ).toBe(8_000)
  })

  it('never goes negative', () => {
    expect(spendableNow(position({ available_minor: -5 }))).toBe(0)
  })
})

describe('availableActions', () => {
  const held = position({ held_minor: 20_000, available_minor: 20_000 })

  it('always offers collection, because a further collection can be legitimate', () => {
    expect(
      availableActions(held, {
        isManager: false,
        hasOutstandingCharges: false,
        hasPayableRelease: false,
      }).canCollect,
    ).toBe(true)
  })

  it('does not offer a deduction to a non-manager', () => {
    expect(
      availableActions(held, {
        isManager: false,
        hasOutstandingCharges: true,
        hasPayableRelease: false,
      }).canApply,
    ).toBe(false)
  })

  it('does not offer a deduction with nothing outstanding to settle', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasPayableRelease: false,
      }).canApply,
    ).toBe(false)
  })

  it('does not offer a deduction when every penny is committed to a release', () => {
    const committed = position({
      held_minor: 20_000,
      release_pending_minor: 20_000,
      available_minor: 0,
    })
    expect(
      availableActions(committed, {
        isManager: true,
        hasOutstandingCharges: true,
        hasPayableRelease: true,
      }).canApply,
    ).toBe(false)
  })

  it('offers a deduction to a manager with funds and something to settle', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: true,
        hasPayableRelease: false,
      }).canApply,
    ).toBe(true)
  })

  it('offers a refund while anything is still held', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasPayableRelease: false,
      }).canRefund,
    ).toBe(true)
  })

  it('offers nothing to spend once the deposit is gone', () => {
    const spent = position({ collected_minor: 20_000, applied_minor: 20_000 })
    const actions = availableActions(spent, {
      isManager: true,
      hasOutstandingCharges: true,
      hasPayableRelease: false,
    })
    expect(actions.canApply).toBe(false)
    expect(actions.canAuthorizeRelease).toBe(false)
    expect(actions.canRefund).toBe(false)
  })
})

describe('settlement labels', () => {
  const all: DepositSettlement[] = [
    'not_required',
    'not_collected',
    'partially_collected',
    'held',
    'release_pending',
    'partially_applied',
    'partially_refunded',
    'partially_settled',
    'fully_applied',
    'fully_refunded',
    'settled',
  ]

  it('names every settlement the database can report', () => {
    for (const settlement of all) {
      expect(settlementLabel(settlement).length).toBeGreaterThan(0)
      expect(settlementLabel(settlement)).not.toContain('_')
    }
  })

  it('gives every settlement a tone', () => {
    for (const settlement of all) {
      expect(['neutral', 'info', 'caution', 'positive']).toContain(settlementTone(settlement))
    }
  })

  it('treats an uncollected deposit as something needing attention', () => {
    expect(settlementTone('not_collected')).toBe('caution')
    expect(settlementTone('partially_collected')).toBe('caution')
  })

  it('treats an authorized but unpaid release as needing attention', () => {
    // It is not done until the money has actually gone back.
    expect(settlementTone('release_pending')).toBe('caution')
  })
})

/*
 * Why the binding limit is named rather than just enforced.
 *
 * A deduction is capped by three unrelated things and each has a different
 * answer: collect more deposit, charge more, or pick a bigger charge. "Enter a
 * smaller amount" tells an operator none of that.
 */
describe('bindingApplyLimit', () => {
  it('names the deposit when it is the tightest', () => {
    expect(
      bindingApplyLimit({
        availableMinor: 5_000,
        outstandingBalanceMinor: 40_000,
        chargeMinor: 20_000,
      }),
    ).toEqual({ limit: 'available', ceilingMinor: 5_000 })
  })

  it('names what the rental still owes when that is the tightest', () => {
    expect(
      bindingApplyLimit({
        availableMinor: 40_000,
        outstandingBalanceMinor: 3_000,
        chargeMinor: 20_000,
      }),
    ).toEqual({ limit: 'balance', ceilingMinor: 3_000 })
  })

  it('names the charge when the charge is the tightest', () => {
    expect(
      bindingApplyLimit({
        availableMinor: 40_000,
        outstandingBalanceMinor: 30_000,
        chargeMinor: 1_200,
      }),
    ).toEqual({ limit: 'charge', ceilingMinor: 1_200 })
  })

  it('treats a negative balance as nothing owed rather than as a credit', () => {
    expect(
      bindingApplyLimit({
        availableMinor: 10_000,
        outstandingBalanceMinor: -2_000,
        chargeMinor: 10_000,
      }),
    ).toEqual({ limit: 'balance', ceilingMinor: 0 })
  })

  it('prefers the deposit on a tie, because that is what the desk acts on first', () => {
    expect(
      bindingApplyLimit({
        availableMinor: 5_000,
        outstandingBalanceMinor: 5_000,
        chargeMinor: 5_000,
      }).limit,
    ).toBe('available')
  })
})

/*
 * The other end of the RNT-2026-00008 defect. An authorization can outlive the
 * money it promised -- a refund took the balance to zero while it stood -- and
 * offering to pay it opens a dialog that can only be refused.
 */
describe('availableActions when an authorization can no longer be paid', () => {
  const stranded = position({
    collected_minor: 20_000,
    applied_minor: 15_000,
    refunded_minor: 5_000,
    held_minor: 0,
    release_pending_minor: 5_000,
    available_minor: 0,
    settlement: 'release_pending',
  })

  it('offers no refund at all', () => {
    expect(
      availableActions(stranded, {
        isManager: true,
        hasOutstandingCharges: true,
        hasPayableRelease: false,
      }).canRefund,
    ).toBe(false)
  })

  it('offers a refund again once the authorization is payable', () => {
    expect(
      availableActions(position({ held_minor: 5_000, release_pending_minor: 5_000 }), {
        isManager: true,
        hasOutstandingCharges: false,
        hasPayableRelease: true,
      }).canRefund,
    ).toBe(true)
  })
})

/*
 * The single decision owner acceptance scenario 6 turned on: which route
 * "Record refund" takes. It took the ordinary one while an authorization was
 * awaiting payment, wrote an unlinked payment, and left the two disagreeing.
 */
describe('refundRoute', () => {
  it('pays the authorization when there is one that can be paid', () => {
    expect(refundRoute(1)).toBe('settle-authorization')
  })

  it('takes the ordinary refund route when there is none', () => {
    expect(refundRoute(0)).toBe('ordinary-refund')
  })

  it('pays an authorization even when several are waiting', () => {
    expect(refundRoute(3)).toBe('settle-authorization')
  })
})

/*
 * W2-I. The same comparison app.require_deposit_before_rental_checkout makes:
 * `available_minor` against the rental's frozen requirement. The trigger stays
 * the rule — these cases exist so the screen stops offering a handover the
 * database is certain to refuse, and so the figures it quotes are the ones the
 * refusal would have been about.
 */
describe('checkoutDepositReadiness', () => {
  it('lets a rental with no deposit requirement go out', () => {
    const readiness = checkoutDepositReadiness(position())

    expect(readiness.isSatisfied).toBe(true)
    expect(readiness.shortfallMinor).toBe(0)
  })

  it('blocks a handover while the deposit is short, and says by how much', () => {
    const readiness = checkoutDepositReadiness(
      position({ required_minor: 50_000, collected_minor: 15_000, available_minor: 15_000 }),
    )

    expect(readiness.isSatisfied).toBe(false)
    expect(readiness.requiredMinor).toBe(50_000)
    expect(readiness.availableMinor).toBe(15_000)
    expect(readiness.shortfallMinor).toBe(35_000)
  })

  it('lets the handover through once the full deposit is available', () => {
    const readiness = checkoutDepositReadiness(
      position({ required_minor: 50_000, collected_minor: 50_000, available_minor: 50_000 }),
    )

    expect(readiness.isSatisfied).toBe(true)
    expect(readiness.shortfallMinor).toBe(0)
  })

  it('measures against what is AVAILABLE, not what was collected', () => {
    /*
     * Money authorized for release is committed to the customer and cannot
     * also stand behind this handover. The trigger reads available_minor, and
     * reading collected_minor here would let the screen offer a checkout the
     * database then refuses — the defect, with the sides swapped.
     */
    const readiness = checkoutDepositReadiness(
      position({
        required_minor: 50_000,
        collected_minor: 50_000,
        held_minor: 50_000,
        release_pending_minor: 20_000,
        available_minor: 30_000,
      }),
    )

    expect(readiness.isSatisfied).toBe(false)
    expect(readiness.shortfallMinor).toBe(20_000)
  })

  it('treats more deposit than required as satisfied, never as a negative shortfall', () => {
    const readiness = checkoutDepositReadiness(
      position({ required_minor: 10_000, collected_minor: 25_000, available_minor: 25_000 }),
    )

    expect(readiness.isSatisfied).toBe(true)
    expect(readiness.shortfallMinor).toBe(0)
  })
})
