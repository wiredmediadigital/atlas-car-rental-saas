import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Textarea,
  useToast,
} from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError, toErrorMessage } from '@/lib/supabase/errors'
import type { RentalStatus } from '@/types/database'

import {
  approveRestrictedCustomerCommitment,
  fetchRestrictedCommitmentApprovals,
  type RestrictedCommitmentApproval,
} from '../api'

export interface RestrictedCommitmentCandidate {
  readonly id: string
  readonly name: string
}

/**
 * Rental eligibility, and the management approval a Restricted commitment needs.
 *
 * The database remains authoritative: each approval is bound to this rental and
 * this person, and is consumed inside the confirmation transaction. Nothing
 * here decides anything; it says what the server will decide, early enough to
 * be useful.
 *
 * W2-F07, three faults, all of them here:
 *
 *   * "Manager approval required" was shown whenever anyone was Restricted,
 *     and "approval is already recorded" whenever none was outstanding, so
 *     once an approval existed the panel asserted both at once.
 *   * "Confirm the reservation to consume it" put a column name in front of
 *     the desk. `consumed_at` is ours, not theirs.
 *   * The panel was rendered only while the rental was a draft, so confirming
 *     it made the approval, the approver and the reason disappear.
 *
 * W2-F08: a confirmed rental now carries a proportionate notice instead of
 * nothing. An existing reservation remains valid under its agreed terms even
 * when the customer may no longer enter a new one, and the panel says so rather
 * than implying the booking is in doubt.
 */

type ApprovalState = 'awaiting' | 'recorded' | 'consumed'

