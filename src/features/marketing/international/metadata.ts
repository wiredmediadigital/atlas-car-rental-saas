import { countryRegistry } from './registry'
import { isPubliclyEligible } from './publication'
import type { CountryMarketingConfig } from './types'

const ORIGIN = 'https://pevvy.io'

export function countryRoutePath(
  country: CountryMarketingConfig,
  language = country.defaultLanguage,
): string {
  return language === country.defaultLanguage
    ? `/car-rental-software/${country.countrySlug}`
    : `/${language}/car-rental-software/${country.countrySlug}`
}

export interface CountryMetadata {
  title: string
  description: string
  language: string
  canonical: string
  robots: 'index, follow' | 'noindex, nofollow, noarchive'
  cacheControl: 'public, max-age=300' | 'private, no-store'
  alternates: Array<{ language: string; href: string }>
  openGraph: { type: 'website'; url: string; title: string; description: string }
}

export function buildCountryMetadata(
  country: CountryMarketingConfig,
  language = country.defaultLanguage,
): CountryMetadata {
  const path = countryRoutePath(country, language)
  const canonical = `${ORIGIN}${path}`
  const eligible = isPubliclyEligible(country, language)
  const alternates = eligible
    ? [
        ...country.supportedLanguages
          .filter((entryLanguage) => isPubliclyEligible(country, entryLanguage))
          .map((entryLanguage) => ({
            language: entryLanguage,
            href: `${ORIGIN}${countryRoutePath(country, entryLanguage)}`,
          })),
        { language: 'x-default', href: `${ORIGIN}${countryRoutePath(country)}` },
      ]
    : []
  const variant = country.languageVariants[language]
  const seo = variant?.seo ?? country.seo

  return {
    title: seo.title || `${country.countryName} car rental management software | Pevvy`,
    description: seo.description || 'Pevvy car rental management software.',
    language,
    canonical,
    robots: eligible ? 'index, follow' : 'noindex, nofollow, noarchive',
    cacheControl: eligible ? 'public, max-age=300' : 'private, no-store',
    alternates,
    openGraph: {
      type: 'website',
      url: canonical,
      title: seo.title,
      description: seo.description,
    },
  }
}

export function publishedCountrySitemapEntries(
  registry: readonly CountryMarketingConfig[] = countryRegistry,
): string[] {
  return registry
    .filter((country) => isPubliclyEligible(country, country.defaultLanguage))
    .map((country) => countryRoutePath(country))
}

export function publishedCountryNavigationItems(
  registry: readonly CountryMarketingConfig[] = countryRegistry,
): Array<{ label: string; href: string }> {
  return registry
    .filter((country) => isPubliclyEligible(country, country.defaultLanguage))
    .map((country) => ({ label: country.countryName, href: countryRoutePath(country) }))
}
