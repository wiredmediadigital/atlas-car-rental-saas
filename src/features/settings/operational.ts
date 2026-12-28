import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'

/**
 * P-9, read side. What has been failing in this agency.
 *
 * One row per surface and code, with how often and over how many hours. The
 * counting happens in the database — a failing page in a retry loop produces
 * thousands of identical events a minute, and one row per hour with a count
 * is the same information without the means to fill the database.
 */

export interface OperationalSummaryRow {
  readonly surface: string
  readonly code: string
  readonly occurrences: number
  readonly hours_affected: number
  readonly first_seen_at: string
  readonly last_seen_at: string
  readonly message: string | null
}

export async function fetchOperationalSummary(
  organizationId: string,
  from: string,
  to: string,
): Promise<OperationalSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_operational_summary', {
    p_organization_id: organizationId,
    p_from: from,
    p_to: to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * How a surface code reads to a person.
 *
 * The code is `<area>.<step>` — the first two meaningful parts of the query
 * key that failed. Rather than a lookup table that would go stale the moment
 * somebody adds a screen, the area is title-cased and the step is left as it
 * is: `rentals.detail` reads as "Rentals · detail", which is enough to know
 * where to look.
 */
export function describeSurface(surface: string): string {
  const [area, step] = surface.split('.')
  if (!area) return surface
  const title = area.charAt(0).toUpperCase() + area.slice(1).replace(/[-_]/g, ' ')
  return step ? `${title} · ${step.replace(/[-_]/g, ' ')}` : title
}
