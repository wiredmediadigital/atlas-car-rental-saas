import { RENTAL_STATUS_LABELS } from '@/features/rentals/lifecycle'
import type { RentalStatus } from '@/types/database'

/**
 * Finding one contract among a customer's contracts. RD-1, section 5.4.
 *
 * SEPARATE FROM THE PANEL ON PURPOSE. Deciding which rows a term matches is
 * the part worth proving, and proving it through a rendered list means
 * asserting on the DOM about something that is really a predicate.
 *
 * NOTHING HERE CALCULATES MONEY. These functions choose rows; they never
 * derive a figure, never sum anything and never look at an amount. The
 * contracts list and the financial reads stay the single authority for what a
 * customer owes -- section 5.4 is explicit that the workspace must not
 * introduce duplicate rental or financial calculations, and a filter that
 * silently excluded a row from a total would be exactly that.
 *
 * SIX LIFECYCLE SITUATIONS, FIVE STATUSES. `active` covers two different
 * operational situations and the product already distinguishes them
 * everywhere else: a vehicle that is out, and a vehicle that is back with the
 * paperwork still open. `rentalStateLabel` derives that from `returned_at`,
 * and so does this -- it adds no status and changes no lifecycle rule.
 */

export type CustomerRentalFilter =
  'all' | 'draft' | 'reserved' | 'out' | 'returned' | 'completed' | 'cancelled'

/** The subset of a contract row these predicates read. Nothing financial. */
export interface FilterableRental {
  reference: string
  status: RentalStatus
  returned_at: string | null
  vehicle_make: string | null
  vehicle_model: string | null
  vehicle_plate: string | null
}

export const CUSTOMER_RENTAL_FILTERS: readonly (readonly [CustomerRentalFilter, string])[] = [
  ['all', 'Every contract'],
  ['draft', `${RENTAL_STATUS_LABELS.draft} quotations`],
  ['reserved', RENTAL_STATUS_LABELS.reserved],
  // `active` without a recorded return. The label the badge uses is "Out".
  ['out', RENTAL_STATUS_LABELS.active],
  // `active` with one. Back, not yet closed.
  ['returned', 'Returned'],
  ['completed', RENTAL_STATUS_LABELS.completed],
  ['cancelled', RENTAL_STATUS_LABELS.cancelled],
] as const

export function isCustomerRentalFilter(value: unknown): value is CustomerRentalFilter {
  return CUSTOMER_RENTAL_FILTERS.some(([filter]) => filter === value)
}

/**
 * Whether a contract is in the lifecycle situation the reader asked for.
 *
 * A draft stays a draft here. Section 5.4 requires drafts to remain
 * distinguishable from confirmed obligations, which means a quotation must
 * never be swept into a filter that reads as a commitment.
 */
export function matchesLifecycle(rental: FilterableRental, filter: CustomerRentalFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'out':
      return rental.status === 'active' && rental.returned_at === null
    case 'returned':
      return rental.status === 'active' && rental.returned_at !== null
    // Listed rather than defaulted, so a sixth lifecycle filter added later
    // cannot quietly fall through to a status comparison that is wrong for it.
    case 'draft':
    case 'reserved':
    case 'completed':
    case 'cancelled':
      return rental.status === filter
  }
}

/**
 * Whether a contract answers to what somebody typed.
 *
 * Three things a person at a desk actually has in front of them: the
 * reference a customer read out, the car, and the plate. Matching is on
 * substrings and case-insensitive, because "00065" and "bmw" are what gets
 * typed, not a full reference in the right case.
 *
 * Make and model are also matched together, so "ford focus" finds a Ford
 * Focus even though neither field contains that string on its own.
 */
export function matchesSearch(rental: FilterableRental, term: string): boolean {
  const needle = term.trim().toLowerCase()
  if (needle === '') return true

  const make = rental.vehicle_make ?? ''
  const model = rental.vehicle_model ?? ''
  const haystacks = [
    rental.reference,
    make,
    model,
    `${make} ${model}`.trim(),
    rental.vehicle_plate ?? '',
  ]

  return haystacks.some((value) => value.toLowerCase().includes(needle))
}

export interface CustomerRentalQuery {
  search: string
  lifecycle: CustomerRentalFilter
}

export const EMPTY_RENTAL_QUERY: CustomerRentalQuery = { search: '', lifecycle: 'all' }

/** Both conditions, in the order the list is already in. Nothing is re-sorted. */
export function filterCustomerRentals<T extends FilterableRental>(
  rentals: readonly T[],
  query: CustomerRentalQuery,
): T[] {
  return rentals.filter(
    (rental) => matchesLifecycle(rental, query.lifecycle) && matchesSearch(rental, query.search),
  )
}

/** Whether anything is narrowing the list, for a "clear" control and a count. */
export function isNarrowed(query: CustomerRentalQuery): boolean {
  return query.search.trim() !== '' || query.lifecycle !== 'all'
}
