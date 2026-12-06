import { describe, expect, it } from 'vitest'

import { countryRegistry } from './registry'
import {
  canTransitionPublicationState,
  isPubliclyEligible,
  resolveCountryRoute,
} from './publication'
import { validateCountryRegistry } from './validation'
import type { CountryMarketingConfig } from './types'

function publishedCountry(overrides: Partial<CountryMarketingConfig> = {}): CountryMarketingConfig {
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
      primaryKeyword: 'Car rental management software USA',
    },
    content: {
      ...country.content,
      heroTitle: 'Car rental management software for US operators',
      heroDescription: 'Manage rentals, fleet, contracts and reporting in one workspace.',
      marketOverview: 'A reusable local-market overview.',
      businessUseCases: ['Independent car rental companies'],
      faqs: [{ question: 'Can I manage my fleet?', answer: 'Yes, with the existing fleet tools.' }],
    },
    approval: {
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
    ...overrides,
  }
}

describe('international country registry', () => {
  it('contains exactly the 30 authorized prospective countries', () => {
    expect(countryRegistry).toHaveLength(30)
    expect(validateCountryRegistry(countryRegistry)).toEqual({ valid: true, errors: [] })
  })

  it('keeps every actual country non-public and commercially unverified', () => {
    expect(countryRegistry.every((country) => country.publicationStatus === 'DRAFT')).toBe(true)
    expect(countryRegistry.every((country) => country.indexingEligible === false)).toBe(true)
    expect(countryRegistry.every((country) => country.commercialReadiness === 'UNVERIFIED')).toBe(
      true,
    )
    expect(countryRegistry.every((country) => country.approval.publicationApproved === false)).toBe(
      true,
    )
  })

  it('rejects duplicate identifiers and slugs', () => {
    const first = countryRegistry[0]!
    const second = countryRegistry[1]!
    const result = validateCountryRegistry([
      ...countryRegistry.slice(0, 28),
      first,
      { ...first, countryCode: second.countryCode },
    ])
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toMatch(/countryCode|countrySlug/)
  })
})

describe('publication lifecycle', () => {
  it('does not permit a direct draft-to-published transition', () => {
    expect(canTransitionPublicationState('DRAFT', 'PUBLISHED')).toBe(false)
    expect(canTransitionPublicationState('DRAFT', 'CONTENT_REVIEW')).toBe(true)
    expect(canTransitionPublicationState('PUBLISHED', 'SUSPENDED')).toBe(true)
    expect(canTransitionPublicationState('ARCHIVED', 'PUBLISHED')).toBe(false)
  })

  it('requires approvals and language approval before public eligibility', () => {
    const country = publishedCountry()
    expect(isPubliclyEligible(country, 'en')).toBe(true)
    expect(
      isPubliclyEligible(
        { ...country, approval: { ...country.approval, contentReviewed: false } },
        'en',
      ),
    ).toBe(false)
    expect(
      isPubliclyEligible(
        {
          ...country,
          supportedLanguages: ['en', 'fr'],
          approval: { ...country.approval, languageApprovals: {} },
        },
        'fr',
      ),
    ).toBe(false)
  })

  it('resolves only an approved published variant for public routes', () => {
    const published = publishedCountry()
    const registry = [published]
    expect(resolveCountryRoute('united-states', undefined, registry)).toEqual({
      kind: 'published',
      country: published,
      language: 'en',
    })
    expect(resolveCountryRoute('united-states', 'fr', registry).kind).toBe('not-found')
    expect(resolveCountryRoute('missing-country', undefined, registry).kind).toBe('not-found')
    expect(resolveCountryRoute('united-states', undefined, countryRegistry).kind).toBe('not-found')
  })
})
