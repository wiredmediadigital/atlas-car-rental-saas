import { Link } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import {
  marketingPreviewSolutionPath,
  marketingPreviewSolutionsPath,
} from '@/features/marketing/solutions/preview-paths'
import {
  leasingOpportunityRegistry,
  solutionRegistry,
} from '@/features/marketing/solutions/registry'
import { MarketingFooter } from '@/pages/marketing/components/MarketingFooter'
import { MarketingHeader } from '@/pages/marketing/components/MarketingHeader'

const solutionLinks = solutionRegistry.map((solution) => ({
  label: solution.solutionName,
  href: marketingPreviewSolutionPath(solution.slug),
}))

export function SolutionDirectoryPage() {
  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader
        solutionLinks={solutionLinks}
        solutionDirectoryHref={marketingPreviewSolutionsPath}
      />
      <main id="main">
        <section className="mx-auto max-w-[1000px] px-4 pb-12 pt-16 sm:px-6 lg:px-8 lg:pt-24">
          <p className="text-brand-700 text-sm font-semibold tracking-wide">Solutions</p>
          <h1 className="text-ink mt-3 max-w-3xl text-[2.5rem] leading-tight font-semibold tracking-tight sm:text-5xl">
            Vehicle rental solutions for different fleets and operators
          </h1>
          <p className="text-ink-muted mt-5 max-w-2xl text-lg leading-8">
            Explore local previews for vehicle, car, truck, van, premium, commercial, corporate,
            airport, long-term and fleet rental operations. Every solution remains DRAFT and noindex
            until capability and owner reviews are complete.
          </p>
        </section>

        <section className="border-line border-y">
          <div className="mx-auto max-w-[1000px] px-4 py-12 sm:px-6 lg:px-8">
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {solutionRegistry.map((solution) => (
                <li key={solution.slug} className="bg-surface border-line rounded-lg border p-5">
                  <Link
                    to={marketingPreviewSolutionPath(solution.slug)}
                    className="text-ink hover:text-brand-700 text-lg font-semibold"
                  >
                    {solution.solutionName}
                  </Link>
                  <p className="text-ink-muted mt-2 text-sm leading-6">
                    {solution.vehicleCategories.slice(0, 3).join(' · ')}
                  </p>
                  <p className="text-ink-subtle mt-3 text-xs font-medium uppercase">
                    Controlled local preview · DRAFT · noindex
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-surface-inset">
          <div className="mx-auto max-w-[1000px] px-4 py-12 sm:px-6 lg:px-8">
            <h2 className="text-ink text-2xl font-semibold">Future opportunity research</h2>
            <p className="text-ink-muted mt-3 max-w-2xl leading-7">
              Leasing pages remain future opportunities because the current product records internal
              financing and lease agreements but does not establish full customer-facing lease
              administration.
            </p>
            <ul className="text-ink-muted mt-5 grid gap-2 sm:grid-cols-2">
              {leasingOpportunityRegistry.map((entry) => (
                <li key={entry.slug}>{entry.name} · FUTURE OPPORTUNITY</li>
              ))}
            </ul>
            <Link
              to={paths.overview}
              className="text-brand-700 mt-6 inline-block text-sm font-semibold hover:underline"
            >
              Return to Pevvy home
            </Link>
          </div>
        </section>
      </main>
      <MarketingFooter
        solutionLinks={solutionLinks}
        solutionDirectoryHref={marketingPreviewSolutionsPath}
      />
    </div>
  )
}
