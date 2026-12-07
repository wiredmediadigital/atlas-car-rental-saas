import * as Dialog from '@radix-ui/react-dialog'
import { Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { Wordmark } from '@/components/brand/Wordmark'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu'

import {
  buildMarketingNavigation,
  type MarketingNavigation,
  type MarketingPreviewNavigationData,
  type MarketingNavigationItem,
} from './marketing-navigation'
import { PrimaryCta } from './PrimaryCta'

function NavigationDropdown({
  label,
  groups,
  directoryHref,
  directoryLabel,
  onNavigate,
}: {
  label: string
  groups: MarketingNavigation['solutionGroups']
  directoryHref: string
  directoryLabel: string
  onNavigate?: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="text-ink-muted hover:text-ink inline-flex items-center gap-1 text-sm font-medium transition-colors"
          aria-label={`${label} menu`}
        >
          {label}
          <span aria-hidden="true">⌄</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[min(28rem,70vh)] overflow-y-auto">
        {groups.map((group, index) => (
          <div key={group.label}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel className="text-ink-subtle text-[0.6875rem] font-semibold tracking-wide uppercase">
              {group.label}
            </DropdownMenuLabel>
            {group.items.map((item) => (
              <DropdownMenuItem key={item.href} asChild onSelect={onNavigate}>
                <Link to={item.href}>{item.label}</Link>
              </DropdownMenuItem>
            ))}
          </div>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild onSelect={onNavigate}>
          <Link to={directoryHref}>{directoryLabel}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function MobileNavigationDropdown({
  label,
  groups,
  directoryHref,
  directoryLabel,
  onNavigate,
}: {
  label: string
  groups: MarketingNavigation['solutionGroups']
  directoryHref: string
  directoryLabel: string
  onNavigate: () => void
}) {
  return (
    <div className="border-line rounded-md border px-2 py-1">
      <p className="text-ink-subtle px-1 py-1 text-xs font-semibold tracking-wide uppercase">
        {label}
      </p>
      {groups
        .flatMap((group) => group.items)
        .map((item) => (
          <Link
            key={item.href}
            to={item.href}
            onClick={onNavigate}
            className="text-ink hover:bg-surface-inset block rounded-md px-1 py-2 text-sm font-medium"
          >
            {item.label}
          </Link>
        ))}
      <Link
        to={directoryHref}
        onClick={onNavigate}
        className="text-brand-700 block rounded-md px-1 py-2 text-sm font-semibold"
      >
        {directoryLabel}
      </Link>
    </div>
  )
}

function PrimaryNavigationLink({ item }: { item: MarketingNavigationItem }) {
  return (
    <Link
      to={item.href}
      className="text-ink-muted hover:text-ink text-sm font-medium transition-colors"
    >
      {item.label}
    </Link>
  )
}

export function MarketingHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [previewData, setPreviewData] = useState<MarketingPreviewNavigationData>()
  const { pathname } = useLocation()
  useEffect(() => {
    if (!import.meta.env.DEV) return
    void import('./marketing-navigation.preview').then(({ developmentMarketingNavigationData }) => {
      setPreviewData(developmentMarketingNavigationData)
    })
  }, [])
  const navigation = buildMarketingNavigation({ pathname, previewData })
  const solutionItem = navigation.primary.find((item) => item.label === 'Solutions')
  const countryItem = navigation.primary.find((item) => item.label === 'Countries')

  return (
    <header className="border-line bg-canvas/85 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-[4.5rem] max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to={paths.overview}
          className="rounded-md focus-visible:outline-offset-4"
          aria-label="Pevvy home"
        >
          <Wordmark size="lg" />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-8 lg:flex">
          {navigation.primary.map((item) =>
            item === solutionItem && navigation.solutionDirectoryHref ? (
              <NavigationDropdown
                key={item.label}
                label={item.label}
                groups={navigation.solutionGroups}
                directoryHref={navigation.solutionDirectoryHref}
                directoryLabel="View all solutions"
              />
            ) : item === countryItem && navigation.countryDirectoryHref ? (
              <NavigationDropdown
                key={item.label}
                label={item.label}
                groups={navigation.countryGroups}
                directoryHref={navigation.countryDirectoryHref}
                directoryLabel="View all countries"
              />
            ) : (
              <PrimaryNavigationLink key={item.href} item={item} />
            ),
          )}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <Link
            to={paths.signIn}
            className="text-ink-muted hover:text-ink rounded-md px-3 py-2 text-sm font-medium transition-colors"
          >
            Sign in
          </Link>
          <PrimaryCta size="lg" className="font-semibold" />
        </div>

        <Dialog.Root open={isMenuOpen} onOpenChange={setIsMenuOpen}>
          <Dialog.Trigger
            className="text-ink-muted hover:bg-surface-inset hover:text-ink -me-2 rounded-md p-2 transition-colors lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="size-5" aria-hidden="true" />
          </Dialog.Trigger>

          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#16181a]/40 backdrop-blur-[2px]" />
            <Dialog.Content
              className="bg-canvas fixed inset-x-0 top-0 z-50 max-h-dvh overflow-y-auto outline-none"
              aria-describedby={undefined}
            >
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <div className="border-line flex h-[4.5rem] items-center justify-between border-b px-4 sm:px-6">
                <Wordmark size="lg" />
                <Dialog.Close
                  className="text-ink-muted hover:bg-surface-inset hover:text-ink -me-2 rounded-md p-2 transition-colors"
                  aria-label="Close menu"
                >
                  <X className="size-5" aria-hidden="true" />
                </Dialog.Close>
              </div>

              <nav aria-label="Primary" className="flex flex-col gap-1 px-4 py-4 sm:px-6">
                {navigation.primary.map((item) =>
                  item === solutionItem && navigation.solutionDirectoryHref ? (
                    <MobileNavigationDropdown
                      key={item.label}
                      label={item.label}
                      groups={navigation.solutionGroups}
                      directoryHref={navigation.solutionDirectoryHref}
                      directoryLabel="View all solutions"
                      onNavigate={() => setIsMenuOpen(false)}
                    />
                  ) : item === countryItem && navigation.countryDirectoryHref ? (
                    <MobileNavigationDropdown
                      key={item.label}
                      label={item.label}
                      groups={navigation.countryGroups}
                      directoryHref={navigation.countryDirectoryHref}
                      directoryLabel="View all countries"
                      onNavigate={() => setIsMenuOpen(false)}
                    />
                  ) : (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setIsMenuOpen(false)}
                      className="text-ink hover:bg-surface-inset rounded-md px-3 py-2.5 text-sm font-medium"
                    >
                      {item.label}
                    </Link>
                  ),
                )}
              </nav>

              <div className="border-line flex flex-col gap-2 border-t px-4 py-4 sm:px-6">
                <Link
                  to={paths.signIn}
                  onClick={() => setIsMenuOpen(false)}
                  className="border-line-strong text-ink hover:bg-surface-inset flex h-10 items-center justify-center rounded-md border text-sm font-medium transition-colors"
                >
                  Sign in
                </Link>
                <PrimaryCta size="lg" className="w-full font-semibold" />
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </header>
  )
}
