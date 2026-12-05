import type { PaymentDirection } from '@/types/database'

/**
 * What a row in the payment ledger actually is.
 *
 * The money list mixes two things an agency must not read as one. Some rows
 * are cash crossing the counter — a customer paid, a customer was refunded,
 * a customer put money on account. Others are the agency moving its own
 * records around: a deposit applied to a bill, money leaving an account
 * balance to settle a booking. Added together they overstate takings, which
 * is why the table groups them and says which group each row belongs to.
 *
 * WHAT THE RECORDS CANNOT TELL US. A payment row carries no flag saying which
 * process created it. An allocation's own legs — the money leaving a
 * customer's account balance and arriving against a booking — are written as
 * ordinary payments, and nothing in the row distinguishes them from a
 * cashier recording the same movement by hand. So this classifier does not
 * guess at provenance. It reads the three structural facts a row does carry —
 * whether it belongs to a booking, which way the money went, and whether it
 * is a leg of a deposit transfer — and names the row by what it is rather
 * than by what probably made it. Matching on the free-text `notes` column
 * would look like provenance and would be a guess dressed as a fact; the
 * wording there is operator-entered and translated, and a classification that
 * changes when somebody rephrases a note is not a classification.
 */

export type TransactionType =
  'payment' | 'refund' | 'on_account' | 'from_account' | 'deposit_applied' | 'deposit_settled'

/**
 * Cash is money that crossed the counter; internal is the agency moving
 * figures between its own records. Only the first belongs in a takings total.
 */
export type TransactionGroup = 'cash' | 'internal'

export interface TransactionTypeDescriptor {
  readonly type: TransactionType
  readonly label: string
  readonly group: TransactionGroup
  /** One line for the operator, where the label alone would not settle it. */
  readonly note: string
}

export const TRANSACTION_TYPES: Readonly<Record<TransactionType, TransactionTypeDescriptor>> = {
  payment: {
    type: 'payment',
    label: 'Payment',
    group: 'cash',
    note: 'Received against the booking',
  },
  refund: {
    type: 'refund',
    label: 'Refund',
    group: 'cash',
    note: 'Paid back out against the booking',
  },
  on_account: {
    type: 'on_account',
    label: 'On account',
    group: 'cash',
    note: 'Held for the customer, not against a booking',
  },
  from_account: {
    type: 'from_account',
    label: 'From account',
    group: 'internal',
    note: 'Left the account balance — applied to a booking or paid out',
  },
  deposit_applied: {
    type: 'deposit_applied',
    label: 'Deposit applied',
    group: 'internal',
    note: 'An internal transfer: no cash moved',
  },
  deposit_settled: {
    type: 'deposit_settled',
    label: 'Deposit settled',
    group: 'internal',
    note: 'An internal transfer: no cash moved',
  },
}

/** The structural facts a classification may rest on, and nothing else. */
export interface TransactionShape {
  readonly rental_id: string | null
  readonly direction: PaymentDirection
  readonly deposit_transfer_id: string | null
}

export function classifyTransaction(row: TransactionShape): TransactionType {
  /*
   * The deposit legs are tested first because they are the one case where the
   * booking and the direction would otherwise read as ordinary cash. A
   * deposit being applied to a bill moves nothing across the counter, and
   * counting it as a receipt is how a month's takings come out too high.
   */
  if (row.deposit_transfer_id !== null) {
    return row.direction === 'outbound' ? 'deposit_applied' : 'deposit_settled'
  }

  if (row.rental_id === null) {
    return row.direction === 'inbound' ? 'on_account' : 'from_account'
  }

  return row.direction === 'inbound' ? 'payment' : 'refund'
}

export function describeTransaction(row: TransactionShape): TransactionTypeDescriptor {
  return TRANSACTION_TYPES[classifyTransaction(row)]
}

/** True when the row represents cash that actually crossed the counter. */
export function isCashMovement(type: TransactionType): boolean {
  return TRANSACTION_TYPES[type].group === 'cash'
}
