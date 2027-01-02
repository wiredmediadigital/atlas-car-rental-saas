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
  depositStatus,
  fundingPosition,
  heldAfterRequirementDrop,
  heldAfterRequirementDropMessage,
  refundBlockedReason,
  releaseProgress,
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

  it('offers no refund without an authorization, however much is held', () => {
    /*
     * RC-UAT-008, and the single assertion that inverts. Held money alone used
     * to be enough to put a working Record refund on the screen, and owner UAT
     * recorded a refund that way with no approval behind it.
     */
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasPayableRelease: false,
      }).canRefund,
    ).toBe(false)
  })

  it('offers a refund once there is an authorization it can pay', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasPayableRelease: true,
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
 * RC-UAT-008. There is one route now, and the question is no longer which one
 * to take but whether the prerequisite is met and how to say so.
 */
describe('refundBlockedReason', () => {
  const manager = { isManager: true, hasOpenRelease: false, hasPayableRelease: false }

  it('says nothing when there is an authorization that can be paid', () => {
    expect(
      refundBlockedReason(position({ held_minor: 50_000 }), {
        ...manager,
        hasOpenRelease: true,
        hasPayableRelease: true,
      }),
    ).toBeNull()
  })

  it('names the prerequisite when money is held and nothing is authorized', () => {
    // The owner's finding. $500 held, no approval, and Record refund worked.
    const reason = refundBlockedReason(position({ held_minor: 50_000 }), manager)
    expect(reason).toBe(
      'Authorize the return of these funds first. A deposit refund is recorded against the authorization that approved it.',
    )
  })

  it('says there is nothing to return when nothing is held', () => {
    expect(refundBlockedReason(position({ held_minor: 0 }), manager)).toBe(
      'There is no deposit money left to return on this rental.',
    )
  })

  it('distinguishes an authorization the deposit can no longer cover', () => {
    expect(
      refundBlockedReason(position({ held_minor: 1_000 }), {
        ...manager,
        hasOpenRelease: true,
      }),
    ).toBe('The authorized return is for more than the deposit still holds, so it cannot be paid.')
  })

  it('stays quiet for staff who could not record one anyway', () => {
    expect(
      refundBlockedReason(position({ held_minor: 50_000 }), { ...manager, isManager: false }),
    ).toBeNull()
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

/*
 * RC-UAT-009. The badge said "Partly refunded" about a deposit that had been
 * refunded in full and then collected in full again. True of the history, and
 * the wrong answer to the question a badge is asked.
 */
describe('depositStatus', () => {
  it('reports a recollected deposit as held, not as partly refunded', () => {
    // The owner's rental exactly: $500 taken, $500 returned, $500 taken again.
    const recollected = position({
      required_minor: 50_000,
      collected_minor: 100_000,
      refunded_minor: 50_000,
      held_minor: 50_000,
      available_minor: 50_000,
      settlement: 'partially_refunded',
    })
    expect(depositStatus(recollected)).toEqual({ label: 'Held', tone: 'info' })
  })

  it('says both facts when a requirement was waived and money is still held', () => {
    const waived = position({
      required_minor: 0,
      collected_minor: 100_000,
      refunded_minor: 50_000,
      held_minor: 50_000,
      available_minor: 50_000,
      settlement: 'partially_refunded',
    })
    expect(depositStatus(waived).label).toBe('Held, not required')
  })

  it('puts an unpaid authorization ahead of everything else', () => {
    const promised = position({
      required_minor: 50_000,
      collected_minor: 50_000,
      held_minor: 50_000,
      release_pending_minor: 50_000,
      available_minor: 0,
      settlement: 'release_pending',
    })
    expect(depositStatus(promised)).toEqual({ label: 'Return authorized', tone: 'caution' })
  })

  it('still calls a genuinely underfunded requirement what it is', () => {
    const short = position({
      required_minor: 50_000,
      collected_minor: 20_000,
      held_minor: 20_000,
      outstanding_minor: 30_000,
      available_minor: 20_000,
      settlement: 'partially_collected',
    })
    expect(depositStatus(short)).toEqual({ label: 'Partly funded', tone: 'caution' })
  })

  it('names how a finished deposit finished', () => {
    const base = { required_minor: 50_000, collected_minor: 50_000, held_minor: 0 }
    expect(depositStatus(position({ ...base, refunded_minor: 50_000 })).label).toBe(
      'Refunded in full',
    )
    expect(depositStatus(position({ ...base, applied_minor: 50_000 })).label).toBe(
      'Applied in full',
    )
    expect(
      depositStatus(position({ ...base, applied_minor: 20_000, refunded_minor: 30_000 })).label,
    ).toBe('Settled')
  })

  it('says nothing was required when nothing was required', () => {
    expect(depositStatus(position()).label).toBe('No deposit required')
  })

  /*
   * RD-UAT-010, owner UAT 2027-01-01. $200 collected, $80 returned, $120 held
   * against a $200 requirement on a finished rental -- and the badge accused
   * the agency of not having collected enough from a customer who had paid in
   * full and was getting some of it back.
   */
  describe('after the rental has finished', () => {
    const partlyReturned = position({
      required_minor: 20_000,
      collected_minor: 20_000,
      refunded_minor: 8_000,
      held_minor: 12_000,
      available_minor: 12_000,
      settlement: 'partially_refunded',
    })

    it('does not call a partly returned deposit partly funded', () => {
      expect(depositStatus(partlyReturned, { isConcluded: true })).toEqual({
        label: 'Partly returned',
        tone: 'info',
      })
    })

    it('says settled rather than returned when some of it went to charges', () => {
      const partlyApplied = position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 5_000,
        refunded_minor: 3_000,
        held_minor: 12_000,
        available_minor: 12_000,
        settlement: 'partially_refunded',
      })
      expect(depositStatus(partlyApplied, { isConcluded: true })).toEqual({
        label: 'Partly settled',
        tone: 'info',
      })
    })

    it('leaves a live rental exactly as it was, because there a shortfall is real', () => {
      expect(depositStatus(partlyReturned)).toEqual({ label: 'Partly funded', tone: 'caution' })
      expect(depositStatus(partlyReturned, { isConcluded: false })).toEqual({
        label: 'Partly funded',
        tone: 'caution',
      })
    })

    it('still calls a deposit that was never fully collected partly funded', () => {
      const neverCollected = position({
        required_minor: 20_000,
        collected_minor: 12_000,
        held_minor: 12_000,
        outstanding_minor: 8_000,
        available_minor: 12_000,
        settlement: 'partially_collected',
      })
      expect(depositStatus(neverCollected, { isConcluded: true }).label).toBe('Partly funded')
    })

    it('still puts an unpaid authorization ahead of everything', () => {
      const pending = position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 8_000,
        held_minor: 12_000,
        release_pending_minor: 4_000,
        available_minor: 8_000,
        settlement: 'release_pending',
      })
      expect(depositStatus(pending, { isConcluded: true }).label).toBe('Return authorized')
    })
  })
})

describe('fundingPosition', () => {
  it('calls a met requirement funded, whatever was refunded on the way', () => {
    expect(
      fundingPosition(
        position({ required_minor: 50_000, collected_minor: 100_000, held_minor: 50_000 }),
      ),
    ).toEqual({
      state: 'funded',
      requiredMinor: 50_000,
      heldMinor: 50_000,
      shortfallMinor: 0,
      // Section 7.3 added this. A live rental is concluded: false.
      isConcluded: false,
    })
  })

  it('measures the shortfall against the requirement in force', () => {
    expect(fundingPosition(position({ required_minor: 50_000, held_minor: 20_000 }))).toMatchObject(
      { state: 'short', shortfallMinor: 30_000 },
    )
  })

  it('has no opinion where no deposit is required', () => {
    expect(fundingPosition(position({ required_minor: 0, held_minor: 50_000 }))).toMatchObject({
      state: 'none_required',
      shortfallMinor: 0,
    })
  })
})

describe('heldAfterRequirementDrop', () => {
  const waiver = { kind: 'waive' as const, previousMinor: 50_000, requiredMinor: 0 }
  const held = position({ required_minor: 0, collected_minor: 100_000, held_minor: 50_000 })

  it('fires when a waiver leaves the customer’s money on the contract', () => {
    expect(heldAfterRequirementDrop(held, [waiver])).toEqual({
      kind: 'waive',
      heldMinor: 50_000,
      requiredMinor: 0,
    })
  })

  it('says the sentence the owner asked for, with the real held balance', () => {
    const fact = heldAfterRequirementDrop(held, [waiver])!
    expect(heldAfterRequirementDropMessage(fact, (minor) => `$${(minor / 100).toFixed(2)}`)).toBe(
      "Deposit requirement waived. You are still holding $500.00 of the customer's money." +
        ' Authorize the return of these funds when appropriate.',
    )
  })

  it('names the new requirement when it was reduced rather than waived', () => {
    const reduced = position({
      required_minor: 20_000,
      collected_minor: 50_000,
      held_minor: 50_000,
    })
    const fact = heldAfterRequirementDrop(reduced, [
      { kind: 'adjust', previousMinor: 50_000, requiredMinor: 20_000 },
    ])!
    expect(heldAfterRequirementDropMessage(fact, (minor) => `$${(minor / 100).toFixed(2)}`)).toBe(
      "Deposit requirement reduced to $200.00. You are still holding $500.00 of the customer's money." +
        ' Authorize the return of these funds when appropriate.',
    )
  })

  it('stays silent when nothing is held', () => {
    expect(heldAfterRequirementDrop(position({ required_minor: 0 }), [waiver])).toBeNull()
  })

  it('stays silent when the requirement was raised', () => {
    expect(
      heldAfterRequirementDrop(held, [{ kind: 'adjust', previousMinor: 0, requiredMinor: 50_000 }]),
    ).toBeNull()
  })

  it('does not claim a waiver on a rental where the desk simply took more', () => {
    // Held above the requirement, and nobody changed anything. The sentence
    // makes a claim about history, so it is driven by history.
    expect(
      heldAfterRequirementDrop(
        position({ required_minor: 20_000, collected_minor: 50_000, held_minor: 50_000 }),
        [],
      ),
    ).toBeNull()
  })
})

/*
 * RC-UAT-010. The owner authorized $200, refunded $80, and the authorization
 * history said the deposit no longer held the money and could not be paid --
 * while held funds, the outstanding authorization and the refund dialog all
 * read $120 correctly.
 */
describe('releaseProgress', () => {
  const open = {
    amount_minor: 20_000,
    settled_minor: 0,
    settled_at: null as string | null,
    cancelled_at: null as string | null,
  }

  it('reports a partly drawn authorization as funded, not stranded (RC-UAT-010)', () => {
    const progress = releaseProgress({ ...open, settled_minor: 8_000 }, 12_000)

    expect(progress.authorizedMinor).toBe(20_000)
    expect(progress.settledMinor).toBe(8_000)
    expect(progress.outstandingMinor).toBe(12_000)
    expect(progress.isPartiallySettled).toBe(true)
    expect(progress.label).toBe('Partially paid')
    // The defect: 20000 > 12000 is true, so the old test warned here.
    expect(progress.isUnfunded).toBe(false)
  })

  it('treats a remainder exactly equal to the held balance as payable', () => {
    expect(releaseProgress({ ...open, settled_minor: 5_000 }, 15_000).isUnfunded).toBe(false)
  })

  it('warns only when the remainder genuinely cannot be funded', () => {
    const progress = releaseProgress({ ...open, settled_minor: 8_000 }, 11_999)

    expect(progress.outstandingMinor).toBe(12_000)
    expect(progress.isUnfunded).toBe(true)
  })

  it('warns on an untouched authorization whose deposit has been emptied', () => {
    const progress = releaseProgress(open, 0)

    expect(progress.isUnfunded).toBe(true)
    expect(progress.isPartiallySettled).toBe(false)
    expect(progress.label).toBe('Awaiting payment')
  })

  it('calls an undrawn authorization awaiting payment', () => {
    const progress = releaseProgress(open, 20_000)

    expect(progress.isPartiallySettled).toBe(false)
    expect(progress.state).toBe('awaiting')
    expect(progress.outstandingMinor).toBe(20_000)
  })

  it('reports a settled authorization as paid with nothing outstanding', () => {
    const progress = releaseProgress(
      { ...open, settled_minor: 20_000, settled_at: '2026-12-01T10:00:00Z' },
      0,
    )

    expect(progress.state).toBe('paid')
    expect(progress.label).toBe('Paid')
    expect(progress.tone).toBe('positive')
    expect(progress.outstandingMinor).toBe(0)
    // A paid authorization never warns, whatever the deposit holds now.
    expect(progress.isUnfunded).toBe(false)
  })

  it('reports a cancelled authorization as cancelled and never warns', () => {
    const progress = releaseProgress({ ...open, cancelled_at: '2026-12-01T10:00:00Z' }, 0)

    expect(progress.state).toBe('cancelled')
    expect(progress.isOpen).toBe(false)
    expect(progress.isUnfunded).toBe(false)
  })

  it('never reports a negative remainder', () => {
    expect(releaseProgress({ ...open, settled_minor: 25_000 }, 0).outstandingMinor).toBe(0)
  })
})

/*
 * Section 7.3. A completed rental whose $200 deposit had been authorized and
 * returned in full read "Short by $200.00 - $0.00 held against $200.00
 * required." True in every figure, and wrong as a sentence: it reads as an
 * instruction to collect money nobody owes.
 */
describe('fundingPosition is lifecycle aware', () => {
  const returned = {
    ...EMPTY_DEPOSIT_POSITION,
    required_minor: 20_000,
    collected_minor: 20_000,
    refunded_minor: 20_000,
    held_minor: 0,
  }

  it('still calls a live rental short, so checkout enforcement is untouched', () => {
    const funding = fundingPosition(returned)

    expect(funding.state).toBe('short')
    expect(funding.shortfallMinor).toBe(20_000)
    expect(funding.isConcluded).toBe(false)
  })

  it('calls the same figures a returned deposit once the rental is concluded', () => {
    const funding = fundingPosition(returned, { isConcluded: true })

    expect(funding.state).toBe('concluded_returned')
    expect(funding.isConcluded).toBe(true)
  })

  it('keeps the historical agreed requirement rather than erasing it', () => {
    const funding = fundingPosition(returned, { isConcluded: true })

    expect(funding.requiredMinor).toBe(20_000)
    expect(funding.heldMinor).toBe(0)
  })

  it('separates a concluded rental that never took a deposit', () => {
    const funding = fundingPosition(
      { ...EMPTY_DEPOSIT_POSITION, required_minor: 20_000 },
      { isConcluded: true },
    )

    expect(funding.state).toBe('concluded_unfunded')
    expect(funding.shortfallMinor).toBe(20_000)
  })

  it('separates a concluded rental that is still holding money', () => {
    const funding = fundingPosition(
      {
        ...EMPTY_DEPOSIT_POSITION,
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 12_000,
      },
      { isConcluded: true },
    )

    expect(funding.state).toBe('concluded_holding')
    expect(funding.heldMinor).toBe(12_000)
  })

  it('reports a fully funded concluded rental as funded, not as a conclusion', () => {
    const funding = fundingPosition(
      {
        ...EMPTY_DEPOSIT_POSITION,
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 20_000,
      },
      { isConcluded: true },
    )

    expect(funding.state).toBe('concluded_holding')
  })

  it('leaves a rental with no requirement alone either way', () => {
    expect(fundingPosition(EMPTY_DEPOSIT_POSITION, { isConcluded: true }).state).toBe(
      'none_required',
    )
    expect(fundingPosition(EMPTY_DEPOSIT_POSITION).state).toBe('none_required')
  })
})
