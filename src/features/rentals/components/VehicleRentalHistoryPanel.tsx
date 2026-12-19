import { CalendarClock, FilterX } from 'lucide-react'
import { useCallback, useState } from 'react'

import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, Card, CardBody, CardHeader, EmptyState, ListPagination } from '@/components/ui'

import { useRentalList } from '../queries'
import {
  DEFAULT_VEHICLE_HISTORY_FILTERS,
  isVehicleHistoryFiltered,
  vehicleHistoryDescription,
  vehicleRentalHistoryQuery,
  type VehicleRentalHistoryFilters as Filters,
} from '../vehicle-history'

import { VehicleRentalHistoryFilters } from './VehicleRentalHistoryFilters'
import { VehicleRentalHistoryCards, VehicleRentalHistoryTable } from './VehicleRentalHistoryTable'

export interface VehicleRentalHistoryPanelProps {
  vehicleId: string
  locale: string
  timeZone: string
  /**
   * Every contract recorded against this vehicle, whatever the filters.
   *
   * The same figure the Rentals tab carries, from `public.vehicle_usage()`,
   * passed in rather than counted again here: one number read once cannot
   * disagree with itself, and a tab that says 7 above a panel that says 6 is
   * the kind of discrepancy that costs more trust than the panel earns.
   */
  totalAccessible: number | null
  currentRentalId?: string | null
  nextRentalId?: string | null
}

/**
 * Every contract this vehicle has been on, not just the ones still ahead of it.
 *
 * The Rentals tab used to carry the current and next booking and a sentence
 * saying how many contracts existed — so a car that had just come back showed
 * "No contracts booked" above "1 contract references this vehicle", with no
 * way to find out which. A count is not a history, and a history that
 * disappears the moment a car is free is not a record.
 *
 * The rows come from the same board the Contracts list reads, filtered to this
 * vehicle, counted exactly and paged by the server. Nothing is computed here:
 * the total, the balance and the payment state are the database's own figures,
 * and the contract number opens the contract page that already exists.
 */
export function VehicleRentalHistoryPanel({
  vehicleId,
  locale,
  timeZone,
  totalAccessible,
  currentRentalId,
  nextRentalId,
}: VehicleRentalHistoryPanelProps) {
  const [filters, setFilters] = useState<Filters>(DEFAULT_VEHICLE_HISTORY_FILTERS)

  const change = useCallback((patch: Partial<Filters>) => {
    // Any change to what is being asked for returns to the first page, unless
    // the change IS the page: page 4 of a narrower result is usually empty,
    // and an empty page with no way to tell why is worse than no filter.
    setFilters((current) => ({ ...current, page: 1, ...patch }))
  }, [])

  const clearAll = useCallback(() => setFilters(DEFAULT_VEHICLE_HISTORY_FILTERS), [])

  const query = useRentalList(vehicleRentalHistoryQuery(vehicleId, filters))
  const page = query.data
  const rows = page?.rows ?? []
  const isFiltered = isVehicleHistoryFiltered(filters)

  const header = (
    <CardHeader
      title="Rental history"
      description={vehicleHistoryDescription(totalAccessible, page?.total ?? null, isFiltered)}
    />
  )

  if (query.isError) {
    return (
      <Card>
        {header}
        <ErrorState
          title="This vehicle’s contracts could not be loaded"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </Card>
    )
  }

  return (
    <Card>
      {header}

      <CardBody className="pb-3">
        <VehicleRentalHistoryFilters filters={filters} onChange={change} onClearAll={clearAll} />
      </CardBody>

      {query.isPending ? (
        <>
          <VehicleRentalHistoryTable rentals={[]} locale={locale} timeZone={timeZone} isLoading />
          <VehicleRentalHistoryCards rentals={[]} locale={locale} timeZone={timeZone} isLoading />
        </>
      ) : rows.length === 0 ? (
        isFiltered ? (
          <EmptyState
            size="sm"
            icon={FilterX}
            title="No contracts match these filters"
            description="Widen the dates, choose another status, or clear the search to see the rest of this vehicle’s history."
            action={
              <Button variant="secondary" size="sm" onClick={clearAll}>
                Show the whole history
              </Button>
            }
          />
        ) : (
          <EmptyState
            size="sm"
            icon={CalendarClock}
            title="No contracts yet"
            description="Nothing has ever been booked on this vehicle. Contracts written against it will be listed here, including completed and cancelled ones."
          />
        )
      ) : (
        <>
          <VehicleRentalHistoryTable
            rentals={rows}
            locale={locale}
            timeZone={timeZone}
            currentRentalId={currentRentalId}
            nextRentalId={nextRentalId}
          />
          <VehicleRentalHistoryCards
            rentals={rows}
            locale={locale}
            timeZone={timeZone}
            currentRentalId={currentRentalId}
            nextRentalId={nextRentalId}
          />
        </>
      )}

      {page ? (
        <ListPagination
          page={page.page}
          pageCount={page.pageCount}
          total={page.total}
          noun="contract"
          onPageChange={(next) => setFilters((current) => ({ ...current, page: next }))}
        />
      ) : null}
    </Card>
  )
}
