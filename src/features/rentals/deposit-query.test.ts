import { describe, expect, it } from 'vitest'

import { applyDepositFilter } from './api'
import {
  DEPOSIT_FILTER_VALUES,
  matchesDepositFilter,
  type DepositBoardFigures,
} from './deposit-board'

/**
 * Holding the query and the predicate to each other.
 *
 * `applyDepositFilter` asks the database for a set of rentals;
 * `matchesDepositFilter` decides whether one rental is in that set, and the
 * badges and summary cards read from the second. A filter whose query says one
 * thing and whose predicate says another is worse than no filter at all: the
 * list and the figure beside it would disagree and both would look deliberate.
 *
 * So this records what the query builder was asked for, evaluates that
 * recording in JavaScript, and requires the two answers to agree on every row.
 */
type Predicate = (row: DepositBoardFigures) => boolean

const amount = (row: DepositBoardFigures, column: string): number =>
  Number((row as unknown as Record<string, unknown>)[column] ?? 0)

const text = (row: DepositBoardFigures, column: string): string => {
  const value = (row as unknown as Record<string, unknown>)[column]
  return typeof value === 'string' ? value : ''
}

/** The subset of PostgREST's builder the deposit filter uses, recorded. */
function recorder() {
  const conditions: Predicate[] = []

  const builder = {
    gt(column: string, value: number) {
      conditions.push((row) => amount(row, column) > value)
      return builder
    },
    eq(column: string, value: string) {
      conditions.push((row) => text(row, column) === value)
      return builder
    },
    in(column: string, values: readonly string[]) {
      conditions.push((row) => values.includes(text(row, column)))
      return builder
    },
    // `or` arrives as PostgREST's own string form: "col.gt.0,other.gt.0".
    or(expression: string) {
      const clauses = expression.split(',').map((clause) => {
        const [column, operator, raw] = clause.split('.')
        if (operator !== 'gt') throw new Error(`unrecorded operator: ${clause}`)
        return (row: DepositBoardFigures) => amount(row, column!) > Number(raw)
      })
      conditions.push((row) => clauses.some((clause) => clause(row)))
      return builder
    },
    evaluate(row: DepositBoardFigures): boolean {
      return conditions.every((condition) => condition(row))
    },
    get count() {
      return conditions.length
    },
  }

  return builder
}

const row = (over: Partial<DepositBoardFigures> = {}): DepositBoardFigures => ({
  deposit_held_minor: 0,
  deposit_outstanding_minor: 0,
  deposit_release_pending_minor: 0,
  deposit_available_minor: 0,
  deposit_settlement: 'not_required',
  ...over,
})

/** Every deposit shape the board can hold, including the awkward ones. */
const ROWS: readonly DepositBoardFigures[] = [
  row(),
  row({ deposit_outstanding_minor: 20_000, deposit_settlement: 'not_collected' }),
  row({
    deposit_held_minor: 8_000,
    deposit_outstanding_minor: 12_000,
    deposit_available_minor: 8_000,
    deposit_settlement: 'partially_collected',
  }),
  row({ deposit_held_minor: 20_000, deposit_available_minor: 20_000, deposit_settlement: 'held' }),
  row({
    deposit_held_minor: 15_000,
    deposit_release_pending_minor: 5_000,
    deposit_available_minor: 10_000,
    deposit_settlement: 'release_pending',
  }),
  // Every penny promised back: held, and nothing available.
  row({
    deposit_held_minor: 5_000,
    deposit_release_pending_minor: 5_000,
    deposit_available_minor: 0,
    deposit_settlement: 'release_pending',
  }),
  row({
    deposit_held_minor: 5_000,
    deposit_available_minor: 5_000,
    deposit_settlement: 'partially_applied',
  }),
  row({ deposit_settlement: 'fully_refunded' }),
  row({ deposit_settlement: 'fully_applied' }),
  row({ deposit_settlement: 'settled' }),
]

describe('applyDepositFilter', () => {
  it.each(DEPOSIT_FILTER_VALUES)('asks the database for the same rentals as "%s"', (filter) => {
    const builder = recorder()
    applyDepositFilter(builder as never, filter)

    for (const candidate of ROWS) {
      expect({
        filter,
        settlement: candidate.deposit_settlement,
        found: builder.evaluate(candidate),
      }).toEqual({
        filter,
        settlement: candidate.deposit_settlement,
        found: matchesDepositFilter(filter, candidate),
      })
    }
  })

  it('adds no condition at all for "any deposit"', () => {
    const builder = recorder()
    applyDepositFilter(builder as never, 'all')
    expect(builder.count).toBe(0)
  })

  it('reads the available balance the database derived, not a browser subtraction', () => {
    const builder = recorder()
    applyDepositFilter(builder as never, 'available')

    // Inconsistent on purpose: held minus promised would say 9_999 is free.
    const authoritative = row({
      deposit_held_minor: 9_999,
      deposit_release_pending_minor: 0,
      deposit_available_minor: 0,
      deposit_settlement: 'held',
    })

    expect(builder.evaluate(authoritative)).toBe(false)
  })
})
