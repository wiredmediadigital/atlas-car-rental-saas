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

/**
 * The derived settlement value in words rather than a database label.
 *
 * NOT the panel badge any more: RC-UAT-009 moved that to `depositStatus`,
 * which answers where the deposit stands now rather than everything that has
 * ever happened to it. This remains the vocabulary for the value the database
 * derives, and the exhaustive switch is what guarantees a new settlement state
 * cannot reach a reader as a raw identifier.
 */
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
 * RC-UAT-008. `canRefund` used to read `hasPayableRelease || available > 0`,
 * and that `|| available > 0` is the defect owner UAT found: with no
 * authorization at all, held money alone put a working Record refund on the
 * screen, and the money left. A refund now requires an authorization it can
 * be recorded against, which is what `public.rental_settle_deposit_release`
 * will accept and the only thing the payments guard now permits.
 *
 * `hasPayableRelease` rather than `hasOpenRelease`: an authorization standing
 * against a deposit that has since been emptied cannot be paid, because the
 * money to pay it with is gone. Offering "Record refund" there opens a dialog
 * whose only possible outcome is a refusal.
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
    canRefund: options.isManager && options.hasPayableRelease,
  }
}

/**
 * Why Record refund is unavailable, or null when it is available.
 *
 * RC-UAT-008 asks for the prerequisite to be explained rather than for the
 * control to vanish. A button that is simply absent teaches nobody the
 * sequence; a disabled one carrying this sentence says what to do first.
 *
 * The three cases are genuinely different and have different next actions:
 * nothing is held, so there is nothing to return; something is held and
 * nothing is approved, which is the owner's finding; and something is
 * approved but the money behind it has since gone.
 */
