import { History, Lock } from 'lucide-react'

import { Alert, Badge, EmptyState, Skeleton } from '@/components/ui'
import { formatDate, formatDateTime } from '@/lib/datetime/format'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { CustomerEligibilityState } from '@/types/database'

import type { CustomerEligibilityHistoryEntry, CustomerEligibilityReasonCategory } from '../api'
import { useCustomerEligibilityHistory } from '../queries'

const STATE_LABELS: Record<CustomerEligibilityState, string> = {
  can_rent: 'Can rent',
  flagged: 'Flagged',
  restricted: 'Restricted',
  do_not_rent: 'Do not rent',
}

const STATE_TONES = {
  can_rent: 'positive',
  flagged: 'caution',
  restricted: 'critical',
  do_not_rent: 'critical',
} as const

const REASON_CATEGORY_LABELS: Record<CustomerEligibilityReasonCategory, string> = {
  safety: 'Safety',
  conduct: 'Conduct',
  identity_verification: 'Identity verification',
  documentation: 'Documentation',
  incident: 'Related incident',
  other: 'Other',
}

/**
 * How this customer's rental eligibility got where it is.
 *
 * W2-C. The decisions were already being recorded — previous status, new
 * status, category, reason, who and when — and read by nothing at all. A
 * manager inheriting a Restricted customer saw the badge and had to ask a
 * colleague what had happened. This is that record, shown.
 *
 * READ-ONLY. There is no edit and no delete on this panel, because there is
 * none in the schema either: `customer_eligibility_events` is append-only and
 * a correction is a further event, which is what makes the history worth
 * anything. Nothing here expires an entry, applies a retention rule, or looks
 * beyond this agency — eligibility is agency-scoped and stays that way.
 *
 * MANAGEMENT ONLY, AND THE SERVER SAYS SO. The RLS policy on the table is
 * `app.has_min_role(organization_id, 'manager')`, so an ordinary member of
 * staff gets no rows whatever this component does. This panel is therefore
 * rendered only for management, and the CONFIDENTIAL EXPLANATION is not even
 * requested unless the role may read it. Ordinary staff keep the operational
 * status on the panel above — they are told a customer may not rent, which is
 * what they need — without the management reasoning behind it.
 */
export function CustomerEligibilityHistory({
  customerId,
  canViewHistory,
  canViewConfidential,
  actorNames,
  locale,
  timeZone,
}: {
  customerId: string
  canViewHistory: boolean
  canViewConfidential: boolean
  actorNames: ReadonlyMap<string, string>
  locale: string
  timeZone: string
}) {
  const query = useCustomerEligibilityHistory(customerId, {
    enabled: canViewHistory,
    includeConfidential: canViewConfidential,
  })

  if (!canViewHistory) return null

  if (query.isPending) {
    return (
      <div className="space-y-2 pt-2" aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-full" />
      </div>
    )
  }

  if (query.isError) {
    return (
      <Alert tone="critical" title="Could not read the eligibility history">
        {toErrorMessage(query.error)}
      </Alert>
    )
  }

  const entries = query.data ?? []

  if (entries.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={History}
        title="No eligibility decisions recorded"
        description="Every change to this customer's rental eligibility is kept here, with who made it and why."
      />
    )
  }

  return (
    <section className="space-y-3">
      <h3 className="text-ink-subtle text-xs font-medium tracking-wide uppercase">
        Eligibility history
      </h3>
      <ol className="divide-line divide-y">
        {entries.map((entry) => (
          <HistoryEntry
            key={entry.id}
            entry={entry}
            actorName={actorNames.get(entry.actorId)}
            locale={locale}
            timeZone={timeZone}
          />
        ))}
      </ol>
      <p className="text-ink-muted text-xs">
        This record cannot be edited or removed. A correction is recorded as a further decision.
      </p>
    </section>
  )
}

function HistoryEntry({
  entry,
  actorName,
  locale,
  timeZone,
}: {
  entry: CustomerEligibilityHistoryEntry
  actorName: string | undefined
  locale: string
  timeZone: string
}) {
  const references = [
    entry.relatedRentalReference ? `Rental ${entry.relatedRentalReference}` : null,
    entry.relatedIncidentReference ? `Incident ${entry.relatedIncidentReference}` : null,
  ].filter((value): value is string => value !== null)

  return (
    <li className="space-y-1.5 py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATE_TONES[entry.previousState]}>{STATE_LABELS[entry.previousState]}</Badge>
        <span aria-hidden="true" className="text-ink-muted text-xs">
          →
        </span>
        <Badge tone={STATE_TONES[entry.newState]} withDot>
          {STATE_LABELS[entry.newState]}
        </Badge>
        {entry.eventKind === 'reinstatement' ? (
          <span className="text-ink-muted text-xs">Reinstatement</span>
        ) : null}
        <span className="text-ink-muted ml-auto text-xs">
          {entry.createdAt
            ? formatDateTime(new Date(entry.createdAt), { locale, timeZone })
            : 'Date not recorded'}
        </span>
      </div>

      <p className="text-ink text-sm">
        <span className="font-medium">{REASON_CATEGORY_LABELS[entry.reasonCategory]}</span>
        {entry.reason ? ` · ${entry.reason}` : null}
      </p>

      {entry.confidentialExplanation ? (
        <p className="text-ink-muted flex items-start gap-1.5 text-xs">
          <Lock aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          <span>
            <span className="font-medium">Management only:</span> {entry.confidentialExplanation}
          </span>
        </p>
      ) : null}

      <p className="text-ink-subtle text-xs">
        {/*
          An actor whose account has since been removed keeps the decision: the
          event is the record, and "a former member of the team" is honest
          where an opaque identifier is only noise.
        */}
        {actorName ?? 'A former member of the team'}
        {references.length > 0 ? ` · ${references.join(' · ')}` : null}
        {entry.reviewOn
          ? ` · Review on ${formatDate(new Date(`${entry.reviewOn}T00:00:00Z`), {
              locale,
              timeZone: 'UTC',
            })}`
          : null}
      </p>
    </li>
  )
}
