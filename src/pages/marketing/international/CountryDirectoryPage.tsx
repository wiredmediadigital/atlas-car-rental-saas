import { Link } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import {
  getPriorityCountryContent,
  priorityCountrySlugs,
} from '@/features/marketing/international/priority-country-content'
import {
  marketingPreviewCountryPath,
  marketingPreviewDirectoryPath,
} from '@/features/marketing/international/preview-paths'
import { countryRegistry } from '@/features/marketing/international/registry'
import { MarketingFooter } from '@/pages/marketing/components/MarketingFooter'
import { MarketingHeader } from '@/pages/marketing/components/MarketingHeader'

const countryCards = priorityCountrySlugs.map((slug) => ({
  slug,
  country: countryRegistry.find((entry) => entry.countrySlug === slug)!,
  content: getPriorityCountryContent(slug)!,
  href: marketingPreviewCountryPath(slug),
}))

const countryLinks = countryCards.map((card) => ({
  label: `${card.content.flag} ${card.country.countryName}`,
  href: card.href,
}))

function regionGroups() {
  const groups = new Map<string, typeof countryCards>()
  for (const card of countryCards) {
    const existing = groups.get(card.country.region) ?? []
    groups.set(card.country.region, [...existing, card])
  }
  return groups
}

export function CountryDirectoryPage() {
  const groups = regionGroups()

  return (
    <div className="bg-canvas min-h-dvh">
      <MarketingHeader
        countryLinks={countryLinks}
        countryDirectoryHref={marketingPreviewDirectoryPath}
      />
      <main id="main">
        <section className="mx-auto max-w-[1000px] px-4 pb-12 pt-16 sm:px-6 lg:px-8 lg:pt-24">
          <p className="text-brand-700 text-sm font-semibold tracking-wide">
            International markets
          </p>
          <h1 className="text-ink mt-3 max-w-3xl text-[2.5rem] leading-tight font-semibold tracking-tight sm:text-5xl">
            Vehicle rental software for growing rental businesses
          </h1>
          <p className="text-ink-muted mt-5 max-w-2xl text-lg leading-8">
            Explore the ten M1 country pages in a controlled local preview. All country entries
            remain DRAFT and are not public or indexable.
          </p>
        </section>

        <section className="border-line border-y">
          <div className="mx-auto max-w-[1000px] px-4 py-12 sm:px-6 lg:px-8">
            {[...groups.entries()].map(([region, countries]) => (
              <div key={region} className="mb-10 last:mb-0">
                <h2 className="text-ink text-2xl font-semibold">{region}</h2>
                <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {countries.map((country) => (
                    <li key={country.href} className="bg-surface border-line rounded-lg border p-5">
                      <Link
                        to={country.href}
                        className="text-ink hover:text-brand-700 text-lg font-semibold"
                      >
                        {country.content.flag} {country.country.countryName}
                      </Link>
                      <p className="text-ink-muted mt-2 text-sm leading-6">
                        Controlled local preview · DRAFT · noindex
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-surface-inset">
          <div className="mx-auto max-w-[1000px] px-4 py-12 sm:px-6 lg:px-8">
            <p className="text-ink-muted text-sm leading-6">
              Public country navigation remains filtered by the M0 publication eligibility helper.
              This directory is mounted only in the development preview build and is not a
              publication approval.
            </p>
            <Link
              to={paths.overview}
              className="text-brand-700 mt-5 inline-block text-sm font-semibold hover:underline"
            >
              Return to Pevvy home
            </Link>
          </div>
        </section>
      </main>
      <MarketingFooter
        countryLinks={countryLinks}
        countryDirectoryHref={marketingPreviewDirectoryPath}
      />
    </div>
  )
}
