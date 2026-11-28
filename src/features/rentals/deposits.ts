/**
 * Security deposits: the figures, and what the desk is allowed to do with them.
 *
 * Every number here comes from the database. app.rental_deposit_position
 * derives all of them from the payment rows, and nothing in this file
 * recomputes any of it — a second, independently derived balance is how a
 * screen ends up telling a customer one number and the books another.
 *
 * The distinctions the interface has to keep straight, because they are
 * different money and conflating any two of them is a real error:
 *
 *   collected   external money in. Never changes when a deposit is applied or
 *               refunded, so it is what "outstanding" is measured against.
 *   applied     held money used to settle a charge. An INTERNAL transfer: no
 *               cash moved, and it is not a refund to the customer.
 *   refunded    external money out, back to the customer. Only this is a refund.
 *   held        what the agency is still holding.
 *   pending     authorized for release but not yet paid. Still held, but
 *               committed, so it cannot also be applied or refunded elsewhere.
 *   available   held less pending. What can actually be spent right now.
 *   outstanding required less collected. What is still to collect.
 */

export type DepositSettlement =
  | 'not_required'
  | 'not_collected'
  | 'partially_collected'
  | 'held'
  | 'release_pending'
  | 'partially_applied'
  | 'partially_refunded'
  | 'partially_settled'
  | 'fully_applied'
  | 'fully_refunded'
  | 'settled'

export interface DepositPosition {
  required_minor: number
  collected_minor: number
  applied_minor: number
  refunded_minor: number
  held_minor: number
  outstanding_minor: number
  release_pending_minor: number
  available_minor: number
  settlement: DepositSettlement
}

export const EMPTY_DEPOSIT_POSITION: DepositPosition = {
  required_minor: 0,
  collected_minor: 0,
  applied_minor: 0,
  refunded_minor: 0,
  held_minor: 0,
  outstanding_minor: 0,
  release_pending_minor: 0,
  available_minor: 0,
  settlement: 'not_required',
}

/** What the desk should see on the badge, in words rather than a database label. */
export function settlementLabel(settlement: DepositSettlement): string {
  switch (settlement) {
    case 'not_required':
      return 'No deposit required'
    case 'not_collected':
      return 'Not collected'
    case 'partially_collected':
      return 'Partly collected'
    case 'held':
      return 'Held'
    case 'release_pending':
      return 'Release authorized'
    case 'partially_applied':
      return 'Partly applied'
    case 'partially_refunded':
      return 'Partly refunded'
    case 'partially_settled':
      return 'Partly settled'
    case 'fully_applied':
      return 'Applied in full'
    case 'fully_refunded':
      return 'Refunded in full'
    case 'settled':
      return 'Settled'
  }
}

export function settlementTone(
  settlement: DepositSettlement,
): 'neutral' | 'info' | 'caution' | 'positive' {
  switch (settlement) {
    case 'not_required':
      return 'neutral'
    case 'not_collected':
    case 'partially_collected':
      return 'caution'
    case 'release_pending':
      return 'caution'
    case 'held':
    case 'partially_applied':
    case 'partially_refunded':
    case 'partially_settled':
      return 'info'
    case 'fully_applied':
    case 'fully_refunded':
    case 'settled':
      return 'positive'
  }
}

/**
 * The amount to suggest when the desk opens "take a deposit".
 *
 * This replaces `agreed - held`, which was wrong in a way that mattered: after
 * a legitimate refund or deduction the held balance falls, so the old sum
 * invited the operator to collect a deposit that had deliberately been
 * returned or spent. Collection progress is measured against what was ever
 * COLLECTED. Nothing here prevents a further collection where the business
 * wants one — it only stops the system asking for it unprompted.
 */
export function suggestedCollection(position: DepositPosition): number {
  return Math.max(position.outstanding_minor, 0)
}

/** The most that can be applied or released right now, pending commitments aside. */
export function spendableNow(position: DepositPosition): number {
  return Math.max(position.available_minor, 0)
}

export interface DepositAction {
  readonly canCollect: boolean
  readonly canApply: boolean
  readonly canAuthorizeRelease: boolean
  readonly canRefund: boolean
}

/**
 * Which actions to offer. Authorization is enforced in the database; this only
 * decides what to show, and an action that would certainly be refused is worse
 * than no button at all.
 */
export function availableActions(
  position: DepositPosition,
  options: { isManager: boolean; hasOutstandingCharges: boolean; hasOpenRelease: boolean },
): DepositAction {
  const available = spendableNow(position)
  return {
    canCollect: true,
    canApply: options.isManager && available > 0 && options.hasOutstandingCharges,
    canAuthorizeRelease: options.isManager && available > 0,
    canRefund: options.isManager && (options.hasOpenRelease || position.held_minor > 0),
  }
}
