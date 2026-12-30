import { CalendarSearch, Plus, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Alert, Badge, Button, Field, Input, Select, Skeleton } from '@/components/ui'
import { evaluateVehicleCompliance, type ComplianceOptions } from '@/lib/compliance/expiry'
import { billableDays } from '@/features/rentals/pricing'
import { formatDateTime } from '@/lib/datetime/format'
import { fromDateTimeLocalValue } from '@/lib/datetime/timezone'
import { formatMoney } from '@/lib/money/money'
import type { VehicleFleetEntry } from '@/types/database'

import { useAvailability } from '../queries'

export interface AvailabilitySearchProps {
  vehicles: readonly VehicleFleetEntry[]
  locale: string
  timeZone: string
  compliance: ComplianceOptions
  canCreate: boolean
  /** Opening the rental flow with this vehicle and period already chosen. */
  onStartRental: (vehicleId: string, startsAt: Date, endsAt: Date) => void
  initialStartsAt: string
  initialEndsAt: string
}

/**
 * "What is free from Friday at ten until Monday at six?"
 *
 * Answered by `vehicles_available_between()` — the same function the booking
 * flow uses and the same one the exclusion constraint backs. There is no second
 * availability algorithm anywhere in this module, because two would eventually
 * disagree and the one on screen would be the one staff believed.
 *
 * Compliance is shown, never enforced. The product treats an expired inspection
 * as a warning rather than a bar elsewhere, and quietly making it a hard block
 * here would change a business rule inside a search panel.
 */
