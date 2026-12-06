import { ChevronDown } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'

import { usePublicPricing } from '@/features/marketing/queries'
import {
  marketingPreviewSolutionPath,
  marketingPreviewSolutionsPath,
} from '@/features/marketing/solutions/preview-paths'
import { resolveSolutionPreviewRoute } from '@/features/marketing/solutions/preview'
import { solutionRegistry } from '@/features/marketing/solutions/registry'
import { marketingPreviewCountryPath } from '@/features/marketing/international/preview-paths'
import { countryRegistry } from '@/features/marketing/international/registry'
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

function useSolutionMetadata(solution: (typeof solutionRegistry)[number] | undefined) {
  useEffect(() => {
    if (!solution) return
    const previousTitle = document.title
    const previousDescription = document.head.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    )?.content
    const previousRobots =
      document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content
    const previousXRobots = document.head.querySelector<HTMLMetaElement>(
      'meta[http-equiv="X-Robots-Tag"]',
    )?.content
    const previousOgTitle = document.head.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    )?.content
    const previousOgDescription = document.head.querySelector<HTMLMetaElement>(
      'meta[property="og:description"]',
    )?.content
    const previousCacheControl = document.head.querySelector<HTMLMetaElement>(
      'meta[http-equiv="Cache-Control"]',
    )?.content
    const previousCanonical =
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href

    document.title = solution.seo.title
    setMeta('description', solution.seo.description)
    setMeta('robots', 'noindex, nofollow, noarchive')
    setMeta('X-Robots-Tag', 'noindex, nofollow, noarchive', 'http-equiv')
    setMeta('og:title', solution.seo.title, 'property')
    setMeta('og:description', solution.seo.description, 'property')
    setMeta('Cache-Control', 'no-store', 'http-equiv')
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = `https://pevvy.io${solution.proposedPath}`

    return () => {
      document.title = previousTitle
      if (previousDescription === undefined)
        document.head.querySelector('meta[name="description"]')?.remove()
      else setMeta('description', previousDescription)
      if (previousRobots === undefined) document.head.querySelector('meta[name="robots"]')?.remove()
      else setMeta('robots', previousRobots)
      if (previousXRobots === undefined)
        document.head.querySelector('meta[http-equiv="X-Robots-Tag"]')?.remove()
      else setMeta('X-Robots-Tag', previousXRobots, 'http-equiv')
      if (previousOgTitle === undefined)
        document.head.querySelector('meta[property="og:title"]')?.remove()
      else setMeta('og:title', previousOgTitle, 'property')
      if (previousOgDescription === undefined)
        document.head.querySelector('meta[property="og:description"]')?.remove()
      else setMeta('og:description', previousOgDescription, 'property')
      if (previousCanonical === undefined)
        document.head.querySelector('link[rel="canonical"]')?.remove()
      else if (canonical) canonical.href = previousCanonical
      if (previousCacheControl === undefined)
        document.head.querySelector('meta[http-equiv="Cache-Control"]')?.remove()
      else setMeta('Cache-Control', previousCacheControl, 'http-equiv')
    }
  }, [solution])
}

const solutionLinks = solutionRegistry.map((solution) => ({
  label: solution.solutionName,
  href: marketingPreviewSolutionPath(solution.slug),
}))

