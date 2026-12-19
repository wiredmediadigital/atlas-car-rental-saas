import { describe, expect, it } from 'vitest'

import {
  DEFAULT_VEHICLE_HISTORY_FILTERS,
  VEHICLE_HISTORY_PAGE_SIZE,
  countActiveVehicleHistoryFilters,
  exclusiveDayAfter,
  isVehicleHistoryFiltered,
  vehicleHistoryDescription,
  vehicleRentalHistoryQuery,
} from './vehicle-history'

/**
 * What a vehicle's history asks the database for.
 *
 * These are the assertions that keep the panel honest about its own scope: it
 * asks for one vehicle, for every status, newest first, one page at a time.
 * Each of those was wrong in the screen this replaces — which showed only the
 * current and next commitment and called the rest a number.
 */

const VEHICLE = 'vehicle-1'

describe('the default view of a vehicle’s history', () => {
  it('asks for every status, not only the open ones', () => {
    // The board defaults to `live` — draft, reserved, active. A history that
    // inherited that default would hide every completed contract, which is
    // exactly the defect this panel exists to close.
    expect(DEFAULT_VEHICLE_HISTORY_FILTERS.status).toBe('all')
    expect(vehicleRentalHistoryQuery(VEHICLE, DEFAULT_VEHICLE_HISTORY_FILTERS).status).toBe('all')
  })

  it('scopes the query to the vehicle and orders it newest first', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, DEFAULT_VEHICLE_HISTORY_FILTERS)

    expect(query.vehicleId).toBe(VEHICLE)
    expect(query.sort).toBe('starting_desc')
  })

  it('asks for one bounded page rather than the whole history', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, DEFAULT_VEHICLE_HISTORY_FILTERS)

    expect(query.page).toBe(1)
    expect(query.pageSize).toBe(VEHICLE_HISTORY_PAGE_SIZE)
  })

  it('counts no active filters and reports itself unfiltered', () => {
    expect(countActiveVehicleHistoryFilters(DEFAULT_VEHICLE_HISTORY_FILTERS)).toBe(0)
    expect(isVehicleHistoryFiltered(DEFAULT_VEHICLE_HISTORY_FILTERS)).toBe(false)
  })

  it('sends no search, and no date bounds, when none were asked for', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, DEFAULT_VEHICLE_HISTORY_FILTERS)

    expect(query.search).toBeUndefined()
    expect(query.startsFrom).toBeUndefined()
    expect(query.startsBefore).toBeUndefined()
  })
})

describe('searching and filtering a vehicle’s history', () => {
  it('passes a contract number or renter name through as the board’s search', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      search: '  R-0004  ',
    })

    expect(query.search).toBe('R-0004')
  })

  it('treats whitespace as no search at all', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      search: '   ',
    })

    expect(query.search).toBeUndefined()
    expect(
      countActiveVehicleHistoryFilters({ ...DEFAULT_VEHICLE_HISTORY_FILTERS, search: '  ' }),
    ).toBe(0)
  })

  it('narrows to one canonical status', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      status: 'cancelled',
    })

    expect(query.status).toBe('cancelled')
  })

  it('counts each narrowing filter once', () => {
    expect(
      countActiveVehicleHistoryFilters({
        search: 'R-1',
        status: 'completed',
        from: '2026-01-01',
        to: '2026-03-31',
        page: 2,
      }),
    ).toBe(4)
  })

  it('does not count the page as a filter', () => {
    expect(countActiveVehicleHistoryFilters({ ...DEFAULT_VEHICLE_HISTORY_FILTERS, page: 7 })).toBe(
      0,
    )
  })
})

describe('the date range', () => {
  it('bounds the scheduled collection from the chosen day', () => {
    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      from: '2026-02-01',
    })

    expect(query.startsFrom).toBe('2026-02-01')
  })

  it('includes everything that happened during the final day', () => {
    // The bound the board applies is exclusive, so the upper bound has to be
    // the day AFTER. A bare date would stop at midnight and drop every
    // contract collected during the day the person actually asked for.
    expect(exclusiveDayAfter('2026-03-31')).toBe('2026-04-01T00:00:00.000Z')

    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      to: '2026-03-31',
    })
    expect(query.startsBefore).toBe('2026-04-01T00:00:00.000Z')
  })

  it('crosses a month and a year end without arithmetic of its own', () => {
    expect(exclusiveDayAfter('2026-12-31')).toBe('2027-01-01T00:00:00.000Z')
    expect(exclusiveDayAfter('2028-02-28')).toBe('2028-02-29T00:00:00.000Z')
  })

  it('refuses to invent a bound from a value it cannot read', () => {
    expect(exclusiveDayAfter('')).toBeUndefined()
    expect(exclusiveDayAfter('31/03/2026')).toBeUndefined()

    const query = vehicleRentalHistoryQuery(VEHICLE, {
      ...DEFAULT_VEHICLE_HISTORY_FILTERS,
      to: 'not-a-date',
    })
    expect(query.startsBefore).toBeUndefined()
  })
})

describe('paging', () => {
  it('passes the requested page through', () => {
    expect(
      vehicleRentalHistoryQuery(VEHICLE, { ...DEFAULT_VEHICLE_HISTORY_FILTERS, page: 3 }).page,
    ).toBe(3)
  })

  it('never asks for a page before the first', () => {
    expect(
      vehicleRentalHistoryQuery(VEHICLE, { ...DEFAULT_VEHICLE_HISTORY_FILTERS, page: 0 }).page,
    ).toBe(1)
  })
})

describe('what the panel says it is showing', () => {
  it('names the whole accessible history when nothing is filtered', () => {
    expect(vehicleHistoryDescription(7, 7, false)).toContain('7 in all')
  })

  it('separates the filtered figure from the whole one', () => {
    expect(vehicleHistoryDescription(7, 2, true)).toBe('2 of 7 contracts match these filters.')
  })

  it('does not pass the filtered figure off as the whole history', () => {
    // The count is still loading or could not be read. Answering "how many are
    // there" with "as many as you can see" is how a history looks complete
    // when it is not.
    expect(vehicleHistoryDescription(null, 2, true)).toBe('2 contracts match these filters.')
    expect(vehicleHistoryDescription(null, 2, false)).toBe(
      'Every contract recorded against this vehicle.',
    )
  })

  it('says plainly that a vehicle has never been booked', () => {
    expect(vehicleHistoryDescription(0, 0, false)).toBe(
      'Nothing has been booked on this vehicle yet.',
    )
  })

  it('agrees with itself about one contract', () => {
    expect(vehicleHistoryDescription(1, 1, true)).toBe('1 of 1 contract matches these filters.')
  })
})
