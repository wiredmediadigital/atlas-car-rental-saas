import { ShieldAlert } from 'lucide-react'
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
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError, toErrorMessage } from '@/lib/supabase/errors'

import {
  approveRestrictedCustomerCommitment,
  fetchPendingRestrictedApprovalCustomerIds,
} from '../api'

export interface RestrictedCommitmentCandidate {
  readonly id: string
  readonly name: string
}

/**
 * Explicit management review for Restricted people before a draft is confirmed.
 * The database remains authoritative: each approval is bound to this rental and
 * person, then consumed in the confirmation transaction.
 */
export function RestrictedCommitmentReview({
  rentalId,
  candidates,
  canApprove,
}: {
  rentalId: string
  candidates: readonly RestrictedCommitmentCandidate[]
  canApprove: boolean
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
  const pendingQuery = useQuery({
    queryKey: ['rental-eligibility-approvals', rentalId],
    queryFn: () => fetchPendingRestrictedApprovalCustomerIds(rentalId),
    enabled: canApprove,
    staleTime: 10_000,
  })
  const statusById = new Map((query.data ?? []).map((row) => [row.id, row.eligibility_state]))
  const restricted = candidates.filter((candidate) => statusById.get(candidate.id) === 'restricted')
  const pendingIds = new Set(pendingQuery.data ?? [])
  const restrictedPending = restricted.filter((candidate) => !pendingIds.has(candidate.id))
  const dnr = candidates.filter((candidate) => statusById.get(candidate.id) === 'do_not_rent')

  if (
    candidates.length === 0 ||
    (restricted.length === 0 && dnr.length === 0 && !query.isError && !query.isLoading)
  ) {
    return null
  }

  const approve = async () => {
    setError(null)
    setIsSaving(true)
    try {
      for (const candidate of restrictedPending) {
        await approveRestrictedCustomerCommitment({
          rentalId,
          customerId: candidate.id,
          reason: reason.trim(),
        })
      }
      setOpen(false)
      toast.success('Approval recorded', 'Confirm this rental to complete the commitment.')
      await query.refetch()
      await pendingQuery.refetch()
    } catch (cause) {
      setError(toErrorMessage(cause))
      void pendingQuery.refetch()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <Card>
        <CardHeader title="Customer eligibility" />
        <CardBody className="space-y-3">
          {query.isError ? (
            <Alert tone="critical">
              Could not check eligibility. Retry before confirming this rental.
            </Alert>
          ) : null}
          {query.isLoading ? (
            <p className="text-ink-muted text-sm">Checking customer eligibility…</p>
          ) : null}
          {pendingQuery.isError ? (
            <Alert
              tone="critical"
              title="Could not check approval status"
              actions={
                <Button size="sm" variant="secondary" onClick={() => void pendingQuery.refetch()}>
                  Retry
                </Button>
              }
            >
              Retry before recording an approval or confirming this rental.
            </Alert>
          ) : null}
          {dnr.length > 0 ? (
            <Alert tone="critical" title="This rental cannot be confirmed">
              {dnr.map((person) => person.name).join(', ')} is marked Do not rent. An owner or
              agency admin must reinstate the customer before a new commitment.
            </Alert>
          ) : null}
          {restricted.length > 0 ? (
            <Alert tone="caution" title="Manager approval required">
              {restricted.map((person) => person.name).join(', ')} has a Restricted status. A
              manager must record approval for this rental before confirmation.
            </Alert>
          ) : null}
          {restricted.length > 0 && restrictedPending.length === 0 && canApprove ? (
            <p className="text-ink-muted text-sm">
              Manager approval is already recorded for this rental. Confirm the reservation to
              consume it.
            </p>
          ) : null}
          {restrictedPending.length > 0 && canApprove ? (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<ShieldAlert aria-hidden="true" />}
              disabled={pendingQuery.isLoading || pendingQuery.isError}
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
          description={`This records a one-time manager approval for ${restricted.map((person) => person.name).join(', ')} on this rental.`}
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
            {error ? (
              <Alert tone="critical" title="Approval was not recorded">
                {error}
              </Alert>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
