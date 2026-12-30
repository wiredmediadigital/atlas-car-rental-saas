/**
 * Why a category cannot be archived yet, or null when it can.
 *
 * RC-UAT-005. The screen disables Archive for an occupied category and says
 * why; `public.vehicle_category_archive` refuses one whatever the screen
 * offers. THE TWO MUST SAY THE SAME THING, or a reader is told to move five
 * vehicles by the screen and six by the refusal, and believes whichever they
 * saw first.
 *
 * It lives in its own module rather than beside the component so it can be
 * asserted directly, word for word, against the sentences the database
 * raises. `supabase/tests/vehicle-categories.test.ts` holds the other half.
 *
 * RETIRED VEHICLES ARE COUNTED, and counted separately. The database refuses
 * on any vehicle carrying the category, retired included, because a retired
 * vehicle keeps its category as part of the fleet record — so a count of
 * active vehicles alone would send an agency to move five cars and then
 * refuse them again. But "reassign" is not useful advice about a car that is
 * no longer in the fleet list, so the two halves get different sentences.
 */
export interface CategoryOccupancy {
  /** Every vehicle carrying the category, retired included. */
  readonly vehicle_count: number
  /** Those of them still in service. */
  readonly active_vehicle_count: number
}

export function categoryArchiveBlockedReason(category: CategoryOccupancy): string | null {
  /*
   * Both clamped at zero. `vehicle_count` includes the active ones, so the
   * subtraction is normally safe -- but a row where it did not would produce
   * a negative count in a sentence on screen, and a figure that cannot exist
   * is worse than a slightly cautious one.
   */
  const active = Math.max(0, category.active_vehicle_count)
  const retired = Math.max(0, category.vehicle_count - active)
  if (active + retired === 0) return null

  if (active > 0) {
    const vehicles = active === 1 ? '1 vehicle' : `${active} vehicles`
    const tail =
      retired === 0
        ? ''
        : retired === 1
          ? ' One retired vehicle also carries it.'
          : ` ${retired} retired vehicles also carry it.`
    return `Reassign the ${vehicles} in this category before archiving it.${tail}`
  }

  return retired === 1
    ? 'A retired vehicle still carries this category, so it cannot be archived yet.'
    : `${retired} retired vehicles still carry this category, so it cannot be archived yet.`
}
