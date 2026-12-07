import { describe, expect, it } from 'vitest'

import { isPublicMarketingPath } from './public-marketing'

describe('public marketing route allowlist', () => {
  it.each([
    '/',
    '/countries',
    '/solutions',
    '/car-rental-software/united-states',
    '/vehicle-rental-software/united-states',
    '/fr/vehicle-rental-software/united-states',
    '/__preview/solutions/truck-rental-software',
  ])('%s is public marketing', (path) => {
    expect(isPublicMarketingPath(path)).toBe(true)
  })

  it.each(['/sign-up', '/sign-in', '/rentals', '/billing', '/settings'])(
    '%s remains application-owned',
    (path) => {
      expect(isPublicMarketingPath(path)).toBe(false)
    },
  )
})
