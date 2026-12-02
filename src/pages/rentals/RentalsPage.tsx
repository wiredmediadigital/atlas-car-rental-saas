import { Download, FileSignature, Filter, Plus, SearchX, ShieldQuestion } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, ButtonLink, Card, EmptyState, ListPagination, PageHeader } from '@/components/ui'
import {
  RENTAL_SORTS,
  type RentalDeskView,
  type RentalPaymentFilter,
  type RentalSort,
  deskViewFilter,
  fetchRentalsForExport,
  isRentalDeskView,
} from '@/features/rentals/api'
import {
  isRentalDepositFilter,
  shouldWidenStatusForDeposits,
  DEPOSIT_FILTER_LABELS,
  type RentalDepositFilter,
} from '@/features/rentals/deposit-board'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { exportRentals } from '@/features/rentals/export'
import { RentalCardList } from '@/features/rentals/components/RentalCardList'
import { RentalSummary } from '@/features/rentals/components/RentalSummary'
import { RentalTable } from '@/features/rentals/components/RentalTable'
import { RentalToolbar, type RentalFilters } from '@/features/rentals/components/RentalToolbar'
import { DepositSummarySection } from '@/features/rentals/components/DepositSummarySection'
import {
  useAgencyHasRentals,
  useDepositSummary,
  useRentalList,
  useRentalSummary,
} from '@/features/rentals/queries'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { addDaysInTimeZone, startOfDayInTimeZone } from '@/lib/datetime/timezone'

const STATUS_VALUES: readonly string[] = [
  'draft',
  'reserved',
  'active',
  'completed',
  'cancelled',
  'live',
  'all',
]

/** The words the file uses for what it is showing. */
const STATUS_LABELS: Readonly<Record<string, string>> = {
  live: 'Live rentals (draft, reserved, active)',
  all: 'All rentals',
  draft: 'Drafts',
  reserved: 'Reservations',
  active: 'Active rentals',
  completed: 'Completed rentals',
  cancelled: 'Cancelled rentals',
}

const DESK_VIEW_LABELS: Readonly<Record<RentalDeskView, string>> = {
  collecting: 'Collecting today',
  returning: 'Returning today',
  overdue: 'Overdue',
  outstanding: 'Outstanding balance',
}

function isRentalSort(value: string): value is RentalSort {
  return value in RENTAL_SORTS
}

/**
 * The rentals board.
 *
 * Filters live in the URL rather than in component state, so a filtered view can
 * be bookmarked, reloaded and sent to a colleague — which is what people do with
 * "everything due back today".
 *
 * THE CONTROLS ARE ALWAYS RENDERED. They used to appear only once the page had
 * rentals to describe, which reads as tidiness and is a trap: an agency whose
 * contracts are all completed saw an empty board with no filters, no status
 * selector and no way to ask for anything else. The one control that would
 * have got them out was the one hidden by there being nothing on screen.
 *
 * Only the results region changes. It has six distinct empty answers, because
 * "nothing here" is six different situations with six different ways out, and
 * a single message that fits all of them fits none of them.
 */
