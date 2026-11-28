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
        hasOpenRelease: false,
      }).canCollect,
    ).toBe(true)
  })

  it('does not offer a deduction to a non-manager', () => {
    expect(
      availableActions(held, {
        isManager: false,
        hasOutstandingCharges: true,
        hasOpenRelease: false,
      }).canApply,
    ).toBe(false)
  })

  it('does not offer a deduction with nothing outstanding to settle', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasOpenRelease: false,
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
        hasOpenRelease: true,
      }).canApply,
    ).toBe(false)
  })

  it('offers a deduction to a manager with funds and something to settle', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: true,
        hasOpenRelease: false,
      }).canApply,
    ).toBe(true)
  })

  it('offers a refund while anything is still held', () => {
    expect(
      availableActions(held, {
        isManager: true,
        hasOutstandingCharges: false,
        hasOpenRelease: false,
      }).canRefund,
    ).toBe(true)
  })

  it('offers nothing to spend once the deposit is gone', () => {
    const spent = position({ collected_minor: 20_000, applied_minor: 20_000 })
    const actions = availableActions(spent, {
      isManager: true,
      hasOutstandingCharges: true,
      hasOpenRelease: false,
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
