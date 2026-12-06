import { countryRegistry } from './registry'
import type { CountryMarketingConfig, PublicationStatus } from './types'
import { validateCountryRegistry } from './validation'

const TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  DRAFT: ['CONTENT_REVIEW'],
  CONTENT_REVIEW: ['TECHNICAL_VALIDATION', 'DRAFT'],
  TECHNICAL_VALIDATION: ['COMMERCIAL_REVIEW', 'DRAFT'],
  COMMERCIAL_REVIEW: ['APPROVED', 'DRAFT'],
  APPROVED: ['PUBLISHED', 'DRAFT'],
  PUBLISHED: ['SUSPENDED', 'ARCHIVED'],
  SUSPENDED: ['DRAFT', 'ARCHIVED'],
  ARCHIVED: [],
}

export function canTransitionPublicationState(
  from: PublicationStatus,
  to: PublicationStatus,
): boolean {
  return TRANSITIONS[from].includes(to)
}

export function isPubliclyEligible(
  country: CountryMarketingConfig,
  language: string = country.defaultLanguage,
): boolean {
  if (country.publicationStatus !== 'PUBLISHED') return false
  if (country.indexingEligible !== true) return false
  if (!country.supportedLanguages.includes(language)) return false
  if (language !== country.defaultLanguage && !country.languageVariants[language]) return false
  if (
    !country.approval.contentReviewed ||
    !country.approval.technicalValidated ||
    !country.approval.commercialReviewed
  )
    return false
  if (
    !country.approval.publicationApproved ||
    !country.approval.approvedBy ||
    !country.approval.approvedAt
  )
    return false
  if (country.approvalEvidence.length === 0) return false
  const languageApproval = country.approval.languageApprovals[language]
  if (
    !languageApproval?.approved ||
    !languageApproval.approvedBy ||
    !languageApproval.approvedAt ||
    languageApproval.evidence.length === 0
  )
    return false
  const variant = country.languageVariants[language]
  const seo = variant?.seo ?? country.seo
  const content = variant?.content ?? country.content
  if (!seo.title || !seo.description || !content.heroTitle || !content.heroDescription) return false
  return true
}

export type CountryRouteResolution =
  { kind: 'published'; country: CountryMarketingConfig; language: string } | { kind: 'not-found' }

export function resolveCountryRoute(
  countrySlug: string,
  language: string | undefined,
  registry: readonly CountryMarketingConfig[] = countryRegistry,
): CountryRouteResolution {
  const country = registry.find((entry) => entry.countrySlug === countrySlug)
  const resolvedLanguage = language ?? country?.defaultLanguage ?? 'en'
  if (!country || !isPubliclyEligible(country, resolvedLanguage)) return { kind: 'not-found' }
  return { kind: 'published', country, language: resolvedLanguage }
}

export function validatePublicationRegistry(
  registry: readonly CountryMarketingConfig[] = countryRegistry,
) {
  return validateCountryRegistry(registry)
}
