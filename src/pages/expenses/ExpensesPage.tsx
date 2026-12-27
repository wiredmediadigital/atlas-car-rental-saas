import { Download, Plus, ReceiptText, SearchX, Settings2, Upload } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { ErrorState } from '@/components/feedback/ErrorState'
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  EmptyState,
  ListPagination,
  PageHeader,
} from '@/components/ui'
import {
  EXPENSE_SORTS,
  fetchExpensesForExport,
  type ExpenseSort,
  type ExpenseStatusFilter,
} from '@/features/expenses/api'
import { expenseFilterLabel, exportExpenses } from '@/features/expenses/export'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { ExpenseBreakdown } from '@/features/expenses/components/ExpenseBreakdown'
import { ExpenseCardList } from '@/features/expenses/components/ExpenseCardList'
import { ExpenseSummaryStrip } from '@/features/expenses/components/ExpenseSummary'
import { ExpenseTable } from '@/features/expenses/components/ExpenseTable'
import { ExpenseToolbar, type ExpenseFilters } from '@/features/expenses/components/ExpenseToolbar'
import { ExpenseImportDialog } from '@/features/expenses/components/ExpenseImportDialog'
import { ExpenseSettingsDialog } from '@/features/expenses/components/ExpenseSettingsDialog'
import {
  useExpenseBreakdown,
  useExpenseCategories,
  useExpenseList,
  useExpenseSummary,
  useExpenseVendors,
} from '@/features/expenses/queries'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { formatMoney } from '@/lib/money/money'
import {
  addMonthsInTimeZone,
  startOfMonthInTimeZone,
  toIsoDateInTimeZone,
} from '@/lib/datetime/timezone'
import type { ExpenseAllocation } from '@/types/database'

/**
 * The cost ledger.
 *
 * Period first, because almost every question about spend begins with a month.
 * Filters live in the URL so a view can be bookmarked and sent to a colleague —
 * a cost is agency business, and none of these parameters carries a customer's
 * name.
 */

const ALLOCATIONS: readonly string[] = ['overhead', 'vehicle', 'rental']

function isSort(value: string): value is ExpenseSort {
  return value in EXPENSE_SORTS
}

