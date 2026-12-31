import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Textarea,
  useToast,
} from '@/components/ui'
import type { CustomerEligibilityState } from '@/types/database'
import { useOrganization } from '@/features/workspace/workspace-context'
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'

import type { CustomerEligibilityReasonCategory } from '../api'
import { useReinstateCustomerEligibility, useTransitionCustomerEligibility } from '../queries'

const LABELS: Record<CustomerEligibilityState, string> = {
  can_rent: 'Can rent',
  flagged: 'Flagged',
  restricted: 'Restricted',
  do_not_rent: 'Do not rent',
}

const TONES = {
  can_rent: 'positive',
  flagged: 'caution',
  restricted: 'critical',
  do_not_rent: 'critical',
} as const

const REASON_OPTIONS = [
  { value: 'safety', label: 'Safety' },
  { value: 'conduct', label: 'Conduct' },
  { value: 'identity_verification', label: 'Identity verification' },
  { value: 'documentation', label: 'Documentation' },
  { value: 'incident', label: 'Related incident' },
  { value: 'other', label: 'Other' },
] as const

export function CustomerEligibilityPanel({
  customerId,
  state,
  role,
  openAction = null,
  onActionHandled,
}: {
  customerId: string
  state: CustomerEligibilityState
  role: 'owner' | 'admin' | 'manager' | 'staff' | null
  /**
   * RD-1, section 5.8. An intent carried from the header's quick actions.
   * Honoured only under the same condition that renders "Manage status"
   * below, so a quick action can open nothing this panel would refuse to
   * offer. The server refuses it as well; this is a courtesy, not a control.
   */
  openAction?: string | null
  onActionHandled?: () => void
}) {
  const toast = useToast()
  const organization = useOrganization()
  const transition = useTransitionCustomerEligibility()
  const reinstate = useReinstateCustomerEligibility()
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<CustomerEligibilityState>('flagged')
  const [category, setCategory] = useState<CustomerEligibilityReasonCategory>('conduct')
  const [reason, setReason] = useState('')
  const [explanation, setExplanation] = useState('')
  const [reviewOn, setReviewOn] = useState('')
  const [relatedRentalId, setRelatedRentalId] = useState('')
  const [relatedIncidentId, setRelatedIncidentId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const relatedRentalsQuery = useQuery({
    queryKey: ['customer-eligibility-rentals', organization.id, customerId],
    enabled: open,
    queryFn: async () => {
      const { data, error: queryError } = await getSupabaseClient()
        .from('rentals')
        .select('id, reference, starts_at')
        .eq('organization_id', organization.id)
        .eq('customer_id', customerId)
        .order('starts_at', { ascending: false })
        .limit(50)
      if (queryError) throw toAppError(queryError)
      return data ?? []
    },
  })
  const relatedIncidentsQuery = useQuery({
    queryKey: ['customer-eligibility-incidents', organization.id],
    enabled: open && category === 'incident',
    queryFn: async () => {
      const { data, error: queryError } = await getSupabaseClient()
        .from('incidents')
        .select('id, reference, incident_type, occurred_at')
        .eq('organization_id', organization.id)
        .order('occurred_at', { ascending: false })
        .limit(50)
      if (queryError) throw toAppError(queryError)
      return data ?? []
    },
  })

  const isManager = role === 'owner' || role === 'admin' || role === 'manager'
  const canDeclareDnr = role === 'owner' || role === 'admin'
  /*
   * W2-C. Names for the actor ids on the history, fetched only for a role that
   * can see the history at all. The directory is readable by every member and
   * the cache is shared with the Team screen.
   */
  const canReinstate = isManager && (state !== 'do_not_rent' || canDeclareDnr)
  const options = [
    ...(state !== 'flagged' ? [{ value: 'flagged', label: 'Flagged' }] : []),
    ...(state !== 'restricted' ? [{ value: 'restricted', label: 'Restricted' }] : []),
    ...(canDeclareDnr && state !== 'do_not_rent'
      ? [{ value: 'do_not_rent', label: 'Do not rent' }]
      : []),
  ]

  const openDialog = useCallback((nextTarget: CustomerEligibilityState) => {
    setTarget(nextTarget)
    setReason('')
    setExplanation('')
    setReviewOn('')
    setRelatedRentalId('')
    setRelatedIncidentId('')
    setError(null)
    setOpen(true)
  }, [])

  const firstOption = (options[0]?.value as CustomerEligibilityState | undefined) ?? 'flagged'

  /*
   * RD-1, section 5.8. The SAME condition that renders "Manage status" below,
   * so an intent arriving for somebody who may not change eligibility -- or
   * for a customer already marked Do not rent, where only reinstatement is on
   * offer -- opens nothing at all. Adjusted during render, React's documented
   * way to derive state from a changed prop, and cleared when the dialog
   * closes so a reload does not reopen it.
   */
  const [seenAction, setSeenAction] = useState<string | null>(null)
  if (openAction !== seenAction) {
    setSeenAction(openAction)
    if (openAction === 'manage-eligibility' && isManager && state !== 'do_not_rent') {
      openDialog(firstOption)
    }
  }

  const changeOpen = (next: boolean) => {
    setOpen(next)
    if (!next) onActionHandled?.()
  }

  const submit = () => {
    setError(null)
    const common = {
      customerId,
      reasonCategory: category,
      reason: reason.trim(),
      confidentialExplanation: explanation.trim() || null,
      relatedRentalId: relatedRentalId || null,
      relatedIncidentId: category === 'incident' ? relatedIncidentId || null : null,
    }
    const onSuccess = () => {
      changeOpen(false)
      toast.success(target === 'can_rent' ? 'Customer reinstated' : 'Eligibility updated')
    }
    const onError = (cause: Error) => setError(cause.message)
    if (target === 'can_rent') {
      reinstate.mutate(common, { onSuccess, onError })
    } else {
      transition.mutate(
        { ...common, newState: target, reviewOn: reviewOn || null },
        { onSuccess, onError },
      )
    }
  }

  const isPending = transition.isPending || reinstate.isPending
  const reasonValid = reason.trim().length >= 3

  return (
    <>
      <Card>
        <CardHeader
          title="Rental eligibility"
          description="This status applies within this agency. Existing reservations and their return, payment, refund and settlement operations remain in place."
          actions={
            isManager && state !== 'do_not_rent' ? (
              <Button
                size="sm"
                variant="secondary"
                leadingIcon={<ShieldAlert aria-hidden="true" />}
                onClick={() =>
                  openDialog(
                    (options[0]?.value as CustomerEligibilityState | undefined) ?? 'flagged',
                  )
                }
              >
                Manage status
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TONES[state]} withDot>
              {LABELS[state]}
            </Badge>
            {state === 'flagged' ? (
              <span className="text-ink-muted text-xs">
                Warning only; no extra approval is required.
              </span>
            ) : null}
            {state === 'restricted' ? (
              <span className="text-ink-muted text-xs">
                A manager must approve each new rental commitment.
              </span>
            ) : null}
            {state === 'do_not_rent' ? (
              <span className="text-ink-muted text-xs">
                New rental commitments are refused until an owner or admin reinstates this customer.
              </span>
            ) : null}
          </div>
          {state !== 'can_rent' ? (
            <Alert
              tone={state === 'flagged' ? 'caution' : 'critical'}
              title={
                state === 'flagged'
                  ? 'Review this customer'
                  : 'Check eligibility before a new rental'
              }
            >
              {state === 'flagged'
                ? 'The team has recorded a customer warning. A flagged status does not add an approval step.'
                : 'Existing contractual obligations continue. This status affects new rental commitments and reassignment only.'}
            </Alert>
          ) : null}
          {canReinstate && state !== 'can_rent' ? (
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<ShieldCheck aria-hidden="true" />}
              onClick={() => openDialog('can_rent')}
            >
              Reinstate customer
            </Button>
          ) : null}

          {/*
            RD-1, section 5.7. The decision history moved to the Activity tab,
            where a reader asking what has happened to this customer looks for
            it. It is not repeated here: one record in two places is two
            places to keep in step. Staff see no pointer at all, because for
            them there is nothing on the other tab to find.
          */}
          {isManager ? (
            <p className="text-ink-subtle text-[0.75rem]">
              Every change to this status, with who made it and why, is on the Activity tab.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          title={target === 'can_rent' ? 'Reinstate customer' : 'Update rental eligibility'}
          description="Record the reason for this agency-level decision. Confidential explanations are available to management only."
          size="md"
        >
          <div className="space-y-4">
            {target !== 'can_rent' ? (
              <Field label="Eligibility status" required>
                <Select
                  value={target}
                  options={options}
                  onChange={(event) => setTarget(event.target.value as CustomerEligibilityState)}
                />
              </Field>
            ) : null}
            {target !== 'can_rent' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Related rental" hint="Optional reference from this agency.">
                  <Select
                    value={relatedRentalId}
                    onChange={(event) => setRelatedRentalId(event.target.value)}
                    options={[
                      {
                        value: '',
                        label: relatedRentalsQuery.isLoading
                          ? 'Loading rentals…'
                          : 'No related rental',
                      },
                      ...(relatedRentalsQuery.data ?? []).map((rental) => ({
                        value: rental.id,
                        label: rental.reference,
                      })),
                    ]}
                  />
                </Field>
                {category === 'incident' ? (
                  <Field label="Related incident" hint="Optional reference from this agency.">
                    <Select
                      value={relatedIncidentId}
                      onChange={(event) => setRelatedIncidentId(event.target.value)}
                      options={[
                        {
                          value: '',
                          label: relatedIncidentsQuery.isLoading
                            ? 'Loading incidents…'
                            : 'No related incident',
                        },
                        ...(relatedIncidentsQuery.data ?? []).map((incident) => ({
                          value: incident.id,
                          label: `${incident.reference} · ${incident.incident_type.replaceAll('_', ' ')}`,
                        })),
                      ]}
                    />
                  </Field>
                ) : null}
              </div>
            ) : null}
            <Field label="Reason category" required>
              <Select
                value={category}
                options={REASON_OPTIONS}
                onChange={(event) =>
                  setCategory(event.target.value as CustomerEligibilityReasonCategory)
                }
              />
            </Field>
            <Field label="Reason" hint="This is recorded in the management audit history." required>
              <Textarea
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={1000}
              />
            </Field>
            <Field
              label="Confidential management explanation"
              hint="Optional. Only managers, admins and owners can view this explanation."
            >
              <Textarea
                rows={2}
                value={explanation}
                onChange={(event) => setExplanation(event.target.value)}
                maxLength={4000}
              />
            </Field>
            {target !== 'can_rent' ? (
              <Field
                label="Review date"
                hint="Optional reminder. Eligibility does not change automatically on this date."
              >
                <Input
                  type="date"
                  value={reviewOn}
                  onChange={(event) => setReviewOn(event.target.value)}
                />
              </Field>
            ) : null}
            {error ? (
              <Alert tone="critical" title="Could not update eligibility">
                {error}
              </Alert>
            ) : null}
            <div className="flex justify-end gap-2 border-line border-t pt-4">
              <Button variant="ghost" onClick={() => changeOpen(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button
                variant={target === 'do_not_rent' ? 'danger' : 'primary'}
                onClick={submit}
                disabled={!reasonValid}
                isLoading={isPending}
              >
                {target === 'can_rent'
                  ? 'Reinstate'
                  : target === 'do_not_rent'
                    ? 'Set Do not rent'
                    : `Set ${LABELS[target]}`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
