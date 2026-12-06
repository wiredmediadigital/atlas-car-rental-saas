import { countryRegistry } from './registry'
import { buildPreviewCountry, getPriorityCountryContent } from './priority-country-content'
import type { CountryMarketingConfig } from './types'

export type CountryPreviewRouteResolution =
  | {
      kind: 'preview'
      country: CountryMarketingConfig
      content: NonNullable<ReturnType<typeof getPriorityCountryContent>>
    }
  | { kind: 'not-found' }

export function resolveCountryPreviewRoute(
  countrySlug: string,
  registry: readonly CountryMarketingConfig[] = countryRegistry,
): CountryPreviewRouteResolution {
  const country = buildPreviewCountry(countrySlug, registry)
  const content = getPriorityCountryContent(countrySlug)
  if (!country || !content) return { kind: 'not-found' }
  return { kind: 'preview', country, content }
}
