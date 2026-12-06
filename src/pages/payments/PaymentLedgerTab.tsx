import { Download, Search, Wallet } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'

import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, Card, CardBody, EmptyState, Input, ListPagination, Select } from '@/components/ui'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { fetchPaymentLedgerForExport } from '@/features/payments/api'
import type { AllocationFilter, PaymentDirectionFilter } from '@/features/payments/api'
import { AllocatePaymentDialog } from '@/features/payments/components/AllocatePaymentDialog'
import { PaymentLedgerCardList } from '@/features/payments/components/PaymentLedgerCardList'
import { PaymentLedgerTable } from '@/features/payments/components/PaymentLedgerTable'
import { exportPaymentLedger } from '@/features/payments/export'
import { readEnum, useMoneyFilters } from '@/features/payments/money-filters'
import { usePaymentLedger } from '@/features/payments/queries'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import type { PaymentLedgerEntry } from '@/types/database'

/**
 * Every payment the agency has taken, and what is still looking for a home.
 *
 * The default filter is "still to assign" rather than everything, because
 * that is the list somebody is here to work through. Everything is one select
 * away, and voided entries are a deliberate opt-in: they belong on the record
 * and not in a working queue.
 *
 * The line under the table counts THIS PAGE. The agency's own figures are the
 * cards above the tabs, which the database totals over the whole ledger. The
 * two are labelled apart because a reader who confuses them concludes the
 * agency is holding a twenty-fifth of what it has.
 */

const ALLOCATION_FILTERS: ReadonlyArray<AllocationFilter> = [
  'outstanding',
  'allocated',
  'not_allocatable',
  'any',
]

const ALLOCATION_LABELS: Readonly<Record<string, string>> = {
  outstanding: 'Still to assign',
  allocated: 'Assigned',
  not_allocatable: 'Against a booking',
  any: 'Everything',
}

const DIRECTIONS: ReadonlyArray<PaymentDirectionFilter> = ['any', 'inbound', 'outbound']

const DIRECTION_LABELS: Readonly<Record<PaymentDirectionFilter, string>> = {
  any: 'Received and refunded',
  inbound: 'Received',
  outbound: 'Refunded',
}

export function PaymentLedgerTab() {
  const organization = useOrganization()
  const canAllocate = usePermission('payments.create')
  const { params, page, setFilters, setPage } = useMoneyFilters()

  const [allocating, setAllocating] = useState<PaymentLedgerEntry | null>(null)

  const search = params.get('q') ?? ''
  const allocation = readEnum(params.get('status'), ALLOCATION_FILTERS, 'outstanding')
  const direction = readEnum(params.get('direction'), DIRECTIONS, 'any')
  const includeVoided = params.get('voided') === '1'
  const currency = params.get('currency') ?? ''

  /*
   * One definition of "which payments", shared by the table and the export.
   * Rebuilding the filters for the file is how an export comes to disagree
   * with the screen it was started from.
   */
  const query = useMemo(
    () => ({ search, direction, allocation, includeVoided, currency: currency || undefined }),
    [search, direction, allocation, includeVoided, currency],
  )

  const ledger = usePaymentLedger({ ...query, page })
  const rows = ledger.data?.rows ?? []
  const total = ledger.data?.total ?? 0

  const filterLabel = useMemo(() => {
    const parts = [
      ALLOCATION_LABELS[allocation] ?? allocation,
      DIRECTION_LABELS[direction].toLowerCase(),
    ]
    if (search) parts.push(`matching "${search}"`)
    parts.push(includeVoided ? 'including voided' : 'excluding voided')
    return `Payments: ${parts.join(', ')}`
  }, [allocation, direction, search, includeVoided])

  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchPaymentLedgerForExport({ ...query, organizationId: organization.id }),
      [query, organization.id],
    ),
    build: exportPaymentLedger,
    filterLabel,
    noun: 'payments',
  })

  const isFiltered = search.length > 0 || allocation !== 'any' || direction !== 'any'

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => setFilters({ q: event.target.value || null })}
            placeholder="Reference, customer or booking"
            prefix={<Search className="size-4" />}
            aria-label="Search payments"
          />
          <Select
            value={allocation}
            onChange={(event) => setFilters({ status: event.target.value })}
            aria-label="What to show"
            options={ALLOCATION_FILTERS.map((value) => ({
              value,
              label: ALLOCATION_LABELS[value] ?? value,
            }))}
          />
          <Input
            value={currency}
            onChange={(event) => setFilters({ currency: event.target.value || null })}
            placeholder="Currency"
            aria-label="Currency"
          />
          <Select
            value={direction}
            onChange={(event) => setFilters({ direction: event.target.value })}
            aria-label="Direction"
            options={DIRECTIONS.map((value) => ({ value, label: DIRECTION_LABELS[value] }))}
          />
          <Select
            value={includeVoided ? 'yes' : 'no'}
            onChange={(event) => setFilters({ voided: event.target.value === 'yes' ? '1' : null })}
            aria-label="Voided entries"
            options={[
              { value: 'no', label: 'Hide voided' },
              { value: 'yes', label: 'Include voided' },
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
            <PaymentLedgerTable
              payments={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canAllocate={canAllocate}
              onAllocate={setAllocating}
              isLoading
            />
            <PaymentLedgerCardList
              payments={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canAllocate={canAllocate}
              onAllocate={setAllocating}
              isLoading
            />
          </>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={isFiltered ? 'No payments match these filters' : 'No payments yet'}
            description={
              isFiltered
                ? 'Try a different search term, or widen what is being shown.'
                : "Payments are recorded against a booking, or onto a customer's account from their record."
            }
            action={
              isFiltered ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setFilters({ q: null, status: 'any', direction: null, voided: null })
                  }
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <PaymentLedgerTable
              payments={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canAllocate={canAllocate}
              onAllocate={setAllocating}
            />
            <PaymentLedgerCardList
              payments={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              canAllocate={canAllocate}
              onAllocate={setAllocating}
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
          noun="payment"
          onPageChange={setPage}
        />
      </Card>

      <AllocatePaymentDialog payment={allocating} onClose={() => setAllocating(null)} />
    </div>
  )
}
