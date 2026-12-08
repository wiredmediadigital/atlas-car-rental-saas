export const PUBLICATION_STATES = [
  'DRAFT',
  'CONTENT_REVIEW',
  'TECHNICAL_VALIDATION',
  'COMMERCIAL_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'SUSPENDED',
  'ARCHIVED',
] as const

export type PublicationStatus = (typeof PUBLICATION_STATES)[number]
export type ReadinessStatus =
  | 'UNVERIFIED'
  | 'TECHNICALLY_ASSESSED'
  | 'READY_WITH_LIMITATIONS'
  | 'REQUIRES_PRODUCT_WORK'
  | 'BLOCKED'
export type ComplianceStatus = 'PENDING' | 'REQUIRES_REVIEW' | 'ASSESSED' | 'APPROVED'
export type ResearchStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETE'

export interface CountryFaq {
  question: string
  answer: string
}

export interface CountrySeo {
  title: string
  description: string
  primaryKeyword: string
  secondaryKeywords: string[]
}

export interface CountryContent {
  heroTitle: string
  heroDescription: string
  marketOverview: string
  businessUseCases: string[]
  faqs: CountryFaq[]
}

export interface CountryLanguageVariant {
  seo: CountrySeo
  content: CountryContent
}

export interface LanguageApproval {
  approved: boolean
  approvedBy: string | null
  approvedAt: string | null
  evidence: string[]
}

export interface CountryApproval {
  contentReviewed: boolean
  technicalValidated: boolean
  commercialReviewed: boolean
  publicationApproved: boolean
  approvedBy: string | null
  approvedAt: string | null
  languageApprovals: Record<string, LanguageApproval>
}

export interface CountryMarketingConfig {
  countryCode: string
  countryName: string
  countrySlug: string
  region: string
  launchGroup: 1 | 2 | 3
  priority: number
  defaultLanguage: string
  supportedLanguages: string[]
  locale: string
  localCurrency: string
  cities: string[]
  publicationStatus: PublicationStatus
  indexingEligible: boolean
  commercialReadiness: ReadinessStatus
  productReadiness: ReadinessStatus
  complianceReview: ComplianceStatus
  researchStatus: ResearchStatus
  seo: CountrySeo
  content: CountryContent
  languageVariants: Record<string, CountryLanguageVariant>
  approval: CountryApproval
  approvalEvidence: string[]
  lastReviewedDate: string
}
