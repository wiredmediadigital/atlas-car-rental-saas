import type { ComponentType } from 'react'

import { cn } from '@/lib/utils/cn'

export interface SettingsSection {
  readonly id: string
  readonly label: string
  /**
   * The mark beside the label, from `sections.ts`.
   *
   * Decorative and `aria-hidden`: the label is what names the section, and a
   * reader using a screen reader hears exactly what they heard before. It is
   * rendered at the primary sidebar's size and weight so Settings reads as
   * part of the same application rather than a second one.
   */
  readonly icon: ComponentType<{ className?: string }>
  /** Marks the section as holding edits that have not been saved. */
  readonly isDirty?: boolean
}

export interface SettingsNavGroup {
  readonly id: string
  readonly label: string
  readonly sections: readonly SettingsSection[]
}

export interface SettingsNavProps {
  groups: readonly SettingsNavGroup[]
  activeId: string
  onSelect: (id: string) => void
}

/**
 * Section navigation for Settings.
 *
 * Settings is not one form, it is a dozen unrelated ones, and stacking them
 * made a page nobody could scan: the currency selector and the logo uploader
 * were eleven hundred pixels apart with no relationship between them. Showing
 * one section at a time is the honest structure — each section is a thing you
 * came here to change, not a step on the way to somewhere else.
 *
 * The sections are grouped, because a flat list of a dozen is its own kind of
 * unscannable. The grouping is carried on the desktop rail, where there is room
 * for a heading. Below `lg` the rail is a single scrolling row of chips and the
 * groups are flattened away: a heading inside a horizontal strip is noise, and
 * the chips are emitted in group order, so the ordering survives even though
 * the labels do not.
 *
 * A section holding unsaved edits says so, because the section you are looking
 * at is no longer the only one that can be dirty.
 */
export function SettingsNav({ groups, activeId, onSelect }: SettingsNavProps) {
  const flattened = groups.flatMap((group) => group.sections)

  return (
    <nav aria-label="Settings sections" className="min-w-0">
      {/* Phone and tablet: one scrollable row, bled to the page edges so the
          first and last chips are not visually trapped. */}
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:hidden [&::-webkit-scrollbar]:hidden">
        <ul className="flex w-max gap-1.5 pb-1">
          {flattened.map((section) => (
            <li key={section.id}>
              <NavButton section={section} isActive={section.id === activeId} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      </div>

      {/* Desktop: a rail that stays with the reader down a long section. */}
      <div className="sticky top-6 hidden space-y-4 lg:block">
        {groups.map((group) => (
          <div key={group.id} className="space-y-1">
            {/*
              A paragraph rather than a heading: the sections themselves own the
              h2s on this page, and a second outline running beside them would
              make the page read as if it had a dozen more. `aria-labelledby`
              gives the list its name without that.
            */}
            <p
              id={`settings-nav-${group.id}`}
              className="text-ink-subtle px-3 text-[0.6875rem] font-medium tracking-wide uppercase"
            >
              {group.label}
            </p>
            <ul aria-labelledby={`settings-nav-${group.id}`} className="space-y-0.5">
              {group.sections.map((section) => (
                <li key={section.id}>
                  <NavButton
                    section={section}
                    isActive={section.id === activeId}
                    onSelect={onSelect}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}

function NavButton({
  section,
  isActive,
  onSelect,
}: {
  section: SettingsSection
  isActive: boolean
  onSelect: (id: string) => void
}) {
  return (
    <button
      type="button"
      aria-current={isActive ? 'true' : undefined}
      onClick={() => onSelect(section.id)}
      className={cn(
        'flex w-full items-center gap-2 rounded-md border px-3 py-2 text-start text-[0.8125rem] whitespace-nowrap',
        'transition-colors',
        isActive
          ? 'bg-surface border-line text-ink font-medium shadow-raised'
          : 'text-ink-muted hover:bg-surface-inset hover:text-ink border-transparent',
      )}
    >
      <section.icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">{section.label}</span>
      {section.isDirty ? (
        <>
          <span className="bg-brand-500 size-1.5 shrink-0 rounded-full" aria-hidden="true" />
          <span className="sr-only">has unsaved changes</span>
        </>
      ) : null}
    </button>
  )
}
