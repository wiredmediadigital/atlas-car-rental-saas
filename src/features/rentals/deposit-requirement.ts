import type { DepositRequirementChange } from './api'

/**
 * What a rental's deposit requirement is, as a state rather than a number.
 *
 * W2-F01. The panel could not distinguish an intentionally waived requirement
 * from a rental that never required a deposit: both showed a zero and the same
 * sentence. These two facts separate them, and both come out of the recorded
 * history rather than being inferred or invented.
 *
 * Requirement state is kept apart from money movement on purpose. Nothing here
 * reads a payment, a held balance or a release, and a requirement changing
 * never moves a penny.
 */
export type DepositRequirementState = 'never_required' | 'required' | 'adjusted' | 'waived'

/**
 * The requirement's state, from the current amount and the recorded changes
 * alone. `history` is oldest first, exactly as the server returns it.
 */
export function depositRequirementState(
  requiredMinor: number,
  history: readonly DepositRequirementChange[],
): DepositRequirementState {
  const last = history.at(-1)
  if (last?.kind === 'waive' && requiredMinor === 0) return 'waived'
  if (history.length > 0) return 'adjusted'
  return requiredMinor > 0 ? 'required' : 'never_required'
}

/**
 * The amount this rental inherited when it was confirmed.
 *
 * It is the oldest change's previous amount, or the current requirement when
 * nothing has ever changed. A rental with no history is not given a fabricated
 * original: it simply has the one it has always had.
 */
export function originalRequirementMinor(
  requiredMinor: number,
  history: readonly DepositRequirementChange[],
): number {
  return history.length > 0 ? history[0]!.previousMinor : requiredMinor
}
