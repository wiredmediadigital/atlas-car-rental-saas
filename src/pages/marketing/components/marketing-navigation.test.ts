import { describe, expect, it } from 'vitest'

import { buildMarketingNavigation } from './marketing-navigation'
import { developmentMarketingNavigationData } from './marketing-navigation.preview'

describe('marketing navigation', () => {
  it('uses one ordered navigation model with both preview directories', () => {
    const navigation = buildMarketingNavigation({
      mode: 'development',
      pricing: undefined,
      previewData: developmentMarketingNavigationData,
    })

    expect(navigation.primary.map((item) => item.label)).toEqual([
      'Features',
      'Solutions',
      'Operations',
      'Insights',
      'Countries',
      'Pricing',
    ])
    expect(navigation.solutions).toHaveLength(12)
    expect(navigation.countries).toHaveLength(10)
    expect(navigation.solutionDirectoryHref).toBe('/solutions')
    expect(navigation.countryDirectoryHref).toBe('/countries')
  })

  it('uses homepage section links from nested marketing routes', () => {
    const navigation = buildMarketingNavigation({
      mode: 'development',
      pricing: undefined,
      pathname: '/__preview/solutions/truck-rental-software',
      previewData: developmentMarketingNavigationData,
    })

    expect(navigation.primary.find((item) => item.label === 'Features')?.href).toBe('/#features')
    expect(navigation.primary.find((item) => item.label === 'Pricing')?.href).toBe('/#pricing')
  })

  it('does not expose draft directories or entries in production mode', () => {
    const navigation = buildMarketingNavigation({ mode: 'production', pricing: undefined })

    expect(navigation.countries).toEqual([])
    expect(navigation.solutions).toEqual([])
    expect(navigation.countryDirectoryHref).toBeUndefined()
    expect(navigation.solutionDirectoryHref).toBeUndefined()
  })
})
