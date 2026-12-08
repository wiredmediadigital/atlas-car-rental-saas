import { describe, expect, it } from 'vitest'

import { countryRegistry } from '@/features/marketing/international/registry'
import { buildMarketingPrerenderManifest } from './prerender'
import { solutionRegistry } from '@/features/marketing/solutions/registry'

describe('marketing prerender manifest', () => {
  it('keeps the live manifest to the homepage while M1.1 entries are drafts', () => {
    const manifest = buildMarketingPrerenderManifest()

    expect(manifest.map((entry) => entry.path)).toEqual(['/'])
    expect(manifest[0]?.robots).toBe('index, follow')
  })

  it('renders synthetic approved country and solution fixtures only', () => {
    const country = countryRegistry[0]
    const solution = solutionRegistry[0]
    if (!country || !solution) throw new Error('Expected marketing fixtures')

    const approvedCountry = {
      ...country,
      publicationStatus: 'PUBLISHED' as const,
      indexingEligible: true,
      seo: {
        ...country.seo,
        title: 'Vehicle rental software in the United States | Pevvy',
        description: 'Vehicle rental software for United States operators.',
      },
      content: {
        ...country.content,
        heroTitle: 'Vehicle rental software for United States operators',
        heroDescription: 'Manage a connected rental operation.',
      },
      approval: {
        ...country.approval,
        contentReviewed: true,
        technicalValidated: true,
        commercialReviewed: true,
        publicationApproved: true,
        approvedBy: 'synthetic-owner',
        approvedAt: '2026-12-06T00:00:00.000Z',
        languageApprovals: {
          en: {
            approved: true,
            approvedBy: 'synthetic-owner',
            approvedAt: '2026-12-06T00:00:00.000Z',
            evidence: ['synthetic-review'],
          },
        },
      },
      approvalEvidence: ['synthetic-review'],
    }
    const approvedSolution = {
      ...solution,
      publicationStatus: 'PUBLISHED',
      indexingEligible: true,
    }

    const manifest = buildMarketingPrerenderManifest({
      countries: [approvedCountry],
      solutions: [approvedSolution],
      origin: 'https://example.test',
    })

    expect(manifest.map((entry) => entry.path)).toEqual([
      '/',
      '/car-rental-software/united-states',
      '/vehicle-rental-software',
    ])
    expect(manifest[1]?.canonical).toBe('https://example.test/car-rental-software/united-states')
    expect(manifest[2]?.canonical).toBe('https://example.test/vehicle-rental-software')
    expect(manifest.every((entry) => !entry.path.startsWith('/__preview/'))).toBe(true)
  })

  it('prepares the vehicle-rental country prefix without changing the compatibility default', () => {
    const country = countryRegistry[0]
    if (!country) throw new Error('Expected a country fixture')
    const approvedCountry = {
      ...country,
      publicationStatus: 'PUBLISHED' as const,
      indexingEligible: true,
      seo: {
        ...country.seo,
        title: 'Vehicle rental software in the United States | Pevvy',
        description: 'Vehicle rental software for United States operators.',
      },
      content: {
        ...country.content,
        heroTitle: 'Vehicle rental software for United States operators',
        heroDescription: 'Manage a connected rental operation.',
      },
      approval: {
        ...country.approval,
        contentReviewed: true,
        technicalValidated: true,
        commercialReviewed: true,
        publicationApproved: true,
        approvedBy: 'synthetic-owner',
        approvedAt: '2026-12-06T00:00:00.000Z',
        languageApprovals: {
          en: {
            approved: true,
            approvedBy: 'synthetic-owner',
            approvedAt: '2026-12-06T00:00:00.000Z',
            evidence: ['synthetic-review'],
          },
        },
      },
      approvalEvidence: ['synthetic-review'],
    }
    const manifest = buildMarketingPrerenderManifest({
      countries: [approvedCountry],
      origin: 'https://example.test',
      countryPathPrefix: 'vehicle-rental-software',
    })

    expect(manifest[1]?.path).toBe('/vehicle-rental-software/united-states')
    expect(manifest[1]?.canonical).toBe(
      'https://example.test/vehicle-rental-software/united-states',
    )
  })
})