export function ExpensesPage() {
  const organization = useOrganization()
  const canCreate = usePermission('expenses.create')
  const canManageCategories = usePermission('expenseCategories.manage')
  const canManageVendors = usePermission('expenseVendors.manage')
  const [searchParams, setSearchParams] = useSearchParams()
  const [now] = useState(() => new Date())
  const [showSettings, setShowSettings] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [breakdownDimension, setBreakdownDimension] = useState<
    'category' | 'allocation' | 'vendor'
  >('category')

  const timeZone = organization.time_zone
  const locale = organization.locale

  // The period is a pair of business dates, resolved in the agency's own zone
  // so "this month" means the month the agency is in.
  const period = useMemo(() => {
    const anchorIso = searchParams.get('month')
    const anchor =
      anchorIso && /^\d{4}-\d{2}$/.test(anchorIso)
        ? new Date(`${anchorIso}-01T12:00:00Z`)
        : startOfMonthInTimeZone(now, timeZone)

    const start = startOfMonthInTimeZone(anchor, timeZone)
    const end = addMonthsInTimeZone(start, timeZone, 1)

    return {
      from: toIsoDateInTimeZone(start, timeZone),
      to: toIsoDateInTimeZone(end, timeZone),
      label: new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        timeZone,
      }).format(start),
      monthParam: toIsoDateInTimeZone(start, timeZone).slice(0, 7),
      start,
    }
  }, [searchParams, now, timeZone, locale])

  const isCurrentMonth =
    period.monthParam ===
    toIsoDateInTimeZone(startOfMonthInTimeZone(now, timeZone), timeZone).slice(0, 7)

  const filters: ExpenseFilters = useMemo(() => {
    const sort = searchParams.get('sort') ?? 'date'
    const allocation = searchParams.get('allocation') ?? 'any'
    const status = searchParams.get('status') ?? 'recorded'

    return {
      search: searchParams.get('q') ?? '',
      sort: isSort(sort) ? sort : 'date',
      categoryId: searchParams.get('category') ?? '',
      allocation: ALLOCATIONS.includes(allocation) ? (allocation as ExpenseAllocation) : 'any',
      vendorId: searchParams.get('vendor') ?? '',
      currency: searchParams.get('currency') ?? '',
      status: ['recorded', 'voided', 'all'].includes(status)
        ? (status as ExpenseStatusFilter)
        : 'recorded',
    }
  }, [searchParams])

  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1)

  const updateParams = useCallback(
    (mutate: (params: URLSearchParams) => void, { resetPage = true } = {}) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          mutate(next)
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const changeFilters = useCallback(
    (patch: Partial<ExpenseFilters>) => {
      updateParams((params) => {
        const set = (key: string, value: string, fallback: string) => {
          if (value === fallback) params.delete(key)
          else params.set(key, value)
        }
        if (patch.search !== undefined) set('q', patch.search, '')
        if (patch.sort !== undefined) set('sort', patch.sort, 'date')
        if (patch.categoryId !== undefined) set('category', patch.categoryId, '')
        if (patch.allocation !== undefined) set('allocation', patch.allocation, 'any')
        if (patch.vendorId !== undefined) set('vendor', patch.vendorId, '')
        if (patch.currency !== undefined) set('currency', patch.currency, '')
        if (patch.status !== undefined) set('status', patch.status, 'recorded')
      })
    },
    [updateParams],
  )

  const stepPeriod = (direction: -1 | 1) =>
    updateParams((params) =>
      params.set(
        'month',
        toIsoDateInTimeZone(addMonthsInTimeZone(period.start, timeZone, direction), timeZone).slice(
          0,
          7,
        ),
      ),
    )

  const summaryQuery = useExpenseSummary(period.from, period.to)
  const breakdownQuery = useExpenseBreakdown(period.from, period.to, breakdownDimension)
  const categoriesQuery = useExpenseCategories()
  const vendorsQuery = useExpenseVendors()

  /*
   * One definition of "which expenses", shared by the list on screen and the
   * export — including the period, which is the filter somebody is most likely
   * to assume an export ignored.
   */
  const currentFilter = useMemo(
    () => ({
      search: filters.search,
      from: period.from,
      to: period.to,
      ...(filters.categoryId ? { categoryIds: [filters.categoryId] } : {}),
      allocation: filters.allocation,
      ...(filters.vendorId ? { vendorId: filters.vendorId } : {}),
      ...(filters.currency ? { currency: filters.currency } : {}),
      status: filters.status,
      sort: filters.sort,
    }),
    [filters, period.from, period.to],
  )

  const listQuery = useExpenseList({ ...currentFilter, page })

  /*
   * W2-G. The category and the supplier narrow the export exactly as the
   * period does, so the header has to name them too — a file exported from
   * the "Tyres" slice of the breakdown used to be indistinguishable from an
   * unfiltered one once it left the product.
   */
  const filterLabel = useMemo(
    () =>
      expenseFilterLabel({
        from: period.from,
        to: period.to,
        search: filters.search,
        categoryId: filters.categoryId,
        categoryName:
          (categoriesQuery.data ?? []).find((category) => category.id === filters.categoryId)
            ?.name ?? null,
        vendorId: filters.vendorId,
        vendorName:
          (vendorsQuery.data ?? []).find((vendor) => vendor.id === filters.vendorId)?.name ?? null,
        allocation: filters.allocation,
        currency: filters.currency,
        status: filters.status,
      }),
    [categoriesQuery.data, filters, period.from, period.to, vendorsQuery.data],
  )

  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchExpensesForExport({ ...currentFilter, organizationId: organization.id }),
      [currentFilter, organization.id],
    ),
    build: exportExpenses,
    filterLabel,
    noun: 'expenses',
  })

  // Memoised because the filtered-register scope below derives from it; a
  // fresh [] on every render would recompute that on every render.
  const expenses = useMemo(() => listQuery.data?.rows ?? [], [listQuery.data?.rows])
  const total = listQuery.data?.total ?? 0
  const pageCount = listQuery.data?.pageCount ?? 1
  const summary = useMemo(() => summaryQuery.data ?? [], [summaryQuery.data])

  const currencies = useMemo(
    () => [...new Set(summary.map((row) => row.currency))].sort(),
    [summary],
  )

  const isFiltered =
    filters.search !== '' ||
    filters.categoryId !== '' ||
    filters.allocation !== 'any' ||
    filters.vendorId !== '' ||
    filters.currency !== '' ||
    filters.status !== 'recorded'

  /*
   * W2-UAT-UX04. The cards above count the whole reporting period; the register
   * below counts what the filters matched. Both were true and the page never
   * said which was which, so a filtered register under unchanged totals read as
   * a disagreement.
   *
   * The count is the server's exact count, so it is always right. The subtotal
   * is only offered when every matching cost is on the page in front of us and
   * they share a currency -- adding up a page of a longer list would be a
   * figure that looks like a total and is not one, and this product holds no
   * exchange rate to combine currencies with.
   */
  const registerScope = useMemo(() => {
    if (!isFiltered || listQuery.isPending || listQuery.isError) return null
    const pageSize = listQuery.data?.pageSize ?? 0
    const currencySet = new Set(expenses.map((expense) => expense.currency))
    const wholeSetIsHere = total <= pageSize && expenses.length === total
    if (!wholeSetIsHere || currencySet.size !== 1) {
      return { total, subtotalMinor: null, currency: null }
    }
    return {
      total,
      subtotalMinor: expenses.reduce((sum, expense) => sum + expense.amount_minor, 0),
      currency: [...currencySet][0]!,
    }
  }, [
    expenses,
    isFiltered,
    listQuery.data?.pageSize,
    listQuery.isError,
    listQuery.isPending,
    total,
  ])

  /*
   * A breakdown of nothing is a heading over an empty box. While the period
   * holds no costs and nothing is filtered, the list gets the whole width and
   * the page stops looking like a layout waiting for data.
   */
  const showBreakdown = listQuery.isPending || expenses.length > 0 || isFiltered

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        eyebrow="Finance"
        description={`What ${organization.name} spends, and what each cost is allocated to.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/*
              Outside every permission branch on purpose: a restricted agency
              has expenses.create withdrawn and needs its ledger most on the day
              it stops paying.
            */}
            {/*
              W2-F10. Four buttons of equal weight made the header a row of
              competing choices with no answer to "what do I do here". Recording
              a cost is what the desk came for; the rest are occasional, so they
              are quieter rather than absent.
            */}
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Download />}
              onClick={() => void exportNow()}
              isLoading={isExporting}
              disabled={isExporting}
            >
              Export
            </Button>
            {canManageCategories || canManageVendors ? (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Settings2 />}
                onClick={() => setShowSettings(true)}
              >
                Categories and suppliers
              </Button>
            ) : null}
            {canCreate ? (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Upload />}
                onClick={() => setShowImport(true)}
              >
                Import
              </Button>
            ) : null}
            {canCreate ? (
              <ButtonLink variant="primary" leadingIcon={<Plus />} to={paths.expenseNew}>
                Record a cost
              </ButtonLink>
            ) : null}
          </div>
        }
      />

      <ExpenseSummaryStrip
        rows={summary}
        periodLabel={period.label}
        locale={locale}
        isLoading={summaryQuery.isPending}
        active={filters.allocation === 'any' ? null : filters.allocation}
        onSelect={(allocation) => changeFilters({ allocation })}
        onClear={() => changeFilters({ allocation: 'any' })}
      />

      <ExpenseToolbar
        filters={filters}
        onChange={changeFilters}
        onClearAll={() =>
          setSearchParams(
            period.monthParam
              ? new URLSearchParams({ month: period.monthParam })
              : new URLSearchParams(),
            { replace: true },
          )
        }
        categories={categoriesQuery.data ?? []}
        vendors={vendorsQuery.data ?? []}
        currencies={currencies}
        periodLabel={period.label}
        onStepPeriod={stepPeriod}
        onThisMonth={() => updateParams((params) => params.delete('month'))}
        isCurrentMonth={isCurrentMonth}
      />

      {/*
        W2-F10. The register is the workspace, and it was giving up 20rem of a
        table that needs 980px before it scrolls inside its own card. The
        breakdown is now a full-width section under it, collapsible, so the
        register keeps the whole width at every size and the analytics are
        still one click away rather than one navigation away.
      */}
      <div className="space-y-6">
        <Card className="overflow-hidden">
          {listQuery.isError ? (
            <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
          ) : listQuery.isPending ? (
            <>
              <ExpenseTable expenses={[]} locale={locale} isLoading />
              <ExpenseCardList expenses={[]} locale={locale} isLoading />
            </>
          ) : expenses.length === 0 ? (
            isFiltered ? (
              <EmptyState
                icon={SearchX}
                title="No costs match these filters"
                description="Try a different search, or clear the filters to see everything in this period."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setSearchParams(new URLSearchParams({ month: period.monthParam }), {
                        replace: true,
                      })
                    }
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={ReceiptText}
                title={`Nothing recorded in ${period.label}`}
                description="Record what the agency spends and every vehicle's real running cost follows from it."
                action={
                  canCreate ? (
                    <ButtonLink variant="primary" to={paths.expenseNew}>
                      Record a cost
                    </ButtonLink>
                  ) : (
                    <p className="text-ink-subtle text-[0.8125rem]">
                      Ask a manager or administrator to record costs.
                    </p>
                  )
                }
              />
            )
          ) : (
            <>
              {registerScope ? (
                <div className="border-line bg-surface-muted flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b px-4 py-2.5">
                  <span className="text-ink text-[0.8125rem] font-semibold">Filtered register</span>
                  <span className="text-ink-subtle text-[0.8125rem]">
                    {registerScope.total} matching {registerScope.total === 1 ? 'cost' : 'costs'}
                    {registerScope.subtotalMinor !== null && registerScope.currency
                      ? ` · ${formatMoney(registerScope.subtotalMinor, registerScope.currency, { locale })}`
                      : ''}
                  </span>
                  {registerScope.subtotalMinor === null ? (
                    <span className="text-ink-subtle text-[0.75rem]">
                      A subtotal is shown once every match fits on one page in a single currency.
                    </span>
                  ) : null}
                </div>
              ) : null}
              <ExpenseTable expenses={expenses} locale={locale} />
              <ExpenseCardList expenses={expenses} locale={locale} />
            </>
          )}

          <ListPagination
            page={page}
            pageCount={pageCount}
            total={total}
            noun="cost"
            onPageChange={(next) =>
              updateParams((params) => params.set('page', String(next)), { resetPage: false })
            }
          />
        </Card>

        {showBreakdown ? (
          <Card>
            {/*
              The heading and the disclosure live in the section itself, which
              is what aria-controls needs. The card used to print a second
              "Expense breakdown" above it, and the period a second time beside
              that.
            */}
            <CardBody>
              <ExpenseBreakdown
                rows={breakdownQuery.data ?? []}
                dimension={breakdownDimension}
                locale={locale}
                isLoading={breakdownQuery.isPending}
                activeKey={
                  breakdownDimension === 'category'
                    ? filters.categoryId || null
                    : breakdownDimension === 'vendor'
                      ? filters.vendorId || null
                      : filters.allocation === 'any'
                        ? null
                        : filters.allocation
                }
                onDimension={setBreakdownDimension}
                onSelect={(row) => {
                  const key = row.dimension_id ?? row.dimension_key ?? ''
                  if (breakdownDimension === 'category')
                    changeFilters({ categoryId: filters.categoryId === key ? '' : key })
                  else if (breakdownDimension === 'vendor') {
                    const vendorKey = row.dimension_id ?? '__no_supplier__'
                    changeFilters({ vendorId: filters.vendorId === vendorKey ? '' : vendorKey })
                  } else
                    changeFilters({
                      allocation: filters.allocation === key ? 'any' : (key as ExpenseAllocation),
                    })
                }}
                onClear={() =>
                  changeFilters(
                    breakdownDimension === 'category'
                      ? { categoryId: '' }
                      : breakdownDimension === 'vendor'
                        ? { vendorId: '' }
                        : { allocation: 'any' },
                  )
                }
              />
            </CardBody>
          </Card>
        ) : null}
      </div>

      <ExpenseSettingsDialog
        open={showSettings}
        onOpenChange={setShowSettings}
        canManageCategories={canManageCategories}
        canManageVendors={canManageVendors}
      />

      <ExpenseImportDialog open={showImport} onOpenChange={setShowImport} />
    </div>
  )
}
