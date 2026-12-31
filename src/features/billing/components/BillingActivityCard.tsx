import { Button, Card, CardBody, CardHeader, EmptyState } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import type { BillingHistoryRow } from '@/types/database'

import { EVENT_KIND_LABELS } from '../domain'

/**
 * What has happened to this subscription, in order.
 *
 * THE RECORD IS NOT CHANGED BY THIS PAGE. Rows come from `billing_history`,
 * written by verified provider events and by deliberate server reads; nothing
 * here edits, hides or re-words one. The label is ours, the summary and the
 * timestamp are the record's.
 *
 * REFRESH IS SECONDARY, AND STILL HERE. Re-reading the provider is the escape
 * hatch for a webhook that did not arrive — rare, deliberate, and not the thing
 * an owner came to this page to do. It sits in the card's header as a quiet
 * action rather than as a button under the subscription facts, where it read as
 * one of the page's main offers.
 */

export interface BillingActivityCardProps {
  events: readonly BillingHistoryRow[]
  locale: string
  timeZone: string
  /** Absent when the deployment has no provider to re-read. */
  onRefresh?: (() => void) | undefined
  isRefreshing?: boolean
}

export function BillingActivityCard({
  events,
  locale,
  timeZone,
  onRefresh,
  isRefreshing = false,
}: BillingActivityCardProps) {
  return (
    <Card>
      <CardHeader
        title="Subscription activity"
        description="Plan changes, payments and confirmations from our payment provider."
        actions={
          onRefresh ? (
            <Button variant="ghost" size="sm" isLoading={isRefreshing} onClick={onRefresh}>
              Refresh billing status
            </Button>
          ) : undefined
        }
      />
      <CardBody className={events.length === 0 ? undefined : 'p-0'}>
        {events.length === 0 ? (
          <EmptyState
            title="Nothing has happened yet"
            description="Plan changes and payments will appear here as our payment provider confirms them."
          />
        ) : (
          <ol className="divide-line divide-y">
            {events.map((event, index) => (
              <li key={`${event.occurred_at}-${index}`} className="flex gap-3 px-4 py-3">
                <span
                  aria-hidden="true"
                  className="bg-line-strong mt-1.5 size-1.5 shrink-0 rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-[0.8125rem] font-medium">{EVENT_KIND_LABELS[event.kind]}</p>
                    <time
                      dateTime={event.occurred_at}
                      className="text-ink-subtle text-[0.75rem] tabular-nums"
                    >
                      {formatDateTime(new Date(event.occurred_at), { locale, timeZone })}
                    </time>
                  </div>
                  <p className="text-ink-muted mt-0.5 text-[0.75rem] leading-4">{event.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  )
}
