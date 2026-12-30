import { describe, expect, it } from 'vitest'

import { categoryArchiveBlockedReason } from './category-archive'

/**
 * RC-UAT-005 — the screen and the database say the same sentence.
 *
 * Owner UAT met "This category is still on 5 vehicle(s), so it cannot be
 * archived yet": the obstacle rather than the action, an undecided "(s)", and
 * a count that silently included retired vehicles the agency could not move.
 *
 * THESE STRINGS ARE DUPLICATED BY DESIGN, and that is the risk this file
 * exists for. `public.vehicle_category_archive` raises them and this builds
 * them, because a disabled button has to explain itself before the refusal
 * ever runs. Two copies drift. The sentences asserted here are the same
 * sentences asserted against the database in
 * `supabase/tests/vehicle-categories.test.ts`, so a change to one without the
 * other fails on one side or the other.
 */
describe('why archiving is blocked', () => {
  it('says nothing at all when the category is empty', () => {
    expect(categoryArchiveBlockedReason({ vehicle_count: 0, active_vehicle_count: 0 })).toBeNull()
  })

  it('names the action, in the singular, for one vehicle', () => {
    expect(categoryArchiveBlockedReason({ vehicle_count: 1, active_vehicle_count: 1 })).toBe(
      'Reassign the 1 vehicle in this category before archiving it.',
    )
  })

  it('counts in the plural for more than one', () => {
    expect(categoryArchiveBlockedReason({ vehicle_count: 5, active_vehicle_count: 5 })).toBe(
      'Reassign the 5 vehicles in this category before archiving it.',
    )
  })

  it('names the retired vehicles separately, so the count is not a trap', () => {
    /*
     * The owner's SUV: eleven active and one retired. Being told to move
     * eleven, moving eleven, and being refused again is how a correct
     * safeguard reads as a broken one.
     */
    expect(categoryArchiveBlockedReason({ vehicle_count: 12, active_vehicle_count: 11 })).toBe(
      'Reassign the 11 vehicles in this category before archiving it.' +
        ' One retired vehicle also carries it.',
    )
    expect(categoryArchiveBlockedReason({ vehicle_count: 14, active_vehicle_count: 11 })).toBe(
      'Reassign the 11 vehicles in this category before archiving it.' +
        ' 3 retired vehicles also carry it.',
    )
  })

  it('gives different advice when only retired vehicles carry it', () => {
    // "Reassign" is not useful about a car that is no longer in the fleet
    // list, so this case gets its own sentence rather than a count of zero.
    expect(categoryArchiveBlockedReason({ vehicle_count: 1, active_vehicle_count: 0 })).toBe(
      'A retired vehicle still carries this category, so it cannot be archived yet.',
    )
    expect(categoryArchiveBlockedReason({ vehicle_count: 3, active_vehicle_count: 0 })).toBe(
      '3 retired vehicles still carry this category, so it cannot be archived yet.',
    )
  })

  it('never puts a negative count in a sentence, whatever the row says', () => {
    // `active` above `vehicle_count` cannot happen, and the database refuses
    // the archive regardless of what this returns -- but a figure that
    // cannot exist is worse on screen than a cautious one, so both halves
    // are clamped.
    expect(categoryArchiveBlockedReason({ vehicle_count: 0, active_vehicle_count: 2 })).toBe(
      'Reassign the 2 vehicles in this category before archiving it.',
    )
    expect(categoryArchiveBlockedReason({ vehicle_count: -1, active_vehicle_count: -1 })).toBeNull()
  })
})
