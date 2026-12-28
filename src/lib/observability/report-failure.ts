import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError, type AppErrorKind } from '@/lib/supabase/errors'

/**
 * P-9. Counting the failures an agency could not have caused.
 *
 * WHAT IS REPORTED, AND WHAT IS NOT. The failures worth a record are the ones
 * nobody chose: a refusal that should not have happened, a function that is
 * not there, a server that did not answer. A validation message, a permission
 * refusal and a "not found" are the product working — they are a person being
 * told something, and recording them would bury the real failures under them.
 *
 * NOTHING ABOUT ANYBODY GOES WITH IT. The surface is a fixed code this
 * product chooses, the code is a SQLSTATE or a failure kind, and the message
 * is whatever the error carried, capped and flattened by the server. No
 * customer, no rental, no identifier, no payload — the database refuses
 * anything that does not match its own narrow shape, and drops a malformed
 * report rather than raising, because a reporting path that fails in front of
 * somebody already looking at a failure is worse than no report.
 *
 * IT NEVER THROWS. Reporting is best-effort by construction: a failure to
 * record a failure must not become the thing the person sees.
 */

/** The kinds that mean "the product is working" rather than "something broke". */
const EXPECTED: ReadonlySet<AppErrorKind> = new Set<AppErrorKind>([
  'validation',
  'permission',
  'notFound',
  'auth',
])

export function isWorthReporting(error: unknown): boolean {
  return !EXPECTED.has(toAppError(error).kind)
}

export interface FailureReport {
  readonly organizationId: string
  /** Where in the product. Lower case, dots and colons only; the database checks. */
  readonly surface: string
  readonly error: unknown
}

export async function reportOperationalFailure({
  organizationId,
  surface,
  error,
}: FailureReport): Promise<void> {
  if (!isWorthReporting(error)) return

  const app = toAppError(error)
  try {
    await getSupabaseClient().rpc('record_operational_event', {
      p_organization_id: organizationId,
      p_surface: surface,
      p_code: app.code ?? app.kind,
      p_message: app.message,
    })
  } catch {
    // Deliberately silent. See the note above: this path exists to make a
    // failure visible later, never to produce one now.
  }
}

/**
 * A query key reduced to a surface code.
 *
 * React Query keys in this product start `['organization', <id>, <area>, …]`.
 * The area and the step after it are enough to say where something failed,
 * and everything after them is an identifier that must not be recorded.
 */
export function surfaceFromQueryKey(key: readonly unknown[]): string {
  const parts = key
    .slice(2, 4)
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.toLowerCase().replace(/[^a-z0-9._:-]/g, '-'))
  const surface = parts.join('.')
  return surface === '' ? 'unknown' : surface.slice(0, 80)
}
