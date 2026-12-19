import type { RentalQuery, RentalStatusFilter } from './api'

/**
 * The rental history of one vehicle, expressed as a query over the rental board.
 *
 * ASSOCIATION. A contract belongs to a vehicle when `rentals.vehicle_id` names
 * it. That is the same predicate `public.vehicle_usage()` counts for the tab,
 * and the same one the Contracts list already filters by, so the count beside
 * the tab, the total in the panel header and the rows in the table are three
 * readings of one fact rather than three opinions about it.
 *
 * It is deliberately NOT a second definition of "which contracts used this
 * car". `public.rental_vehicle_assignments` records the operational assignment
 * trail, but it is populated only for rentals that existed at the 2026-11-17
 * backfill and for agencies that have switched the assignment lifecycle on —
 * it is off by default since 20261128140000. Reading it here would make a
 * vehicle's history mean one thing for one agency and another for the next,
 * and a deduplicated, counted, paginated per-vehicle view of it would need a
 * database view or function that does not exist. The consequence is recorded
 * as a test rather than left to be discovered: see "moves a contract with its
 * vehicle when it is substituted before collection" in
 * `supabase/tests/vehicle-rental-history.test.ts`.
 *
 * Nothing here filters by organization: RLS does that. The organization id in
 * the query narrows a result, it does not guard one.
 */

/**
 * Rows per page.
 *
 * Ten rather than the board's twenty-five: this is a panel inside a tab on a
 * record page, not a page of its own, and a page long enough to scroll past
 * the filters that produced it is a page nobody can re-filter.
 */
export const VEHICLE_HISTORY_PAGE_SIZE = 10

export interface VehicleRentalHistoryFilters {
  /** Contract number or customer name. Matched by the board's own search. */
  readonly search: string
  readonly status: RentalStatusFilter
  /** Inclusive lower bound on the scheduled collection, as `YYYY-MM-DD`. */
  readonly from: string
  /** Inclusive upper bound on the scheduled collection, as `YYYY-MM-DD`. */
  readonly to: string
  readonly page: number
}

/**
 * Everything, newest first.
 *
 * `all` rather than the board's `live`: a history whose default hides the
 * completed contracts is the defect this panel exists to close.
 */
export const DEFAULT_VEHICLE_HISTORY_FILTERS: VehicleRentalHistoryFilters = {
  search: '',
  status: 'all',
  from: '',
  to: '',
  page: 1,
}

/** How many filters are narrowing the list, for the badge on the Filters button. */
export function countActiveVehicleHistoryFilters(filters: VehicleRentalHistoryFilters): number {
  return (
    (filters.search.trim() !== '' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (filters.from !== '' ? 1 : 0) +
    (filters.to !== '' ? 1 : 0)
  )
}

/** True while the list is showing less than the whole history. */
export function isVehicleHistoryFiltered(filters: VehicleRentalHistoryFilters): boolean {
  return countActiveVehicleHistoryFilters(filters) > 0
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The exclusive upper bound for an inclusive `YYYY-MM-DD` day.
 *
 * `starts_at` is an instant, so the bare date would mean midnight and exclude
 * everything scheduled during the day the person asked for — reliably the day
 * they most wanted. The invoice ledger corrects the same thing by reaching to
 * the last millisecond; the day after midnight is the same window with no gap
 * in it at all, and the board's bound is already exclusive.
 *
 * Read in UTC, which is how PostgREST reads a bare date, rather than in the
 * agency's zone. An empty or malformed value returns undefined rather than an
 * invented bound: a filter that cannot be understood must not silently narrow
 * the list it was meant to narrow deliberately.
 */
export function exclusiveDayAfter(day: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined
  const midnight = Date.parse(`${day}T00:00:00.000Z`)
  if (Number.isNaN(midnight)) return undefined
  return new Date(midnight + DAY_MS).toISOString()
}

/**
 * One vehicle's history as a `fetchRentals` query.
 *
 * Built on the board the Contracts list already uses rather than a second
 * query of its own: the search escaping, the tenancy filter, the ordering and
 * the exact-count pagination are then the same code, and a contract that this
 * panel can open is by construction one the Contracts list would also show.
 */
export function vehicleRentalHistoryQuery(
  vehicleId: string,
  filters: VehicleRentalHistoryFilters,
): Omit<RentalQuery, 'organizationId'> {
  const search = filters.search.trim()
  const startsBefore = filters.to !== '' ? exclusiveDayAfter(filters.to) : undefined

  return {
    vehicleId,
    status: filters.status,
    // Newest first. `fetchRentals` adds the contract number as a tiebreaker,
    // so two contracts starting at the same instant keep a stable order
    // between pages instead of swapping and appearing twice.
    sort: 'starting_desc',
    page: Math.max(1, filters.page),
    pageSize: VEHICLE_HISTORY_PAGE_SIZE,
    ...(search !== '' ? { search } : {}),
    ...(filters.from !== '' ? { startsFrom: filters.from } : {}),
    ...(startsBefore ? { startsBefore } : {}),
  }
}

/**
 * What the panel says it is showing.
 *
 * Three different numbers get confused on a filtered list: how many contracts
 * the vehicle has, how many match what was asked for, and how many are on the
 * page. The page is the footer's job; these two are the header's, and they are
 * named separately rather than collapsed into one figure that is right in only
 * one of the two states.
 *
 * `totalAccessible` is null while the count is still loading or could not be
 * read. Nothing is invented from the filtered figure in that case: a list that
 * answers "how many are there" with "as many as you can currently see" is how
 * a history looks complete when it is not.
 */
export function vehicleHistoryDescription(
  totalAccessible: number | null,
  filteredTotal: number | null,
  isFiltered: boolean,
): string {
  if (isFiltered) {
    if (filteredTotal === null) return 'Contracts matching these filters.'
    if (totalAccessible === null) {
      return `${filteredTotal} ${filteredTotal === 1 ? 'contract matches' : 'contracts match'} these filters.`
    }
    return `${filteredTotal} of ${totalAccessible} ${totalAccessible === 1 ? 'contract matches' : 'contracts match'} these filters.`
  }

  if (totalAccessible === 0) return 'Nothing has been booked on this vehicle yet.'
  if (totalAccessible === null) return 'Every contract recorded against this vehicle.'

  return `Every contract recorded against this vehicle, ${totalAccessible} in all. The current and next booking above are listed here too.`
}
