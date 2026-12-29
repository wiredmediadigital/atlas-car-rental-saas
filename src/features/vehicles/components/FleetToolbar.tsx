import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Badge, Button, Input, Select } from '@/components/ui'
import { cn } from '@/lib/utils/cn'
import type { BodyType, Drivetrain, VehicleEquipment } from '@/types/database'

import { VEHICLE_SORTS, type ComplianceFilter, type VehicleSort } from '../api'
import { EQUIPMENT_GROUPS } from '../equipment'
import { BODY_TYPE_OPTIONS, DRIVETRAIN_OPTIONS } from '../specifications'

export interface FleetFilters {
  search: string
  sort: VehicleSort
  makes: string[]
  modelYear: number | null
  compliance: ComplianceFilter
  /**
   * The specification filters, added with the specifications themselves.
   *
   * Seats and doors are FLOORS, not exact counts: somebody is looking for a
   * car six people fit in, and an exact filter would hide the seven-seater
   * parked outside. `minSeats`/`minDoors` say so in the name, so nobody wires
   * an `eq` to them later by mistake.
   */
  bodyType: BodyType | null
  drivetrain: Drivetrain | null
  /**
   * The commercial category, by name, or the string 'none' for Uncategorized.
   *
   * Uncategorized is a filter somebody actually wants: it is the to-do list
   * for an agency partway through classifying its fleet, and a filter that
   * could not express it would make that job guesswork.
   */
  category: string | null
  minSeats: number | null
  minDoors: number | null
  /** Features a vehicle must have ALL of. */
  equipment: VehicleEquipment[]
  includeArchived: boolean
}

export interface FleetToolbarProps {
  filters: FleetFilters
  onChange: (patch: Partial<FleetFilters>) => void
  availableMakes: readonly string[]
  availableYears: readonly number[]
  /** The agency's active categories, for the category filter. */
  categories: readonly { readonly id: string; readonly name: string }[]
  activeFilterCount: number
  onClearAll: () => void
}

const COMPLIANCE_OPTIONS: { value: ComplianceFilter; label: string }[] = [
  { value: 'any', label: 'Any compliance state' },
  { value: 'expired', label: 'Has an expired document' },
  { value: 'unrecorded', label: 'Missing a compliance date' },
]

/**
 * The seat and door floors on offer.
 *
 * A short list rather than a number box: the question at a counter is "will
 * six people fit", and the answers worth having are the handful of shapes a
 * fleet actually comes in. Every option reads "or more" on screen, so nobody
 * mistakes it for an exact count.
 */
const SEAT_FLOORS = [2, 4, 5, 7, 9] as const
const DOOR_FLOORS = [2, 3, 4, 5] as const

/**
 * Search, filters and sort for the fleet.
 *
 * Search is debounced rather than submitted: staff are looking for one car in
 * front of a customer, and a Return key between typing and seeing the answer is
 * a step nobody needs. The debounce keeps that from meaning a request per
 * keystroke.
 */
