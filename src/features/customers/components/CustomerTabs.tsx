import { useRef } from 'react'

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

/** Stable ids so each tab and its panel can point at one another. */
export const customerTabId = (tab: CustomerTab) => `customer-tab-${tab}`
export const customerPanelId = (tab: CustomerTab) => `customer-panel-${tab}`

export interface CustomerTabsProps {
  tab: CustomerTab
  onChange: (tab: CustomerTab) => void
  /** A count beside a tab, where one helps. Zero and undefined both show nothing. */
  counts?: Partial<Record<CustomerTab, number>>
}

/**
 * The five parts of one customer. RD-1, section 5.2.
 *
 * Visually the same strip as `RentalTabs`, down to the underline and the
 * horizontal scroll, because this is the same kind of thing in the same
 * product and two screens disagreeing about what a tab looks like is a cost
 * paid on every visit. The only difference is five entries instead of four,
 * which is why the scroll matters more here: on a phone five do not fit, and
 * a second row of tabs reads as a second kind of thing.
 *
 * RD-1, SECTION 5.9 — THE KEYBOARD. `role="tab"` is a promise about
 * behaviour, not a label. A strip that announces itself as a tablist and then
 * behaves like five unrelated buttons is worse than one that claims nothing:
 * a screen-reader user is told to expect arrow keys and finds none, and is
 * told a tab controls a panel that has no id to point at. So this carries
 * what the role implies — one stop in the tab order, arrows and Home/End
 * between the tabs, and `aria-controls` naming the panel each one shows.
 *
 * `RentalTabs` and the Maintenance strip it was copied from still have the
 * original behaviour. That is recorded as a product-wide follow-up rather
 * than changed here, because those screens are outside this workstream.
 */
export function CustomerTabs({ tab, onChange, counts }: CustomerTabsProps) {
  const refs = useRef(new Map<CustomerTab, HTMLButtonElement | null>())

  const move = (from: CustomerTab, key: string) => {
    const order = CUSTOMER_TABS.map(([value]) => value)
    const index = order.indexOf(from)
    let next: CustomerTab | undefined

    if (key === 'ArrowRight') next = order[(index + 1) % order.length]
    else if (key === 'ArrowLeft') next = order[(index - 1 + order.length) % order.length]
    else if (key === 'Home') next = order[0]
    else if (key === 'End') next = order[order.length - 1]
    if (!next) return false

    onChange(next)
    // Selection follows focus, which is the pattern for a strip this small:
    // every panel is already loaded, so there is nothing expensive to trigger.
    refs.current.get(next)?.focus()
    return true
  }

  return (
    <div
      className="border-line -mx-4 flex items-center gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0"
      role="tablist"
      aria-label="Customer sections"
    >
      {CUSTOMER_TABS.map(([value, label]) => {
        const count = counts?.[value]
        const isSelected = tab === value
        return (
          <button
            key={value}
            type="button"
            role="tab"
            id={customerTabId(value)}
            aria-selected={isSelected}
            /*
              Only the selected panel is in the document — mounting all five
              would fire every query on every visit — so only the selected
              tab points at one. An aria-controls naming an id that is not
              there is a worse promise than none.
            */
            aria-controls={isSelected ? customerPanelId(value) : undefined}
            // Roving tab order: the strip is one stop, not five.
            tabIndex={isSelected ? 0 : -1}
            ref={(node) => {
              refs.current.set(value, node)
            }}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4',
              isSelected
                ? 'border-brand-700 text-ink'
                : 'text-ink-subtle hover:text-ink border-transparent',
            )}
            onClick={() => onChange(value)}
            onKeyDown={(event) => {
              if (move(value, event.key)) event.preventDefault()
            }}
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
