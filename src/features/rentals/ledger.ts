import type { Payment } from '@/types/database'

/**
 * Reading the money list as events rather than as rows.
 *
 * Applying a deposit to a charge writes TWO payment rows that share a
 * `deposit_transfer_id`: deposit money out, charge money in, the same sum both
 * ways. That is the right shape for the books -- each side of an internal
 * transfer is a real posting -- and the wrong shape for a person, who sees
 * "−$150 Deposit" immediately followed by "+$150 Rental" and reasonably reads
 * it as the customer having paid $150 they did not pay.
 *
 * Worse, each half carried its own Void button, and voiding one half is
 * exactly what the database refuses: the deposit would have fallen without
 * settling anything, or a charge would have been settled with money that never
 * came off the deposit. An action that can only ever fail is not an action.
 *
 * So the pair becomes one entry, with the one action that applies to it.
 */

export interface TransferEntry {
  readonly kind: 'transfer'
  readonly id: string
  readonly transferId: string
  readonly amountMinor: number
  readonly currency: string
  readonly at: string
  readonly isVoided: boolean
  readonly voidReason: string | null
  readonly reference: string | null
  readonly method: Payment['method']
  /** Both rows, for anything that needs the postings themselves. */
  readonly legs: readonly Payment[]
}

export interface PaymentEntry {
  readonly kind: 'payment'
  readonly id: string
  readonly at: string
  readonly payment: Payment
}

export type LedgerEntry = TransferEntry | PaymentEntry

/**
 * Groups the legs of each deposit deduction into one entry and leaves every
 * other payment alone. Input order is preserved: the first row of a pair holds
 * the pair's place in the list, so a deduction does not jump around when the
 * two legs were written with the same timestamp.
 *
 * A pair whose halves disagree about being voided is reported as NOT voided.
 * The database forbids that state, and the honest reading of a half-voided
 * deduction is that something is wrong and the entry still counts somewhere --
 * which is the reading that leaves it visible and actionable rather than
 * greyed out and ignored.
 */
export function groupLedger(payments: readonly Payment[]): LedgerEntry[] {
  const entries: LedgerEntry[] = []
  const transferIndex = new Map<string, number>()

  for (const payment of payments) {
    const transferId = payment.deposit_transfer_id

    if (transferId === null) {
      entries.push({ kind: 'payment', id: payment.id, at: payment.paid_at, payment })
      continue
    }

    const existing = transferIndex.get(transferId)

    if (existing === undefined) {
      transferIndex.set(transferId, entries.length)
      entries.push(transferEntry(transferId, [payment]))
      continue
    }

    const current = entries[existing] as TransferEntry
    entries[existing] = transferEntry(transferId, [...current.legs, payment])
  }

  return entries
}

function transferEntry(transferId: string, legs: readonly Payment[]): TransferEntry {
  /*
   * The outbound leg is the deposit side, and it is the one whose amount
   * describes the deduction. Both legs carry the same sum, so this only
   * matters for a pair that is somehow incomplete.
   */
  const deposit = legs.find((leg) => leg.direction === 'outbound') ?? legs[0]!
  const voided = legs.filter((leg) => leg.voided_at !== null)

  return {
    kind: 'transfer',
    id: transferId,
    transferId,
    amountMinor: deposit.amount_minor,
    currency: deposit.currency,
    at: legs.reduce(
      (earliest, leg) => (leg.paid_at < earliest ? leg.paid_at : earliest),
      legs[0]!.paid_at,
    ),
    isVoided: voided.length === legs.length,
    voidReason: voided.find((leg) => leg.void_reason !== null)?.void_reason ?? null,
    reference: deposit.reference,
    method: deposit.method,
    legs,
  }
}

/**
 * What the allocation ledger says stands against this booking.
 *
 * Both figures come from `public.rental_allocation_position`, which reads
 * `payment_allocations` directly. Neither is worked out from the payment rows:
 * inferring them from the payments is precisely how MP-025 was possible.
 */
export interface AllocationPosition {
  readonly allocatedMinor: number
  readonly reversedMinor: number
}

export const NO_ALLOCATION_POSITION: AllocationPosition = {
  allocatedMinor: 0,
  reversedMinor: 0,
}

/**
 * Why the database would refuse to void this payment, or null if it would not.
 *
 * The database is the authority — `public.rental_void_payment` refuses on its
 * own figures and would refuse this call however the screen were drawn. This
 * restates the same four questions so the screen can stop offering an action
 * that can only ever fail, which is the lesson the deposit pair above already
 * taught, and so it can say why instead of leaving a dead button.
 *
 * The four, in the database's order:
 *
 *   - refunds would exceed what the booking received;
 *   - deposit returns would exceed what was taken;
 *   - what is left would no longer cover the allocations standing against the
 *     booking's invoices — the voided entry was allocated money;
 *   - what is left would no longer cover the reversals — the voided entry was
 *     the booking's side of a reversal.
 *
 * `payments` must be this booking's own payments, which is the set the
 * database counts.
 */
export function voidBlockedReason(
  payment: Payment,
  payments: readonly Payment[],
  position: AllocationPosition,
): string | null {
  if (payment.voided_at !== null) return 'This payment is already voided.'

  const remaining = payments.filter((row) => row.voided_at === null && row.id !== payment.id)
  const charges = remaining.filter((row) => row.purpose === 'rental_charge')

  const signed = (rows: readonly Payment[]) =>
    rows.reduce(
      (sum, row) => sum + (row.direction === 'inbound' ? row.amount_minor : -row.amount_minor),
      0,
    )

  const paidAfter = signed(charges)
  const depositAfter = signed(remaining.filter((row) => row.purpose === 'deposit'))
  const refundedAfter = charges
    .filter((row) => row.direction === 'outbound')
    .reduce((sum, row) => sum + row.amount_minor, 0)

  if (paidAfter < 0) {
    return 'Refunds on this contract would be more than was received. Void the refund first.'
  }
  if (depositAfter < 0) {
    return 'Deposit returns on this contract would be more than was taken. Void the return first.'
  }
  if (paidAfter < position.allocatedMinor) {
    return 'This is money allocated from the customer’s account. Reverse the allocation on the Money page, so it goes back to the account with a reason.'
  }
  if (refundedAfter < position.reversedMinor) {
    return 'This is the booking’s side of an allocation that was reversed. Voiding it would take the money off twice.'
  }
  return null
}