export function AvailabilitySearch({
  vehicles,
  locale,
  timeZone,
  compliance,
  canCreate,
  onStartRental,
  initialStartsAt,
  initialEndsAt,
}: AvailabilitySearchProps) {
  const [startsAtLocal, setStartsAtLocal] = useState(initialStartsAt)
  const [endsAtLocal, setEndsAtLocal] = useState(initialEndsAt)

  const startsAt = useMemo(
    () => fromDateTimeLocalValue(startsAtLocal, timeZone),
    [startsAtLocal, timeZone],
  )
  const endsAt = useMemo(
    () => fromDateTimeLocalValue(endsAtLocal, timeZone),
    [endsAtLocal, timeZone],
  )
  const isValid = Boolean(startsAt && endsAt && endsAt > startsAt)

  const query = useAvailability(
    isValid && startsAt ? startsAt.toISOString() : null,
    isValid && endsAt ? endsAt.toISOString() : null,
  )

  const availableIds = useMemo(() => new Set(query.data ?? []), [query.data])

  /**
   * The classes actually present in this fleet, taken from the vehicles
   * already on screen rather than fetched again. An agency cannot filter by a
   * category none of its cars carries, and the list cannot drift from the one
   * the assignments imply.
   */
  const categories = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; order: number }>()
    let uncategorized = false
    for (const vehicle of vehicles) {
      if (vehicle.category_id === null) {
        uncategorized = true
        continue
      }
      if (!seen.has(vehicle.category_id)) {
        seen.set(vehicle.category_id, {
          id: vehicle.category_id,
          name: vehicle.category_name ?? 'Category',
          order: vehicle.category_display_order ?? Number.MAX_SAFE_INTEGER,
        })
      }
    }
    const sorted = [...seen.values()].sort(
      (left, right) => left.order - right.order || left.name.localeCompare(right.name),
    )
    return { sorted, uncategorized }
  }, [vehicles])

  const [categoryId, setCategoryId] = useState<string | null>(null)

  /*
   * The category NARROWS what availability already answered. It is applied
   * after the identifier set, never instead of it, so a class filter cannot
   * surface a vehicle that is committed, retired, in the workshop or barred by
   * a booking restriction -- `vehicles_available_between()` has already had
   * the only say on that.
   */
  const matches = useMemo(() => {
    const available = vehicles.filter((vehicle) => availableIds.has(vehicle.vehicle_id))
    if (categoryId === null) return available
    if (categoryId === 'none') return available.filter((vehicle) => vehicle.category_id === null)
    return available.filter((vehicle) => vehicle.category_id === categoryId)
  }, [vehicles, availableIds, categoryId])

  const isFilteredByCategory = categoryId !== null

  const days = isValid && startsAt && endsAt ? billableDays(startsAt, endsAt) : 0

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From" required>
          <Input
            type="datetime-local"
            value={startsAtLocal}
            onChange={(event) => setStartsAtLocal(event.target.value)}
          />
        </Field>
        <Field
          label="Until"
          required
          {...(isValid ? {} : { error: 'The end must be after the start.' })}
        >
          <Input
            type="datetime-local"
            value={endsAtLocal}
            onChange={(event) => setEndsAtLocal(event.target.value)}
          />
        </Field>
      </div>

      {categories.sorted.length > 0 || categories.uncategorized ? (
        <Field label="Category">
          <Select
            value={categoryId ?? ''}
            onChange={(event) =>
              setCategoryId(event.target.value === '' ? null : event.target.value)
            }
            options={[
              { value: '', label: 'Any category' },
              ...(categories.uncategorized ? [{ value: 'none', label: 'Uncategorized' }] : []),
              ...categories.sorted.map((category) => ({
                value: category.id,
                label: category.name,
              })),
            ]}
          />
        </Field>
      ) : null}

      {isValid && startsAt && endsAt ? (
        <p className="text-ink-muted text-[0.75rem]">
          {formatDateTime(startsAt, { locale, timeZone })} to{' '}
          {formatDateTime(endsAt, { locale, timeZone })} · {days} chargeable{' '}
          {days === 1 ? 'day' : 'days'}
        </p>
      ) : null}

      {query.isPending && isValid ? (
        <ul className="space-y-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <li key={index} className="border-line rounded-md border p-3">
              <Skeleton className="h-4 w-40" />
            </li>
          ))}
        </ul>
      ) : !isValid ? null : matches.length === 0 ? (
        <Alert
          tone="caution"
          title={
            isFilteredByCategory
              ? 'Nothing in that category is free for that period'
              : 'Nothing is free for that period'
          }
        >
          {isFilteredByCategory
            ? 'Other categories may still have something. Clear the category filter to see everything that is free.'
            : 'Every vehicle in service is committed over these dates or off the road. Try a different period, or free a vehicle up first.'}
        </Alert>
      ) : (
        <>
          <p className="text-ink-subtle text-[0.75rem]">
            {matches.length} {matches.length === 1 ? 'vehicle' : 'vehicles'} free
          </p>
          <ul className="max-h-72 space-y-2 overflow-y-auto pe-1">
            {matches.map((vehicle) => {
              const state = evaluateVehicleCompliance(vehicle, compliance)

              return (
                <li
                  key={vehicle.vehicle_id}
                  className="border-line flex items-center gap-3 rounded-md border px-3 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="text-ink block truncate text-[0.8125rem] font-medium">
                      {vehicle.make} {vehicle.model}
                      {vehicle.model_year ? ` ${vehicle.model_year}` : ''}
                    </span>
                    <span className="identifier text-ink-subtle block truncate text-[0.6875rem]">
                      {vehicle.registration_plate}
                    </span>
                  </span>

                  {state.needsAttention ? (
                    <Badge
                      tone={state.overall === 'expired' ? 'critical' : 'caution'}
                      className="gap-1"
                    >
                      <TriangleAlert className="size-3" aria-hidden="true" />
                      {state.overall === 'expired' ? 'Expired' : 'Due soon'}
                    </Badge>
                  ) : null}

                  <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem]">
                    {formatMoney(vehicle.daily_rate_minor, vehicle.currency, { locale })}
                    <span className="text-ink-subtle text-[0.625rem]">/day</span>
                  </span>

                  {canCreate && startsAt && endsAt ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Plus />}
                      onClick={() => onStartRental(vehicle.vehicle_id, startsAt, endsAt)}
                    >
                      Book
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </>
      )}

      {!isValid ? (
        <p className="text-ink-subtle flex items-center gap-2 text-[0.8125rem]">
          <CalendarSearch className="size-4 shrink-0" aria-hidden="true" />
          Choose a period to see what is free.
        </p>
      ) : null}
    </div>
  )
}
