/**
 * Which input a deposit-return refusal belongs to.
 *
 * RC-UAT-011. The settle dialog held one `string | null` error and spread it,
 * unconditionally, onto the Reference field -- the last Field in the form. A
 * refused amount ("Only $120.00 of this authorization is still outstanding")
 * therefore put its red state on Reference, pointing the desk at the one
 * input that was not the problem. The message was right; the highlight was
 * wrong.
 *
 * Kept out of the component so it can be read and tested on its own, and so
 * the component file goes on exporting only components.
 */
export type SettleErrorField = 'release' | 'amount' | 'paidAt' | 'form'

export interface SettleError {
  field: SettleErrorField
  message: string
}

/**
 * Attribute a server refusal to an input, where the refusal itself says which.
 *
 * The database is the authority on these limits and its wording is what the
 * owner reads, so the messages are matched rather than re-derived here.
 * Anything unrecognised stays on `form`: guessing a field would reintroduce
 * exactly the defect RC-UAT-011 reported, with a different wrong answer.
 */
export function settleErrorField(message: string): SettleErrorField {
  if (/outstanding|is held as a deposit|authorized for return|greater than zero/i.test(message)) {
    return 'amount'
  }
  return 'form'
}
