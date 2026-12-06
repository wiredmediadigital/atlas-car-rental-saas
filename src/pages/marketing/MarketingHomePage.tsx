import { useEffect } from 'react'

import { usePublicPricing } from '@/features/marketing/queries'

import { Differentiation } from './components/Differentiation'
import { Faq } from './components/Faq'
import { FeatureGrid } from './components/FeatureGrid'
import { FinalCta } from './components/FinalCta'
import { Hero } from './components/Hero'
import { MarketingFooter } from './components/MarketingFooter'
import { MarketingHeader } from './components/MarketingHeader'
import { PricingSection } from './components/PricingSection'
import { StorySections } from './components/StorySections'

/**
 * The public, customer-facing homepage — shown at `/` to a signed-out
 * visitor only (see the `publicHome` branch in `RequireAuth`). An
 * authenticated user never sees this: `/` opens the Overview dashboard for
 * them exactly as it always has.
 *
 * The page remains separate from the authenticated providers and is rendered
 * through the public provider path when the app is unconfigured.
 */
export interface MarketingHomePageProps {
  solutionLinks?: readonly { label: string; href: string }[]
  solutionDirectoryHref?: string
}

function setMeta(name: string, content: string, attribute: 'name' | 'http-equiv' = 'name') {
  const element =
    document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`) ??
    document.createElement('meta')
  element.setAttribute(attribute, name)
  element.content = content
  document.head.appendChild(element)
}

function useHomepageMetadata() {
  useEffect(() => {
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
    const xRobots = document.head.querySelector<HTMLMetaElement>('meta[http-equiv="X-Robots-Tag"]')
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const previousRobots = robots?.content
    const previousXRobots = xRobots?.content
    const previousCanonical = canonical?.href
    const canonicalWasCreated = !canonical

    setMeta('robots', 'index, follow')
    setMeta('X-Robots-Tag', 'index, follow', 'http-equiv')
    const homepageCanonical = canonical ?? document.createElement('link')
    homepageCanonical.rel = 'canonical'
    homepageCanonical.href = 'https://pevvy.io/'
    document.head.appendChild(homepageCanonical)

    return () => {
      if (previousRobots === undefined) document.head.querySelector('meta[name="robots"]')?.remove()
      else setMeta('robots', previousRobots)
      if (previousXRobots === undefined)
        document.head.querySelector('meta[http-equiv="X-Robots-Tag"]')?.remove()
      else setMeta('X-Robots-Tag', previousXRobots, 'http-equiv')
      if (canonicalWasCreated) document.head.querySelector('link[rel="canonical"]')?.remove()
      else if (canonical && previousCanonical !== undefined) canonical.href = previousCanonical
    }
  }, [])
}

export function MarketingHomePage({
  solutionLinks,
  solutionDirectoryHref,
}: MarketingHomePageProps = {}) {
  useHomepageMetadata()

  /*
   * The one pricing request. The section, its nav link and its FAQ entry all
   * take this result as a prop and decide with `hasRenderablePricing`, so they
   * appear together or not at all (an unconfigured install shows none of them).
   */
  const { data: pricing } = usePublicPricing()

  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader
        pricing={pricing}
        solutionLinks={solutionLinks}
        solutionDirectoryHref={solutionDirectoryHref}
      />
      <main id="main">
        <Hero />
        <StorySections />
        <FeatureGrid />
        <Differentiation />
        <PricingSection pricing={pricing} />
        <FinalCta />
        <Faq pricing={pricing} />
      </main>
      <MarketingFooter
        solutionLinks={solutionLinks}
        solutionDirectoryHref={solutionDirectoryHref}
      />
    </div>
  )
}
