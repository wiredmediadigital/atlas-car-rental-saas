import { describe, expect, it } from 'vitest'

import {
  DEPOSIT_FILTER_VALUES,
  depositRowBadge,
  depositSummaryFigures,
  isRentalDepositFilter,
  matchesDepositFilter,
  shouldWidenStatusForDeposits,
  type DepositBoardFigures,
  type DepositSummaryRow,
  type RentalDepositFilter,
} from './deposit-board'

const figures = (over: Partial<DepositBoardFigures> = {}): DepositBoardFigures => ({
  deposit_held_minor: 0,
  deposit_outstanding_minor: 0,
  deposit_release_pending_minor: 0,
  deposit_available_minor: 0,
  deposit_settlement: 'not_required',
  ...over,
})

/** The acceptance shapes, named so a failure says which rental it was about. */
const HELD = figures({
  deposit_held_minor: 20_000,
  deposit_available_minor: 20_000,
  deposit_settlement: 'held',
})
const PART_COLLECTED = figures({
  deposit_held_minor: 8_000,
  deposit_outstanding_minor: 12_000,
  deposit_available_minor: 8_000,
  deposit_settlement: 'partially_collected',
})
const AWAITING_RETURN = figures({
  deposit_held_minor: 15_000,
  deposit_release_pending_minor: 5_000,
  deposit_available_minor: 10_000,
  deposit_settlement: 'release_pending',
})
const PART_SETTLED = figures({
  deposit_held_minor: 5_000,
  deposit_available_minor: 5_000,
  deposit_settlement: 'partially_applied',
})
const SETTLED = figures({ deposit_settlement: 'settled' })
const FULLY_REFUNDED = figures({ deposit_settlement: 'fully_refunded' })
const NONE = figures({ deposit_settlement: 'not_required' })

