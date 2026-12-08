import { CircleCheck, Download, Search } from 'lucide-react'
import { useCallback, useMemo } from 'react'

import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, Card, CardBody, EmptyState, Input, ListPagination, Select } from '@/components/ui'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { fetchOutstandingBalancesForExport } from '@/features/payments/api'
import type { OutstandingScope } from '@/features/payments/api'
import { OutstandingCardList } from '@/features/payments/components/OutstandingCardList'
import { OutstandingTable } from '@/features/payments/components/OutstandingTable'
import { exportOutstandingBalances } from '@/features/payments/export'
import { readEnum, useMoneyFilters } from '@/features/payments/money-filters'
import { useOutstandingBalances } from '@/features/payments/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatMoney } from '@/lib/money/money'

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
 *
 * THE SUBTOTAL BELOW THE TABLE IS THIS PAGE'S, AND SAYS SO. The agency's own
 * total is the card above the tabs, which the database works out over every
 * booking that owes. Two figures that differ by an order of magnitude and are
 * both labelled "outstanding" is how a product loses an operator's trust.
 */

const SCOPES: ReadonlyArray<OutstandingScope> = ['all', 'finished', 'live', 'overdue']

const SCOPE_LABELS: Readonly<Record<OutstandingScope, string>> = {
  all: 'Everything owing',
  finished: 'Finished hires',
  live: 'Current hires',
  overdue: 'Overdue returns',
}

export function OutstandingTab() {
  const organization = useOrganization()
  const { params, page, setFilters, setPage } = useMoneyFilters()

  const search = params.get('q') ?? ''
  const scope = readEnum(params.get('scope'), SCOPES, 'all')
  const currency = params.get('currency') ?? ''

  const query = useMemo(
    () => ({ search, scope, currency: currency || undefined }),
    [search, scope, currency],
  )

  const balances = useOutstandingBalances({ ...query, page })
  const rows = balances.data?.rows ?? []
  const total = balances.data?.total ?? 0

  const pageCurrency = rows[0]?.currency ?? organization.default_currency
  const isOneCurrency = rows.every((row) => row.currency === pageCurrency)
  const owedOnThisPage = rows.reduce((sum, row) => sum + row.balance_due_minor, 0)

  const filterLabel = useMemo(() => {
    const parts = [SCOPE_LABELS[scope].toLowerCase()]
    if (search) parts.push(`matching "${search}"`)
    return `Outstanding balances: ${parts.join(', ')}`
  }, [scope, search])

  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchOutstandingBalancesForExport({ ...query, organizationId: organization.id }),
      [query, organization.id],
    ),
    build: exportOutstandingBalances,
    filterLabel,
    noun: 'bookings',
  })

  const isFiltered = search.length > 0 || scope !== 'all'

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => setFilters({ q: event.target.value || null })}
            placeholder="Booking, customer, plate or invoice"
            prefix={<Search className="size-4" />}
            aria-label="Search outstanding balances"
          />
          <Select
            value={scope}
            onChange={(event) => setFilters({ scope: event.target.value })}
            aria-label="Which bookings"
            options={SCOPES.map((value) => ({ value, label: SCOPE_LABELS[value] }))}
          />
          <Input
            value={currency}
            onChange={(event) => setFilters({ currency: event.target.value || null })}
            placeholder="Currency"
            aria-label="Currency"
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
        {balances.isError ? (
          <ErrorState error={balances.error} onRetry={() => void balances.refetch()} />
        ) : balances.isPending ? (
          <>
            <OutstandingTable balances={[]} locale={organization.locale} isLoading />
            <OutstandingCardList balances={[]} locale={organization.locale} isLoading />
          </>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title={isFiltered ? 'Nothing owing matches these filters' : 'Nothing is owing'}
            description={
              isFiltered
                ? 'Try a different search term, or widen which bookings are shown.'
                : 'Every booking that matches has been settled in full.'
            }
            action={
              isFiltered ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilters({ q: null, scope: null })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <OutstandingTable balances={rows} locale={organization.locale} />
            <OutstandingCardList balances={rows} locale={organization.locale} />
            <p className="border-line text-ink-subtle border-t px-5 py-2.5 text-[0.75rem]">
              {isOneCurrency
                ? `${formatMoney(owedOnThisPage, pageCurrency, { locale: organization.locale })} owing on this page. The cards above cover the whole agency.`
                : 'This page mixes currencies, so no page total is shown. The cards above give the whole agency a total for each currency.'}
            </p>
          </>
        )}

        <ListPagination
          page={page}
          pageCount={balances.data?.pageCount ?? 1}
          total={total}
          noun="booking"
          onPageChange={setPage}
        />
      </Card>
    </div>
  )
}
