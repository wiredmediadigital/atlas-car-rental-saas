import { cn } from '@/lib/utils/cn'

export type CustomerTab = 'overview' | 'rentals' | 'financials' | 'documents' | 'activity'

export const CUSTOMER_TABS: readonly (readonly [CustomerTab, string])[] = [
  ['overview', 'Overview'],
  ['rentals', 'Rentals'],
  ['financials', 'Financials'],
  ['documents', 'Documents'],
  ['activity', 'Activity'],
] as const

export function isCustomerTab(value: string | null): value is CustomerTab {
  return CUSTOMER_TABS.some(([tab]) => tab === value)
}

export interface CustomerTabsProps {
  tab: CustomerTab
  onChange: (tab: CustomerTab) => void
  /** A count beside a tab, where one helps. Zero and undefined both show nothing. */
  counts?: Partial<Record<CustomerTab, number>>
}

/**
 * The five parts of one customer. RD-1, section 5.2.
 *
 * Deliberately the same strip as `RentalTabs`, down to the underline, the
 * roles and the horizontal scroll, because this is the same kind of thing in
 * the same product and two screens disagreeing about what a tab looks like is
 * a cost paid on every visit. The only difference is five entries instead of
 * four, which is why the scroll matters more here: on a phone five do not fit,
 * and a second row of tabs reads as a second kind of thing.
 */
export function CustomerTabs({ tab, onChange, counts }: CustomerTabsProps) {
  return (
    <div
      className="border-line -mx-4 flex items-center gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0"
      role="tablist"
      aria-label="Customer sections"
    >
      {CUSTOMER_TABS.map(([value, label]) => {
        const count = counts?.[value]
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4',
              tab === value
                ? 'border-brand-700 text-ink'
                : 'text-ink-subtle hover:text-ink border-transparent',
            )}
            onClick={() => onChange(value)}
          >
            {label}
            {count ? (
              <span className="text-ink-subtle ml-1.5 text-[0.75rem] tabular-nums">{count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
