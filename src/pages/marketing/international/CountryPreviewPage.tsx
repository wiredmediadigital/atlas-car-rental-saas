import { ChevronDown } from 'lucide-react'
import { useEffect } from 'react'
import { useParams } from 'react-router-dom'

import {
  marketingPreviewCountryPath,
  marketingPreviewDirectoryPath,
} from '@/features/marketing/international/preview-paths'
import { usePublicPricing } from '@/features/marketing/queries'
import { buildCountryMetadata } from '@/features/marketing/international/metadata'
import { countryRegistry } from '@/features/marketing/international/registry'
import {
  getPriorityCountryContent,
  priorityCountrySlugs,
  type CountrySectionContent,
} from '@/features/marketing/international/priority-country-content'
import { resolveCountryPreviewRoute } from '@/features/marketing/international/preview'
import { FeatureGrid } from '@/pages/marketing/components/FeatureGrid'
import { MarketingFooter } from '@/pages/marketing/components/MarketingFooter'
import { MarketingHeader } from '@/pages/marketing/components/MarketingHeader'
import {
  FleetMock,
  OverviewMock,
  ReportsMock,
  RentalsMock,
} from '@/pages/marketing/components/ProductMocks'
import { PrimaryCta } from '@/pages/marketing/components/PrimaryCta'
import { PricingSection } from '@/pages/marketing/components/PricingSection'
import { NotFoundPage } from '@/pages/NotFoundPage'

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

const previewCountryLinks = priorityCountrySlugs.map((slug) => ({
  label:
    `${getPriorityCountryContent(slug)?.flag ?? ''} ${countryRegistry.find((country) => country.countrySlug === slug)?.countryName ?? slug}`.trim(),
  href: marketingPreviewCountryPath(slug),
}))

function useCountryMetadata(
  country: Parameters<typeof buildCountryMetadata>[0],
  language: string,
  preview: boolean,
) {
  useEffect(() => {
    const metadata = buildCountryMetadata(country, language)
    const previousTitle = document.title
    const previousLanguage = document.documentElement.lang
    const previousDescription = document.head.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    )?.content
    const previousRobots =
      document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content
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
    setMeta('og:url', metadata.openGraph.url, 'property')
    if (preview) setMeta('Cache-Control', 'no-store', 'http-equiv')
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
      if (previousRobots === undefined) document.head.querySelector('meta[name="robots"]')?.remove()
      else setMeta('robots', previousRobots)
      if (previousCanonical === undefined)
        document.head.querySelector('link[rel="canonical"]')?.remove()
      else if (canonical) canonical.href = previousCanonical
      if (preview) document.head.querySelector('meta[http-equiv="Cache-Control"]')?.remove()
      document.head
        .querySelectorAll('link[data-pevvy-country-alternate]')
        .forEach((link) => link.remove())
    }
  }, [country, language, preview])
}

