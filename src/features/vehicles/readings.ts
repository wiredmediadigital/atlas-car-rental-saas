import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'

/**
 * The last readings actually recorded against a vehicle.
 *
 * WHY THIS FILE EXISTS. A desk checking a car out could not see what the
 * odometer and the tank said the last time anybody looked. The numbers existed;
 * nothing put them on the screen. Everything here is a READ of facts the
 * database already holds. No column is added, nothing is written, and no value
 * is invented.
 *
 * WHAT IS AUTHORITATIVE, AND WHY
 *
 * ODOMETER -- `public.vehicles.odometer`, stamped by
 * `public.vehicles.odometer_updated_at`.
 *
 *   Every path that moves a car updates it inside the same transaction that
 *   records the event: `rental_check_out` sets it to the handover reading,
 *   `rental_check_in` raises it to the return reading, `rental_swap_vehicle`
 *   raises the replacement vehicle's, and the authorized odometer correction
 *   writes it directly. It is keyed by the vehicle, so it cannot carry another
 *   vehicle's mileage, and the check-out RPC refuses a reading below it. There
 *   is no better source and no reason to recompute one.
 *
 *   `odometer_updated_at` is null on a vehicle whose mileage has not moved
 *   since it was added. The odometer is still real; only the timestamp is
 *   absent, and it is reported absent rather than guessed.
 *
 * FUEL / BATTERY -- the most recent RETURN reading recorded on this vehicle.
 *
 *   There is no vehicle-level percentage column. `pickup_fuel_percent` and
 *   `return_fuel_percent` on `public.rentals` are the only persistent readings,
 *   so the latest one has to be found rather than read.
 *
 *   ONLY RETURN READINGS ARE USED, and that is the safety rule of this file.
 *   `rental_check_in` writes `return_fuel_percent` against the vehicle the
 *   rental points at when the car comes back, and the pointer cannot move
 *   afterwards -- `rental_swap_vehicle` refuses anything that is not an active
 *   rental in custody. A return reading therefore belongs to
 *   `rentals.vehicle_id` by construction.
 *
 *   A PICKUP reading does not. An active swap moves `rentals.vehicle_id` to the
 *   replacement vehicle and leaves `pickup_fuel_percent` holding the reading
 *   taken on the vehicle that broke down. Reading pickup percentages "for the
 *   vehicle" would therefore show one car's tank on another car's screen. They
 *   are excluded for that reason alone; see `readings.test.ts`.
 *
 * WHAT IS NOT A READING. A rental that has not been collected, a reservation in
 * the future, a draft and a cancelled contract all have no actual reading, and
 * every one of them is excluded by requiring `returned_at` and a status that
 * reached the vehicle. A null percentage is an ABSENCE and stays null: it is
 * never read as 0 and never read as 100. A recorded 0 is a recorded reading --
 * an empty tank is a fact somebody wrote down -- and is returned as 0.
 */

/** Where a reading came from, so a screen can say so. */
export type ReadingSource = 'vehicle_record' | 'rental_return'

/** One reading, its timestamp and its provenance. `value: null` means absent. */
export interface VehicleReading<T> {
  readonly value: T | null
  /** When the reading was taken. Null when the source records no timestamp. */
  readonly recordedAt: string | null
  /** Null exactly when `value` is null. */
  readonly source: ReadingSource | null
}

/** The last recorded readings for one vehicle. */
export interface VehicleReadings {
  readonly vehicleId: string
  readonly organizationId: string
  readonly odometer: VehicleReading<number>
  readonly energyPercent: VehicleReading<number>
}

/** The shape of an absent reading. Exported so callers do not re-spell it. */
export const ABSENT_READING: VehicleReading<never> = {
  value: null,
  recordedAt: null,
  source: null,
}

/** True when this reading holds a value. A recorded 0 is a value. */
export function hasReading<T>(reading: VehicleReading<T> | undefined): boolean {
  return reading?.value !== null && reading?.value !== undefined
}

/** True when either reading can be shown. */
export function hasAnyReading(readings: VehicleReadings | null | undefined): boolean {
  if (!readings) return false
  return hasReading(readings.odometer) || hasReading(readings.energyPercent)
}

/** How a reading's provenance is worded for the desk. */
export function describeReadingSource(source: ReadingSource | null): string | null {
  switch (source) {
    case 'vehicle_record':
      return "the vehicle's fleet record"
    case 'rental_return':
      return 'the last recorded return'
    case null:
      return null
  }
}

