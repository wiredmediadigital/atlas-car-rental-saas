import type { PublicPricing } from '@/features/marketing/api'
import { publishedCountryNavigationItems } from '@/features/marketing/international/metadata'

export type MarketingNavigationMode = 'development' | 'production'

export interface MarketingNavigationItem {
  label: string
  href: string
}

export interface MarketingNavigationGroup {
  label: string
  items: MarketingNavigationItem[]
}

export interface MarketingNavigation {
  primary: MarketingNavigationItem[]
  countries: MarketingNavigationItem[]
  solutions: MarketingNavigationItem[]
  countryGroups: MarketingNavigationGroup[]
  solutionGroups: MarketingNavigationGroup[]
  countryDirectoryHref?: string
  solutionDirectoryHref?: string
}

export interface MarketingPreviewNavigationData {
  countries: MarketingNavigationItem[]
  solutions: MarketingNavigationItem[]
  countryDirectoryHref: string
  solutionDirectoryHref: string
}

function sectionHref(pathname: string | undefined, section: string): string {
  return pathname === '/' || pathname === undefined ? `#${section}` : `/#${section}`
}

export function buildMarketingNavigation({
  mode = import.meta.env.DEV ? 'development' : 'production',
  pathname,
  previewData,
}: {
  mode?: MarketingNavigationMode
  pricing?: PublicPricing
  pathname?: string
  previewData?: MarketingPreviewNavigationData
} = {}): MarketingNavigation {
  const countries =
    mode === 'development' ? (previewData?.countries ?? []) : publishedCountryNavigationItems()
  const solutions = mode === 'development' ? (previewData?.solutions ?? []) : []
  const countryDirectoryHref =
    mode === 'development'
      ? previewData?.countryDirectoryHref
      : countries.length > 0
        ? '/countries'
        : undefined
  const solutionDirectoryHref =
    mode === 'development'
      ? previewData?.solutionDirectoryHref
      : solutions.length > 0
        ? '/solutions'
        : undefined
  const countryGroups = [{ label: 'Countries', items: countries }].filter(
    (group) => group.items.length > 0,
  )
  const solutionGroups = [{ label: 'Vehicle types', items: solutions }].filter(
    (group) => group.items.length > 0,
  )
  const primary: MarketingNavigationItem[] = [
    { label: 'Features', href: sectionHref(pathname, 'features') },
    ...(solutionDirectoryHref ? [{ label: 'Solutions', href: solutionDirectoryHref }] : []),
    { label: 'Operations', href: sectionHref(pathname, 'operations') },
    { label: 'Insights', href: sectionHref(pathname, 'insights') },
    ...(countryDirectoryHref ? [{ label: 'Countries', href: countryDirectoryHref }] : []),
    { label: 'Pricing', href: sectionHref(pathname, 'pricing') },
  ]

  return {
    primary,
    countries,
    solutions,
    countryGroups,
    solutionGroups,
    countryDirectoryHref,
    solutionDirectoryHref,
  }
}
