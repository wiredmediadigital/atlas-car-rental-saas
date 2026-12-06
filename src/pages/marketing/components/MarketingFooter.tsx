import { Link } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { Wordmark } from '@/components/brand/Wordmark'
import { CreatorCredit } from '@/components/brand/CreatorCredit'
import { PRODUCT_BRAND } from '@/lib/config/brand'
import { getAppName } from '@/lib/config/env'

/**
 * Restrained by design — this is the one place creator attribution appears on
 * the public site, and it stays a footer line, never a promotion. See
 * src/lib/config/brand.ts for why the product name and the creator name are
 * kept apart.
 */
export function MarketingFooter({
  countryLinks,
  countryDirectoryHref,
  solutionLinks,
  solutionDirectoryHref,
}: {
  countryLinks?: readonly { label: string; href: string }[]
  countryDirectoryHref?: string
  solutionLinks?: readonly { label: string; href: string }[]
  solutionDirectoryHref?: string
} = {}) {
  return (
    <footer className="border-line border-t">
      <div className="mx-auto max-w-[1220px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <Wordmark />
            <p className="text-ink-muted max-w-sm text-[0.8125rem]">
              Fleet, rentals, contracts, customers, payments and reporting — one connected platform
              for vehicle rental businesses to run on.
            </p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {countryLinks?.length && countryDirectoryHref ? (
              <Link
                to={countryDirectoryHref}
                className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
              >
                Countries
              </Link>
            ) : null}
            {solutionLinks?.length && solutionDirectoryHref ? (
              <Link
                to={solutionDirectoryHref}
                className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
              >
                Solutions
              </Link>
            ) : null}
            <Link
              to={paths.help}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Help centre
            </Link>
            <Link
              to={paths.signIn}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Sign in
            </Link>
            <Link
              to={paths.signUp}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Create agency account
            </Link>
            <Link
              to={paths.privacy}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Privacy
            </Link>
            <Link
              to={paths.terms}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Terms
            </Link>
            <Link
              to={paths.dataProcessing}
              className="text-ink-muted hover:text-ink text-[0.8125rem] font-medium transition-colors"
            >
              Data processing
            </Link>
          </nav>
        </div>

        {countryLinks?.length ? (
          <nav
            aria-label="Country previews"
            className="border-line mt-8 flex flex-wrap gap-x-4 gap-y-2 border-t pt-6"
          >
            {countryLinks.map((country) => (
              <a
                key={country.href}
                href={country.href}
                className="text-ink-muted hover:text-ink text-[0.75rem] transition-colors"
              >
                {country.label}
              </a>
            ))}
          </nav>
        ) : null}

        {solutionLinks?.length ? (
          <nav
            aria-label="Solution previews"
            className="border-line mt-8 flex flex-wrap gap-x-4 gap-y-2 border-t pt-6"
          >
            {solutionLinks.map((solution) => (
              <a
                key={solution.href}
                href={solution.href}
                className="text-ink-muted hover:text-ink text-[0.75rem] transition-colors"
              >
                {solution.label}
              </a>
            ))}
          </nav>
        ) : null}

        <div className="border-line mt-8 border-t pt-6">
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
