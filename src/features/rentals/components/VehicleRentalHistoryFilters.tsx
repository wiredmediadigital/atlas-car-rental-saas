import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

import { Badge, Button, Field, Input, Select } from '@/components/ui'
import type { RentalStatusFilter } from '@/features/rentals/api'

import {
  countActiveVehicleHistoryFilters,
  type VehicleRentalHistoryFilters as Filters,
} from '../vehicle-history'

export interface VehicleRentalHistoryFiltersProps {
  filters: Filters
  onChange: (patch: Partial<Filters>) => void
  onClearAll: () => void
}

/**
 * Status options for one vehicle's history.
 *
 * The five canonical values of `public.rental_status` and nothing else — the
 * enum the database actually declares, not a vocabulary of this panel's own.
 * "Everything" is first because it is the default here: a history that opens
 * on a subset is how the completed contracts went missing in the first place.
 */
const STATUS_OPTIONS: readonly { value: RentalStatusFilter; label: string }[] = [
  { value: 'all', label: 'Every status' },
  { value: 'draft', label: 'Drafts' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'active', label: 'Out with a customer' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
]

/**
 * Search, status and date range over one vehicle's contracts.
 *
 * Deliberately the shape the incident, invoice and maintenance lists already
 * use: a debounced search, the rest folded behind one button carrying a count,
 * and two `type="date"` bounds inside it. Somebody who has learnt one list
 * screen in this product has learnt this one.
 */
export function VehicleRentalHistoryFilters({
  filters,
  onChange,
  onClearAll,
}: VehicleRentalHistoryFiltersProps) {
  const panelId = useId()
  const [draft, setDraft] = useState(filters.search)
  const [lastApplied, setLastApplied] = useState(filters.search)
  const [showFilters, setShowFilters] = useState(false)

  // Follows the parent when it changes the term itself — "Clear all", or a
  // vehicle change that resets the panel. Adjusted during render, which is
  // React's documented way to derive state from a changed prop.
  if (filters.search !== lastApplied) {
    setLastApplied(filters.search)
    setDraft(filters.search)
  }

  useEffect(() => {
    if (draft === filters.search) return
    const timer = setTimeout(() => onChange({ search: draft }), 250)
    return () => clearTimeout(timer)
  }, [draft, filters.search, onChange])

  const activeFilterCount = countActiveVehicleHistoryFilters(filters)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="text-ink-subtle pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Contract number or renter"
            aria-label="Search this vehicle’s contracts"
            className="ps-9"
          />
        </div>

        <Button
          variant={showFilters || activeFilterCount > 0 ? 'secondary' : 'ghost'}
          leadingIcon={<SlidersHorizontal />}
          onClick={() => setShowFilters((open) => !open)}
          aria-expanded={showFilters}
          aria-controls={panelId}
        >
          Filters
          {activeFilterCount > 0 ? (
            <Badge tone="brand" className="ms-1">
              {activeFilterCount}
            </Badge>
          ) : null}
        </Button>
      </div>

      {showFilters ? (
        <div
          id={panelId}
          className="border-line bg-surface-muted grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Field label="Contract status">
            <Select
              value={filters.status}
              onChange={(event) =>
                onChange({ status: event.target.value as RentalStatusFilter, page: 1 })
              }
              options={STATUS_OPTIONS}
            />
          </Field>

          <Field label="Collected from" hint="Filters on the scheduled collection.">
            <Input
              type="date"
              value={filters.from}
              max={filters.to === '' ? undefined : filters.to}
              onChange={(event) => onChange({ from: event.target.value, page: 1 })}
            />
          </Field>

          <Field label="Collected up to">
            <Input
              type="date"
              value={filters.to}
              min={filters.from === '' ? undefined : filters.from}
              onChange={(event) => onChange({ to: event.target.value, page: 1 })}
            />
          </Field>

          <div className="flex items-end sm:col-span-2 lg:col-span-3">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<X />}
              onClick={onClearAll}
              disabled={activeFilterCount === 0}
            >
              Clear all filters
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
