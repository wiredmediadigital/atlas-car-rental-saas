import { describe, expect, it } from 'vitest'

import { resolveCountryPreviewRoute } from './preview'

describe('controlled country previews', () => {
  it('resolves only one of the ten M1 priority country pages', () => {
    const route = resolveCountryPreviewRoute('canada')

    expect(route.kind).toBe('preview')
    if (route.kind === 'preview') {
      expect(route.country.countryName).toBe('Canada')
      expect(route.country.publicationStatus).toBe('DRAFT')
      expect(route.country.indexingEligible).toBe(false)
      expect(route.content.heroTitle).toContain('Canada')
    }
  })

  it('returns not-found for an undeveloped country', () => {
    expect(resolveCountryPreviewRoute('nigeria')).toEqual({ kind: 'not-found' })
    expect(resolveCountryPreviewRoute('missing-country')).toEqual({ kind: 'not-found' })
  })
})
