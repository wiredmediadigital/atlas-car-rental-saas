import { describe, expect, it } from 'vitest'

import {
  getSolution,
  leasingOpportunityRegistry,
  solutionRegistry,
  solutionSlugs,
} from './registry'

describe('marketing solution registry', () => {
  it('contains the twelve local priority solution pages with unique SEO and substantive content', () => {
    expect(solutionRegistry).toHaveLength(12)
    expect(solutionSlugs).toHaveLength(12)
    expect(new Set(solutionSlugs).size).toBe(12)

    for (const solution of solutionRegistry) {
      expect(solution.publicationStatus).toBe('DRAFT')
      expect(solution.indexingEligible).toBe(false)
      expect(solution.seo.title).toContain(solution.solutionName)
      expect(solution.seo.description.length).toBeGreaterThan(80)
      expect(solution.hero.headline.length).toBeGreaterThan(20)
      expect(solution.challenges.length).toBeGreaterThanOrEqual(3)
      expect(solution.capabilities.length).toBeGreaterThanOrEqual(3)
      expect(solution.workflows.length).toBeGreaterThanOrEqual(3)
      expect(solution.faqs).toHaveLength(4)
    }
  })

  it('resolves a solution by slug and keeps leasing as a future opportunity', () => {
    expect(getSolution('truck-rental-software')?.vehicleCategories).toContain('Commercial trucks')
    expect(getSolution('truck-leasing-software')).toBeUndefined()
    expect(leasingOpportunityRegistry).toHaveLength(2)
    expect(leasingOpportunityRegistry.every((entry) => entry.status === 'FUTURE_OPPORTUNITY')).toBe(
      true,
    )
  })
})