describe('matchesDepositFilter', () => {
  it('accepts every rental under "any deposit"', () => {
    for (const row of [HELD, SETTLED, NONE, AWAITING_RETURN]) {
      expect(matchesDepositFilter('all', row)).toBe(true)
    }
  })

  describe('unsettled', () => {
    it('includes money held, money to collect and money promised back', () => {
      expect(matchesDepositFilter('unsettled', HELD)).toBe(true)
      expect(matchesDepositFilter('unsettled', PART_COLLECTED)).toBe(true)
      expect(matchesDepositFilter('unsettled', AWAITING_RETURN)).toBe(true)
    })

    it('excludes a deposit that is finished', () => {
      expect(matchesDepositFilter('unsettled', SETTLED)).toBe(false)
      expect(matchesDepositFilter('unsettled', FULLY_REFUNDED)).toBe(false)
    })

    it('excludes a rental that never required one', () => {
      expect(matchesDepositFilter('unsettled', NONE)).toBe(false)
    })

    it('does not treat a fully refunded deposit as money still to collect', () => {
      /*
       * The defect this guards. "Outstanding" is measured against what was
       * ever COLLECTED, not against what remains held — so a deposit that was
       * deliberately returned must not reappear as a collection obligation.
       */
      expect(matchesDepositFilter('to_collect', FULLY_REFUNDED)).toBe(false)
    })
  })

  it('finds deposits still to collect, including a partial collection', () => {
    expect(matchesDepositFilter('to_collect', PART_COLLECTED)).toBe(true)
    expect(matchesDepositFilter('to_collect', HELD)).toBe(false)
  })

  it('finds money currently held', () => {
    expect(matchesDepositFilter('held', HELD)).toBe(true)
    expect(matchesDepositFilter('held', SETTLED)).toBe(false)
  })

  describe('available', () => {
    it('finds deposits with money free to return or apply', () => {
      expect(matchesDepositFilter('available', HELD)).toBe(true)
      expect(matchesDepositFilter('available', AWAITING_RETURN)).toBe(true)
    })

    it('excludes a deposit whose whole balance is already promised back', () => {
      /*
       * Still held, so it belongs under "money held" -- and nothing about it
       * is free, so it must not appear under "available". The two questions
       * are different and this is the rental that separates them.
       */
      const ALL_PROMISED = figures({
        deposit_held_minor: 5_000,
        deposit_release_pending_minor: 5_000,
        deposit_available_minor: 0,
        deposit_settlement: 'release_pending',
      })

      expect(matchesDepositFilter('held', ALL_PROMISED)).toBe(true)
      expect(matchesDepositFilter('available', ALL_PROMISED)).toBe(false)
    })

    it('excludes a finished deposit and one never required', () => {
      expect(matchesDepositFilter('available', SETTLED)).toBe(false)
      expect(matchesDepositFilter('available', NONE)).toBe(false)
    })

    it('reads the figure the database derived rather than subtracting here', () => {
      /*
       * `available_minor` is app.rental_deposit_position's answer, not
       * held minus promised recomputed in the browser. This row is
       * deliberately inconsistent with that subtraction: the filter must
       * follow the authoritative column, because a second implementation of
       * the arithmetic is how a screen and the books start disagreeing.
       */
      const authoritative = figures({
        deposit_held_minor: 9_999,
        deposit_release_pending_minor: 0,
        deposit_available_minor: 0,
        deposit_settlement: 'held',
      })

      expect(matchesDepositFilter('available', authoritative)).toBe(false)
    })
  })

  it('finds returns authorized and not yet paid', () => {
    expect(matchesDepositFilter('authorized', AWAITING_RETURN)).toBe(true)
    expect(matchesDepositFilter('authorized', HELD)).toBe(false)
  })

  it('separates partly settled from partly collected', () => {
    // Both are "partly" something and they are different problems: one deposit
    // was never fully taken, the other is part way through being returned.
    expect(matchesDepositFilter('partially_settled', PART_SETTLED)).toBe(true)
    expect(matchesDepositFilter('partially_settled', PART_COLLECTED)).toBe(false)
    expect(matchesDepositFilter('to_collect', PART_COLLECTED)).toBe(true)
  })

  it('finds a finished deposit by any route it finished', () => {
    expect(matchesDepositFilter('settled', SETTLED)).toBe(true)
    expect(matchesDepositFilter('settled', FULLY_REFUNDED)).toBe(true)
    expect(matchesDepositFilter('settled', figures({ deposit_settlement: 'fully_applied' }))).toBe(
      true,
    )
    expect(matchesDepositFilter('settled', HELD)).toBe(false)
  })

  it('finds rentals that never required a deposit', () => {
    expect(matchesDepositFilter('none', NONE)).toBe(true)
    expect(matchesDepositFilter('none', HELD)).toBe(false)
  })

  it('lets one rental satisfy several conditions at once', () => {
    /*
     * The instruction this exists for: overlapping conditions must not be
     * forced into mutually exclusive buckets. A deposit half collected, half
     * held, with a return authorized against it, is all three things and the
     * desk should find it under all three.
     */
    const overlapping = figures({
      deposit_held_minor: 8_000,
      deposit_outstanding_minor: 12_000,
      deposit_release_pending_minor: 3_000,
      deposit_settlement: 'release_pending',
    })

    expect(matchesDepositFilter('unsettled', overlapping)).toBe(true)
    expect(matchesDepositFilter('to_collect', overlapping)).toBe(true)
    expect(matchesDepositFilter('held', overlapping)).toBe(true)
    expect(matchesDepositFilter('authorized', overlapping)).toBe(true)
  })

  it('reads string amounts, which is how postgrest returns bigints', () => {
    const asStrings = {
      deposit_held_minor: '20000',
      deposit_outstanding_minor: '0',
      deposit_release_pending_minor: '0',
      deposit_settlement: 'held',
    } as unknown as DepositBoardFigures

    expect(matchesDepositFilter('held', asStrings)).toBe(true)
  })
})

describe('isRentalDepositFilter', () => {
  it('accepts every value the toolbar offers', () => {
    for (const value of DEPOSIT_FILTER_VALUES) expect(isRentalDepositFilter(value)).toBe(true)
  })

  it('rejects anything else, so a hand-edited URL cannot inject a filter', () => {
    expect(isRentalDepositFilter('held; drop table')).toBe(false)
    expect(isRentalDepositFilter('')).toBe(false)
  })
})

