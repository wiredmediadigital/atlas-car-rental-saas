import { X } from 'lucide-react'

import { Button, Select } from '@/components/ui'
import { cn } from '@/lib/utils/cn'

import { availableBodyTypes, availableEquipment, isRefined, type FleetRefinement } from '../refine'

import type { PublicVehicle } from '../api'

export interface FleetRefineProps {
  /** Every vehicle the server published, before refining. */
  vehicles: readonly PublicVehicle[]
  value: FleetRefinement
  onChange: (next: FleetRefinement) => void
}

/**
 * A short row of controls for narrowing the cars on an agency's page.
 *
 * ONLY WHAT THIS FLEET HAS is offered. The options are built from the vehicles
 * already on the page, so an agency with four hatchbacks and no estates never
 * shows a visitor a way to empty their own booking page. An agency that has
 * recorded no specifications at all gets no controls, and the row renders as
 * nothing rather than as an empty box with a heading over it.
 *
 * NO COUNTS, anywhere. Not "9 cars", not "3 match", not "6 hidden". How much
 * an agency has and how much of it is taken is commercially theirs — the
 * server refuses to publish a utilisation figure and this must not reconstruct
 * one from the page.
 */
export function FleetRefine({ vehicles, value, onChange }: FleetRefineProps) {
  const bodyTypes = availableBodyTypes(vehicles)
  const features = availableEquipment(vehicles)

  if (bodyTypes.length < 2 && features.length === 0) return null

  const toggle = (feature: string) => {
    onChange({
      ...value,
      equipment: value.equipment.includes(feature)
        ? value.equipment.filter((entry) => entry !== feature)
        : [...value.equipment, feature],
    })
  }

  return (
    <section aria-label="Narrow the cars" className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {bodyTypes.length < 2 ? null : (
          <label className="min-w-0 flex-1 sm:max-w-[14rem]">
            <span className="sr-only">Body type</span>
            <Select
              value={value.bodyType ?? ''}
              onChange={(event) =>
                onChange({
                  ...value,
                  bodyType: event.target.value === '' ? null : event.target.value,
                })
              }
              options={[{ value: '', label: 'Any kind of car' }, ...bodyTypes]}
            />
          </label>
        )}

        {isRefined(value) ? (
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<X />}
            onClick={() => onChange({ bodyType: null, equipment: [] })}
          >
            Show all
          </Button>
        ) : null}
      </div>

      {features.length === 0 ? null : (
        <ul className="flex flex-wrap gap-1.5">
          {features.map((feature) => {
            const isOn = value.equipment.includes(feature.value)
            return (
              <li key={feature.value}>
                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[0.75rem] transition-colors',
                    isOn
                      ? 'border-brand-700 bg-brand-50 text-ink'
                      : 'border-line-strong bg-surface text-ink-muted hover:border-ink-subtle',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={isOn}
                    onChange={() => toggle(feature.value)}
                    className="accent-brand-700 size-3 shrink-0"
                  />
                  <feature.icon className="size-3.5 shrink-0" aria-hidden="true" />
                  {feature.label}
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
