import { beforeEach, describe, expect, it, vi } from 'vitest'

interface AvailabilityArgs {
  p_organization_id: string
  p_from: string
  p_to: string
  p_exclude_rental_id: string | null
}

const rpc = vi.hoisted(() =>
  vi.fn<(fn: string, args: Record<string, unknown>) => Promise<unknown>>(),
)

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({ rpc }),
}))

const { fetchAvailableVehicleIds } = await import('./api')
const { fetchAvailableVehicles } = await import('@/features/calendar/api')

/**
 * RC-UAT-013 — one availability engine, called the same way by both screens.
 *
 * Owner UAT saw the Honda Civic in the Fleet Economy filter and not in the
 * Calendar availability search. The dates the reservation selector was asked
 * about were not captured, so that difference is not a confirmed defect — and
 * the thing actually worth asserting is not one car on one afternoon but that
 * the two screens cannot answer differently for the same question.
 *
 * They cannot, because there is nothing to disagree. Both call
 * `vehicles_available_between`, which is the function the exclusion
 * constraint backs, with the same parameter names and the same values. The
 * category filter is applied to what came back and never instead of it, which
 * is asserted in `components/category-filters.test.tsx`.
 *
 * A second availability algorithm would be a slow, quiet disaster: two
 * answers, and the one on screen would be the one staff believed. This test
 * is cheap and exists so adding one is a failing test rather than a
 * discovery.
 */

const FROM = '2026-12-29T09:00:00.000Z'
const TO = '2027-01-01T09:00:00.000Z'

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: ['vehicle-1'], error: null })
})

describe('both screens ask the same question', () => {
  it('calls one function, with the same arguments, from either side', async () => {
    await fetchAvailableVehicleIds('org-1', FROM, TO)
    const fromReservation = rpc.mock.calls[0]

    rpc.mockClear()
    await fetchAvailableVehicles('org-1', FROM, TO)
    const fromCalendar = rpc.mock.calls[0]

    expect(fromReservation).toEqual(fromCalendar)
    expect(fromReservation![0]).toBe('vehicles_available_between')
    expect(fromReservation![1]).toEqual({
      p_organization_id: 'org-1',
      p_from: FROM,
      p_to: TO,
      p_exclude_rental_id: null,
    })
  })

  it('carries an excluded rental identically, so editing a hire keeps its own car', async () => {
    await fetchAvailableVehicleIds('org-1', FROM, TO, 'rental-7')
    const fromReservation = rpc.mock.calls[0]

    rpc.mockClear()
    await fetchAvailableVehicles('org-1', FROM, TO, 'rental-7')

    expect(rpc.mock.calls[0]).toEqual(fromReservation)
    expect((fromReservation![1] as unknown as AvailabilityArgs).p_exclude_rental_id).toBe(
      'rental-7',
    )
  })

  it('returns exactly what the database returned, filtering nothing on the way', async () => {
    rpc.mockResolvedValue({ data: ['a', 'b', 'c'], error: null })

    expect(await fetchAvailableVehicleIds('org-1', FROM, TO)).toEqual(['a', 'b', 'c'])
    expect(await fetchAvailableVehicles('org-1', FROM, TO)).toEqual(['a', 'b', 'c'])
  })

  it('answers an empty list as empty, and never as everything', async () => {
    rpc.mockResolvedValue({ data: null, error: null })

    // A null answer is "nothing is free", not "the filter is off".
    expect(await fetchAvailableVehicleIds('org-1', FROM, TO)).toEqual([])
    expect(await fetchAvailableVehicles('org-1', FROM, TO)).toEqual([])
  })

  it('refuses rather than guessing when the database refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } })

    await expect(fetchAvailableVehicleIds('org-1', FROM, TO)).rejects.toThrow()
    await expect(fetchAvailableVehicles('org-1', FROM, TO)).rejects.toThrow()
  })
})
