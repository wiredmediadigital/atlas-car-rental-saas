import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * P-9, client side. What gets counted as a failure, and what never does.
 *
 * THE TWO WAYS THIS COULD BE WRONG, and they are opposite:
 *
 *   * **Reporting too much.** A validation message, a permission refusal and
 *     a "not found" are the product working — somebody is being told
 *     something. Counting those would bury the real failures under thousands
 *     of them, and the list would be useless on the day it mattered.
 *   * **Reporting an identifier.** The surface is derived from a query key,
 *     and a query key's tail is full of rental ids, customer ids and search
 *     terms. Only the area and the step go anywhere near the server.
 *
 * And one invariant above both: this path must never throw. It exists to make
 * a failure visible later, never to produce one now.
 */

const rpc = vi.hoisted(() => vi.fn())
/*
 * A flag rather than a throwing `vi.fn()`. A mock implementation that throws
 * is reported by Vitest as an unhandled error attributed to the test, even
 * when the caller catches it — so a mock that throws cannot be used to prove
 * that something catches. The client failing to resolve at all is the real
 * shape of "the reporting path is down" anyway.
 */
const client = vi.hoisted(() => ({ broken: false }))
vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => {
    if (client.broken) throw new Error('the reporting path itself is down')
    return { rpc }
  },
}))

import { AppError } from '@/lib/supabase/errors'

import { isWorthReporting, reportOperationalFailure, surfaceFromQueryKey } from './report-failure'

beforeEach(() => {
  client.broken = false
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('what is worth reporting', () => {
  it('ignores the refusals that mean the product is working', () => {
    for (const kind of ['validation', 'permission', 'notFound', 'auth'] as const) {
      expect(isWorthReporting(new AppError(kind, 'A message somebody was shown.'))).toBe(false)
    }
  })

  it('reports the ones nobody chose', () => {
    for (const kind of ['network', 'conflict', 'configuration', 'unknown'] as const) {
      expect(isWorthReporting(new AppError(kind, 'Something broke.'))).toBe(true)
    }
  })

  it('sends nothing at all for an expected refusal', async () => {
    await reportOperationalFailure({
      organizationId: 'org-1',
      surface: 'rentals.detail',
      error: new AppError('permission', 'Rental not found.'),
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sends the code and the message for one that is not expected', async () => {
    await reportOperationalFailure({
      organizationId: 'org-1',
      surface: 'reports.fleet',
      error: new AppError('conflict', 'Statement timed out.', { code: '57014' }),
    })

    expect(rpc).toHaveBeenCalledWith('record_operational_event', {
      p_organization_id: 'org-1',
      p_surface: 'reports.fleet',
      p_code: '57014',
      p_message: 'Statement timed out.',
    })
  })

  it('falls back to the failure kind when there is no code', async () => {
    await reportOperationalFailure({
      organizationId: 'org-1',
      surface: 'reports.fleet',
      error: new AppError('network', 'Could not reach the server.'),
    })
    expect((rpc.mock.calls[0]![1] as { p_code: string }).p_code).toBe('network')
  })

  it('never throws, whatever the reporting path does', async () => {
    client.broken = true
    await expect(
      reportOperationalFailure({
        organizationId: 'org-1',
        surface: 'reports.fleet',
        error: new AppError('network', 'Could not reach the server.'),
      }),
    ).resolves.toBeUndefined()
  })
})

describe('the surface derived from a query key', () => {
  it('takes the area and the step, and nothing after them', () => {
    expect(surfaceFromQueryKey(['organization', 'org-1', 'rentals', 'detail', 'rental-9f2c'])).toBe(
      'rentals.detail',
    )
  })

  it('drops the identifiers, the dates and the filters that follow', () => {
    const key = [
      'organization',
      'org-1',
      'reports',
      'fleet',
      '2026-01-01',
      '2026-03-31',
      { search: 'Smith' },
    ]
    const surface = surfaceFromQueryKey(key)
    expect(surface).toBe('reports.fleet')
    expect(surface).not.toContain('Smith')
    expect(surface).not.toContain('2026')
  })

  it('drops a step that is not a string, rather than stringifying it', () => {
    expect(surfaceFromQueryKey(['organization', 'org-1', 'rentals', { page: 2 }])).toBe('rentals')
  })

  it('answers something rather than nothing for a key it does not recognise', () => {
    expect(surfaceFromQueryKey(['organization', 'org-1'])).toBe('unknown')
  })

  it('keeps the shape the database will accept', () => {
    // The column refuses anything but lower case, digits, dot, colon, dash and
    // underscore, up to eighty characters. A surface that failed that check
    // would be silently dropped and the failure never recorded.
    const surface = surfaceFromQueryKey([
      'organization',
      'org-1',
      'Rentals Detail',
      'WITH SPACES & symbols!',
    ])
    expect(surface).toMatch(/^[a-z0-9][a-z0-9._:-]{0,79}$/)
  })
})