export function RentalEligibilityPanel({
  rentalId,
  rentalStatus,
  candidates,
  canApprove,
  actorNames,
  locale,
  timeZone,
}: {
  rentalId: string
  rentalStatus: RentalStatus
  candidates: readonly RestrictedCommitmentCandidate[]
  /** Management. The approval record is manager-only at the database too. */
  canApprove: boolean
  actorNames?: ReadonlyMap<string, string>
  locale: string
  timeZone: string
}) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const query = useQuery({
    queryKey: ['rental-eligibility', rentalId, candidates.map((candidate) => candidate.id)],
    queryFn: async () => {
      const ids = [...new Set(candidates.map((candidate) => candidate.id))]
      if (ids.length === 0) return []
      const { data, error: queryError } = await getSupabaseClient()
        .from('customers')
        .select('id, eligibility_state')
        .in('id', ids)
      if (queryError) throw toAppError(queryError)
      return data ?? []
    },
    enabled: candidates.length > 0,
    staleTime: 10_000,
  })

  const approvalsQuery = useQuery({
    queryKey: ['rental-eligibility-approvals', rentalId],
    queryFn: () => fetchRestrictedCommitmentApprovals(rentalId),
    enabled: canApprove,
    staleTime: 10_000,
  })

  const statusById = new Map((query.data ?? []).map((row) => [row.id, row.eligibility_state]))
  const restricted = candidates.filter((candidate) => statusById.get(candidate.id) === 'restricted')
  const dnr = candidates.filter((candidate) => statusById.get(candidate.id) === 'do_not_rent')
  const flagged = candidates.filter((candidate) => statusById.get(candidate.id) === 'flagged')

  const approvals = approvalsQuery.data ?? []
  const approvalFor = (customerId: string): RestrictedCommitmentApproval | undefined =>
    approvals.filter((approval) => approval.customerId === customerId).at(-1)

  const stateFor = (customerId: string): ApprovalState => {
    const approval = approvalFor(customerId)
    if (!approval) return 'awaiting'
    return approval.consumedAt ? 'consumed' : 'recorded'
  }

  /*
   * W2-UAT-UX02. Eligibility used to be read off one boolean -- draft, or not
   * draft -- and a completed contract therefore got the wording written for a
   * live one: "may continue under its agreed terms, including collection,
   * return, payment and the deposit". There is nothing left to collect or
   * return on a rental that finished, and telling the desk otherwise invites
   * them to look for work that does not exist.
   *
   * Three states, because the contract has three: not yet committed, committed
   * and running, and over. The eligibility state machine itself is untouched;
   * only what the panel says about it changes.
   */
  const isDraft = rentalStatus === 'draft'
  const isClosed = rentalStatus === 'completed' || rentalStatus === 'cancelled'
  const closedWord = rentalStatus === 'completed' ? 'completed' : 'cancelled'
  // Only management can read the approval record at all, so staff are never
  // told that one is missing — only that a manager has to review the booking.
  const awaiting = canApprove
    ? restricted.filter((candidate) => stateFor(candidate.id) === 'awaiting')
    : restricted
  const recorded = canApprove
    ? restricted.filter((candidate) => stateFor(candidate.id) === 'recorded')
    : []

  /**
   * The approvals worth showing back, taken from the approvals themselves
   * rather than from who is Restricted right now.
   *
   * A commitment approved under a Restricted status stays part of this
   * rental's record after the customer is reinstated. Deriving this from the
   * current eligibility state made the approval, the approver and the reason
   * disappear the moment the restriction was lifted, which is the same fault
   * W2-F07 reports at confirmation, one step further along.
   *
   * On a draft an unconsumed approval is reported by the "Approval recorded"
   * alert instead: that is the state the desk is acting on, not a record of
   * something finished.
   */
  const approvalsToSummarize = canApprove
    ? approvals
        .filter((approval) => approval.consumedAt !== null || !isDraft)
        .flatMap((approval) => {
          const candidate = candidates.find((person) => person.id === approval.customerId)
          return candidate ? [{ candidate, approval }] : []
        })
    : []

  const nothingToSay =
    candidates.length === 0 ||
    (approvalsToSummarize.length === 0 &&
      restricted.length === 0 &&
      dnr.length === 0 &&
      flagged.length === 0 &&
      !query.isError &&
      !query.isLoading)
  if (nothingToSay) return null

  const approve = async () => {
    setError(null)
    setIsSaving(true)
    try {
      for (const candidate of awaiting) {
        await approveRestrictedCustomerCommitment({
          rentalId,
          customerId: candidate.id,
          reason: reason.trim(),
        })
      }
      setOpen(false)
      toast.success('Approval recorded', 'This reservation is ready to be confirmed.')
      await query.refetch()
      await approvalsQuery.refetch()
    } catch (cause) {
      setError(toErrorMessage(cause))
      void approvalsQuery.refetch()
    } finally {
      setIsSaving(false)
    }
  }

  const names = (people: readonly RestrictedCommitmentCandidate[]) =>
    people.map((person) => person.name).join(', ')

  return (
    <>
      <Card>
        <CardHeader title="Customer eligibility" />
        <CardBody className="space-y-3">
          {query.isError ? (
            <Alert tone="critical">
              Could not check eligibility.{' '}
              {isDraft
                ? 'Retry before confirming this rental.'
                : 'Retry to see the current status.'}
            </Alert>
          ) : null}
          {query.isLoading ? (
            <p className="text-ink-muted text-sm">Checking customer eligibility…</p>
          ) : null}
          {approvalsQuery.isError ? (
            <Alert
              tone="critical"
              title="Could not check approval status"
              actions={
                <Button size="sm" variant="secondary" onClick={() => void approvalsQuery.refetch()}>
                  Retry
                </Button>
              }
            >
              Retry before recording an approval or confirming this rental.
            </Alert>
          ) : null}

          {flagged.length > 0 ? (
            <Alert tone={isClosed ? 'info' : 'caution'} title="Flagged customer">
              {names(flagged)} {flagged.length === 1 ? 'is' : 'are'} Flagged — a note from
              management to take the usual care. No approval is needed.{' '}
              {isClosed
                ? `This rental is ${closedWord}; nothing is outstanding on it.`
                : 'It does not block the booking.'}
            </Alert>
          ) : null}

          {dnr.length > 0 ? (
            isDraft ? (
              <Alert tone="critical" title="This rental cannot be confirmed">
                {names(dnr)} is marked Do not rent. An owner or agency admin must reinstate the
                customer before a new commitment. There is no one-off override.
              </Alert>
            ) : isClosed ? (
              <Alert tone="info" title="This customer is marked Do not rent">
                This rental is {closedWord} and nothing on it is awaiting fulfilment. The status
                applies to new commitments: none can be made for {names(dnr)} until an owner or
                agency admin reinstates the customer.
              </Alert>
            ) : (
              <Alert tone="caution" title="This customer is marked Do not rent">
                This reservation was already confirmed and may continue under its agreed terms,
                including collection, return, payment and the deposit. New rental commitments remain
                prohibited until {names(dnr)} is reinstated.
              </Alert>
            )
          ) : null}

          {awaiting.length > 0 && isDraft ? (
            <Alert tone="caution" title="Manager approval required">
              {names(awaiting)} {awaiting.length === 1 ? 'has' : 'have'} a Restricted status.{' '}
              {canApprove
                ? 'Record an approval for this rental before confirming it. The approval covers this rental only.'
                : 'A manager has to review this reservation before it can be confirmed. It can be saved as a draft in the meantime.'}
            </Alert>
          ) : null}

          {recorded.length > 0 && isDraft ? (
            <Alert tone="info" title="Approval recorded">
              This reservation is ready to be confirmed for {names(recorded)}. The approval applies
              to this rental only and is used up when the reservation is confirmed.
            </Alert>
          ) : null}

          {awaiting.length > 0 && !isDraft ? (
            isClosed ? (
              <Alert tone="info" title="This customer is Restricted">
                {names(awaiting)} {awaiting.length === 1 ? 'is' : 'are'} Restricted. This rental is{' '}
                {closedWord} and nothing on it is awaiting fulfilment; the status applies to new
                commitments, which need management approval.
              </Alert>
            ) : (
              <Alert tone="caution" title="This customer is Restricted">
                {names(awaiting)} {awaiting.length === 1 ? 'is' : 'are'} Restricted. This
                reservation stands under its agreed terms; a new commitment needs management
                approval.
              </Alert>
            )
          ) : null}

          {approvalsToSummarize.length > 0 ? (
            <ApprovalSummary
              approvals={approvalsToSummarize}
              actorNames={actorNames}
              locale={locale}
              timeZone={timeZone}
            />
          ) : null}

          {awaiting.length > 0 && isDraft && canApprove ? (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<ShieldAlert aria-hidden="true" />}
              disabled={approvalsQuery.isLoading || approvalsQuery.isError}
              onClick={() => {
                setReason('')
                setError(null)
                setOpen(true)
              }}
            >
              Review Restricted customer
            </Button>
          ) : null}
        </CardBody>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Approve this rental commitment"
          description={`This records a one-time manager approval for ${names(awaiting)} on this rental.`}
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => void approve()}
                disabled={reason.trim().length < 3}
                isLoading={isSaving}
              >
                Record approval
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field
              label="Approval reason"
              required
              hint="This is stored in the management audit history."
            >
              <Textarea
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            {error ? <Alert tone="critical">{error}</Alert> : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/**
 * What was approved, by whom and why. Management only — the approval record is
 * unreadable to staff at the database, so this is never rendered for them.
 */
function ApprovalSummary({
  approvals,
  actorNames,
  locale,
  timeZone,
}: {
  approvals: readonly {
    candidate: RestrictedCommitmentCandidate
    approval: RestrictedCommitmentApproval
  }[]
  actorNames?: ReadonlyMap<string, string>
  locale: string
  timeZone: string
}) {
  if (approvals.length === 0) return null

  return (
    <section className="space-y-2">
      <h3 className="text-ink-subtle flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase">
        <ShieldCheck aria-hidden="true" className="size-3.5" />
        Approved commitment
      </h3>
      <ol className="divide-line divide-y">
        {approvals.map(({ candidate, approval }) => (
          <li key={approval.id} className="space-y-1 py-2 first:pt-0">
            <p className="text-ink text-sm">
              <span className="font-medium">{candidate.name}</span> — approved for this rental
              {approval.consumedAt ? ' and confirmed on it' : ''}.
            </p>
            <p className="text-ink-muted text-xs">{approval.reason}</p>
            <p className="text-ink-subtle text-xs">
              {actorNames?.get(approval.actorId) ?? 'A former member of the team'}
              {approval.createdAt
                ? ` · ${formatDateTime(new Date(approval.createdAt), { locale, timeZone })}`
                : null}
            </p>
          </li>
        ))}
      </ol>
      <p className="text-ink-muted text-xs">
        An approval covers one rental and one person. It cannot be reused for another booking.
      </p>
    </section>
  )
}
