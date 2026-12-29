import type { Permission } from '@/lib/authz/permissions'
import type { RentalStatus } from '@/types/database'

/**
 * The rental lifecycle, as the interface understands it.
 *
 * This is a mirror of the trigger in the database, not a substitute for it.
 * `app.guard_rental_status_transition()` is what actually refuses an illegal
 * change; this exists so the screen never offers an action that would be
 * refused, and so the reason is written in the agency's language rather than in
 * an error code.
 *
 *   draft     → reserved | cancelled
 *   reserved  → active   | cancelled
 *   active    → completed
 *   completed → (terminal)
 *   cancelled → (terminal)
 *
 * There is deliberately no way back. Handing a car over cannot un-happen, so an
 * active rental is returned and completed rather than cancelled.
 */

export const RENTAL_STATUS_ORDER: readonly RentalStatus[] = [
  'draft',
  'reserved',
  'active',
  'completed',
  'cancelled',
]

export const RENTAL_STATUS_LABELS: Readonly<Record<RentalStatus, string>> = {
  draft: 'Draft',
  reserved: 'Reserved',
  active: 'Out',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

/**
 * The label for where a rental stands, which is not always its status.
 *
 * W2-F09. `active` covers two different operational situations and the badge
 * only ever named one of them: a rental went on reading "Out" after the vehicle
 * had been handed back, until somebody completed the paperwork. The sentence
 * beneath it said "Returned", and the two disagreed in front of the desk.
 *
 * This derives the label from the recorded return, which the lifecycle model
 * already carries. It adds no status, writes nothing and changes no rule about
 * vehicle availability: a rental that is `active` still holds its vehicle
 * whether or not the return has been recorded, because the rental is not closed.
 */
export function rentalStateLabel(
  status: RentalStatus,
  returnedAt: string | null | undefined,
): string {
  if (status === 'active' && returnedAt) return 'Returned'
  return RENTAL_STATUS_LABELS[status]
}

/**
 * What is actually true of the vehicle right now.
 *
 * `active` covers two different operational situations: the vehicle is out,
 * and the vehicle is back but the paperwork is not closed. Describing both as
 * "with the customer" contradicted the returned badge sitting beside it, so
 * the recorded return decides which sentence is shown. This adds no status and
 * changes no lifecycle rule.
 */
export function describeRentalState(
  status: RentalStatus,
  returnedAt: string | null | undefined,
): string {
  if (status === 'active' && returnedAt) {
    return 'Returned. The vehicle is back; the rental is waiting to be completed.'
  }
  return RENTAL_STATUS_DESCRIPTIONS[status]
}

export const RENTAL_STATUS_DESCRIPTIONS: Readonly<Record<RentalStatus, string>> = {
  draft: 'Being put together. The vehicle is not held for these dates yet.',
  reserved: 'Confirmed. The vehicle is held and cannot be booked by anyone else.',
  active: 'The vehicle is with the customer.',
  completed: 'Returned and closed.',
  cancelled: 'Called off before the vehicle was collected.',
}

const TRANSITIONS: Readonly<Record<RentalStatus, readonly RentalStatus[]>> = {
  draft: ['reserved', 'cancelled'],
  reserved: ['active', 'cancelled'],
  active: ['completed'],
  completed: [],
  cancelled: [],
}

export function canTransition(from: RentalStatus, to: RentalStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function isTerminal(status: RentalStatus): boolean {
  return TRANSITIONS[status].length === 0
}

/** A rental still holding the vehicle against other bookings. */
export function holdsVehicle(status: RentalStatus): boolean {
  return status === 'reserved' || status === 'active'
}

// -----------------------------------------------------------------------------
// What the desk can do right now
// -----------------------------------------------------------------------------

export type RentalAction =
  | 'confirm'
  | 'check-out'
  | 'check-in'
  | 'complete'
  | 'cancel'
  | 'extend'
  | 'substitute-vehicle'
  | 'record-payment'
  | 'refund-deposit'
  | 'issue-contract'
  | 'edit'

export interface RentalActionState {
  readonly available: boolean
  /** Why not, in the agency's words. Empty when the action is available. */
  readonly reason: string
}

export interface RentalSnapshot {
  readonly status: RentalStatus
  readonly hasPrimaryDriver: boolean
  readonly returnedAt: string | null
  readonly depositHeldMinor: number
  readonly balanceDueMinor: number
  /**
   * What is still to be collected before the vehicle may be handed over, as
   * `checkoutDepositReadiness` derives it from the authoritative deposit
   * position.
   *
   * Left out when the position has not been read, and a snapshot without it
   * gates nothing: a screen that does not know the figures must not invent a
   * refusal. W2-I. This mirrors `app.require_deposit_before_rental_checkout`,
   * it does not replace it — the database re-reads the position inside the
   * checkout transaction, so a stale browser is still refused there.
   */
  readonly depositCheckoutShortfallMinor?: number | undefined
}

export const ACTION_PERMISSIONS: Readonly<Record<RentalAction, Permission>> = {
  confirm: 'rentals.update',
  'check-out': 'rentals.update',
  'check-in': 'rentals.update',
  complete: 'rentals.update',
  cancel: 'rentals.update',
  extend: 'rentals.update',
  'substitute-vehicle': 'rentals.update',
  'record-payment': 'payments.create',
  'refund-deposit': 'payments.create',
  'issue-contract': 'rentals.update',
  edit: 'rentals.update',
}

/**
 * Whether an action applies to a rental in its current state, and why not.
 *
 * Permission is a separate question, answered by `can()` with
 * ACTION_PERMISSIONS — a manager and a member of staff see the same lifecycle,
 * they just differ on what they may do with it.
 */
export function actionState(action: RentalAction, rental: RentalSnapshot): RentalActionState {
  const ok: RentalActionState = { available: true, reason: '' }
  const no = (reason: string): RentalActionState => ({ available: false, reason })

  switch (action) {
    case 'confirm':
      if (rental.status !== 'draft') return no('Only a draft can be confirmed.')
      if (!rental.hasPrimaryDriver) return no('Name the primary driver first.')
      return ok

    case 'check-out':
      if (rental.status !== 'reserved') return no('Confirm the reservation first.')
      if ((rental.depositCheckoutShortfallMinor ?? 0) > 0) {
        return no('Collect the full required deposit before handing the vehicle over.')
      }
      return ok

    case 'check-in':
      if (rental.status !== 'active') return no('The vehicle is not out with a customer.')
      if (rental.returnedAt !== null) return no('The return has already been recorded.')
      return ok

    case 'complete':
      if (rental.status !== 'active') return no('Only a rental that is out can be completed.')
      if (rental.returnedAt === null) return no('Record the return first.')
      if (rental.depositHeldMinor > 0) return no('Refund the deposit first.')
      return ok

    case 'cancel':
      if (rental.status === 'active') {
        return no('The vehicle is with the customer. Record the return instead.')
      }
      if (rental.status === 'completed') return no('This rental is closed.')
      if (rental.status === 'cancelled') return no('Already cancelled.')
      return ok

    case 'extend':
      if (!holdsVehicle(rental.status)) return no('Only a live rental can be extended.')
      /*
       * UAT. Extending was offered on a rental whose vehicle was already back,
       * because `active` was read as "live" and the recorded return was not
       * consulted. There is nothing left to extend: the hire has physically
       * ended, and adding days to it would move `ends_at` past a return that
       * already happened -- which is what the late-return and excess-distance
       * calculations hang off. `public.rental_extend` refuses this too, so a
       * browser that has not caught up is refused by the database as well.
       */
      if (rental.returnedAt !== null) {
        return no('The vehicle is back. Complete the rental instead of extending it.')
      }
      return ok

    case 'substitute-vehicle':
      if (rental.status !== 'draft' && rental.status !== 'reserved') {
        return no('The vehicle can only be changed before the customer collects it.')
      }
      return ok

    case 'record-payment':
      if (rental.status === 'cancelled') return no('This reservation was cancelled.')
      return ok

    case 'refund-deposit':
      if (rental.depositHeldMinor <= 0) return no('No deposit is being held.')
      return ok

    case 'issue-contract':
      if (rental.status === 'draft') return no('Confirm the reservation first.')
      if (rental.status === 'cancelled') return no('A cancelled reservation has no contract.')
      return ok

    case 'edit':
      if (rental.status === 'completed' || rental.status === 'cancelled') {
        return no('A closed rental cannot be edited.')
      }
      return ok
  }
}

/** The single action the desk is most likely to want next, and can take now. */
export function primaryAction(rental: RentalSnapshot): RentalAction | null {
  const order: RentalAction[] = ['confirm', 'check-out', 'check-in', 'complete']
  for (const action of order) {
    if (actionState(action, rental).available) return action
  }
  return null
}

/**
 * Where this rental stands in its journey, whether or not the step can be
 * taken yet.
 *
 * UAT. "Complete rental" went missing from a returned rental. It had not been
 * removed: `primaryAction` returns only an AVAILABLE action, and completing is
 * blocked while a deposit is still held. So the button was not rendered, the
 * "cannot do this yet" alert beside it is written to fire on a blocked primary
 * action and therefore never fired either, and the screen went silent at
 * exactly the moment the desk needed telling what was in the way.
 *
 * This answers the other question -- which step is this rental ON -- from the
 * lifecycle alone, so the screen can show that step and say why it is blocked.
 * It grants nothing: `actionState` still decides whether the action may be
 * taken, and the database decides again after that.
 */
export function nextStep(rental: RentalSnapshot): RentalAction | null {
  switch (rental.status) {
    case 'draft':
      return 'confirm'
    case 'reserved':
      return 'check-out'
    case 'active':
      return rental.returnedAt === null ? 'check-in' : 'complete'
    case 'completed':
    case 'cancelled':
      return null
  }
}

export const ACTION_LABELS: Readonly<Record<RentalAction, string>> = {
  confirm: 'Confirm reservation',
  'check-out': 'Check out',
  'check-in': 'Record return',
  complete: 'Complete rental',
  cancel: 'Cancel',
  extend: 'Extend',
  'substitute-vehicle': 'Change vehicle',
  'record-payment': 'Record payment',
  'refund-deposit': 'Refund deposit',
  'issue-contract': 'Issue contract',
  edit: 'Edit',
}