// -----------------------------------------------------------------------------
// Resolution
// -----------------------------------------------------------------------------

/** The vehicle columns this module reads. */
export interface VehicleReadingVehicle {
  readonly id: string
  readonly organization_id: string
  readonly odometer: number | null
  readonly odometer_updated_at: string | null
}

/** The rental columns this module reads. */
export interface VehicleReadingReturn {
  readonly id: string
  readonly organization_id: string
  readonly vehicle_id: string
  readonly status: string
  readonly returned_at: string | null
  readonly return_fuel_percent: number | null
}

/** Statuses a recorded return can legitimately sit in. */
const RETURNED_STATUSES: ReadonlySet<string> = new Set(['active', 'completed'])

function isPercentage(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

/**
 * The readings, worked out from rows already fetched.
 *
 * Pure, so the rules above can be tested without a database and without a
 * network. Every exclusion is applied here rather than relying on the query:
 * row-level security is the tenant boundary, but a screen that would show the
 * wrong car's tank if a filter were ever dropped is a screen built on luck.
 */
export function resolveVehicleReadings(input: {
  readonly vehicle: VehicleReadingVehicle
  readonly returns: readonly VehicleReadingReturn[]
}): VehicleReadings {
  const { vehicle, returns } = input

  const odometer: VehicleReading<number> =
    typeof vehicle.odometer === 'number' && Number.isFinite(vehicle.odometer)
      ? {
          value: vehicle.odometer,
          recordedAt: vehicle.odometer_updated_at,
          source: 'vehicle_record',
        }
      : ABSENT_READING

  /*
   * Candidate returns, newest first. The sort is repeated here rather than
   * trusted from the query: `resolveVehicleReadings` is the thing under test,
   * and a caller that forgot `order` would otherwise pick an arbitrary row.
   */
  const candidates = returns
    .filter(
      (row) =>
        row.vehicle_id === vehicle.id &&
        row.organization_id === vehicle.organization_id &&
        row.returned_at !== null &&
        RETURNED_STATUSES.has(row.status),
    )
    .sort((a, b) => Date.parse(b.returned_at!) - Date.parse(a.returned_at!))

  /*
   * The most recent return that actually recorded a percentage. An older one is
   * used when the latest return left the box empty, because "40%, recorded on
   * 3 March" is true and useful while "nothing" hides a reading that exists.
   * The timestamp travels with the number, so the desk can see how old it is.
   */
  const energyRow = candidates.find((row) => isPercentage(row.return_fuel_percent))
  const energyPercent: VehicleReading<number> = energyRow
    ? {
        value: energyRow.return_fuel_percent!,
        recordedAt: energyRow.returned_at,
        source: 'rental_return',
      }
    : ABSENT_READING

  return {
    vehicleId: vehicle.id,
    organizationId: vehicle.organization_id,
    odometer,
    energyPercent,
  }
}

// -----------------------------------------------------------------------------
// Fetching
// -----------------------------------------------------------------------------

/**
 * How many recent returns are considered.
 *
 * Only the newest return with a recorded percentage is used, so this is the
 * depth of the search for one, not a history. Five keeps the request small
 * while surviving a run of returns where nobody filled the box in.
 */
const RETURN_LOOKBACK = 5

/**
 * The last recorded readings for one vehicle.
 *
 * Two reads, both scoped by row-level security to the caller's agency. The
 * organization is checked again here: a vehicle id that resolved to another
 * tenant's row would already have been refused by RLS, and if it ever were not,
 * this refuses to build readings out of it rather than displaying them.
 */
export async function fetchVehicleReadings(
  organizationId: string,
  vehicleId: string,
): Promise<VehicleReadings> {
  const client = getSupabaseClient()

  const vehicle = await client
    .from('vehicles')
    .select('id, organization_id, odometer, odometer_updated_at')
    .eq('id', vehicleId)
    .eq('organization_id', organizationId)
    .single()
  if (vehicle.error) throw toAppError(vehicle.error)

  const returns = await client
    .from('rentals')
    .select('id, organization_id, vehicle_id, status, returned_at, return_fuel_percent')
    .eq('organization_id', organizationId)
    .eq('vehicle_id', vehicleId)
    .not('returned_at', 'is', null)
    .in('status', ['active', 'completed'])
    .order('returned_at', { ascending: false })
    .limit(RETURN_LOOKBACK)
  if (returns.error) throw toAppError(returns.error)

  return resolveVehicleReadings({
    vehicle: vehicle.data,
    returns: returns.data ?? [],
  })
}
