import type { BadgeTone } from '@/components/ui'
import type { AllocationLedgerEntry, PaymentAllocationStatus } from '@/types/database'

/**
 * What a receipt's allocation status is called, in one place.
 *
 * The table, the compact list and the CSV all name these statuses, and three
 * copies of the wording is three chances for the screen and the file somebody
 * reconciles it against to disagree about what "counted elsewhere" means.
 */

export const ALLOCATION_STATUS_TONES: Readonly<Record<PaymentAllocationStatus, BadgeTone>> = {
  void: 'critical',
  not_allocatable: 'neutral',
  unallocated: 'caution',
  part_allocated: 'caution',
  allocated: 'positive',
  spent_elsewhere: 'neutral',
  counted_elsewhere: 'neutral',
}

export const ALLOCATION_STATUS_LABELS: Readonly<Record<PaymentAllocationStatus, string>> = {
  void: 'Void',
  not_allocatable: 'On a booking',
  unallocated: 'To assign',
  part_allocated: 'Part assigned',
  allocated: 'Assigned',
  spent_elsewhere: 'Money moved on',
  counted_elsewhere: 'Counted on another receipt',
}

/**
 * Why a received payment is offering nothing. Both of these are receipts an
 * agency can see and would otherwise have to guess about.
 *
 * `spent_elsewhere` (MP-022): the money left the account by a path that writes
 * no allocation row — applied to a booking, paid back out, moved.
 *
 * `counted_elsewhere` (MP-024): the money is still there, and is offered on an
 * earlier receipt. A reversal writes a fresh pair of legs rather than deleting
 * the original, so one balance can have several receipts pointing at it. Only
 * one of them carries the claim, or the list would offer the same money twice.
 */
export const ALLOCATION_STATUS_NOTES: Readonly<Partial<Record<PaymentAllocationStatus, string>>> = {
  spent_elsewhere: 'the money has since been applied, refunded or moved',
  counted_elsewhere: 'this balance is offered on an earlier receipt',
}

export function allocationStatusLabel(status: PaymentAllocationStatus): string {
  return ALLOCATION_STATUS_LABELS[status] ?? status
}

export function allocationStatusTone(status: PaymentAllocationStatus): BadgeTone {
  return ALLOCATION_STATUS_TONES[status] ?? 'neutral'
}

export interface AllocationState {
  readonly label: string
  readonly tone: BadgeTone
}

/**
 * Three states, not two. A reversal is a row of its own, and calling it
 * "reversed" would make the correction look like the mistake.
 */
export function allocationState(allocation: AllocationLedgerEntry): AllocationState {
  if (allocation.is_reversal) return { label: 'Reversal', tone: 'caution' }
  if (allocation.is_effective) return { label: 'Stands', tone: 'positive' }
  return { label: 'Reversed', tone: 'neutral' }
}

/** Said in words, because "0 days" reads as a figure rather than as "not yet". */
export function outstandingAgeLabel(days: number): string {
  if (days <= 0) return 'Not yet due'
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

/** The same figure as a phrase, for the compact layout, which has no header. */
export function outstandingAgeSentence(days: number): string {
  return days <= 0 ? 'Not yet due' : `${outstandingAgeLabel(days)} outstanding`
}
