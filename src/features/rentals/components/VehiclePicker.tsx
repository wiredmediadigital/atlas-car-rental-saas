import { CarFront, Check } from 'lucide-react'
import { useState } from 'react'

import { Alert, Field, Select, Skeleton } from '@/components/ui'
import { useVehicleList } from '@/features/vehicles/queries'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { VehicleFleetEntry } from '@/types/database'

import { useAvailableVehicles } from '../queries'

export interface VehiclePickerProps {
  /** ISO instants. Availability is only asked once both ends are known. */
  from: string | null
  to: string | null
  selectedId: string | null
  onSelect: (vehicle: VehicleFleetEntry) => void
  locale: string
  /** Lets a contract being rescheduled keep its own vehicle. */
  excludeRentalId?: string
}

/**
 * Choosing a vehicle for a period.
 *
 * Only vehicles the database says are free are offered, and the list comes from
 * the same rows the exclusion constraint protects. It is still an answer as of
 * now — somebody else may take the last car between this screen and the save —
 * so the constraint, not this list, is what actually prevents a double booking.
 */
export function VehiclePicker({
  from,
  to,
  selectedId,
  onSelect,
  locale,
  excludeRentalId,
}: VehiclePickerProps) {
  const availabilityQuery = useAvailableVehicles(from, to, excludeRentalId)
  const fleetQuery = useVehicleList({ sort: 'newest', pageSize: 100 })
  const [categoryId, setCategoryId] = useState<string | null>(null)

  if (!from || !to) {
    return (
      <p className="text-ink-subtle border-line rounded-md border border-dashed px-4 py-6 text-center text-[0.8125rem]">
        Choose the collection and return times first — availability depends on them.
      </p>
    )
  }

  if (availabilityQuery.isPending || fleetQuery.isPending) {
    return (
      <ul className="grid gap-2 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <li key={index} className="border-line rounded-md border p-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="mt-2 h-3 w-24" />
          </li>
        ))}
      </ul>
    )
  }

  const availableIds = new Set(availabilityQuery.data ?? [])
  const vehicles = (fleetQuery.data?.rows ?? []).filter(
    (vehicle) => availableIds.has(vehicle.vehicle_id) && vehicle.archived_at === null,
  )

  if (vehicles.length === 0) {
    return (
      <Alert tone="caution" title="Nothing is free for these dates">
        Every vehicle in service is either committed to another contract over this period or off the
        road. Adjust the dates, or free a vehicle up first.
      </Alert>
    )
  }

  /*
   * The classes among the cars that are actually free, taken from those rows
   * rather than fetched separately. The filter NARROWS this list: it is
   * applied after availability, never instead of it, so choosing a class can
   * never offer a vehicle that is committed, retired or off the road.
   */
  const classes = new Map<string, { name: string; order: number }>()
  let hasUncategorized = false
  for (const vehicle of vehicles) {
    if (vehicle.category_id === null) {
      hasUncategorized = true
      continue
    }
    if (!classes.has(vehicle.category_id)) {
      classes.set(vehicle.category_id, {
        name: vehicle.category_name ?? 'Category',
        order: vehicle.category_display_order ?? Number.MAX_SAFE_INTEGER,
      })
    }
  }
  const classOptions = [...classes.entries()]
    .map(([id, value]) => ({ id, ...value }))
    .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name))

  const shown =
    categoryId === null
      ? vehicles
      : categoryId === 'none'
        ? vehicles.filter((vehicle) => vehicle.category_id === null)
        : vehicles.filter((vehicle) => vehicle.category_id === categoryId)

  const offersAChoiceOfClass =
    classOptions.length > 1 || (classOptions.length === 1 && hasUncategorized)

  return (
    <div className="space-y-2">
      {offersAChoiceOfClass ? (
        <Field label="Category">
          <Select
            value={categoryId ?? ''}
            onChange={(event) =>
              setCategoryId(event.target.value === '' ? null : event.target.value)
            }
            options={[
              { value: '', label: 'Any category' },
              ...(hasUncategorized ? [{ value: 'none', label: 'Uncategorized' }] : []),
              ...classOptions.map((option) => ({ value: option.id, label: option.name })),
            ]}
          />
        </Field>
      ) : null}

      {shown.length === 0 ? (
        <Alert tone="caution" title="Nothing in that category is free for these dates">
          Other categories still have something. Choose "Any category" to see everything that is
          free.
        </Alert>
      ) : (
        <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 sm:grid sm:grid-cols-2 sm:space-y-0 sm:gap-2">
          {shown.map((vehicle) => {
            const isSelected = vehicle.vehicle_id === selectedId

            return (
              <li key={vehicle.vehicle_id}>
                <button
                  type="button"
                  onClick={() => onSelect(vehicle)}
                  aria-pressed={isSelected}
                  className={cn(
                    'border-line hover:border-line-strong flex w-full items-center gap-3 rounded-md border px-3 py-2.5 text-start transition-colors',
                    'focus-visible:outline-brand-500 focus-visible:outline-2 focus-visible:outline-offset-2',
                    isSelected && 'border-brand-400 bg-brand-50/40',
                  )}
                >
                  <CarFront className="text-ink-subtle size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="text-ink block truncate text-[0.8125rem] font-medium">
                      {vehicle.make} {vehicle.model}
                      {vehicle.model_year ? ` ${vehicle.model_year}` : ''}
                    </span>
                    <span className="identifier text-ink-subtle block truncate text-[0.6875rem]">
                      {vehicle.registration_plate}
                      {vehicle.category_name ? ` · ${vehicle.category_name}` : ''}
                    </span>
                  </span>
                  <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem]">
                    {formatMoney(vehicle.daily_rate_minor, vehicle.currency, { locale })}
                    <span className="text-ink-subtle text-[0.6875rem]">/day</span>
                  </span>
                  {isSelected ? (
                    <Check className="text-brand-600 size-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
