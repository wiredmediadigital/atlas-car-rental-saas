import { useRef } from 'react'

import { cn } from '@/lib/utils/cn'

export type VehicleTab =
  | 'overview'
  | 'rentals'
  | 'maintenance'
  | 'financials'
  | 'documents'
  | 'history'

export const VEHICLE_TABS: readonly (readonly [VehicleTab, string])[] = [
  ['overview', 'Overview'],
  ['rentals', 'Rentals'],
  ['maintenance', 'Maintenance'],
  ['financials', 'Financials'],
  ['documents', 'Documents & photos'],
  ['history', 'History'],
] as const

export function isVehicleTab(value: string | null): value is VehicleTab {
  return VEHICLE_TABS.some(([tab]) => tab === value)
}

/** The DOM id of a tab button, so a panel can name the tab that labels it. */
export function vehicleTabId(tab: VehicleTab): string {
  return `vehicle-tab-${tab}`
}

/** The DOM id of a tab's panel, so a tab can name what it controls. */
export function vehicleTabPanelId(tab: VehicleTab): string {
  return `vehicle-panel-${tab}`
}

export interface VehicleTabsProps {
  tab: VehicleTab
  onChange: (tab: VehicleTab) => void
  /** A count beside a tab, where one helps. Zero and undefined both show nothing. */
  counts?: Partial<Record<VehicleTab, number>>
}

/**
 * The six parts of one vehicle.
 *
 * Deliberately the same strip the rental screen and the maintenance dashboard
 * already use — the underline, the roles and the horizontal scroll are copied
 * rather than reinvented, so the three screens do not disagree about what a tab
 * looks like. There is no shared tab component in `src/components/ui` to import;
 * this is the third copy of the same pattern, and the one in `features/rentals`
 * belongs to another workstream.
 *
 * What is added here is the keyboard behaviour the pattern is supposed to have:
 * one stop in the tab order, arrow keys between tabs, Home and End to the ends.
 * A strip of six tabs that costs six Tab presses to walk past is the sort of
 * thing that only shows up when somebody actually uses a keyboard.
 */
export function VehicleTabs({ tab, onChange, counts }: VehicleTabsProps) {
  const stripRef = useRef<HTMLDivElement>(null)

  const focusTab = (next: VehicleTab) => {
    onChange(next)
    // The button only exists after the state change on a fresh render, so the
    // focus move is queued rather than attempted against the old DOM.
    requestAnimationFrame(() => {
      stripRef.current?.querySelector<HTMLButtonElement>(`#${vehicleTabId(next)}`)?.focus()
    })
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = VEHICLE_TABS.findIndex(([value]) => value === tab)
    if (index < 0) return

    const last = VEHICLE_TABS.length - 1
    let target: number | null = null

    if (event.key === 'ArrowRight') target = index === last ? 0 : index + 1
    else if (event.key === 'ArrowLeft') target = index === 0 ? last : index - 1
    else if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = last

    if (target === null) return
    event.preventDefault()
    focusTab(VEHICLE_TABS[target]![0])
  }

  return (
    <div
      ref={stripRef}
      className="border-line -mx-4 flex items-center gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0"
      role="tablist"
      aria-label="Vehicle sections"
      onKeyDown={handleKeyDown}
    >
      {VEHICLE_TABS.map(([value, label]) => {
        const count = counts?.[value]
        const isCurrent = tab === value

        return (
          <button
            key={value}
            id={vehicleTabId(value)}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            aria-controls={vehicleTabPanelId(value)}
            tabIndex={isCurrent ? 0 : -1}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4',
              isCurrent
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

export interface VehicleTabPanelProps {
  tab: VehicleTab
  current: VehicleTab
  children: React.ReactNode
}

/** The panel one tab reveals. Rendered only while its tab is the current one. */
export function VehicleTabPanel({ tab, current, children }: VehicleTabPanelProps) {
  if (tab !== current) return null

  return (
    <div
      id={vehicleTabPanelId(tab)}
      role="tabpanel"
      aria-labelledby={vehicleTabId(tab)}
      tabIndex={0}
      className="focus-visible:outline-brand-500 focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      {children}
    </div>
  )
}