function CapabilitySection({
  content,
  id,
  sectionLabel,
  Visual,
}: {
  content: CountrySectionContent
  id: string
  sectionLabel: string
  Visual: typeof RentalsMock
}) {
  return (
    <section id={id} className="border-line scroll-mt-20 border-t">
      <div className="mx-auto grid max-w-[1220px] items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <div>
          <p className="text-ink-subtle text-[0.75rem] font-semibold tracking-[0.08em] uppercase">
            {sectionLabel}
          </p>
          <h2 className="text-ink mt-3 text-[1.75rem] leading-tight font-semibold tracking-tight sm:text-2xl lg:text-[2rem]">
            <span className="sr-only">{sectionLabel}: </span>
            {content.heading}
          </h2>
          <p className="text-ink-muted mt-4 max-w-lg text-base leading-7">{content.body}</p>
          <ul className="mt-6 space-y-3">
            {content.points.map((point) => (
              <li key={point} className="text-ink flex items-start gap-2.5 text-sm">
                <span
                  className="bg-brand-600 mt-1.5 size-2 shrink-0 rounded-full"
                  aria-hidden="true"
                />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <Visual />
      </div>
    </section>
  )
}

function FaqSection({ faqs }: { faqs: readonly { question: string; answer: string }[] }) {
  return (
    <section id="faq" className="border-line scroll-mt-20 border-t">
      <div className="mx-auto max-w-[1220px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <p className="text-ink-subtle text-[0.75rem] font-semibold tracking-[0.08em] uppercase">
              Country questions
            </p>
            <h2 className="text-ink mt-3 text-[1.875rem] font-semibold tracking-tight sm:text-[2.25rem]">
              Frequently asked questions
            </h2>
            <p className="text-ink-muted mt-4 max-w-sm text-[0.9375rem] leading-6">
              Product-focused answers for rental operators evaluating Pevvy in this market.
            </p>
          </div>
          <div className="border-line border-t">
            {faqs.map((faq) => (
              <details key={faq.question} className="border-line group border-b">
                <summary className="text-ink flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-[0.9375rem] font-medium hover:text-brand-700 [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <ChevronDown
                    aria-hidden="true"
                    className="text-ink-subtle mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="text-ink-muted max-w-[62ch] pb-5 text-[0.875rem] leading-6">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function PriorityCountryLandingPage({
  country,
  content,
  pricing,
}: {
  country: Parameters<typeof buildCountryMetadata>[0]
  content: NonNullable<ReturnType<typeof getPriorityCountryContent>>
  pricing: Parameters<typeof PricingSection>[0]['pricing']
}) {
  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader
        pricing={pricing}
        countryLinks={previewCountryLinks}
        countryDirectoryHref={marketingPreviewDirectoryPath}
      />
      <main id="main">
        <section className="mx-auto grid max-w-[1220px] gap-10 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:px-8 lg:pt-24">
          <div>
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              {content.flag} Vehicle rental and fleet management in {country.countryName}
            </p>
            <h1 className="text-ink mt-3 max-w-xl text-[2.25rem] leading-[1.1] font-semibold tracking-tight sm:text-[3.25rem]">
              {content.heroTitle}
            </h1>
            <p className="text-ink-muted mt-5 max-w-xl text-lg leading-8">
              {content.heroDescription}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <PrimaryCta className="font-semibold" />
              <a
                href="#pricing"
                className="border-line-strong text-ink hover:bg-surface-inset flex h-10 items-center justify-center rounded-md border px-4 text-sm font-medium transition-colors sm:h-auto sm:border-none sm:px-2 sm:hover:bg-transparent sm:hover:underline"
              >
                See pricing
              </a>
            </div>
            <p className="text-ink-subtle mt-7 text-[0.8125rem] font-medium tracking-wide">
              Fleet · Rentals · Contracts · Payments · Reports · Team
            </p>
          </div>
          <OverviewMock />
        </section>

        <section id="market-relevance" className="bg-surface-inset border-line border-y">
          <div className="mx-auto max-w-[900px] px-4 py-16 sm:px-6 lg:px-8">
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              Local market relevance
            </p>
            <h2 className="text-ink mt-3 text-2xl font-semibold">
              A clearer operating view for {country.countryName}
            </h2>
            <p className="text-ink-muted mt-5 text-lg leading-8">{content.marketRelevance}</p>
            <h3 className="text-ink mt-10 text-xl font-semibold">
              Rental businesses that can use this workflow
            </h3>
            <ul className="text-ink-muted mt-5 grid gap-3 sm:grid-cols-2">
              {content.useCases.map((useCase) => (
                <li key={useCase} className="flex gap-2.5">
                  <span
                    className="bg-brand-600 mt-2 size-2 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  {useCase}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="vehicle-categories" className="border-line border-b">
          <div className="mx-auto grid max-w-[900px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <p className="text-brand-700 text-sm font-semibold tracking-wide">
                Vehicle categories
              </p>
              <h2 className="text-ink mt-3 text-2xl font-semibold">
                Built for more than one kind of rental vehicle
              </h2>
              <p className="text-ink-muted mt-4 leading-7">
                This page uses verified Pevvy rental and fleet capabilities. Category-specific
                compliance, insurance, telematics, and local operating requirements remain separate
                review questions.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {content.vehicleCategories.map((category) => (
                <div key={category} className="bg-surface border-line rounded-lg border p-4">
                  <p className="text-ink text-sm font-semibold">{category}</p>
                </div>
              ))}
              <div className="bg-surface-inset border-line rounded-lg border p-4 sm:col-span-2">
                <p className="text-ink-subtle text-xs font-semibold tracking-wide uppercase">
                  Relevant business categories
                </p>
                <p className="text-ink-muted mt-2 text-sm leading-6">
                  {content.businessCategories.join(' · ')}
                </p>
              </div>
            </div>
          </div>
        </section>

        <CapabilitySection
          id="rental-contracts"
          sectionLabel="Rental and contract management"
          content={content.rentalOperations}
          Visual={RentalsMock}
        />
        <CapabilitySection
          id="fleet-scheduling"
          sectionLabel="Fleet and scheduling"
          content={content.fleetOperations}
          Visual={FleetMock}
        />
        <CapabilitySection
          id="financial-operations"
          sectionLabel="Financial and operational management"
          content={content.financialOperations}
          Visual={ReportsMock}
        />

        <section id="modules" className="scroll-mt-20">
          <h2 className="sr-only">All-inclusive product modules</h2>
          <FeatureGrid />
        </section>

        <section id="why-pevvy" className="bg-surface-inset border-line scroll-mt-20 border-y">
          <div className="mx-auto max-w-[900px] px-4 py-16 text-center sm:px-6 lg:px-8">
            <p className="text-brand-700 text-sm font-semibold tracking-wide">Why choose Pevvy</p>
            <h2 className="text-ink mt-3 text-3xl font-semibold">
              <span className="sr-only">Why choose Pevvy: </span>
              {content.whyChoose.heading}
            </h2>
            <p className="text-ink-muted mx-auto mt-5 max-w-2xl text-lg leading-8">
              {content.whyChoose.body}
            </p>
            <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
              {content.whyChoose.points.map((point) => (
                <div key={point} className="bg-surface border-line rounded-lg border p-4">
                  <p className="text-ink text-sm font-semibold">{point}</p>
                </div>
              ))}
            </div>
            <p className="text-ink mt-8 text-xl font-semibold">
              Every module included. Priced by fleet size.
            </p>
          </div>
        </section>

        <PricingSection pricing={pricing} />

        <section id="target-markets" className="border-line scroll-mt-20 border-t">
          <div className="mx-auto max-w-[900px] px-4 py-16 sm:px-6 lg:px-8">
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              Prospective markets
            </p>
            <h2 className="text-ink mt-3 text-2xl font-semibold">
              Target markets in {country.countryName}
            </h2>
            <p className="text-ink-muted mt-4 max-w-2xl leading-7">
              These cities guide local content review. They are prospective markets, not Pevvy
              offices or service-territory claims.
            </p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {content.cities.map((city) => (
                <li
                  key={city}
                  className="bg-surface border-line rounded-lg border px-4 py-3 text-sm font-medium"
                >
                  {city}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-brand-900">
          <div className="mx-auto max-w-[900px] px-4 py-16 text-center sm:px-6 sm:py-20 lg:px-8">
            <p className="text-brand-200 text-sm font-semibold tracking-wide uppercase">
              Get started
            </p>
            <h2 className="text-ink-inverse mx-auto mt-3 max-w-xl text-3xl font-semibold">
              Ready to run your {country.countryName} rental business from one place?
            </h2>
            <p className="text-brand-100 mx-auto mt-4 max-w-xl leading-7">
              Explore the existing Pevvy workspace for fleet, rentals, contracts, payments, and
              reporting.
            </p>
            <div className="mt-8">
              <PrimaryCta variant="secondary" className="font-semibold" />
            </div>
          </div>
        </section>

        <FaqSection faqs={content.faqs} />
      </main>
      <MarketingFooter
        countryLinks={previewCountryLinks}
        countryDirectoryHref={marketingPreviewDirectoryPath}
      />
    </div>
  )
}

export function CountryPreviewPage() {
  const { countrySlug } = useParams<{ countrySlug: string }>()
  const route = resolveCountryPreviewRoute(countrySlug ?? '')
  const { data: pricing } = usePublicPricing()
  const metadataCountry = route.kind === 'not-found' ? countryRegistry[0]! : route.country

  useCountryMetadata(metadataCountry, 'en', true)

  if (route.kind === 'not-found') return <NotFoundPage />
  return (
    <PriorityCountryLandingPage country={route.country} content={route.content} pricing={pricing} />
  )
}
