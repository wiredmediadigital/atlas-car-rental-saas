// @vitest-environment node
/**
 * The guard that decides what the browser suite is allowed to point at.
 *
 * Browser tests sign in and write records. If this is wrong in the permissive
 * direction, an automated suite does that to a real agency's real books. So it
 * is tested here, in the canonical chain, rather than only being exercised when
 * somebody runs Playwright.
 */
import { describe, expect, it } from 'vitest'

import {
  PRODUCTION_ORIGIN,
  PRODUCTION_PROJECT,
  resolveBaseUrl,
  STAGING_ORIGIN,
  STAGING_PROJECT,
  VIEWPORTS,
} from '../../scripts/qa/e2e-target.mjs'

/** An environment with only the variable under test set. */
const env = (value?: string) => (value === undefined ? {} : { PEVVY_E2E_BASE_URL: value })

describe('resolveBaseUrl accepts', () => {
  it('the approved staging frontend when nothing is set', () => {
    expect(resolveBaseUrl(env())).toBe(STAGING_ORIGIN)
  })

  it('the approved staging frontend when set explicitly', () => {
    expect(resolveBaseUrl(env(STAGING_ORIGIN))).toBe(STAGING_ORIGIN)
  })

  it('the approved staging frontend with a trailing slash and surrounding space', () => {
    expect(resolveBaseUrl(env(`  ${STAGING_ORIGIN}/  `))).toBe(STAGING_ORIGIN)
  })

  it('a local dev server', () => {
    expect(resolveBaseUrl(env('http://localhost:5173'))).toBe('http://localhost:5173')
    expect(resolveBaseUrl(env('http://127.0.0.1:4173'))).toBe('http://127.0.0.1:4173')
  })
})

describe('resolveBaseUrl refuses', () => {
  it('the production frontend', () => {
    expect(() => resolveBaseUrl(env(PRODUCTION_ORIGIN))).toThrow(/production/i)
  })

  it('production over plain http, which is still production', () => {
    expect(() => resolveBaseUrl(env('http://pevvy.io'))).toThrow(/production/i)
  })

  it('any subdomain of production', () => {
    expect(() => resolveBaseUrl(env('https://app.pevvy.io'))).toThrow(/production/i)
    expect(() => resolveBaseUrl(env('https://www.pevvy.io/'))).toThrow(/production/i)
  })

  it('a host that merely ends in the production name without being it', () => {
    // notpevvy.io is a different domain and must not be read as a subdomain.
    // It is refused, but as an unapproved host rather than as production.
    expect(() => resolveBaseUrl(env('https://notpevvy.io'))).toThrow(/neither the approved/i)
  })

  it('anything naming the production Supabase project', () => {
    expect(() => resolveBaseUrl(env(`https://${PRODUCTION_PROJECT}.supabase.co`))).toThrow(
      /production project/i,
    )
  })

  it('an unapproved host, saying what is approved', () => {
    const attempt = () => resolveBaseUrl(env('https://example.com'))
    expect(attempt).toThrow(/neither the approved/i)
    expect(attempt).toThrow(STAGING_ORIGIN)
  })

  it('a look-alike of the staging host', () => {
    expect(() =>
      resolveBaseUrl(env('https://quantum-lavenderblush-buffalo-97.hostingersite.com.evil.test')),
    ).toThrow(/neither the approved/i)
  })

  it('something that is not a URL at all', () => {
    expect(() => resolveBaseUrl(env('not a url'))).toThrow(/not a URL/i)
    expect(() => resolveBaseUrl(env(''))).toThrow()
  })
})

describe('the two project refs are not confusable', () => {
  it('staging and production are different', () => {
    expect(STAGING_PROJECT).not.toBe(PRODUCTION_PROJECT)
  })

  it('names the projects the rest of the repository names', () => {
    expect(STAGING_PROJECT).toBe('yeklucfthspvejlkffln')
    expect(PRODUCTION_PROJECT).toBe('ysnumxtzcgzyabrghxwq')
  })
})

describe('VIEWPORTS', () => {
  it('covers the thirteen sizes directive §20 names', () => {
    expect(VIEWPORTS).toHaveLength(13)
  })

  it('includes the smallest and largest §20 asks for', () => {
    const names = VIEWPORTS.map((v) => v.name)
    expect(names).toContain('320x568')
    expect(names).toContain('1920x1080')
  })

  it('has a name that matches its own dimensions, so evidence cannot be mislabelled', () => {
    for (const v of VIEWPORTS) expect(v.name).toBe(`${v.width}x${v.height}`)
  })

  it('lists each size once', () => {
    expect(new Set(VIEWPORTS.map((v) => v.name)).size).toBe(VIEWPORTS.length)
  })
})
