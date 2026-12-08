import { PUBLICATION_STATES, type CountryMarketingConfig } from './types'

const ISO_COUNTRIES = new Set([
  'US',
  'CA',
  'AE',
  'GB',
  'AU',
  'ZA',
  'SA',
  'JM',
  'NZ',
  'IE',
  'NG',
  'GH',
  'KE',
  'QA',
  'OM',
  'BS',
  'BB',
  'TT',
  'MU',
  'SG',
  'DE',
  'FR',
  'ES',
  'PT',
  'IT',
  'MX',
  'CR',
  'MY',
  'TH',
  'PH',
])

export interface RegistryValidationResult {
  valid: boolean
  errors: string[]
}

export function validateCountryRegistry(
  registry: readonly CountryMarketingConfig[],
  requireThirty = true,
): RegistryValidationResult {
  const errors: string[] = []
  if (requireThirty && registry.length !== 30)
    errors.push(`expected 30 countries, got ${registry.length}`)

  const codes = new Set<string>()
  const slugs = new Set<string>()
  for (const country of registry) {
    if (!ISO_COUNTRIES.has(country.countryCode))
      errors.push(`${country.countryCode}: unsupported ISO code`)
    if (codes.has(country.countryCode)) errors.push(`${country.countryCode}: duplicate countryCode`)
    codes.add(country.countryCode)
    if (slugs.has(country.countrySlug)) errors.push(`${country.countrySlug}: duplicate countrySlug`)
    slugs.add(country.countrySlug)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(country.countrySlug))
      errors.push(`${country.countryCode}: invalid slug`)
    if (!/^[A-Z]{3}$/.test(country.localCurrency))
      errors.push(`${country.countryCode}: invalid currency reference`)
    if (
      country.defaultLanguage.length < 2 ||
      !country.supportedLanguages.includes(country.defaultLanguage)
    ) {
      errors.push(`${country.countryCode}: default language is not supported`)
    }
    if (!country.cities.length) errors.push(`${country.countryCode}: missing target cities`)
    if (!PUBLICATION_STATES.includes(country.publicationStatus))
      errors.push(`${country.countryCode}: invalid publication state`)
    if (country.publicationStatus !== 'PUBLISHED' && country.indexingEligible !== false) {
      errors.push(`${country.countryCode}: non-published entries cannot be indexing eligible`)
    }
    for (const language of Object.keys(country.approval.languageApprovals)) {
      if (!country.supportedLanguages.includes(language))
        errors.push(`${country.countryCode}: approval for unsupported language ${language}`)
    }
    for (const language of Object.keys(country.languageVariants)) {
      if (!country.supportedLanguages.includes(language))
        errors.push(`${country.countryCode}: content for unsupported language ${language}`)
      const variant = country.languageVariants[language]
      if (!variant) {
        errors.push(`${country.countryCode}: missing language variant ${language}`)
        continue
      }
      if (
        !variant.seo.title ||
        !variant.seo.description ||
        !variant.content.heroTitle ||
        !variant.content.heroDescription
      ) {
        errors.push(`${country.countryCode}: incomplete language variant ${language}`)
      }
    }
    if (country.publicationStatus === 'DRAFT' && country.approval.publicationApproved) {
      errors.push(`${country.countryCode}: draft cannot be publication-approved`)
    }
  }
  return { valid: errors.length === 0, errors }
}
