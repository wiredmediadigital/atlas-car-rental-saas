import { describe, expect, it } from 'vitest'

import { countryRegistry } from './registry'
import { buildCountryMetadata, countryRoutePath, publishedCountrySitemapEntries } from './metadata'
import type { CountryMarketingConfig } from './types'

function publishedCountry(): CountryMarketingConfig {
  const country = countryRegistry[0]
  if (!country) throw new Error('Expected a country fixture')
  return {
    ...country,
    publicationStatus: 'PUBLISHED',
    indexingEligible: true,
    seo: {
      ...country.seo,
      title: 'Car rental management software in the United States | Pevvy',
      description: 'Run a car rental business with Pevvy.',
    },
    content: {
      ...country.content,
      heroTitle: 'Car rental management software for US operators',
      heroDescription: 'Manage rentals, fleet, contracts and reporting in one workspace.',
    },
    approval: {
      ...country.approval,
      contentReviewed: true,
      technicalValidated: true,
      commercialReviewed: true,
      publicationApproved: true,
      approvedBy: 'owner@example.invalid',
      approvedAt: '2026-12-05T00:00:00.000Z',
      languageApprovals: {
        en: {
          approved: true,
          approvedBy: 'owner@example.invalid',
          approvedAt: '2026-12-05T00:00:00.000Z',
          evidence: ['local-review-001'],
        },
      },
    },
    approvalEvidence: ['local-review-001'],
  }
}

describe('country metadata and public artifacts', () => {
  it('uses the English route without an /en alias', () => {
    const country = publishedCountry()
    expect(countryRoutePath(country, 'en')).toBe('/car-rental-software/united-states')
    expect(countryRoutePath(country, 'fr')).toBe('/fr/car-rental-software/united-states')
  })

  it('creates self-canonical metadata with noindex for non-public states', () => {
    const country = publishedCountry()
    const metadata = buildCountryMetadata(country, 'en')
    expect(metadata.canonical).toBe('https://pevvy.io/car-rental-software/united-states')
    expect(metadata.robots).toBe('index, follow')
    expect(metadata.alternates).toEqual([
      { language: 'en', href: 'https://pevvy.io/car-rental-software/united-states' },
      { language: 'x-default', href: 'https://pevvy.io/car-rental-software/united-states' },
    ])

    const draft = { ...country, publicationStatus: 'DRAFT' as const }
    expect(buildCountryMetadata(draft, 'en').robots).toBe('noindex, nofollow, noarchive')
  })

  it('filters sitemap entries to independently eligible published variants', () => {
    const published = publishedCountry()
    const entries = publishedCountrySitemapEntries([published, countryRegistry[1]!])
    expect(entries).toEqual(['/car-rental-software/united-states'])
  })
})
