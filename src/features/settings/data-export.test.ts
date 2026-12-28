import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * P-7: assembling an agency's own data into one file.
 *
 * WHAT MATTERS HERE is not the file format. It is that the assembly reads
 * EVERY page of EVERY exported table, stops at the right moment, and tells
 * the truth about a read taken over time rather than at an instant.
 *
 * The three failures worth guarding:
 *
 *   * stopping after the first page, so a large table silently exports 500
 *     rows of nine thousand;
 *   * paging forever when the last page happens to be exactly full;
 *   * presenting a file as complete when rows moved underneath it.
 */

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient: () => ({ rpc }) }))

import { agencyExportFilename, buildAgencyExport, EXPORT_PAGE_SIZE } from './data-export'

type ManifestEntry = { table_name: string; disposition: string; row_count: number }

/**
 * A fake server holding `rows` rows for each named table.
 *
 * It never throws. A mock that throws is a mock whose failure arrives as an
 * unhandled error attributed to whichever test happened to be running, which
 * costs an hour to read; anything unexpected comes back empty and is caught
 * by `requestedTables` instead.
 */
function server(manifest: ManifestEntry[], rows: Record<string, unknown[]>) {
  rpc.mockImplementation((name: string, args: Record<string, unknown>) => {
    if (name === 'organization_export_manifest') {
      return Promise.resolve({ data: manifest, error: null })
    }
    if (name === 'organization_export_page') {
      const table = args.p_table_name as string
      const offset = args.p_offset as number
      const limit = args.p_limit as number
      return Promise.resolve({
        data: (rows[table] ?? []).slice(offset, offset + limit),
        error: null,
      })
    }
    return Promise.resolve({ data: [], error: null })
  })
}

/** Which tables were actually asked for, in order, without repeats. */
function requestedTables(): string[] {
  const seen: string[] = []
  for (const [name, args] of rpc.mock.calls) {
    if (name !== 'organization_export_page') continue
    const table = (args as { p_table_name: string }).p_table_name
    if (!seen.includes(table)) seen.push(table)
  }
  return seen
}

const manyRows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index }))

beforeEach(() => rpc.mockReset())

describe('assembling the export', () => {
  it('reads every page of a table larger than one page', async () => {
    const total = EXPORT_PAGE_SIZE * 2 + 17
    server([{ table_name: 'rentals', disposition: 'exported', row_count: total }], {
      rentals: manyRows(total),
    })

    const result = await buildAgencyExport('org-1', 'Agency')
    expect(result.tables.rentals).toHaveLength(total)
    expect(result.tables_that_changed_while_reading).toEqual([])
  })

  it('stops when a table ends exactly on a page boundary', async () => {
    // The off-by-one that pages forever: a full last page looks like "there
    // may be more", and there is not.
    const total = EXPORT_PAGE_SIZE
    server([{ table_name: 'customers', disposition: 'exported', row_count: total }], {
      customers: manyRows(total),
    })

    const result = await buildAgencyExport('org-1', 'Agency')
    expect(result.tables.customers).toHaveLength(total)

    const pageCalls = rpc.mock.calls.filter(([name]) => name === 'organization_export_page')
    // One full page, then one that comes back short.
    expect(pageCalls).toHaveLength(2)
  })

  it('includes an empty table as empty rather than leaving it out', async () => {
    server(
      [
        { table_name: 'rentals', disposition: 'exported', row_count: 0 },
        { table_name: 'customers', disposition: 'exported', row_count: 1 },
      ],
      { customers: manyRows(1) },
    )

    const result = await buildAgencyExport('org-1', 'Agency')
    expect(result.tables.rentals).toEqual([])
    expect(Object.keys(result.tables)).toEqual(['rentals', 'customers'])
  })

  it('does not try to export what the platform retains', async () => {
    server(
      [
        { table_name: 'rentals', disposition: 'exported', row_count: 1 },
        { table_name: 'billing_subscriptions', disposition: 'retained', row_count: 1 },
      ],
      { rentals: manyRows(1), billing_subscriptions: manyRows(1) },
    )

    const result = await buildAgencyExport('org-1', 'Agency')
    expect(result.tables.billing_subscriptions).toBeUndefined()
    expect(requestedTables()).toEqual(['rentals'])
    // But it is named in the file, so an agency is told it exists.
    expect(result.manifest.some((entry) => entry.table_name === 'billing_subscriptions')).toBe(true)
  })

  it('records a table whose rows moved while it was being read', async () => {
    // The manifest said two; three came back. An export of a live database is
    // a read over time, and a file that pretended otherwise is one somebody
    // reconciles against.
    server([{ table_name: 'payments', disposition: 'exported', row_count: 2 }], {
      payments: manyRows(3),
    })

    const result = await buildAgencyExport('org-1', 'Agency')
    expect(result.tables.payments).toHaveLength(3)
    expect(result.tables_that_changed_while_reading).toEqual(['payments'])
  })

  it('reports progress table by table, so a long read does not look broken', async () => {
    server(
      [
        { table_name: 'rentals', disposition: 'exported', row_count: 1 },
        { table_name: 'customers', disposition: 'exported', row_count: 1 },
      ],
      { rentals: manyRows(1), customers: manyRows(1) },
    )

    const seen: string[] = []
    await buildAgencyExport('org-1', 'Agency', {
      onProgress: (progress) => seen.push(progress.tableName),
    })
    expect(seen).toEqual(['rentals', 'customers'])
  })

  it('carries who it belongs to and when it was taken', async () => {
    server([{ table_name: 'rentals', disposition: 'exported', row_count: 0 }], {})
    const result = await buildAgencyExport('org-7', 'Alpha Rentals')

    expect(result.format).toBe('pevvy.agency-export')
    expect(result.organization_id).toBe('org-7')
    expect(result.organization_name).toBe('Alpha Rentals')
    expect(Number.isNaN(Date.parse(result.exported_at))).toBe(false)
  })
})

describe('the filename', () => {
  it('names the agency slug and the date, and nothing about anybody', () => {
    expect(agencyExportFilename('alpha-rentals', new Date('2026-12-28T10:00:00Z'))).toBe(
      'pevvy-alpha-rentals-export-2026-12-28.json',
    )
  })

  it('does not let a slug escape into the path', () => {
    expect(agencyExportFilename('../../etc/passwd', new Date('2026-12-28T10:00:00Z'))).toBe(
      'pevvy-------etc-passwd-export-2026-12-28.json',
    )
  })
})
