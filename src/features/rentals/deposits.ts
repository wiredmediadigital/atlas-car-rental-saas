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
 *
 * `hasPayableRelease` rather than `hasOpenRelease`: an authorization standing
 * against a deposit that has since been emptied cannot be paid, because the
 * money to pay it with is gone. Offering "Record refund" there opens a dialog
 * whose only possible outcome is a refusal — which is the shape of the defect
 * on RNT-2026-00008, read from the other end.
 */
export function availableActions(
  position: DepositPosition,
  options: { isManager: boolean; hasOutstandingCharges: boolean; hasPayableRelease: boolean },
): DepositAction {
  const available = spendableNow(position)
  return {
    canCollect: true,
    canApply: options.isManager && available > 0 && options.hasOutstandingCharges,
    canAuthorizeRelease: options.isManager && available > 0,
    canRefund: options.isManager && (options.hasPayableRelease || available > 0),
  }
}

/**
 * Where "Record refund" goes.
 *
 * Named and exported rather than left as a ternary on the page, because this
 * one decision IS the defect owner acceptance scenario 6 found: with an
 * authorization awaiting payment, the button opened the ordinary refund dialog
 * and wrote an unlinked payment, leaving the authorization open and the
 * deposit reporting as settled. When there is an authorization that can be
 * paid, paying it IS the refund.
 */
export type RefundRoute = 'settle-authorization' | 'ordinary-refund'

export function refundRoute(payableReleaseCount: number): RefundRoute {
  return payableReleaseCount > 0 ? 'settle-authorization' : 'ordinary-refund'
}

/**
 * The three ceilings on applying deposit money to a charge, and which one bites.
 *
 * Kept here rather than in the dialog so the refusal can say WHICH limit was
 * reached. "Enter a smaller amount" tells an operator nothing they did not
 * already know; naming the binding limit tells them what to do next, and the
 * three have genuinely different answers — collect more deposit, reduce the
 * amount, or pick a different charge.
 */
export interface ApplyLimits {
  readonly availableMinor: number
  readonly outstandingBalanceMinor: number
  readonly chargeMinor: number
}

export type DepositLimitName = 'available' | 'balance' | 'charge'

export interface BindingLimit {
  readonly limit: DepositLimitName
  readonly ceilingMinor: number
}

/**
 * Ties go to the tightest real constraint in the order a desk would act on
 * them: there is no more deposit, then the rental owes no more, then the
 * charge is not worth more.
 */
export function bindingApplyLimit(limits: ApplyLimits): BindingLimit {
  const available = Math.max(limits.availableMinor, 0)
  const balance = Math.max(limits.outstandingBalanceMinor, 0)
  const charge = Math.max(limits.chargeMinor, 0)
  const ceilingMinor = Math.min(available, balance, charge)

  if (ceilingMinor === available) return { limit: 'available', ceilingMinor }
  if (ceilingMinor === balance) return { limit: 'balance', ceilingMinor }
  return { limit: 'charge', ceilingMinor }
}

/**
 * Whether the deposit lets this reservation be handed over.
 *
 * W2-I. `app.require_deposit_before_rental_checkout` refuses the move from
 * reserved to active when `available_minor` is short of the rental's frozen
 * `deposit_minor`. THAT TRIGGER REMAINS THE RULE. Nothing here loosens it, and
 * a browser holding a stale position still has its checkout refused by the
 * database, which re-reads the figures inside the transaction.
 *
 * This exists for the other half of the problem: the screen offered "Check out"
 * with no hint that the deposit was short, the operator pressed it in front of
 * the customer, and the refusal was the first mention of money. Reading the
 * same two figures the trigger reads lets the desk collect the deposit before
 * the keys are in anyone's hand.
 *
 * `available_minor`, not `collected_minor`: deposit money authorized for
 * release is committed elsewhere and cannot also stand behind this handover,
 * which is exactly the comparison the trigger makes.
 */
export interface CheckoutDepositReadiness {
  /** Nothing stands in the way of a handover as far as the deposit goes. */
  readonly isSatisfied: boolean
  readonly requiredMinor: number
  readonly availableMinor: number
  /** What has still to be collected before the vehicle can go out. */
  readonly shortfallMinor: number
}

export function checkoutDepositReadiness(position: DepositPosition): CheckoutDepositReadiness {
  const requiredMinor = Math.max(position.required_minor, 0)
  const availableMinor = Math.max(position.available_minor, 0)

  // A rental with no deposit requirement is never blocked, which is the
  // `new.deposit_minor > 0` arm of the trigger.
  if (requiredMinor === 0) {
    return { isSatisfied: true, requiredMinor, availableMinor, shortfallMinor: 0 }
  }

  const shortfallMinor = Math.max(requiredMinor - availableMinor, 0)
  return { isSatisfied: shortfallMinor === 0, requiredMinor, availableMinor, shortfallMinor }
}
