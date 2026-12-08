import { buildCountryMetadata, countryRoutePath } from '../international/metadata'
import { isPubliclyEligible } from '../international/publication'
import { countryRegistry } from '../international/registry'
import type { CountryMarketingConfig } from '../international/types'
import { solutionRegistry } from '../solutions/registry'

const DEFAULT_ORIGIN = 'https://pevvy.io'

export interface MarketingPrerenderEntry {
  path: string
  canonical: string
  title: string
  description: string
  robots: 'index, follow'
}

export interface PrerenderSolutionCandidate {
  proposedPath: string
  seo: { title: string; description: string }
  publicationStatus: string
  indexingEligible: boolean
}

export interface MarketingPrerenderInput {
  countries?: readonly CountryMarketingConfig[]
  solutions?: readonly PrerenderSolutionCandidate[]
  origin?: string
  /** Compatibility default; migration can be enabled only after owner approval. */
  countryPathPrefix?: 'car-rental-software' | 'vehicle-rental-software'
}

/**
 * Returns only public, indexable marketing routes for a future static renderer.
 * This pure manifest builder deliberately does not write dist/ or change the
 * production sitemap. It gives a build-time renderer one publication gate to
 * use when owner approvals and deployment support exist.
 */
export function buildMarketingPrerenderManifest({
  countries = countryRegistry,
  solutions = solutionRegistry,
  origin = DEFAULT_ORIGIN,
  countryPathPrefix = 'car-rental-software',
}: MarketingPrerenderInput = {}): MarketingPrerenderEntry[] {
  const homepage: MarketingPrerenderEntry = {
    path: '/',
    canonical: origin.endsWith('/') ? origin : `${origin}/`,
    title: 'Vehicle Rental & Fleet Management Software | Pevvy',
    description:
      'Pevvy connects vehicles, rentals, contracts, customers, payments and reporting for vehicle rental businesses.',
    robots: 'index, follow',
  }

  const countryEntries = countries.flatMap((country) =>
    country.supportedLanguages
      .filter((language) => isPubliclyEligible(country, language))
      .map((language) => {
        const metadata = buildCountryMetadata(country, language, countryPathPrefix, origin)
        return {
          path: countryRoutePath(country, language, countryPathPrefix),
          canonical: metadata.canonical,
          title: metadata.title,
          description: metadata.description,
          robots: 'index, follow' as const,
        }
      }),
  )

  const solutionEntries = solutions
    .filter((solution) => solution.publicationStatus === 'PUBLISHED' && solution.indexingEligible)
    .map((solution) => ({
      path: solution.proposedPath,
      canonical: `${origin}${solution.proposedPath}`,
      title: solution.seo.title,
      description: solution.seo.description,
      robots: 'index, follow' as const,
    }))

  return [homepage, ...countryEntries, ...solutionEntries]
}
