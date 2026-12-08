import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { Wordmark } from '@/components/brand/Wordmark'
import { CreatorCredit } from '@/components/brand/CreatorCredit'
import { PRODUCT_BRAND } from '@/lib/config/brand'
import { getAppName } from '@/lib/config/env'

import {
  buildMarketingNavigation,
  type MarketingPreviewNavigationData,
} from './marketing-navigation'

/** The single footer used by every public marketing route. */
export function MarketingFooter() {
  const [previewData, setPreviewData] = useState<MarketingPreviewNavigationData>()
  const { pathname } = useLocation()
  useEffect(() => {
    if (!import.meta.env.DEV) return
    void import('./marketing-navigation.preview').then(({ developmentMarketingNavigationData }) => {
      setPreviewData(developmentMarketingNavigationData)
    })
  }, [])
  const navigation = buildMarketingNavigation({ pathname, previewData })
  const sectionLinks = navigation.primary.filter(
    (item) => !['Solutions', 'Countries'].includes(item.label),
  )

  return (
    <footer className="border-line border-t">
      <div className="mx-auto max-w-[1220px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2 lg:col-span-1">
            <Wordmark />
            <p className="text-ink-muted max-w-sm text-[0.8125rem]">
              Fleet, rentals, contracts, customers, payments and reporting — one connected platform
              for vehicle rental businesses to run on.
            </p>
          </div>

          <nav aria-label="Product" className="flex flex-col gap-2">
            <p className="text-ink-subtle text-xs font-semibold tracking-wide uppercase">Product</p>
            {sectionLinks.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <nav aria-label="Solutions and countries" className="flex flex-col gap-2">
            <p className="text-ink-subtle text-xs font-semibold tracking-wide uppercase">Explore</p>
            {navigation.solutionDirectoryHref ? (
              <Link
                to={navigation.solutionDirectoryHref}
                className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
              >
                Solutions
              </Link>
            ) : null}
            {navigation.countryDirectoryHref ? (
              <Link
                to={navigation.countryDirectoryHref}
                className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
              >
                Countries
              </Link>
            ) : null}
            {navigation.solutions.slice(0, 4).map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className="text-ink-muted hover:text-ink text-[0.8125rem] transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <nav aria-label="Support and legal" className="flex flex-col gap-2">
            <p className="text-ink-subtle text-xs font-semibold tracking-wide uppercase">
              Support & legal
            </p>
            <Link to={paths.help} className="text-ink-muted hover:text-ink text-[0.8125rem]">
              Help centre
            </Link>
            <Link to={paths.signIn} className="text-ink-muted hover:text-ink text-[0.8125rem]">
              Sign in
            </Link>
            <Link to={paths.signUp} className="text-ink-muted hover:text-ink text-[0.8125rem]">
              Create agency account
            </Link>
            <Link to={paths.privacy} className="text-ink-muted hover:text-ink text-[0.8125rem]">
              Privacy
            </Link>
            <Link to={paths.terms} className="text-ink-muted hover:text-ink text-[0.8125rem]">
              Terms
            </Link>
            <Link
              to={paths.dataProcessing}
              className="text-ink-muted hover:text-ink text-[0.8125rem]"
            >
              Data processing
            </Link>
          </nav>
        </div>

        <div className="border-line mt-10 border-t pt-6">
          <p className="text-ink-subtle text-[0.75rem]">
            {getAppName()} ·{' '}
            <CreatorCredit
              rel="noreferrer"
              className="hover:text-ink-muted underline decoration-transparent underline-offset-2 transition-colors hover:decoration-current"
            >
              {PRODUCT_BRAND.attribution}
            </CreatorCredit>
          </p>
        </div>
      </div>
    </footer>
  )
}
