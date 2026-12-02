import type { DepositSettlement } from './deposits'

/**
 * Finding rentals by what their deposit is doing.
 *
 * Every condition here is a predicate over figures the database derived. None
 * of it recomputes a settlement state: `app.rental_deposit_position` decides
 * what a deposit is doing and this file decides which of those answers the
 * desk asked for.
 *
 * The conditions deliberately OVERLAP. A rental can owe a deposit it never
 * fully collected, hold money from the part it did collect, and have a return
 * authorized against that money, all at once — and it should appear under all
 * three. Sorting rentals into one bucket each would hide exactly the contracts
 * that need the most attention.
 */
export type RentalDepositFilter =
  | 'all'
  | 'unsettled'
  | 'to_collect'
  | 'held'
  | 'authorized'
  | 'partially_settled'
  | 'settled'
  | 'none'

export const DEPOSIT_FILTER_VALUES: readonly RentalDepositFilter[] = [
  'all',
  'unsettled',
  'to_collect',
  'held',
  'authorized',
  'partially_settled',
  'settled',
  'none',
]

export function isRentalDepositFilter(value: string): value is RentalDepositFilter {
  return (DEPOSIT_FILTER_VALUES as readonly string[]).includes(value)
}

export const DEPOSIT_FILTER_LABELS: Readonly<Record<RentalDepositFilter, string>> = {
  all: 'Any deposit',
  unsettled: 'Unsettled deposits',
  to_collect: 'Still to collect',
  held: 'Money held',
  authorized: 'Return authorized, unpaid',
  partially_settled: 'Partly settled',
  settled: 'Fully settled',
  none: 'No deposit required',
}

/**
 * Partly settled means the deposit has started being returned or spent and is
 * not finished. It does NOT include `partially_collected`, which is a deposit
 * that was never fully taken — a different problem, with a different answer,
 * and it belongs under "still to collect".
 */
export const PARTIALLY_SETTLED_STATES: readonly DepositSettlement[] = [
  'partially_applied',
  'partially_refunded',
  'partially_settled',
]

/** Finished, by whichever route. Nothing held, nothing promised, nothing owed. */
export const FULLY_SETTLED_STATES: readonly DepositSettlement[] = [
  'settled',
  'fully_applied',
  'fully_refunded',
]

/** The deposit figures a filter is applied to, as the board reports them. */
export interface DepositBoardFigures {
  readonly deposit_held_minor: number
  readonly deposit_outstanding_minor: number
  readonly deposit_release_pending_minor: number
  readonly deposit_settlement: string
}

/**
 * Whether one rental satisfies one deposit condition.
 *
 * The server applies these as query predicates; this is the same rule written
 * once so a test can hold the two to each other, and so the summary cards can
 * say what they are about to show.
 */
export function matchesDepositFilter(
  filter: RentalDepositFilter,
  row: DepositBoardFigures,
): boolean {
  const held = Number(row.deposit_held_minor)
  const outstanding = Number(row.deposit_outstanding_minor)
  const pending = Number(row.deposit_release_pending_minor)
  const settlement = row.deposit_settlement as DepositSettlement

  switch (filter) {
    case 'all':
      return true
    // Anything still owing the agency's attention: money to collect, money
    // held, or money promised back and not yet paid. A finished deposit has
    // none of the three and drops out, which is what excludes it here.
    case 'unsettled':
      return held > 0 || outstanding > 0 || pending > 0
    case 'to_collect':
      return outstanding > 0
    case 'held':
      return held > 0
    case 'authorized':
      return pending > 0
    case 'partially_settled':
      return PARTIALLY_SETTLED_STATES.includes(settlement)
    case 'settled':
      return FULLY_SETTLED_STATES.includes(settlement)
    case 'none':
      return settlement === 'not_required'
  }
}

/**
 * Whether a deposit filter should widen the contract status filter.
 *
 * A deposit outlives the hire. Money held against a completed rental, or a
 * return authorized on a cancelled one, is still the agency's to deal with —
 * and the rentals board defaults to open contracts, so asking "who are we
 * holding money for" would quietly answer "only the ones still on the road".
 *
 * So a deposit question widens the default to every status. An explicitly
 * chosen status always wins: the rule changes what the desk gets when it has
 * not said, never what it gets when it has.
 */
export function shouldWidenStatusForDeposits(
  depositFilter: RentalDepositFilter,
  statusWasChosen: boolean,
): boolean {
  return depositFilter !== 'all' && !statusWasChosen
}

/** One currency's worth of the agency deposit position, as the database returns it. */
export interface DepositSummaryRow {
  readonly currency: string
  readonly held_minor: number
  readonly release_pending_minor: number
  readonly outstanding_minor: number
  readonly available_minor: number
  readonly rentals_holding: number
  readonly rentals_awaiting_return: number
  readonly rentals_to_collect: number
  readonly rentals_unsettled: number
}

/**
 * The four figures a summary card shows, and which filter each one opens.
 *
 * `available` is deliberately not actionable: it is held less promised, a
 * reading of the other two rather than a set of rentals to go and look at.
 */
export interface DepositSummaryFigure {
  readonly key: 'held' | 'authorized' | 'to_collect' | 'available'
  readonly label: string
  readonly hint: string
  readonly amountMinor: number
  readonly count: number | null
  readonly filter: RentalDepositFilter | null
}

export function depositSummaryFigures(row: DepositSummaryRow): DepositSummaryFigure[] {
  return [
    {
      key: 'held',
      label: 'Held',
      hint: 'Customer money the agency is holding',
      amountMinor: Number(row.held_minor),
      count: Number(row.rentals_holding),
      filter: 'held',
    },
    {
      key: 'authorized',
      label: 'Authorized, unpaid',
      hint: 'Promised back, not yet returned',
      amountMinor: Number(row.release_pending_minor),
      count: Number(row.rentals_awaiting_return),
      filter: 'authorized',
    },
    {
      key: 'to_collect',
      label: 'Still to collect',
      hint: 'Required and never fully taken',
      amountMinor: Number(row.outstanding_minor),
      count: Number(row.rentals_to_collect),
      filter: 'to_collect',
    },
    {
      key: 'available',
      label: 'Available',
      hint: 'Held, less what is already promised',
      amountMinor: Number(row.available_minor),
      count: null,
      filter: null,
    },
  ]
}

/**
 * The one thing worth saying about a rental's deposit in a list row.
 *
 * A rentals board has eight columns already, and four more deposit figures per
 * row would make it unreadable for the sake of a question most rows do not
 * raise. So each row gets at most ONE badge, naming the most actionable fact:
 * money promised back outranks money still to collect, which outranks money
 * merely held.
 *
 * A finished deposit says nothing at all. A rental whose hire is fully paid
 * but whose deposit is not settled still gets a badge, which is the point --
 * "paid" and "settled" are different questions and the board used to answer
 * only the first.
 */
export interface DepositRowBadge {
  readonly tone: 'caution' | 'info'
  readonly label: string
  readonly amountMinor: number
}

export function depositRowBadge(row: DepositBoardFigures): DepositRowBadge | null {
  const held = Number(row.deposit_held_minor)
  const outstanding = Number(row.deposit_outstanding_minor)
  const pending = Number(row.deposit_release_pending_minor)

  if (pending > 0) {
    return { tone: 'caution', label: 'to return', amountMinor: pending }
  }
  if (outstanding > 0) {
    return { tone: 'caution', label: 'to collect', amountMinor: outstanding }
  }
  if (held > 0) {
    return { tone: 'info', label: 'deposit held', amountMinor: held }
  }
  return null
}