export function FleetToolbar({
  filters,
  onChange,
  availableMakes,
  availableYears,
  categories,
  activeFilterCount,
  onClearAll,
}: FleetToolbarProps) {
  const [searchDraft, setSearchDraft] = useState(filters.search)
  const [lastAppliedSearch, setLastAppliedSearch] = useState(filters.search)
  const [showFilters, setShowFilters] = useState(false)

  // When the parent changes the search term itself — "Clear all filters", or a
  // back navigation restoring an earlier URL — the field has to follow. Adjusted
  // during render rather than in an effect, which is React's documented way to
  // derive state from a changed prop and avoids the extra render an effect costs.
  if (filters.search !== lastAppliedSearch) {
    setLastAppliedSearch(filters.search)
    setSearchDraft(filters.search)
  }

  useEffect(() => {
    if (searchDraft === filters.search) return

    const timer = setTimeout(() => onChange({ search: searchDraft }), 250)
    return () => clearTimeout(timer)
  }, [searchDraft, filters.search, onChange])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            className="text-ink-subtle pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Search make, model, plate or VIN"
            aria-label="Search the fleet"
            className="ps-9"
          />
        </div>

        <Button
          variant={showFilters || activeFilterCount > 0 ? 'secondary' : 'ghost'}
          leadingIcon={<SlidersHorizontal />}
          onClick={() => setShowFilters((open) => !open)}
          aria-expanded={showFilters}
          aria-controls="fleet-filters"
        >
          Filters
          {activeFilterCount > 0 ? (
            <Badge tone="brand" className="ms-1">
              {activeFilterCount}
            </Badge>
          ) : null}
        </Button>

        <div className="ms-auto w-full sm:w-52">
          <Select
            aria-label="Sort vehicles"
            value={filters.sort}
            onChange={(event) => onChange({ sort: event.target.value as VehicleSort })}
            options={Object.entries(VEHICLE_SORTS).map(([value, config]) => ({
              value,
              label: config.label,
            }))}
          />
        </div>
      </div>

      {showFilters ? (
        <div
          id="fleet-filters"
          className="border-line bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Make</span>
            <Select
              value={filters.makes[0] ?? ''}
              onChange={(event) =>
                onChange({ makes: event.target.value === '' ? [] : [event.target.value] })
              }
              options={[
                { value: '', label: 'All makes' },
                ...availableMakes.map((make) => ({ value: make, label: make })),
              ]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Model year</span>
            <Select
              value={filters.modelYear === null ? '' : String(filters.modelYear)}
              onChange={(event) =>
                onChange({
                  modelYear: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              options={[
                { value: '', label: 'Any year' },
                ...availableYears.map((year) => ({ value: String(year), label: String(year) })),
              ]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Compliance</span>
            <Select
              value={filters.compliance}
              onChange={(event) => onChange({ compliance: event.target.value as ComplianceFilter })}
              options={COMPLIANCE_OPTIONS}
            />
          </label>

          {/*
            The specification filters, in the same four-up grid as the rest.
            They are in the collapsible panel rather than on the toolbar for
            the reason everything else here is: a counter screen that is mostly
            filter controls is a counter screen nobody can find a car on.
          */}
          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Category</span>
            <Select
              value={filters.category ?? ''}
              onChange={(event) =>
                onChange({ category: event.target.value === '' ? null : event.target.value })
              }
              options={[
                { value: '', label: 'Any category' },
                { value: 'none', label: 'Uncategorized' },
                ...categories.map((category) => ({ value: category.name, label: category.name })),
              ]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Body type</span>
            <Select
              value={filters.bodyType ?? ''}
              onChange={(event) =>
                onChange({
                  bodyType: event.target.value === '' ? null : (event.target.value as BodyType),
                })
              }
              options={[{ value: '', label: 'Any body type' }, ...BODY_TYPE_OPTIONS]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Drivetrain</span>
            <Select
              value={filters.drivetrain ?? ''}
              onChange={(event) =>
                onChange({
                  drivetrain: event.target.value === '' ? null : (event.target.value as Drivetrain),
                })
              }
              options={[{ value: '', label: 'Any drivetrain' }, ...DRIVETRAIN_OPTIONS]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Seats</span>
            <Select
              value={filters.minSeats === null ? '' : String(filters.minSeats)}
              onChange={(event) =>
                onChange({
                  minSeats: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              options={[
                { value: '', label: 'Any number of seats' },
                ...SEAT_FLOORS.map((count) => ({
                  value: String(count),
                  label: `${count} seats or more`,
                })),
              ]}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Doors</span>
            <Select
              value={filters.minDoors === null ? '' : String(filters.minDoors)}
              onChange={(event) =>
                onChange({
                  minDoors: event.target.value === '' ? null : Number(event.target.value),
                })
              }
              options={[
                { value: '', label: 'Any number of doors' },
                ...DOOR_FLOORS.map((count) => ({
                  value: String(count),
                  label: `${count} doors or more`,
                })),
              ]}
            />
          </label>

          <div className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Archived</span>
            <label
              className={cn(
                'border-line-strong bg-surface flex h-9 cursor-pointer items-center gap-2.5 rounded-md border px-3',
                'hover:border-ink-subtle transition-colors',
              )}
            >
              <input
                type="checkbox"
                checked={filters.includeArchived}
                onChange={(event) => onChange({ includeArchived: event.target.checked })}
                className="accent-brand-700 size-3.5"
              />
              <span className="text-[0.8125rem]">Include retired vehicles</span>
            </label>
          </div>

          {/*
            EQUIPMENT, LAST AND INSIDE THE SAME PANEL. Seventeen toggles is
            more than a toolbar can carry, and they are the secondary question:
            somebody narrows to a seven-seat MPV first and only then asks which
            of the three has a reversing camera. A ticked set means ALL of
            them, which is what `contains` does in the query.
          */}
          <fieldset className="min-w-0 space-y-2 sm:col-span-2 lg:col-span-4">
            <legend className="text-ink mb-1.5 block text-[0.8125rem] font-medium">
              Equipment
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {EQUIPMENT_GROUPS.flatMap((group) => group.features).map((feature) => {
                const isOn = filters.equipment.includes(feature.value)
                return (
                  <label
                    key={feature.value}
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
                      onChange={(event) =>
                        onChange({
                          equipment: event.target.checked
                            ? [...filters.equipment, feature.value]
                            : filters.equipment.filter((value) => value !== feature.value),
                        })
                      }
                      className="accent-brand-700 size-3 shrink-0"
                    />
                    <feature.icon className="size-3.5 shrink-0" aria-hidden="true" />
                    {feature.label}
                  </label>
                )
              })}
            </div>
          </fieldset>

          {activeFilterCount > 0 ? (
            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <Button variant="ghost" size="sm" leadingIcon={<X />} onClick={onClearAll}>
                Clear all filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