function ContentSection({
  label,
  heading,
  items,
  Visual,
  reverse = false,
}: {
  label: string
  heading: string
  items: readonly string[]
  Visual: typeof RentalsMock
  reverse?: boolean
}) {
  return (
    <section className="border-line border-t">
      <div
        className={`mx-auto grid max-w-[1220px] items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8 ${reverse ? 'lg:[&>*:first-child]:order-2' : ''}`}
      >
        <div>
          <p className="text-ink-subtle text-xs font-semibold tracking-[0.08em] uppercase">
            {label}
          </p>
          <h2 className="text-ink mt-3 text-2xl font-semibold">{heading}</h2>
          <ul className="mt-6 space-y-3">
            {items.map((item) => (
              <li key={item} className="text-ink flex items-start gap-2.5 text-sm">
                <span
                  className="bg-brand-600 mt-1.5 size-2 shrink-0 rounded-full"
                  aria-hidden="true"
                />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <Visual />
      </div>
    </section>
  )
}

function SolutionFaqs({ faqs }: { faqs: readonly { question: string; answer: string }[] }) {
  return (
    <section className="border-line border-t">
      <div className="mx-auto max-w-[1220px] px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.75fr_1fr] lg:gap-16">
          <div>
            <p className="text-ink-subtle text-xs font-semibold tracking-[0.08em] uppercase">
              Solution questions
            </p>
            <h2 className="text-ink mt-3 text-3xl font-semibold">Frequently asked questions</h2>
          </div>
          <div className="border-line border-t">
            {faqs.map((faq) => (
              <details key={faq.question} className="border-line group border-b">
                <summary className="text-ink flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <ChevronDown
                    className="text-ink-subtle size-4 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="text-ink-muted max-w-[62ch] pb-5 text-sm leading-6">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export function SolutionPreviewPage() {
  const { solutionSlug } = useParams<{ solutionSlug: string }>()
  const route = resolveSolutionPreviewRoute(solutionSlug ?? '')
  const { data: pricing } = usePublicPricing()
  useSolutionMetadata(route.kind === 'preview' ? route.solution : undefined)

  if (route.kind === 'not-found') return <NotFoundPage />
  const { solution } = route
  const relatedSolutions = solution.relatedSolutions
    .map((slug) => solutionRegistry.find((entry) => entry.slug === slug))
    .filter((entry): entry is (typeof solutionRegistry)[number] => Boolean(entry))
  const relatedCountries = solution.relatedCountries
    .map((slug) => countryRegistry.find((entry) => entry.countrySlug === slug))
    .filter((entry): entry is (typeof countryRegistry)[number] => Boolean(entry))

  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader
        solutionLinks={solutionLinks}
        solutionDirectoryHref={marketingPreviewSolutionsPath}
      />
      <main id="main">
        <section className="mx-auto grid max-w-[1220px] gap-10 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8 lg:pt-24">
          <div>
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              {solution.hero.eyebrow}
            </p>
            <h1 className="text-ink mt-3 max-w-xl text-[2.25rem] leading-[1.1] font-semibold tracking-tight sm:text-[3.25rem]">
              {solution.hero.headline}
            </h1>
            <p className="text-ink-muted mt-5 max-w-xl text-lg leading-8">
              {solution.hero.description}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <PrimaryCta className="font-semibold" />
              <Link
                to="#pricing"
                className="border-line-strong text-ink flex h-10 items-center justify-center rounded-md border px-4 text-sm font-medium sm:border-none sm:px-2"
              >
                See pricing
              </Link>
            </div>
            <p className="text-ink-subtle mt-7 text-xs font-medium tracking-wide">
              Any vehicle · One connected platform
            </p>
          </div>
          <OverviewMock />
        </section>

        <section className="bg-surface-inset border-line border-y">
          <div className="mx-auto max-w-[1000px] px-4 py-16 sm:px-6 lg:px-8">
            <p className="text-brand-700 text-sm font-semibold tracking-wide">
              Rental business challenges
            </p>
            <h2 className="text-ink mt-3 text-2xl font-semibold">
              Rental business challenges for {solution.solutionName.toLowerCase()}
            </h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-3">
              {solution.challenges.map((challenge) => (
                <li
                  key={challenge}
                  className="bg-surface border-line rounded-lg border p-4 text-sm leading-6"
                >
                  {challenge}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <ContentSection
          label="Supported workflows"
          heading="Supported workflows across the rental lifecycle"
          items={solution.workflows}
          Visual={RentalsMock}
        />
        <ContentSection
          label="Vehicle and fleet management"
          heading="Keep the fleet and the booking calendar aligned"
          items={solution.capabilities}
          Visual={FleetMock}
          reverse
        />
        <ContentSection
          label="Contracts, payments and reporting"
          heading="Keep operational and financial context together"
          items={solution.capabilities.slice(0, 3)}
          Visual={ReportsMock}
        />

        <section className="scroll-mt-20">
          <h2 className="sr-only">All-inclusive product modules</h2>
          <FeatureGrid />
        </section>
        <PricingSection pricing={pricing} />

        <section className="border-line border-t">
          <div className="mx-auto max-w-[1000px] px-4 py-16 sm:px-6 lg:px-8">
            <h2 className="text-ink text-2xl font-semibold">
              Relevant vehicles and rental businesses
            </h2>
            <div className="mt-6 grid gap-8 sm:grid-cols-2">
              <div>
                <p className="text-ink-subtle text-xs font-semibold uppercase">
                  Vehicle categories
                </p>
                <p className="text-ink-muted mt-3 leading-7">
                  {solution.vehicleCategories.join(' · ')}
                </p>
              </div>
              <div>
                <p className="text-ink-subtle text-xs font-semibold uppercase">
                  Business categories
                </p>
                <p className="text-ink-muted mt-3 leading-7">
                  {solution.businessCategories.join(' · ')}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="border-line border-t">
          <div className="mx-auto max-w-[1000px] px-4 py-16 sm:px-6 lg:px-8">
            <h2 className="text-ink text-2xl font-semibold">
              Explore related solutions and markets
            </h2>
            <div className="mt-6 grid gap-8 sm:grid-cols-2">
              <div>
                <h3 className="text-ink font-semibold">Related solutions</h3>
                <ul className="mt-3 space-y-2">
                  {relatedSolutions.map((entry) => (
                    <li key={entry.slug}>
                      <Link
                        className="text-brand-700 text-sm hover:underline"
                        to={marketingPreviewSolutionPath(entry.slug)}
                      >
                        {entry.solutionName}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-ink font-semibold">Country previews</h3>
                <ul className="mt-3 space-y-2">
                  {relatedCountries.map((entry) => (
                    <li key={entry.countrySlug}>
                      <Link
                        className="text-brand-700 text-sm hover:underline"
                        to={marketingPreviewCountryPath(entry.countrySlug)}
                      >
                        {entry.countryName}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-brand-900">
          <div className="mx-auto max-w-[900px] px-4 py-16 text-center sm:px-6 lg:px-8">
            <p className="text-brand-200 text-sm font-semibold uppercase">Get started</p>
            <h2 className="text-ink-inverse mt-3 text-3xl font-semibold">
              Run your rental operation from one place.
            </h2>
            <div className="mt-8">
              <PrimaryCta variant="secondary" className="font-semibold" />
            </div>
          </div>
        </section>
        <SolutionFaqs faqs={solution.faqs} />
      </main>
      <MarketingFooter
        solutionLinks={solutionLinks}
        solutionDirectoryHref={marketingPreviewSolutionsPath}
      />
    </div>
  )
}