describe('shouldWidenStatusForDeposits', () => {
  it('widens the default when a deposit question is asked', () => {
    // A deposit outlives the hire: money held against a completed rental is
    // still the agency's to return, and the board defaults to open contracts.
    expect(shouldWidenStatusForDeposits('held', false)).toBe(true)
    expect(shouldWidenStatusForDeposits('authorized', false)).toBe(true)
  })

  it('leaves an explicitly chosen status alone', () => {
    expect(shouldWidenStatusForDeposits('held', true)).toBe(false)
  })

  it('does not widen when no deposit question is asked', () => {
    expect(shouldWidenStatusForDeposits('all', false)).toBe(false)
  })
})

describe('depositSummaryFigures', () => {
  const row: DepositSummaryRow = {
    currency: 'EUR',
    held_minor: 30_000,
    release_pending_minor: 5_000,
    outstanding_minor: 12_000,
    available_minor: 25_000,
    rentals_holding: 3,
    rentals_awaiting_return: 1,
    rentals_to_collect: 2,
    rentals_unsettled: 4,
  }

  it('reports the four figures the agency asked for', () => {
    expect(depositSummaryFigures(row).map((f) => f.key)).toEqual([
      'held',
      'authorized',
      'to_collect',
      'available',
    ])
  })

  it('keeps authorized-but-unpaid as a subset of held, not an addition to it', () => {
    const [held, authorized, , available] = depositSummaryFigures(row)
    expect(held!.amountMinor - authorized!.amountMinor).toBe(available!.amountMinor)
  })

  it('makes every figure open the rentals behind it', () => {
    const byKey = Object.fromEntries(depositSummaryFigures(row).map((f) => [f.key, f]))
    expect(byKey.held!.filter).toBe('held')
    expect(byKey.authorized!.filter).toBe('authorized')
    expect(byKey.to_collect!.filter).toBe('to_collect')
    /*
     * Available used to be inert on the grounds that it is a subtraction.
     * It is also a set of contracts -- the ones still holding money nobody
     * has promised back -- and owner acceptance asked to be able to open it.
     */
    expect(byKey.available!.filter).toBe('available')
  })

  it('leaves the available count unstated rather than guessing one', () => {
    /*
     * organization_deposit_summary counts rentals holding, awaiting return
     * and still to collect. It does not count rentals with an available
     * balance, so this card says no number at all rather than borrowing one
     * that would be about a different set of contracts.
     */
    const byKey = Object.fromEntries(depositSummaryFigures(row).map((f) => [f.key, f]))
    expect(byKey.available!.count).toBeNull()
  })

  it('never has a summed total greater than zero with nothing to open', () => {
    // available_minor is the sum of per-rental available balances, so a
    // positive total always has at least one rental behind it.
    const [, , , available] = depositSummaryFigures(row)
    expect(available!.amountMinor).toBeGreaterThan(0)
  })
})

describe('depositRowBadge', () => {
  it('says nothing about a finished deposit', () => {
    expect(depositRowBadge(SETTLED)).toBeNull()
    expect(depositRowBadge(NONE)).toBeNull()
  })

  it('puts a promised return ahead of everything else', () => {
    const badge = depositRowBadge(AWAITING_RETURN)
    expect(badge).toEqual({ tone: 'caution', label: 'to return', amountMinor: 5_000 })
  })

  it('puts money still to collect ahead of money merely held', () => {
    const badge = depositRowBadge(PART_COLLECTED)
    expect(badge).toEqual({ tone: 'caution', label: 'to collect', amountMinor: 12_000 })
  })

  it('falls back to what is held', () => {
    expect(depositRowBadge(HELD)).toEqual({
      tone: 'info',
      label: 'deposit held',
      amountMinor: 20_000,
    })
  })

  it('marks a fully paid rental whose deposit is not settled', () => {
    /*
     * The point of the badge. "Paid" and "settled" are different questions,
     * and the board used to answer only the first — so a contract with nothing
     * owed on the hire and a deposit still held read as finished.
     */
    expect(depositRowBadge(HELD)).not.toBeNull()
  })
})

describe('every filter value has a behaviour', () => {
  it('matches or rejects without falling through', () => {
    // A new filter added to the union without a predicate would return
    // undefined here rather than a boolean, and silently match nothing.
    for (const value of DEPOSIT_FILTER_VALUES satisfies readonly RentalDepositFilter[]) {
      expect(typeof matchesDepositFilter(value, HELD)).toBe('boolean')
    }
  })
})
