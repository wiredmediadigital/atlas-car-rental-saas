import { priorityCountrySlugs } from '@/features/marketing/international/priority-country-content'
import { countryRegistry } from '@/features/marketing/international/registry'
import {
  marketingPreviewCountryPath,
  marketingPreviewDirectoryPath,
} from '@/features/marketing/international/preview-paths'
import { solutionRegistry } from '@/features/marketing/solutions/registry'
import { marketingPreviewSolutionPath } from '@/features/marketing/solutions/preview-paths'

import type { MarketingPreviewNavigationData } from './marketing-navigation'

export const developmentMarketingNavigationData: MarketingPreviewNavigationData = {
  countries: priorityCountrySlugs.flatMap((slug) => {
    const country = countryRegistry.find((entry) => entry.countrySlug === slug)
    return country
      ? [{ label: country.countryName, href: marketingPreviewCountryPath(country.countrySlug) }]
      : []
  }),
  solutions: solutionRegistry.map((solution) => ({
    label: solution.solutionName,
    href: marketingPreviewSolutionPath(solution.slug),
  })),
  countryDirectoryHref: marketingPreviewDirectoryPath,
  solutionDirectoryHref: '/solutions',
}