export function RentalsPage() {
  const organization = useOrganization()
  const canCreate = usePermission('rentals.create')
  const [searchParams, setSearchParams] = useSearchParams()
  const [now] = useState(() => new Date())

  // The agency's day, not the browser's.
  const day = useMemo(() => {
    const start = startOfDayInTimeZone(now, organization.time_zone)
    return {
      start: start.toISOString(),
      end: addDaysInTimeZone(start, organization.time_zone, 1).toISOString(),
    }
  }, [now, organization.time_zone])

  const tile = searchParams.get('view') ?? ''
  const activeTile: RentalDeskView | null = isRentalDeskView(tile) ? tile : null

  /*
   * Whether the desk CHOSE a status, as opposed to being handed the default.
   * A deposit question widens the default to every status, because a deposit
   * outlives the hire — but an explicit choice always wins.
   */
  const statusWasChosen = searchParams.has('status')

  const filters: RentalFilters = useMemo(() => {
    const sort = searchParams.get('sort') ?? 'starting'
    const status = searchParams.get('status') ?? 'live'
    const payment = searchParams.get('payment') ?? 'any'
    const deposit = searchParams.get('deposit') ?? 'all'

    return {
      search: searchParams.get('q') ?? '',
      sort: isRentalSort(sort) ? sort : 'starting',
      status: STATUS_VALUES.includes(status) ? (status as RentalFilters['status']) : 'live',
      payment: ['any', 'outstanding', 'settled'].includes(payment)
        ? (payment as RentalPaymentFilter)
        : 'any',
      deposit: isRentalDepositFilter(deposit) ? deposit : 'all',
      overdueOnly: searchParams.get('overdue') === '1',
    }
  }, [searchParams])

  const statusWidened = shouldWidenStatusForDeposits(filters.deposit, statusWasChosen)
  const effectiveStatus = statusWidened ? 'all' : filters.status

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

  const handleFilterChange = useCallback(
    (patch: Partial<RentalFilters>) => {
      updateParams((params) => {
        // A hand-set filter replaces whichever summary tile was selected;
        // leaving both on would show a result neither of them describes.
        params.delete('view')

        if (patch.search !== undefined) {
          if (patch.search === '') params.delete('q')
          else params.set('q', patch.search)
        }
        if (patch.sort !== undefined) {
          if (patch.sort === 'starting') params.delete('sort')
          else params.set('sort', patch.sort)
        }
        if (patch.status !== undefined) {
          // Written even when it equals the default: choosing "Open contracts"
          // by hand is how the desk narrows a widened deposit view back down,
          // and dropping the parameter would silently widen it again.
          params.set('status', patch.status)
        }
        if (patch.payment !== undefined) {
          if (patch.payment === 'any') params.delete('payment')
          else params.set('payment', patch.payment)
        }
        if (patch.deposit !== undefined) {
          if (patch.deposit === 'all') params.delete('deposit')
          else params.set('deposit', patch.deposit)
        }
        if (patch.overdueOnly !== undefined) {
          if (patch.overdueOnly) params.set('overdue', '1')
          else params.delete('overdue')
        }
      })
    },
    [updateParams],
  )

  const selectDeposit = useCallback(
    (next: RentalDepositFilter) => {
      updateParams((params) => {
        params.delete('view')
        if (next === 'all') params.delete('deposit')
        else params.set('deposit', next)
      })
    },
    [updateParams],
  )

  /**
   * Drops the deposit condition and nothing else.
   *
   * Not `selectDeposit('all')`: choosing a condition clears the desk view
   * tile, because a tile states its own statuses and the two would describe
   * different sets. Clearing is the opposite move — the desk is putting one
   * question down, not asking another — so the search, the status, the
   * payment state and the tile all stay exactly as they were.
   *
   * The contract status returns to its default on its own: it was never
   * stored while the deposit filter was widening it, so removing the deposit
   * parameter is all it takes to get the open-contracts default back.
   */
  const clearDepositFilter = useCallback(() => {
    updateParams((params) => params.delete('deposit'))
  }, [updateParams])

  const selectTile = useCallback(
    (next: RentalDeskView) => {
      updateParams((params) => {
        params.set('view', next)
        params.delete('status')
        params.delete('payment')
        params.delete('overdue')
      })
    },
    [updateParams],
  )

  const clearTile = useCallback(() => {
    updateParams((params) => params.delete('view'))
  }, [updateParams])

  const clearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true })
  }, [setSearchParams])

  /** Every status, no other filter. The way out of an empty default view. */
  const showEverything = useCallback(() => {
    setSearchParams(new URLSearchParams({ status: 'all' }), { replace: true })
  }, [setSearchParams])

  // A summary tile is a saved query, and the definition of each one lives with
  // the counts it has to agree with rather than being restated here.
  const tileQuery = useMemo(
    () => (activeTile === null ? null : deskViewFilter(activeTile, day)),
    [activeTile, day],
  )

  /*
   * One definition of "what is on screen", used by the list and by the export.
   *
   * Written out here rather than inline in useRentalList so the export cannot
   * drift from the page it was started from — a spreadsheet that quietly
   * contains a different set of rows than the screen is the failure that makes
   * somebody stop trusting every export they are given afterwards.
   */
  const currentFilter = useMemo(
    () => ({
      search: filters.search,
      sort: filters.sort,
      deposit: filters.deposit,
      ...(tileQuery ?? {
        status: effectiveStatus,
        payment: filters.payment,
        overdueOnly: filters.overdueOnly,
      }),
    }),
    [
      filters.search,
      filters.sort,
      filters.deposit,
      filters.payment,
      filters.overdueOnly,
      effectiveStatus,
      tileQuery,
    ],
  )

  const listQuery = useRentalList({ ...currentFilter, page })
  const summaryQuery = useRentalSummary(day.start, day.end)
  const depositSummaryQuery = useDepositSummary()

  const rentals = listQuery.data?.rows ?? []
  const total = listQuery.data?.total ?? 0
  const pageCount = listQuery.data?.pageCount ?? 1

  const isResultEmpty = !listQuery.isPending && !listQuery.isError && rentals.length === 0
  // Only asked when the answer can change what the screen says.
  const anyRentalsQuery = useAgencyHasRentals(isResultEmpty)

  /*
   * Filters the desk SET, not scopes the page is running under.
   *
   * `filters.status` is the stored choice, which is absent while a deposit
   * filter is widening the default — so a widened status adds nothing here.
   * Counting it would report two filters to somebody who set one, and send
   * them looking for a second they never chose.
   */
  const activeFilterCount =
    (filters.status !== 'live' ? 1 : 0) +
    (filters.payment !== 'any' ? 1 : 0) +
    (filters.deposit !== 'all' ? 1 : 0) +
    (filters.overdueOnly ? 1 : 0)

  const isFiltered = activeFilterCount > 0 || filters.search.length > 0 || activeTile !== null

  /** What the file will say it is showing. The same words the toolbar uses. */
  const filterLabel = useMemo(() => {
    const parts: string[] = []
    if (activeTile) parts.push(DESK_VIEW_LABELS[activeTile])
    else parts.push(STATUS_LABELS[effectiveStatus] ?? effectiveStatus)
    if (filters.payment !== 'any') parts.push(`payment: ${filters.payment}`)
    if (filters.deposit !== 'all') parts.push(`deposit: ${DEPOSIT_FILTER_LABELS[filters.deposit]}`)
    if (filters.overdueOnly) parts.push('overdue only')
    if (filters.search) parts.push(`search: ${filters.search}`)
    return parts.join(' · ')
  }, [
    activeTile,
    effectiveStatus,
    filters.payment,
    filters.deposit,
    filters.overdueOnly,
    filters.search,
  ])

  /**
   * Taking the rental book out of the product.
   *
   * Offered to anyone who may READ rentals, and deliberately not gated on the
   * subscription: an agency whose records have gone read-only is exactly the
   * agency most likely to need this, and a read-only state with no way to take
   * the data out would be a worse promise than the one the wind-down makes.
   */
  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchRentalsForExport({ ...currentFilter, organizationId: organization.id }),
      [currentFilter, organization.id],
    ),
    build: exportRentals,
    filterLabel,
    noun: 'rentals',
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rentals"
        eyebrow="Operations"
        description={`Every contract ${organization.name} is running, and what each one needs next.`}
        actions={
          <>
            <Button
              variant="secondary"
              leadingIcon={<Download />}
              onClick={() => void exportNow()}
              isLoading={isExporting}
              /*
               * Nothing in this view to put in a file. Not "the agency has no
               * rentals" — that is a different and recoverable thing, and the
               * control stays reachable so widening the view re-enables it.
               */
              disabled={isExporting || total === 0}
            >
              Export
            </Button>
            {canCreate ? (
              <ButtonLink variant="primary" leadingIcon={<Plus />} to={paths.rentalNew}>
                New rental
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {/* Always rendered, whatever the results region is about to say. */}
      <RentalSummary
        summary={summaryQuery.data}
        isLoading={summaryQuery.isPending}
        active={activeTile}
        onSelect={selectTile}
        onClear={clearTile}
      />

      <DepositSummarySection
        rows={depositSummaryQuery.data}
        isLoading={depositSummaryQuery.isPending}
        error={depositSummaryQuery.error}
        locale={organization.locale}
        active={filters.deposit}
        onSelect={selectDeposit}
        onClearFilter={clearDepositFilter}
        onRetry={() => void depositSummaryQuery.refetch()}
      />

      <RentalToolbar
        filters={filters}
        onChange={handleFilterChange}
        activeFilterCount={activeFilterCount}
        onClearAll={clearAll}
        effectiveStatus={effectiveStatus}
        statusWidenedForDeposits={statusWidened}
      />

      <Card className="overflow-hidden">
        {listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : listQuery.isPending ? (
          <>
            <RentalTable
              rentals={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              isLoading
            />
            <RentalCardList
              rentals={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              isLoading
            />
          </>
        ) : rentals.length === 0 ? (
          <RentalsEmptyState
            isFiltered={isFiltered}
            hasSearch={filters.search.length > 0}
            depositFilter={filters.deposit}
            hasOtherFilters={
              activeFilterCount > 1 || filters.search.length > 0 || activeTile !== null
            }
            onClearDepositFilter={clearDepositFilter}
            agencyRentalCount={anyRentalsQuery.data}
            isCountPending={anyRentalsQuery.isPending}
            isCountError={anyRentalsQuery.isError}
            canCreate={canCreate}
            onClearFilters={clearAll}
            onShowEverything={showEverything}
          />
        ) : (
          <>
            <RentalTable
              rentals={rentals}
              locale={organization.locale}
              timeZone={organization.time_zone}
            />
            <RentalCardList
              rentals={rentals}
              locale={organization.locale}
              timeZone={organization.time_zone}
            />
          </>
        )}

        <ListPagination
          page={page}
          pageCount={pageCount}
          total={total}
          noun="contract"
          onPageChange={(next) =>
            updateParams((params) => params.set('page', String(next)), { resetPage: false })
          }
        />
      </Card>
    </div>
  )
}

interface RentalsEmptyStateProps {
  isFiltered: boolean
  hasSearch: boolean
  depositFilter: RentalDepositFilter
  /** Whether anything other than the deposit condition is narrowing the view. */
  hasOtherFilters: boolean
  onClearDepositFilter: () => void
  agencyRentalCount: number | undefined
  isCountPending: boolean
  isCountError: boolean
  canCreate: boolean
  onClearFilters: () => void
  onShowEverything: () => void
}

/**
 * Six ways of having nothing to show, and the way out of each.
 *
 * The one that mattered most is the last: an agency whose contracts are all
 * completed, looking at the default open-contracts view. Telling that agency
 * to "write your first rental" is both wrong and a dead end — it has rentals,
 * and what it needs is one click that widens the view.
 */
function RentalsEmptyState({
  isFiltered,
  hasSearch,
  depositFilter,
  hasOtherFilters,
  onClearDepositFilter,
  agencyRentalCount,
  isCountPending,
  isCountError,
  canCreate,
  onClearFilters,
  onShowEverything,
}: RentalsEmptyStateProps) {
  // The agency's own history could not be read. Never guess past this: an
  // empty list plus a failed check is not evidence of an empty agency.
  if (isCountError) {
    return (
      <EmptyState
        icon={SearchX}
        title="Nothing matched, and the agency's history could not be read"
        description="The list came back empty, but the check for whether this agency has any rentals at all failed — so this may not be the whole picture."
        action={
          <Button variant="secondary" size="sm" onClick={onShowEverything}>
            View all rentals
          </Button>
        }
      />
    )
  }

  if (isCountPending) {
    return (
      <EmptyState
        icon={SearchX}
        title="Nothing in this view"
        description="Checking whether this agency has rentals under other filters…"
      />
    )
  }

  // An agency that has never written a contract.
  if ((agencyRentalCount ?? 0) === 0) {
    return (
      <EmptyState
        icon={FileSignature}
        title="Write your first rental contract"
        description="Pick the dates, choose a vehicle that is free, name the renter and their driver, and the contract, its pricing and its paperwork follow from there."
        action={
          canCreate ? (
            <ButtonLink variant="primary" to={paths.rentalNew}>
              New rental
            </ButtonLink>
          ) : (
            <p className="text-ink-subtle text-[0.8125rem]">
              Ask a manager or administrator to open a contract.
            </p>
          )
        }
      />
    )
  }

  const count = agencyRentalCount ?? 0
  const history = `${count} ${count === 1 ? 'contract' : 'contracts'}`

  // A deposit question with no answer in it.
  if (depositFilter !== 'all') {
    return (
      <EmptyState
        icon={ShieldQuestion}
        title={`No contract matches “${DEPOSIT_FILTER_LABELS[depositFilter]}”`}
        description={`This agency has ${history}, and none is in that deposit state under the rest of this view. The totals above cover every contract, so a figure there with nothing here means something else on this page is narrowing it.`}
        action={
          /*
           * Two ways out, and they are not the same one.
           *
           * The deposit condition is usually the narrow one and the rest of
           * the view is worth keeping, so dropping it alone comes first.
           * Clearing everything is offered beside it only when there IS
           * anything else to clear — otherwise the two buttons would do the
           * same thing under different names.
           */
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClearDepositFilter}>
              Clear deposit filter
            </Button>
            {hasOtherFilters ? (
              <Button variant="ghost" size="sm" onClick={onClearFilters}>
                Clear all filters
              </Button>
            ) : null}
          </div>
        }
      />
    )
  }

  // A search with no match.
  if (hasSearch) {
    return (
      <EmptyState
        icon={SearchX}
        title="No contract matches that search"
        description={`Nothing in this agency's ${history} matches the term under the filters currently set. Contract number, renter name and registration plate are all searched.`}
        action={
          <Button variant="secondary" size="sm" onClick={onClearFilters}>
            Clear search and filters
          </Button>
        }
      />
    )
  }

  // Filters that exclude everything.
  if (isFiltered) {
    return (
      <EmptyState
        icon={Filter}
        title="No contract matches these filters"
        description={`This agency has ${history}. None of them matches every filter currently set.`}
        action={
          <Button variant="secondary" size="sm" onClick={onClearFilters}>
            Clear filters
          </Button>
        }
      />
    )
  }

  /*
   * History, but nothing open — the defect this empty state exists for.
   * Nothing is wrong: the default view simply does not cover this agency's
   * contracts, and until now the controls to change it were hidden by exactly
   * this situation.
   */
  return (
    <EmptyState
      icon={FileSignature}
      title="No open contracts right now"
      description={`Nothing is drafted, reserved or out with a customer. This agency has ${history} under other statuses — completed and cancelled contracts are not shown by default.`}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="secondary" size="sm" onClick={onShowEverything}>
            View all rentals
          </Button>
          {canCreate ? (
            <ButtonLink variant="primary" size="sm" to={paths.rentalNew}>
              New rental
            </ButtonLink>
          ) : null}
        </div>
      }
    />
  )
}
