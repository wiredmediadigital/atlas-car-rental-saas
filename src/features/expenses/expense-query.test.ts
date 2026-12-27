import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getSupabaseClient } = vi.hoisted(() => ({ getSupabaseClient: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))

import { DEFAULT_PAGE_SIZE, fetchExpenses } from './api'

/**
 * What `fetchExpenses` actually asks PostgREST for.
 *
 * W2-R11 moved the search term's handling, and the directive asks that the
 * surrounding contract be held still while that happens: the organization
 * filter, the reporting period, the allocation and category filters and the
 * page window all have to survive a search, and a search has to survive them.
 * Asserting the rendered list would not show any of that — two filters can
 * both be dropped and still produce a plausible screen. These assertions are
 * on the request.
 */

type Call = [string, unknown[]]

/**
 * Every builder method the expense queries use. Spelled out rather than
 * proxied, so a method this file does not know about fails loudly instead of
 * being silently recorded and silently passing.
 */
const CHAIN_METHODS = [
  'from',
  'select',
  'eq',
  'gte',
  'lt',
  'in',
  'is',
  'or',
  'order',
  'range',
] as const

function recordingClient(result: { data: unknown[]; error: null; count: number }) {
  const calls: Call[] = []
  // The chain is awaited at its end; every link before that returns itself.
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) => resolve(result),
  }
  for (const method of CHAIN_METHODS) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, args])
      return builder
    }
  }
  return { client: builder, calls }
}

function argsOf(calls: Call[], method: string): unknown[][] {
  return calls.filter(([name]) => name === method).map(([, args]) => args)
}

const BASE = {
  organizationId: 'org-1',
  from: '2026-12-01',
  to: '2027-01-01',
} as const

describe('the expense list request', () => {
  let calls: Call[]

  beforeEach(() => {
    const recording = recordingClient({ data: [], error: null, count: 0 })
    calls = recording.calls
    getSupabaseClient.mockReset().mockReturnValue(recording.client)
  })

  it('always scopes to the organization, and reads the view rather than the table', async () => {
    await fetchExpenses({ ...BASE })

    expect(argsOf(calls, 'from')).toEqual([['expense_ledger']])
    expect(argsOf(calls, 'eq')).toContainEqual(['organization_id', 'org-1'])
  })

  it('keeps the reporting period when a search is active', async () => {
    await fetchExpenses({ ...BASE, search: 'CLEARNING' })

    expect(argsOf(calls, 'gte')).toContainEqual(['incurred_on', '2026-12-01'])
    expect(argsOf(calls, 'lt')).toContainEqual(['incurred_on', '2027-01-01'])
    expect(argsOf(calls, 'or')).toHaveLength(1)
  })

  it('combines the search with the allocation, category, supplier and currency filters', async () => {
    await fetchExpenses({
      ...BASE,
      search: 'CLEARNING',
      allocation: 'vehicle',
      categoryIds: ['cat-1'],
      vendorId: 'vendor-1',
      currency: 'USD',
    })

    const eq = argsOf(calls, 'eq')
    expect(eq).toContainEqual(['organization_id', 'org-1'])
    expect(eq).toContainEqual(['allocation', 'vehicle'])
    expect(eq).toContainEqual(['vendor_id', 'vendor-1'])
    expect(eq).toContainEqual(['currency', 'USD'])
    expect(argsOf(calls, 'in')).toContainEqual(['category_id', ['cat-1']])
    expect(argsOf(calls, 'or')[0]?.[0]).toContain('vendor_name.ilike."%CLEARNING%"')
  })

  it('asks for no `or` filter when the search box is empty', async () => {
    await fetchExpenses({ ...BASE, search: '   ', allocation: 'vehicle' })

    expect(argsOf(calls, 'or')).toHaveLength(0)
    // The other filters are untouched by the absence of a search.
    expect(argsOf(calls, 'eq')).toContainEqual(['allocation', 'vehicle'])
  })

  it('shows recorded costs by default and does not filter status when asked for all', async () => {
    await fetchExpenses({ ...BASE })
    expect(argsOf(calls, 'eq')).toContainEqual(['status', 'recorded'])

    const second = recordingClient({ data: [], error: null, count: 0 })
    getSupabaseClient.mockReturnValue(second.client)
    await fetchExpenses({ ...BASE, status: 'all' })
    expect(argsOf(second.calls, 'eq').map(([column]) => column)).not.toContain('status')
  })

  it('pages consistently, and the search does not move the window', async () => {
    await fetchExpenses({ ...BASE, search: 'CLEARNING', page: 3, pageSize: 25 })

    expect(argsOf(calls, 'range')).toEqual([[50, 74]])
  })

  it('clamps a page size nobody should be asking for', async () => {
    await fetchExpenses({ ...BASE, page: 1, pageSize: 5000 })
    expect(argsOf(calls, 'range')).toEqual([[0, 99]])

    const second = recordingClient({ data: [], error: null, count: 0 })
    getSupabaseClient.mockReturnValue(second.client)
    await fetchExpenses({ ...BASE, page: 0, pageSize: 0 })
    expect(argsOf(second.calls, 'range')).toEqual([[0, 0]])
  })

  it('reports the page the server counted, not the rows it returned', async () => {
    const recording = recordingClient({ data: [{ id: 'exp-1' }], error: null, count: 60 })
    getSupabaseClient.mockReturnValue(recording.client)

    const page = await fetchExpenses({ ...BASE, search: 'CLEARNING' })

    expect(page.total).toBe(60)
    expect(page.pageSize).toBe(DEFAULT_PAGE_SIZE)
    expect(page.pageCount).toBe(3)
    expect(page.rows).toHaveLength(1)
  })

  it('asks for the supplier-less costs by null rather than by a magic identifier', async () => {
    await fetchExpenses({ ...BASE, vendorId: '__no_supplier__' })

    expect(argsOf(calls, 'is')).toContainEqual(['vendor_id', null])
    expect(argsOf(calls, 'eq').map(([column]) => column)).not.toContain('vendor_id')
  })
})