export function refundBlockedReason(
  position: DepositPosition,
  options: { isManager: boolean; hasOpenRelease: boolean; hasPayableRelease: boolean },
): string | null {
  if (!options.isManager) return null
  if (options.hasPayableRelease) return null

  /*
   * The stranded authorization first, because it is the more specific fact and
   * the one with a different answer: cancel it, rather than authorize another.
   * An empty deposit with no authorization standing against it is simply
   * finished.
   */
  if (options.hasOpenRelease) {
    return 'The authorized return is for more than the deposit still holds, so it cannot be paid.'
  }
  if (position.held_minor <= 0) {
    return 'There is no deposit money left to return on this rental.'
  }
  return 'Authorize the return of these funds first. A deposit refund is recorded against the authorization that approved it.'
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

/**
 * The badge over the deposit panel, as a statement about where the deposit
 * stands NOW.
 *
 * RC-UAT-009. `settlement` is a derivation over everything that has ever
 * happened to the deposit, and it is right to be: the filters, the board and
 * the reports all read it, and it is not changed here or anywhere else. But as
 * a badge it answered the wrong question. The owner refunded $500 in full and
 * then collected $500 again, and the panel said "Partly refunded" — true of
 * the history, and misleading about a deposit that is whole.
 *
 * So the badge reports the current position and leaves the history to the
 * figures beneath it, which state every cumulative total separately.
 *
 * An unpaid authorization still comes first. Money promised to a customer and
 * not yet returned is the one fact that outranks everything else here.
 */
export interface DepositStatus {
  readonly label: string
  readonly tone: 'neutral' | 'info' | 'caution' | 'positive'
}

export function depositStatus(
  position: DepositPosition,
  options: { isConcluded?: boolean } = {},
): DepositStatus {
  const isConcluded = options.isConcluded === true

  if (position.release_pending_minor > 0) {
    return { label: 'Return authorized', tone: 'caution' }
  }
  if (position.required_minor === 0 && position.collected_minor === 0) {
    return { label: 'No deposit required', tone: 'neutral' }
  }
  if (position.held_minor > 0) {
    if (position.required_minor === 0) {
      return { label: 'Held, not required', tone: 'info' }
    }
    // Measured against the requirement in force, not against what was ever
    // collected: a requirement met is a requirement met, whatever was
    // refunded on the way here.
    if (position.held_minor < position.required_minor) {
      /*
       * RD-UAT-010, owner UAT 2027-01-01. "PARTLY FUNDED" IS AN ACCUSATION,
       * AND AFTER A RETURN IT IS THE WRONG ONE.
       *
       * $200 was collected in full and $80 of it refunded, leaving $120 held
       * against a $200 requirement — and the badge said the deposit was partly
       * funded, which reads as the agency still trying to collect money from a
       * customer who has already paid it and is getting it back. The arithmetic
       * is the same; the sentence is not. A settled deposit on a finished
       * rental says what happened to it.
       *
       * A LIVE rental is untouched. While the hire is running, held below
       * required really is a shortfall and really is an instruction.
       */
      if (isConcluded && (position.refunded_minor > 0 || position.applied_minor > 0)) {
        return position.applied_minor > 0
          ? { label: 'Partly settled', tone: 'info' }
          : { label: 'Partly returned', tone: 'info' }
      }
      return { label: 'Partly funded', tone: 'caution' }
    }
    return { label: 'Held', tone: 'info' }
  }
  if (position.outstanding_minor > 0) {
    return { label: 'Not collected', tone: 'caution' }
  }
  // Nothing held and nothing owed: the deposit is finished, and which way it
  // went is worth saying.
  if (position.applied_minor > 0 && position.refunded_minor > 0) {
    return { label: 'Settled', tone: 'positive' }
  }
  if (position.applied_minor > 0) return { label: 'Applied in full', tone: 'positive' }
  if (position.refunded_minor > 0) return { label: 'Refunded in full', tone: 'positive' }
  return { label: 'Settled', tone: 'positive' }
}

/**
 * Where the CURRENT requirement stands against the money currently held.
 *
 * Separate from both the cumulative totals and the settlement derivation,
 * because it is the question the desk actually asks — is this rental's deposit
 * covered — and neither of the others answers it.
 */
export type FundingState =
  | 'none_required'
  | 'funded'
  | 'short'
  /** Concluded, and the customer's money has gone back to them. */
  | 'concluded_returned'
  /** Concluded, and money is still held. */
  | 'concluded_holding'
  /** Concluded, and no deposit was ever taken against the requirement. */
  | 'concluded_unfunded'

export interface FundingPosition {
  readonly state: FundingState
  readonly requiredMinor: number
  readonly heldMinor: number
  readonly shortfallMinor: number
  /** True once the rental is finished, so "short" stops being an instruction. */
  readonly isConcluded: boolean
}

/**
 * Where the requirement stands against the money held, read in the light of
 * where the rental is in its life.
 *
 * Release C, section 7.3. On a completed rental whose deposit had been
 * authorized and returned in full, this read "Short by $200.00 — $0.00 held
 * against $200.00 required." Every figure in that sentence is true. The
 * sentence is still wrong, because "short" on a finished contract reads as an
 * instruction to collect $200.00 that nobody owes: the requirement was agreed,
 * met, and then returned exactly as it should have been.
 *
 * The historical requirement is NOT erased -- it is what the contract agreed
 * and it stays on screen. What changes is that a concluded rental reports the
 * refund as a conclusion rather than as a deficit, and a live one is
 * untouched, so checkout enforcement is exactly as strict as it was.
 */
export function fundingPosition(
  position: DepositPosition,
  options: { isConcluded?: boolean } = {},
): FundingPosition {
  const isConcluded = options.isConcluded === true
  const requiredMinor = Math.max(position.required_minor, 0)
  const heldMinor = Math.max(position.held_minor, 0)

  if (requiredMinor === 0) {
    return { state: 'none_required', requiredMinor, heldMinor, shortfallMinor: 0, isConcluded }
  }

  const shortfallMinor = Math.max(requiredMinor - heldMinor, 0)

  if (isConcluded && shortfallMinor > 0) {
    /*
     * Nothing held on a finished rental is only a deficit if money was never
     * taken. If it was taken and given back, that is the deposit working.
     */
    const state: FundingState =
      heldMinor > 0
        ? 'concluded_holding'
        : position.collected_minor > 0
          ? 'concluded_returned'
          : 'concluded_unfunded'
    return { state, requiredMinor, heldMinor, shortfallMinor, isConcluded }
  }

  if (isConcluded && heldMinor > 0) {
    return { state: 'concluded_holding', requiredMinor, heldMinor, shortfallMinor, isConcluded }
  }

  return {
    state: shortfallMinor > 0 ? 'short' : 'funded',
    requiredMinor,
    heldMinor,
    shortfallMinor,
    isConcluded,
  }
}

/**
 * The customer's money that is still held after their requirement was waived
 * or cut, and what to do about it.
 *
 * RC-UAT-009. Waiving a requirement is not a refund, a release, an
 * authorization or any other disposal of funds, and the database is right not
 * to treat it as one. What was missing is that the screen said nothing: the
 * requirement read $0.00, $500.00 of somebody else's money sat on the contract
 * and nothing connected the two.
 *
 * Driven by the requirement history rather than by the figures alone, because
 * the sentence makes a claim about what happened. A rental where the desk
 * simply took more than it asked for has held funds above its requirement too,
 * and nobody waived anything.
 */
export interface RequirementChangeFact {
  readonly kind: 'adjust' | 'waive'
  readonly previousMinor: number
  readonly requiredMinor: number
}

export function heldAfterRequirementDrop(
  position: DepositPosition,
  history: readonly RequirementChangeFact[],
): { kind: 'waive' | 'adjust'; heldMinor: number; requiredMinor: number } | null {
  const last = history.at(-1)
  if (!last) return null
  if (last.requiredMinor >= last.previousMinor) return null
  if (position.held_minor <= 0) return null
  if (position.held_minor <= position.required_minor) return null

  return {
    kind: last.kind,
    heldMinor: position.held_minor,
    requiredMinor: position.required_minor,
  }
}

/**
 * That fact as the sentence the owner asked for, with the real held balance.
 *
 * `cash` is passed in rather than imported so the wording can be asserted
 * exactly, in one currency and one locale, without a formatting library
 * standing between the test and the sentence.
 */
export function heldAfterRequirementDropMessage(
  fact: { kind: 'waive' | 'adjust'; heldMinor: number; requiredMinor: number },
  cash: (minor: number) => string,
): string {
  const opening =
    fact.kind === 'waive'
      ? 'Deposit requirement waived.'
      : `Deposit requirement reduced to ${cash(fact.requiredMinor)}.`

  return (
    `${opening} You are still holding ${cash(fact.heldMinor)} of the customer's money.` +
    ' Authorize the return of these funds when appropriate.'
  )
}

export type ReleaseStateName = 'paid' | 'cancelled' | 'partially_paid' | 'awaiting'

export interface ReleaseProgress {
  /** What the manager approved. Never rewritten, so it stays auditable. */
  authorizedMinor: number
  /** How much of that approval has already been paid out against it. */
  settledMinor: number
  /** What is left to draw against it. */
  outstandingMinor: number
  isOpen: boolean
  isPartiallySettled: boolean
  /**
   * The remainder genuinely cannot be funded by what the deposit still holds.
   * This is the ONLY condition that warrants an insufficient-funds warning.
   */
  isUnfunded: boolean
  state: ReleaseStateName
  label: string
  tone: 'positive' | 'neutral' | 'caution'
}

/**
 * One authorization's progress, for the history list.
 *
 * RC-UAT-010. The owner authorized $200, refunded $80, and the history said
 * the deposit no longer held the money and the authorization could not be
 * paid -- while the held balance, the outstanding authorization and the
 * refund dialog all correctly read $120.
 *
 * The cause was a SECOND comparison, not the one already corrected. Release C
 * changed the panel's `payableReleases` filter to use the outstanding amount
 * and left the history's own stranded test reading the ORIGINAL approval:
 *
 *     Number(release.amount_minor) > position.held_minor
 *
 * With $200 approved, $80 drawn and $120 held that is `20000 > 12000`, which
 * is true, so the warning fired on an authorization that was exactly and
 * fully funded. Two parallel tests of the same question; partial settlement
 * arrived, one was updated and one was missed.
 *
 * The outstanding amount is authoritative here as it is everywhere else:
 * `public.rental_settle_deposit_release` refuses anything above
 * `amount_minor - settled_minor`, so that is the figure that has to be funded.
 */
export function releaseProgress(
  release: {
    amount_minor: number
    settled_minor: number
    settled_at: string | null
    cancelled_at: string | null
  },
  heldMinor: number,
): ReleaseProgress {
  const authorizedMinor = Number(release.amount_minor)
  const settledMinor = Number(release.settled_minor)
  const outstandingMinor = Math.max(authorizedMinor - settledMinor, 0)

  if (release.settled_at !== null) {
    return {
      authorizedMinor,
      settledMinor,
      outstandingMinor: 0,
      isOpen: false,
      isPartiallySettled: false,
      isUnfunded: false,
      state: 'paid',
      label: 'Paid',
      tone: 'positive',
    }
  }

  if (release.cancelled_at !== null) {
    return {
      authorizedMinor,
      settledMinor,
      outstandingMinor,
      isOpen: false,
      isPartiallySettled: false,
      isUnfunded: false,
      state: 'cancelled',
      label: 'Cancelled',
      tone: 'neutral',
    }
  }

  const isPartiallySettled = settledMinor > 0

  return {
    authorizedMinor,
    settledMinor,
    outstandingMinor,
    isOpen: true,
    isPartiallySettled,
    /*
     * Strictly greater than. An authorization whose remainder is exactly what
     * the deposit holds IS payable, and that equality is the owner's case.
     */
    isUnfunded: outstandingMinor > heldMinor,
    state: isPartiallySettled ? 'partially_paid' : 'awaiting',
    label: isPartiallySettled ? 'Partially paid' : 'Awaiting payment',
    tone: 'caution',
  }
}
