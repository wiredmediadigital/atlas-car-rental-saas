import { Alert } from '@/components/ui'
import type { CustomerEligibilityState } from '@/types/database'

import { useCustomerEligibilityStates } from '../queries'

export interface EligibilityPerson {
  readonly id: string
  readonly name: string
  /** What they are on this booking, so the advisory can say whose problem it is. */
  readonly role: 'renter' | 'driver'
}

/**
 * What the agency has recorded about the people on a booking, said while the
 * booking is still being put together.
 *
 * W2-F05 and W2-F06. `RentalNewPage` had no reference to eligibility anywhere
 * in 1,500 lines. A Flagged customer could be selected and booked with no
 * advisory at all; a Restricted or Do-not-rent customer could be carried
 * through the vehicle, the pricing and the review before the database refused
 * at confirmation. By then the operator had done the work twice.
 *
 * This changes no rule. `app.guard_customer_eligibility_rental_commitment`
 * remains the only thing that decides, on the renter and on every driver, and
 * it already covers INSERT as well as UPDATE. This says early what that guard
 * will say late, and nothing more:
 *
 *   Flagged       advisory, non-blocking, no acknowledgement. Flagged people
 *                 rent; management wanted it noticed, not gated.
 *   Restricted    a manager must approve this specific commitment. The draft
 *                 can still be created, and the approval is recorded on the
 *                 draft, so the route forward is named rather than implied.
 *   Do not rent   a new commitment is prohibited. Reinstatement by an owner or
 *                 agency admin is the only way back, and there is deliberately
 *                 no one-off override to offer.
 *
 * It carries no management reasoning: `eligibility_state` is readable by every
 * member, and the confidential explanation behind a decision is not read here
 * at all.
 */
export function RentalEligibilityAdvisory({
  people,
  /**
   * 'selection' is the People stage, where the advisory explains the choice.
   * 'review' is the last screen before the commitment, where it says what will
   * happen when the button is pressed.
   */
  stage,
}: {
  people: readonly EligibilityPerson[]
  stage: 'selection' | 'review'
}) {
  const query = useCustomerEligibilityStates(people.map((person) => person.id))

  if (people.length === 0) return null
  if (query.isError) {
    return (
      <Alert tone="caution" title="Could not check customer eligibility">
        The booking can still be built. The database checks eligibility again when the reservation
        is confirmed, so a restriction will be caught there.
      </Alert>
    )
  }
  if (query.isPending) return null

  const states = query.data ?? new Map<string, CustomerEligibilityState>()
  const withState = (state: CustomerEligibilityState) =>
    people.filter((person) => states.get(person.id) === state)

  const dnr = withState('do_not_rent')
  const restricted = withState('restricted')
  const flagged = withState('flagged')

  if (dnr.length === 0 && restricted.length === 0 && flagged.length === 0) return null

  const describe = (group: readonly EligibilityPerson[]) =>
    group
      .map((person) => `${person.name} (${person.role === 'renter' ? 'renter' : 'driver'})`)
      .join(', ')

  return (
    <div className="space-y-3">
      {dnr.length > 0 ? (
        <Alert tone="critical" title="This reservation cannot be confirmed">
          {describe(dnr)} {dnr.length === 1 ? 'is' : 'are'} marked <strong>Do not rent</strong>. New
          rental commitments are prohibited. An owner or agency admin has to reinstate{' '}
          {dnr.length === 1 ? 'them' : 'each of them'} from their customer record first — there is
          no one-off approval for this.{' '}
          {stage === 'selection'
            ? 'Choose someone else, or save a draft and come back to it.'
            : 'The confirmation will be refused.'}
        </Alert>
      ) : null}

      {restricted.length > 0 ? (
        <Alert tone="caution" title="Manager approval will be required">
          {describe(restricted)} {restricted.length === 1 ? 'has a' : 'have a'}{' '}
          <strong>Restricted</strong> status. This booking can be saved as a draft, but a manager
          has to approve this specific commitment before it can be confirmed. The approval is
          recorded on the draft, under Customer eligibility, and covers this rental only.
        </Alert>
      ) : null}

      {flagged.length > 0 ? (
        <Alert tone="info" title="Flagged customer">
          {describe(flagged)} {flagged.length === 1 ? 'is' : 'are'} <strong>Flagged</strong>. This
          does not block the booking and needs no approval — management has asked for the usual care
          to be taken.
        </Alert>
      ) : null}
    </div>
  )
}
