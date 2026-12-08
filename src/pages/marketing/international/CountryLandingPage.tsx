import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router-dom'

import { usePublicPricing } from '@/features/marketing/queries'
import { FeatureGrid } from '@/pages/marketing/components/FeatureGrid'
import { MarketingFooter } from '@/pages/marketing/components/MarketingFooter'
import { MarketingHeader } from '@/pages/marketing/components/MarketingHeader'
import { OverviewMock } from '@/pages/marketing/components/ProductMocks'
import { PrimaryCta } from '@/pages/marketing/components/PrimaryCta'
import { PricingSection } from '@/pages/marketing/components/PricingSection'
import { NotFoundPage } from '@/pages/NotFoundPage'

import { buildCountryMetadata } from '@/features/marketing/international/metadata'
import { resolveCountryRoute } from '@/features/marketing/international/publication'

function setMeta(
  name: string,
  content: string,
  attribute: 'name' | 'property' | 'http-equiv' = 'name',
) {
  const selector = `meta[${attribute}="${name}"]`
  const element =
    document.head.querySelector<HTMLMetaElement>(selector) ?? document.createElement('meta')
  element.setAttribute(attribute, name)
  element.content = content
  document.head.appendChild(element)
}

export function CountryLandingPage() {
  const { countrySlug, languageCode } = useParams<{ countrySlug: string; languageCode?: string }>()
  const { pathname } = useLocation()
  const route = resolveCountryRoute(countrySlug ?? '', languageCode)
  const { data: pricing } = usePublicPricing()

  useEffect(() => {
    if (route.kind !== 'published') return
    const routePrefix = pathname.includes('/vehicle-rental-software/')
      ? 'vehicle-rental-software'
      : 'car-rental-software'
    const metadata = buildCountryMetadata(route.country, route.language, routePrefix)
    const previousTitle = document.title
    const previousLanguage = document.documentElement.lang
    const previousDescription = document.head.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    )?.content
    const previousCanonical =
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href

    document.title = metadata.title
    document.documentElement.lang = metadata.language
    setMeta('description', metadata.description)
    setMeta('robots', metadata.robots)
    setMeta('X-Robots-Tag', metadata.robots, 'http-equiv')
    setMeta('og:type', metadata.openGraph.type, 'property')
    setMeta('og:title', metadata.openGraph.title, 'property')
    setMeta('og:description', metadata.openGraph.description, 'property')
    document.head
      .querySelectorAll('link[data-pevvy-country-alternate]')
      .forEach((link) => link.remove())
    for (const alternate of metadata.alternates) {
      const link = document.createElement('link')
      link.rel = 'alternate'
      link.hreflang = alternate.language
      link.href = alternate.href
      link.dataset.pevvyCountryAlternate = 'true'
      document.head.appendChild(link)
    }
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = metadata.canonical

    return () => {
      document.title = previousTitle
      document.documentElement.lang = previousLanguage
      if (previousDescription === undefined)
        document.head.querySelector('meta[name="description"]')?.remove()
      else setMeta('description', previousDescription)
      if (previousCanonical === undefined)
        document.head.querySelector('link[rel="canonical"]')?.remove()
      else if (canonical) canonical.href = previousCanonical
      document.head
        .querySelectorAll('link[data-pevvy-country-alternate]')
        .forEach((link) => link.remove())
    }
  }, [pathname, route])

  if (route.kind !== 'published') return <NotFoundPage />
  const { country } = route
  const content = country.languageVariants[route.language]?.content ?? country.content

  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader />
      <main id="main">
        <section className="mx-auto grid max-w-[1220px] gap-10 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:px-8 lg:pt-24">
          <div>
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              Car rental management software
            </p>
            <h1 className="text-ink mt-3 max-w-xl text-[2.25rem] leading-[1.1] font-semibold tracking-tight sm:text-[3.25rem]">
              {content.heroTitle}
            </h1>
            <p className="text-ink-muted mt-5 max-w-xl text-lg leading-8">
              {content.heroDescription}
            </p>
            <div className="mt-8">
              <PrimaryCta className="font-semibold" />
            </div>
          </div>
          <OverviewMock />
        </section>

        <section className="bg-surface-inset border-line border-y px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[900px]">
            <p className="text-ink-muted text-lg leading-8">{content.marketOverview}</p>
            <h2 className="text-ink mt-10 text-2xl font-semibold">
              Built for rental operators in {country.countryName}
            </h2>
            <ul className="text-ink-muted mt-5 grid gap-3 sm:grid-cols-2">
              {content.businessUseCases.map((useCase) => (
                <li key={useCase}>{useCase}</li>
              ))}
            </ul>
            <p className="text-ink-muted mt-8 text-sm">
              Target markets include {country.cities.join(', ')}. These are commercial research
              targets, not Pevvy offices or service-territory claims.
            </p>
          </div>
        </section>

        <FeatureGrid />
        <PricingSection pricing={pricing} />
        <section className="bg-brand-700 px-4 py-16 text-center sm:px-6 lg:px-8">
          <h2 className="text-ink-inverse text-3xl font-semibold">
            Run your rental business from one place.
          </h2>
          <div className="mt-6">
            <PrimaryCta variant="secondary" className="font-semibold" />
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  )
}
