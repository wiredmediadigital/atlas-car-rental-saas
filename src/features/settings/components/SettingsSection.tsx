import type { ReactNode } from 'react'

import type { SectionId } from '../sections'

export interface SettingsSectionProps {
  id: SectionId
  isActive: boolean
  title: string
  description: string
  children: ReactNode
}

/**
 * One settings section.
 *
 * Hidden rather than unmounted: an administrator who edits the address, checks
 * which currency is set and comes back should find their edit where they left
 * it, and unmounting a form is the quickest way to lose it.
 */
export function SettingsSection({
  id,
  isActive,
  title,
  description,
  children,
}: SettingsSectionProps) {
  return (
    <section
      id={`settings-${id}`}
      aria-label={title}
      hidden={!isActive}
      className={isActive ? 'space-y-5' : undefined}
    >
      <div className="space-y-1">
        <h2 className="text-[1.0625rem] leading-6 font-semibold tracking-tight">{title}</h2>
        <p className="text-ink-muted max-w-2xl text-[0.8125rem] leading-5">{description}</p>
      </div>

      {children}
    </section>
  )
}
