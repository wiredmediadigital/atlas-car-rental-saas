import { Download, Search, SplitSquareHorizontal } from 'lucide-react'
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
import { ReverseAllocationDialog } from '@/features/payments/components/ReverseAllocationDialog'
import { exportAllocationLedger } from '@/features/payments/export'
import { useAllocationLedger } from '@/features/payments/queries'
import { downloadCsv, reportFilename } from '@/features/reports/csv'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { AllocationLedgerEntry } from '@/types/database'

/**
 * Which invoice each payment was assigned to, and whether it still stands.
 *
 * Reversed decisions and the reversals themselves are shown by default rather
 * than filtered away. An allocation history with the mistakes edited out is
 * not a history; it is a claim about one. The "still standing" filter is
 * there for the day somebody needs the net position instead.
 */

export function AllocationLedgerTab() {
  const toast = useToast()
  const organization = useOrganization()
  const canReverse = usePermission('payments.update')

  const [search, setSearch] = useState('')
  const [effectiveOnly, setEffectiveOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [reversing, setReversing] = useState<AllocationLedgerEntry | null>(null)
  const [exporting, setExporting] = useState(false)

  const ledger = useAllocationLedger({ search, effectiveOnly, page })
  const rows = ledger.data?.rows ?? []
  const zone = { locale: organization.locale, timeZone: organization.time_zone }

  const download = async () => {
    setExporting(true)
    try {
      const result = await exportAllocationLedger(
        { organizationId: organization.id, search, effectiveOnly },
        { agencyName: organization.name, generatedAt: new Date().toISOString() },
      )
      downloadCsv(reportFilename('payment-allocations', '', ''), result.csv)
      if (result.truncated) {
        toast.toast({
          tone: 'caution',
          title: 'Only part of the ledger',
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
            placeholder="Invoice, customer or booking"
            prefix={<Search className="size-4" />}
            aria-label="Search allocations"
          />
          <Select
            value={effectiveOnly ? 'standing' : 'all'}
            onChange={(event) => {
              setEffectiveOnly(event.target.value === 'standing')
              setPage(1)
            }}
            aria-label="What to show"
            options={[
              { value: 'all', label: 'Every decision, reversals included' },
              { value: 'standing', label: 'Only what still stands' },
            ]}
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
          {ledger.isPending ? <Spinner label="Loading allocations" /> : null}

          {!ledger.isPending && rows.length === 0 ? (
            <EmptyState
              icon={SplitSquareHorizontal}
              title="Nothing has been assigned yet"
              description="Assigning is for money a customer paid onto their account rather than against one booking."
            />
          ) : null}

          <ul className="divide-line divide-y">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {formatMoney(row.amount_minor, row.currency)}
                    </span>
                    {row.is_reversal ? (
                      <Badge tone="caution">Reversal</Badge>
                    ) : row.is_effective ? (
                      <Badge tone="positive">Stands</Badge>
                    ) : (
                      <Badge tone="neutral">Reversed</Badge>
                    )}
                    <span className="text-ink-subtle text-sm">
                      {row.invoice_number ?? 'Unnumbered invoice'}
                    </span>
                  </div>
                  <p className="text-ink-subtle text-sm">
                    {row.customer_name ?? 'No customer'} ·{' '}
                    {formatDateTime(new Date(row.created_at), zone)}
                    {row.reversal_reason ? ` · ${row.reversal_reason}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {row.rental_id ? (
                    <Link
                      to={rentalDetailPath(row.rental_id)}
                      className="text-sm underline underline-offset-2"
                    >
                      {row.rental_reference ?? 'Booking'}
                    </Link>
                  ) : null}
                  {canReverse && row.is_effective ? (
                    <Button variant="ghost" size="sm" onClick={() => setReversing(row)}>
                      Reverse
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <ListPagination
            page={page}
            pageCount={ledger.data?.pageCount ?? 1}
            total={ledger.data?.total ?? 0}
            noun="allocation"
            onPageChange={setPage}
          />
        </CardBody>
      </Card>

      <ReverseAllocationDialog allocation={reversing} onClose={() => setReversing(null)} />
    </div>
  )
}
