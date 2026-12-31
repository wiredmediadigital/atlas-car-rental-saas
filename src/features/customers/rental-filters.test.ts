import { describe, expect, it } from 'vitest'

import {
  CUSTOMER_RENTAL_FILTERS,
  EMPTY_RENTAL_QUERY,
  filterCustomerRentals,
  isCustomerRentalFilter,
  isNarrowed,
  matchesLifecycle,
  matchesSearch,
  type FilterableRental,
} from './rental-filters'

const rental = (over: Partial<FilterableRental> = {}): FilterableRental => ({
  reference: 'RNT-2026-00065',
  status: 'completed',
  returned_at: null,
  vehicle_make: 'Ford',
  vehicle_model: 'Focus',
  vehicle_plate: '241-D-1234',
  ...over,
})

describe('which lifecycle situation a contract is in', () => {
  it('keeps everything under Every contract', () => {
    for (const status of ['draft', 'reserved', 'active', 'completed', 'cancelled'] as const) {
      expect(matchesLifecycle(rental({ status }), 'all')).toBe(true)
    }
  })

  /*
   * Section 5.4 names six situations against five statuses. `active` is two
   * of them, and the product already distinguishes them from `returned_at`.
   */
  it('calls an active hire with no recorded return Out', () => {
    const out = rental({ status: 'active', returned_at: null })

    expect(matchesLifecycle(out, 'out')).toBe(true)
    expect(matchesLifecycle(out, 'returned')).toBe(false)
  })

  it('calls an active hire with a recorded return Returned', () => {
    const back = rental({ status: 'active', returned_at: '2026-12-20T09:00:00Z' })

    expect(matchesLifecycle(back, 'returned')).toBe(true)
    expect(matchesLifecycle(back, 'out')).toBe(false)
  })

  it('keeps a draft quotation out of every confirmed filter', () => {
    const draft = rental({ status: 'draft' })

    for (const filter of ['reserved', 'out', 'returned', 'completed', 'cancelled'] as const) {
      expect(matchesLifecycle(draft, filter)).toBe(false)
    }
    expect(matchesLifecycle(draft, 'draft')).toBe(true)
  })

  it('keeps a cancelled booking findable rather than hiding it', () => {
    expect(matchesLifecycle(rental({ status: 'cancelled' }), 'cancelled')).toBe(true)
  })

  it('offers one filter for each of the six situations, plus everything', () => {
    expect(CUSTOMER_RENTAL_FILTERS.map(([value]) => value)).toEqual([
      'all',
      'draft',
      'reserved',
      'out',
      'returned',
      'completed',
      'cancelled',
    ])
  })

  it('recognises its own filter values and refuses anything else', () => {
    expect(isCustomerRentalFilter('returned')).toBe(true)
    expect(isCustomerRentalFilter('active')).toBe(false)
    expect(isCustomerRentalFilter(null)).toBe(false)
  })
})

describe('what somebody at a desk can type to find a contract', () => {
  it('matches part of a reference, in any case', () => {
    expect(matchesSearch(rental(), '00065')).toBe(true)
    expect(matchesSearch(rental(), 'rnt-2026')).toBe(true)
    expect(matchesSearch(rental(), '00066')).toBe(false)
  })

  it('matches the make or the model on its own', () => {
    expect(matchesSearch(rental(), 'ford')).toBe(true)
    expect(matchesSearch(rental(), 'focus')).toBe(true)
  })

  it('matches make and model together, which neither field contains', () => {
    expect(matchesSearch(rental(), 'ford focus')).toBe(true)
  })

  it('matches the registration plate', () => {
    expect(matchesSearch(rental(), 'd-1234')).toBe(true)
  })

  it('treats an empty or blank term as no search at all', () => {
    expect(matchesSearch(rental(), '')).toBe(true)
    expect(matchesSearch(rental(), '   ')).toBe(true)
  })

  it('does not fall over on a contract with no vehicle details recorded', () => {
    const bare = rental({ vehicle_make: null, vehicle_model: null, vehicle_plate: null })

    expect(matchesSearch(bare, 'ford')).toBe(false)
    expect(matchesSearch(bare, '00065')).toBe(true)
  })
})

describe('both conditions together', () => {
  const rentals = [
    rental({ reference: 'RNT-A', status: 'draft', vehicle_make: 'Ford', vehicle_model: 'Focus' }),
    rental({ reference: 'RNT-B', status: 'reserved', vehicle_make: 'Seat', vehicle_model: 'Leon' }),
    rental({
      reference: 'RNT-C',
      status: 'active',
      returned_at: null,
      vehicle_make: 'Ford',
      vehicle_model: 'Kuga',
    }),
    rental({
      reference: 'RNT-D',
      status: 'active',
      returned_at: '2026-12-01T09:00:00Z',
      vehicle_make: 'Ford',
      vehicle_model: 'Puma',
    }),
  ]

  it('applies the search and the filter at once', () => {
    const found = filterCustomerRentals(rentals, { search: 'ford', lifecycle: 'out' })

    expect(found.map((row) => row.reference)).toEqual(['RNT-C'])
  })

  it('returns everything when nothing is asked for', () => {
    expect(filterCustomerRentals(rentals, EMPTY_RENTAL_QUERY)).toHaveLength(4)
  })

  it('keeps the order it was given rather than re-sorting', () => {
    const found = filterCustomerRentals(rentals, { search: 'ford', lifecycle: 'all' })

    expect(found.map((row) => row.reference)).toEqual(['RNT-A', 'RNT-C', 'RNT-D'])
  })

  it('knows whether anything is narrowing the list', () => {
    expect(isNarrowed(EMPTY_RENTAL_QUERY)).toBe(false)
    expect(isNarrowed({ search: '  ', lifecycle: 'all' })).toBe(false)
    expect(isNarrowed({ search: 'ford', lifecycle: 'all' })).toBe(true)
    expect(isNarrowed({ search: '', lifecycle: 'cancelled' })).toBe(true)
  })
})
