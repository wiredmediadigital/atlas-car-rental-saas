import type { ReactNode } from 'react'

import { Badge, type BadgeTone, Card, CardBody, CardHeader } from '@/components/ui'
import { formatDate, formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { BillingOverviewRow } from '@/types/database'

import { describeStatus, intervalPhrase, presentationOf, type StatusCopy } from '../domain'
import { tierOfPlanKey } from '../tiers'

/**
 * What this agency is subscribed to, in one card.
 *
 * EVERY FIELD IS CONDITIONAL ON KNOWING IT. There is no "—" row for a date
 * Stripe has not sent and no "Unknown" beside a price: a field with nothing
 * true in it is absent, and the facts that remain are facts. The one exception
 * is the billing contact, where "Not set" is itself the fact an owner needs.
 *
 * "RENEWS ON" AND "CANCELS ON" ARE DIFFERENT SENTENCES about the same column,
 * and showing the wrong one is how somebody misses a cancellation they meant to
 * withdraw. The scheduled-cancellation case is checked first, every time.
 *
 * THE SYNCHRONISATION TIME IS SECONDARY and reads as such: it is the answer to
 * "is this stale?", asked rarely, and it sits under the facts in the muted
 * footnote rather than among them as an equal.
 */

const BADGE_TONE: Record<StatusCopy['tone'], BadgeTone> = {
  good: 'positive',
  caution: 'caution',
  critical: 'critical',
  neutral: 'neutral',
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-subtle text-[0.75rem]">{label}</dt>
      <dd className="mt-0.5 text-[0.8125rem] leading-5 break-words">{children}</dd>
    </div>
  )
}

export interface SubscriptionCardProps {
  overview: BillingOverviewRow
  locale: string
  timeZone: string
  /** Rendered in the card's header: the provider portal, when one can open. */
  actions?: ReactNode
}

export function SubscriptionCard({ overview, locale, timeZone, actions }: SubscriptionCardProps) {
  const status = describeStatus(overview)
  const presentation = presentationOf(overview)
  const subscribed = overview.status !== null
  const date = (value: string) => formatDate(new Date(value), { locale, timeZone })

  /*
   * The plan's name comes from the ladder, not from the catalogue nickname the
   * subscription row copied — the same correction the plan cards make, so one
   * page cannot call the same plan two different things.
   */
  const name = overview.plan_key
    ? (tierOfPlanKey(overview.plan_key)?.label ?? overview.plan_name)
    : overview.plan_name

  return (
    <Card>
      <CardHeader
        /*
         * Named for what the card actually contains. "Current plan" above the
         * words "No subscription" is a small untruth, and a browser check
         * caught it on an agency that had never subscribed.
         */
        title={subscribed ? 'Current plan' : 'Subscription'}
        description={subscribed ? (name ?? undefined) : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* The word, not only the colour. */}
            <Badge tone={BADGE_TONE[status.tone]}>{status.label}</Badge>
            {actions}
          </div>
        }
      />
      <CardBody className="space-y-4">
        <p className="text-ink-muted text-[0.8125rem] leading-5">{status.detail}</p>

        {subscribed ? (
          <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {overview.amount_minor !== null && overview.currency && overview.billing_interval ? (
              <Fact label="Price">
                <span data-numeric="" className="font-medium tabular-nums">
                  {formatMoney(overview.amount_minor, overview.currency, { locale })}
                </span>{' '}
                <span className="text-ink-subtle">
                  {intervalPhrase(overview.billing_interval, overview.interval_count ?? 1)}
                </span>
              </Fact>
            ) : null}

            {overview.trial_end ? <Fact label="Trial ends">{date(overview.trial_end)}</Fact> : null}

            {overview.cancel_scheduled && overview.cancel_effective_at ? (
              <Fact label="Cancels on">{date(overview.cancel_effective_at)}</Fact>
            ) : overview.current_period_end ? (
              <Fact label="Renews on">{date(overview.current_period_end)}</Fact>
            ) : null}

            {overview.ended_at ? <Fact label="Ended">{date(overview.ended_at)}</Fact> : null}

            <Fact label="Billing contact">
              {overview.billing_email ?? (
                <span className="text-ink-subtle">
                  Not set. Add one through Manage billing so invoices have somewhere to go.
                </span>
              )}
            </Fact>

            {overview.has_customer ? (
              <Fact label="Payment method">
                <span className="text-ink-muted">
                  Held by our payment provider. Change it through Manage billing.
                </span>
              </Fact>
            ) : null}
          </dl>
        ) : null}

        {/*
          Secondary by placement as well as by size: an owner asks this only
          when a figure above looks wrong.
        */}
        {overview.synced_at && presentation !== 'platform_unconfigured' ? (
          <p className="border-line text-ink-subtle border-t pt-3 text-[0.75rem]">
            Last confirmed with our payment provider on{' '}
            {formatDateTime(new Date(overview.synced_at), { locale, timeZone })}.
          </p>
        ) : null}
      </CardBody>
    </Card>
  )
}
