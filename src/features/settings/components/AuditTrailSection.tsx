import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Select } from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'

import { OperationalHealthCard } from './OperationalHealthCard'
import {
  AUDIT_PAGE_SIZE,
  auditCategoryLabel,
  fetchAuditTrail,
  type AuditCategory,
} from '../audit-trail'

/**
 * P-8. The agency's own record of what happened.
 *
 * WHY THIS IS ONE LIST. Ten tables hold history in this product, each with
 * its own columns. An administrator asking "what happened to this rental's
 * protection, and who changed the expense afterwards" was asking two
 * questions of two screens, in a product that knew the answer to both.
 *
 * WHY THE RETENTION DEFAULT IS "KEEP". A trail that deleted itself because a
 * product shipped a default would lose records exactly when somebody asks
 * about something old. Choosing a period is a deliberate act, and the floor is
 * a year because anything shorter is almost always a mistake. Expense and
 * financing corrections are never swept whatever is chosen: they are part of
 * the books.
 */

const WINDOWS: ReadonlyArray<{
  readonly value: string
  readonly label: string
  readonly days: number
}> = [
  { value: '30', label: 'Last 30 days', days: 30 },
  { value: '90', label: 'Last 90 days', days: 90 },
  { value: '365', label: 'Last year', days: 365 },
  { value: '3650', label: 'Everything', days: 3650 },
]

export function AuditTrailSection() {
  const organization = useOrganization()

  const [windowDays, setWindowDays] = useState('90')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(0)

  const range = useMemo(() => {
    const days = WINDOWS.find((entry) => entry.value === windowDays)?.days ?? 90
    const to = new Date()
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000)
    return { from: from.toISOString(), to: new Date(to.getTime() + 60_000).toISOString() }
  }, [windowDays])

  const trail = useQuery({
    queryKey: [
      'organization',
      organization.id,
      'settings',
      'audit-trail',
      range.from,
      range.to,
      page,
    ],
    queryFn: () => fetchAuditTrail(organization.id, range.from, range.to, page * AUDIT_PAGE_SIZE),
  })

  const entries = trail.data ?? []
  const visible = category === 'all' ? entries : entries.filter((row) => row.category === category)
  const categories = [...new Set(entries.map((row) => row.category))].sort()

  const when = (iso: string) =>
    formatDateTime(new Date(iso), { locale: organization.locale, timeZone: organization.time_zone })

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="What has happened in this agency"
          description="Team changes, protection decisions, expense and financing corrections, customer eligibility, vehicle assignments, second-factor changes, charge decisions and vehicles leaving the fleet — in one list, newest first."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Period">
              <Select
                value={windowDays}
                onChange={(event) => {
                  setWindowDays(event.target.value)
                  setPage(0)
                }}
                options={WINDOWS.map((entry) => ({ value: entry.value, label: entry.label }))}
              />
            </Field>
            <Field label="Kind">
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                options={[
                  { value: 'all', label: 'Everything' },
                  ...categories.map((value) => ({
                    value,
                    label: auditCategoryLabel(value),
                  })),
                ]}
              />
            </Field>
          </div>

          {trail.isError ? <Alert tone="critical">The audit trail could not be read.</Alert> : null}

          {trail.isPending ? (
            <p className="text-ink-subtle text-[0.8125rem]">Reading…</p>
          ) : visible.length === 0 ? (
            <p className="text-ink-subtle text-[0.8125rem]">Nothing was recorded in this period.</p>
          ) : (
            <ul className="divide-line divide-y">
              {visible.map((entry, index) => (
                <li key={`${entry.occurred_at}-${index}`} className="space-y-1 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">
                      {auditCategoryLabel(entry.category as AuditCategory)}
                    </Badge>
                    <span className="text-ink text-[0.8125rem]">{entry.summary}</span>
                  </div>
                  <p className="text-ink-subtle text-[0.75rem]">
                    {when(entry.occurred_at)}
                    {entry.actor_name ? ` · ${entry.actor_name}` : ''}
                  </p>
                  {entry.reason ? (
                    <p className="text-ink-muted text-[0.75rem]">{entry.reason}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              Newer
            </Button>
            <span className="text-ink-subtle text-[0.75rem]">
              {entries.length === 0 ? 'No entries' : `Showing ${visible.length}`}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={entries.length < AUDIT_PAGE_SIZE}
              onClick={() => setPage((current) => current + 1)}
            >
              Older
            </Button>
          </div>
        </CardBody>
      </Card>

      <OperationalHealthCard />

      <Card>
        <CardHeader title="How long it is kept" description="For as long as this agency exists." />
        <CardBody className="space-y-2 text-[0.8125rem]">
          <p className="text-ink-muted">
            There is no retention period to set, and that is deliberate rather than missing. A
            record of who was given access to this agency, and who took it away, is exactly the
            record somebody wants deleted when it matters most — so the database refuses to delete
            it at all, except as part of the agency itself being removed.
          </p>
          <p className="text-ink-muted">
            Closing the account deletes everything, table by table, and you can take a copy of it
            all first under <strong>Your data</strong>. Operational failures above are the one
            exception: they are signals rather than records of anything anybody agreed, and they are
            removed after ninety days.
          </p>
        </CardBody>
      </Card>
    </div>
  )
}
