import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { Alert, Badge, Card, CardBody, CardHeader } from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'

import { describeSurface, fetchOperationalSummary } from '../operational'

/**
 * P-9. What has been failing, where, and how often.
 *
 * WHAT IS IN HERE AND WHAT IS NOT. Only failures nobody chose: a refusal that
 * should not have happened, a server that did not answer, a function that is
 * not there. A validation message or a permission refusal is the product
 * working, and recording those would bury the real failures under them.
 *
 * WHAT IS STILL MISSING, and the card says so rather than implying otherwise.
 * There is no uptime signal and no runtime metric, because both need
 * something running on a schedule and this project has no scheduler —
 * `pg_cron` and `pg_net` are not installed, which this programme established
 * by looking. Installing one, or attaching an external monitor, is an
 * infrastructure decision. A card that showed a green tick and meant "nothing
 * was watching" would be worse than one that says what it does not know.
 */

export interface OperationalHealthCardProps {
  /** Days back to summarise. */
  days?: number
}

export function OperationalHealthCard({ days = 30 }: OperationalHealthCardProps) {
  const organization = useOrganization()

  const range = useMemo(() => {
    const to = new Date()
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000)
    return { from: from.toISOString(), to: new Date(to.getTime() + 60_000).toISOString() }
  }, [days])

  const summary = useQuery({
    queryKey: ['organization', organization.id, 'settings', 'operational', range.from],
    queryFn: () => fetchOperationalSummary(organization.id, range.from, range.to),
  })

  const rows = summary.data ?? []
  const total = rows.reduce((sum, row) => sum + Number(row.occurrences), 0)

  const when = (iso: string) =>
    formatDateTime(new Date(iso), { locale: organization.locale, timeZone: organization.time_zone })

  return (
    <Card>
      <CardHeader
        title="What has been failing"
        description={`Failures nobody chose, over the last ${days} days. A refusal you were shown on purpose — a missing field, a permission — is not here: that is the product working.`}
      />
      <CardBody className="space-y-3">
        {summary.isError ? (
          <Alert tone="critical">The operational record could not be read.</Alert>
        ) : null}

        {summary.isPending ? (
          <p className="text-ink-subtle text-[0.8125rem]">Reading…</p>
        ) : rows.length === 0 ? (
          <p className="text-ink-muted text-[0.8125rem]">
            Nothing has failed unexpectedly in this period.
          </p>
        ) : (
          <>
            <p className="text-ink-muted text-[0.8125rem]">
              {total.toLocaleString()} failure{total === 1 ? '' : 's'} across {rows.length} kind
              {rows.length === 1 ? '' : 's'}.
            </p>
            <ul className="divide-line divide-y">
              {rows.map((row) => (
                <li key={`${row.surface}-${row.code}`} className="space-y-1 py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-ink text-[0.8125rem] font-medium">
                      {describeSurface(row.surface)}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge tone="neutral">{row.code}</Badge>
                      <span data-numeric="" className="text-ink text-[0.8125rem] tabular-nums">
                        {Number(row.occurrences).toLocaleString()}
                      </span>
                    </span>
                  </div>
                  {row.message ? (
                    <p className="text-ink-muted text-[0.75rem]">{row.message}</p>
                  ) : null}
                  <p className="text-ink-subtle text-[0.6875rem]">
                    First {when(row.first_seen_at)} · last {when(row.last_seen_at)} · over{' '}
                    {Number(row.hours_affected)} hour
                    {Number(row.hours_affected) === 1 ? '' : 's'}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="text-ink-subtle text-[0.75rem]">
          This is a record of what failed, not a monitor. Pevvy has no uptime signal and no runtime
          metrics: both need something running on a schedule, and this project has no scheduler
          installed. An empty list means nothing was reported, not that nothing was wrong.
        </p>
      </CardBody>
    </Card>
  )
}
