import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type { Json, OrganizationExportManifestRow } from '@/types/database'

/**
 * P-7. An agency taking its own data with it.
 *
 * WHAT THIS IS FOR. Three different needs, one mechanism: moving to another
 * platform, answering a subject access request, and simply holding a copy of
 * your own records. Pevvy exported a CSV per screen and nothing that was
 * everything.
 *
 * THE INVENTORY IS THE PURGE INVENTORY. The server builds the manifest from
 * `app.organization_purge_tables()` — the list the final account closure
 * deletes — so "what we hold about you" and "what we delete when you leave"
 * are the same list by construction, and the account-closure suite's existing
 * assertion against the schema guards both.
 *
 * TABLES THE PLATFORM KEEPS are listed too, as `retained`, with their counts.
 * `billing_customers`, `billing_subscriptions` and `billing_events` survive an
 * account closure because they are the platform's commercial record rather
 * than the agency's operational data. An agency is told they exist rather than
 * left to find out.
 *
 * NOTHING SECRET LEAVES. The server removes any column named `secret_ref`,
 * ending `_secret` or `_token`, or beginning `password`, from every row.
 */

export type ExportManifestEntry = Readonly<OrganizationExportManifestRow>

export async function fetchExportManifest(organizationId: string): Promise<ExportManifestEntry[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_export_manifest', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchExportPage(
  organizationId: string,
  tableName: string,
  offset: number,
  limit: number,
): Promise<Json[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_export_page', {
    p_organization_id: organizationId,
    p_table_name: tableName,
    p_offset: offset,
    p_limit: limit,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/** How many rows one request asks for. The server refuses more than 1000. */
export const EXPORT_PAGE_SIZE = 500

export interface ExportProgress {
  readonly tableName: string
  /** Tables finished, out of the tables being exported. */
  readonly completed: number
  readonly total: number
  readonly rows: number
}

export interface AgencyExport {
  readonly format: 'pevvy.agency-export'
  readonly version: 1
  readonly exported_at: string
  readonly organization_id: string
  readonly organization_name: string
  /**
   * The manifest as the server reported it, including what the platform
   * retains. Kept in the file so a reader a year later can see what was
   * offered as well as what is here.
   */
  readonly manifest: readonly ExportManifestEntry[]
  readonly tables: Readonly<Record<string, readonly Json[]>>
  /**
   * Tables whose row count moved while the export ran. An export of a live
   * database is a read over time, not an instant, and a file that pretended
   * otherwise would be the kind of thing somebody reconciles against.
   */
  readonly tables_that_changed_while_reading: readonly string[]
}

/**
 * Reads every exported table, page by page, and assembles one document.
 *
 * It reports progress rather than freezing: a fleet of forty cars with two
 * years of contracts is tens of thousands of rows, and a button that looks
 * broken for ninety seconds is a button people press twice.
 *
 * A table whose count moved while it was being read is recorded by name in
 * the file. It does not fail the export — an agency exporting on a working
 * Tuesday will see counts move, and refusing would mean the export only ever
 * worked out of hours.
 */
export async function buildAgencyExport(
  organizationId: string,
  organizationName: string,
  options: { readonly onProgress?: (progress: ExportProgress) => void } = {},
): Promise<AgencyExport> {
  const manifest = await fetchExportManifest(organizationId)
  const exported = manifest.filter((entry) => entry.disposition === 'exported')

  const tables: Record<string, Json[]> = {}
  const changed: string[] = []

  let completed = 0
  for (const entry of exported) {
    const rows: Json[] = []
    for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
      const page = await fetchExportPage(organizationId, entry.table_name, offset, EXPORT_PAGE_SIZE)
      rows.push(...page)
      options.onProgress?.({
        tableName: entry.table_name,
        completed,
        total: exported.length,
        rows: rows.length,
      })
      if (page.length < EXPORT_PAGE_SIZE) break
    }

    if (rows.length !== Number(entry.row_count)) changed.push(entry.table_name)
    tables[entry.table_name] = rows
    completed += 1
  }

  return {
    format: 'pevvy.agency-export',
    version: 1,
    exported_at: new Date().toISOString(),
    organization_id: organizationId,
    organization_name: organizationName,
    manifest,
    tables,
    tables_that_changed_while_reading: changed,
  }
}

/**
 * The filename.
 *
 * It names the agency's slug and the date and nothing else. A downloads
 * folder is shared, indexed and backed up, so a file is never named after a
 * customer, a plate or a registration — the same rule `reportFilename`
 * follows.
 */
export function agencyExportFilename(slug: string, now: Date = new Date()): string {
  const safe = slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'agency'
  return `pevvy-${safe}-export-${now.toISOString().slice(0, 10)}.json`
}
