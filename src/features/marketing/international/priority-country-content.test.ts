import { describe, expect, it } from 'vitest'

import { isPubliclyEligible, resolveCountryRoute } from './publication'
import {
  buildPreviewCountry,
  getPriorityCountryContent,
  priorityCountryContent,
  priorityCountrySlugs,
} from './priority-country-content'

describe('M1 priority country content', () => {
  it('defines substantive unique content for the ten priority countries', () => {
    expect(priorityCountrySlugs).toHaveLength(10)
    expect(new Set(priorityCountrySlugs).size).toBe(10)
    expect(priorityCountryContent).toHaveLength(10)

    for (const country of priorityCountryContent) {
      expect(country.seo.title.length).toBeGreaterThan(20)
      expect(country.seo.description.length).toBeGreaterThan(80)
      expect(country.marketRelevance.length).toBeGreaterThan(100)
      expect(country.useCases.length).toBeGreaterThanOrEqual(3)
      expect(country.faqs.length).toBeGreaterThanOrEqual(5)
      expect(country.rentalOperations.points.length).toBeGreaterThanOrEqual(3)
      expect(country.fleetOperations.points.length).toBeGreaterThanOrEqual(3)
      expect(country.financialOperations.points.length).toBeGreaterThanOrEqual(3)
    }

    expect(new Set(priorityCountryContent.map((country) => country.seo.title)).size).toBe(10)
    expect(new Set(priorityCountryContent.map((country) => country.marketRelevance)).size).toBe(10)
  })

  it('creates controlled preview configs without changing public publication state', () => {
    for (const slug of priorityCountrySlugs) {
      const country = buildPreviewCountry(slug)
      expect(country).toBeDefined()
      expect(country?.publicationStatus).toBe('DRAFT')
      expect(country?.indexingEligible).toBe(false)
      expect(country?.approval.publicationApproved).toBe(false)
      expect(country ? isPubliclyEligible(country) : true).toBe(false)
      expect(resolveCountryRoute(slug, undefined, country ? [country] : [])).toEqual({
        kind: 'not-found',
      })
    }
  })

  it('does not provide preview content for undeveloped countries', () => {
    expect(getPriorityCountryContent('nigeria')).toBeUndefined()
    expect(buildPreviewCountry('nigeria')).toBeUndefined()
  })

  it('describes relevant supported vehicle categories for every priority country', () => {
    for (const slug of priorityCountrySlugs) {
      const content = getPriorityCountryContent(slug)
      expect(content?.vehicleCategories.length).toBeGreaterThanOrEqual(3)
      expect(content?.businessCategories.length).toBeGreaterThanOrEqual(2)
    }
  })
})
