import { CircleCheck, Download, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  ListPagination,
  Select,
  Spinner,
  useToast,
} from '@/components/ui'
import type { OutstandingScope } from '@/features/payments/api'
import { exportOutstandingBalances } from '@/features/payments/export'
import { useOutstandingBalances } from '@/features/payments/queries'
import { downloadCsv, reportFilename } from '@/features/reports/csv'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

/**
 * What is still owed, finished hires included.
 *
 * THE FINISHED ONES ARE THE POINT. An outstanding balance never blocks a
 * check-in — that is a deliberate rule, so a car is not held hostage at the
 * desk over an unpaid figure. The consequence is that a hire can complete
 * with money still owing, and if this list showed only live bookings the one
 * case most likely to go uncollected would be the one case it hid.
 *
 * Sorted by how long it has been outstanding rather than by size: the oldest
 * debt is the one that becomes uncollectable, whatever its amount.
 */

const SCOPES: ReadonlyArray<[OutstandingScope, string]> = [
  ['all', 'Everything owing'],
  ['finished', 'Finished hires'],
  ['live', 'Current hires'],
  ['overdue', 'Overdue returns'],
]

export function OutstandingTab() {
  const toast = useToast()
  const organization = useOrganization()

  const [search, setSearch] = useState('')
  const [scope, setScope] = useState<OutstandingScope>('all')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)

  const balances = useOutstandingBalances({ search, scope, page })
  const rows = balances.data?.rows ?? []

  const owed = rows.reduce((sum, row) => sum + row.balance_due_minor, 0)
  const currency = rows[0]?.currency ?? organization.default_currency
  const oneCurrency = rows.every((row) => row.currency === currency)

  const download = async () => {
    setExporting(true)
    try {
      const result = await exportOutstandingBalances(
        { organizationId: organization.id, search, scope },
        { agencyName: organization.name, generatedAt: new Date().toISOString() },
      )
      downloadCsv(reportFilename('outstanding-balances', '', ''), result.csv)
      if (result.truncated) {
        toast.toast({
          tone: 'caution',
          title: 'Only part of the list',
          description:
            'The file holds the first rows of a larger result. Narrow the filters for the rest.',
        })
      }
    } catch (error) {
      toast.error('Could not build that export', toErrorMessage(error))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Booking, customer, plate or invoice"
            prefix={<Search className="size-4" />}
            aria-label="Search outstanding balances"
          />
          <Select
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as OutstandingScope)
              setPage(1)
            }}
            aria-label="Which bookings"
            options={SCOPES.map(([value, label]) => ({ value, label }))}
          />
          <Button
            variant="secondary"
            leadingIcon={<Download />}
            onClick={() => void download()}
            isLoading={exporting}
          >
            Export
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          {balances.isPending ? <Spinner label="Loading balances" /> : null}

          {!balances.isPending && rows.length === 0 ? (
            <EmptyState
              icon={CircleCheck}
              title="Nothing is owing"
              description="Every booking that matches has been settled in full."
            />
          ) : null}

          {rows.length > 0 ? (
            <p className="text-ink-subtle pb-3 text-sm">
              {oneCurrency
                ? `${formatMoney(owed, currency)} owing on this page`
                : 'This page mixes currencies, so no total is shown.'}
            </p>
          ) : null}

          <ul className="divide-line divide-y">
            {rows.map((row) => (
              <li
                key={row.rental_id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {formatMoney(row.balance_due_minor, row.currency)}
                    </span>
                    {row.is_finished ? (
                      <Badge tone="caution">Hire finished</Badge>
                    ) : row.is_overdue ? (
                      <Badge tone="critical">Overdue return</Badge>
                    ) : (
                      <Badge tone="neutral">Current</Badge>
                    )}
                    {row.invoice_number ? (
                      <span className="text-ink-subtle text-sm">{row.invoice_number}</span>
                    ) : (
                      <Badge tone="neutral">Not invoiced</Badge>
                    )}
                  </div>
                  <p className="text-ink-subtle text-sm">
                    {row.customer_name} · {row.reference} · {row.vehicle_plate} ·{' '}
                    {row.days_outstanding === 0
                      ? 'not yet due'
                      : `${row.days_outstanding} days outstanding`}
                  </p>
                </div>

                <Link
                  to={rentalDetailPath(row.rental_id)}
                  className="text-sm underline underline-offset-2"
                >
                  Open booking
                </Link>
              </li>
            ))}
          </ul>

          <ListPagination
            page={page}
            pageCount={balances.data?.pageCount ?? 1}
            total={balances.data?.total ?? 0}
            noun="booking"
            onPageChange={setPage}
          />
        </CardBody>
      </Card>
    </div>
  )
}
