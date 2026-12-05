import { Download, Search, SplitSquareHorizontal } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'

import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, Card, CardBody, EmptyState, Input, ListPagination, Select } from '@/components/ui'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { fetchAllocationLedgerForExport } from '@/features/payments/api'
import { AllocationLedgerCardList } from '@/features/payments/components/AllocationLedgerCardList'
import { AllocationLedgerTable } from '@/features/payments/components/AllocationLedgerTable'
import { ReverseAllocationDialog } from '@/features/payments/components/ReverseAllocationDialog'
import { exportAllocationLedger } from '@/features/payments/export'
import { useMoneyFilters } from '@/features/payments/money-filters'
import { useAllocationLedger } from '@/features/payments/queries'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import type { AllocationLedgerEntry } from '@/types/database'

/**
 * Which invoice each payment was assigned to, and whether it still stands.
 *
 * Reversed decisions and the reversals themselves are shown by default rather
 * than filtered away. An allocation history with the mistakes edited out is
 * not a history; it is a claim about one. The "still standing" filter is
 * there for the day somebody needs the net position instead — and it is the
 * view the summary card above the tabs links to, since that card counts the
 * decisions that still stand.
 */

export function AllocationLedgerTab() {
  const organization = useOrganization()
  const canReverse = usePermission('payments.update')
  const { params, page, setFilters, setPage } = useMoneyFilters()

  const [reversing, setReversing] = useState<AllocationLedgerEntry | null>(null)

  const search = params.get('q') ?? ''
  const effectiveOnly = params.get('show') === 'standing'

  const query = useMemo(() => ({ search, effectiveOnly }), [search, effectiveOnly])

  const ledger = useAllocationLedger({ ...query, page })
  const rows = ledger.data?.rows ?? []
  const total = ledger.data?.total ?? 0

  const filterLabel = useMemo(() => {
    const parts = [effectiveOnly ? 'only what still stands' : 'every decision, reversals included']
    if (search) parts.push(`matching "${search}"`)
    return `Allocations: ${parts.join(', ')}`
  }, [effectiveOnly, search])

  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchAllocationLedgerForExport({ ...query, organizationId: organization.id }),
      [query, organization.id],
    ),
    build: exportAllocationLedger,
    filterLabel,
    noun: 'allocations',
  })

  const isFiltered = search.length > 0 || effectiveOnly

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => setFilters({ q: event.target.value || null })}
            placeholder="Invoice, customer or booking"
            prefix={<Search className="size-4" />}
            aria-label="Search allocations"
          />
          <Select
            value={effectiveOnly ? 'standing' : 'all'}
            onChange={(event) =>
              setFilters({ show: event.target.value === 'standing' ? 'standing' : null })
            }
            aria-label="What to show"
            options={[
              { value: 'all', label: 'Every decision, reversals included' },
              { value: 'standing', label: 'Only what still stands' },
            ]}
          />
          <Button
            variant="secondary"
            leadingIcon={<Download />}
            onClick={() => void exportNow()}
            isLoading={isExporting}
            disabled={isExporting}
          >
            Export
          </Button>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        {ledger.isError ? (
          <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
        ) : ledger.isPending ? (
          <>
            <AllocationLedgerTable
              allocations={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canReverse={canReverse}
              onReverse={setReversing}
              isLoading
            />
            <AllocationLedgerCardList
              allocations={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canReverse={canReverse}
              onReverse={setReversing}
              isLoading
            />
          </>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={SplitSquareHorizontal}
            title={isFiltered ? 'No allocations match these filters' : 'Nothing has been assigned'}
            description={
              isFiltered
                ? 'Try a different search term, or show every decision including the reversals.'
                : 'Assigning is for money a customer paid onto their account rather than against one booking.'
            }
            action={
              isFiltered ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilters({ q: null, show: null })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <AllocationLedgerTable
              allocations={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canReverse={canReverse}
              onReverse={setReversing}
            />
            <AllocationLedgerCardList
              allocations={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canReverse={canReverse}
              onReverse={setReversing}
            />
            <p className="border-line text-ink-subtle border-t px-5 py-2.5 text-[0.75rem]">
              {rows.length} of {total} on this page. The cards above cover the whole agency.
            </p>
          </>
        )}

        <ListPagination
          page={page}
          pageCount={ledger.data?.pageCount ?? 1}
          total={total}
          noun="allocation"
          onPageChange={setPage}
        />
      </Card>

      <ReverseAllocationDialog allocation={reversing} onClose={() => setReversing(null)} />
    </div>
  )
}
