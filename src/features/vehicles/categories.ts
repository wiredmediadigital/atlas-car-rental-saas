import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type {
  FleetCompositionRow,
  VehicleCategoryListRow,
  VehicleCategoryRow,
} from '@/types/database'

/**
 * Which level of the policy hierarchy decided a deposit.
 *
 * `legacy` is deliberately one of these: a requirement frozen before
 * configurable policies existed has no recoverable source, and saying so is
 * better than attributing it to a level that may not have decided it.
 */
export type DepositPolicySource = 'vehicle' | 'category' | 'agency' | 'none' | 'legacy'

/**
 * Vehicle categories — an agency's own commercial classes.
 *
 * WHAT A CATEGORY IS NOT. It is not a body type, a fuel type, a transmission,
 * a seat count or a drivetrain: those describe the vehicle and stay on the
 * vehicle.
 *
 * WHAT A CATEGORY NOW DECIDES, AND ONLY THIS. Since RD-2 a category may carry
 * a SECURITY DEPOSIT POLICY — `deposit_minor`, where null inherits the agency
 * default and 0 explicitly requires no deposit. That is the single exception
 * to the rule below, and it was an approved commercial capability rather than
 * a drift.
 *
 * It still carries NO OTHER PRICING. A daily rate, a mileage allowance, an
 * excess mileage rate and a protection charge remain vehicle-level and
 * authoritative there; assigning a category does not and must not change any
 * of them. Category-level rate templates are a later feature and are
 * deliberately absent rather than half-built.
 *
 * This paragraph previously said a deposit was vehicle-level too. That is no
 * longer true and the wording was corrected rather than left to mislead.
 *
 * UNCATEGORIZED IS A STATE, NOT A GAP. A fleet that predates this capability
 * keeps every vehicle it had, classified or not, and `null` is a legitimate
 * destination for an assignment as well as a legitimate starting point.
 */

/**
 * What most agencies call their classes, offered as a starting point.
 *
 * These are SUGGESTIONS the management screen offers, not rows seeded into
 * anybody's database: an agency that wants "City car" and "Weekend toy"
 * should not have to delete ten classes it never asked for first. Nothing
 * here is created until somebody chooses it.
 */
export const SUGGESTED_VEHICLE_CATEGORIES: ReadonlyArray<{
  readonly name: string
  readonly code: string
  readonly description: string
}> = [
  { name: 'Economy', code: 'ECO', description: 'Smallest and cheapest to run.' },
  { name: 'Compact', code: 'CMP', description: 'Small hatchbacks and saloons.' },
  { name: 'Intermediate', code: 'INT', description: 'Mid-size, the usual family hire.' },
  { name: 'Standard', code: 'STD', description: 'A size up from intermediate.' },
  { name: 'Full-size', code: 'FUL', description: 'Large saloons and estates.' },
  { name: 'SUV', code: 'SUV', description: 'Sport utility, any size.' },
  { name: 'Premium', code: 'PRM', description: 'Better trim, better equipment.' },
  { name: 'Luxury', code: 'LUX', description: 'The top of the fleet.' },
  { name: 'Passenger Van', code: 'VAN', description: 'Seven seats and up.' },
  { name: 'Commercial', code: 'COM', description: 'Panel vans and light commercial.' },
]

export async function fetchVehicleCategories(
  organizationId: string,
  includeArchived = false,
): Promise<VehicleCategoryListRow[]> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_list', {
    p_organization_id: organizationId,
    p_include_archived: includeArchived,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export interface CreateVehicleCategoryInput {
  readonly organizationId: string
  readonly name: string
  readonly code?: string | null
  readonly description?: string | null
  readonly displayOrder?: number | null
  readonly imagePath?: string | null
}

export async function createVehicleCategory(
  input: CreateVehicleCategoryInput,
): Promise<VehicleCategoryRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_create', {
    p_organization_id: input.organizationId,
    p_name: input.name,
    p_code: input.code ?? null,
    p_description: input.description ?? null,
    p_display_order: input.displayOrder ?? null,
    p_image_path: input.imagePath ?? null,
  })
  if (error) throw toAppError(error)
  return data
}

export interface UpdateVehicleCategoryInput {
  readonly categoryId: string
  readonly name: string
  readonly code?: string | null
  readonly description?: string | null
  readonly displayOrder?: number | null
  readonly imagePath?: string | null
}

export async function updateVehicleCategory(
  input: UpdateVehicleCategoryInput,
): Promise<VehicleCategoryRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_update', {
    p_category_id: input.categoryId,
    p_name: input.name,
    p_code: input.code ?? null,
    p_description: input.description ?? null,
    p_display_order: input.displayOrder ?? null,
    p_image_path: input.imagePath ?? null,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * Sets, or clears, a category's security deposit policy. RD-2.
 *
 * Deliberately a verb of its own rather than another optional field on
 * `updateVehicleCategory`: a caller that omitted the argument there would
 * clear an agency's deposit policy by accident, and this is money.
 *
 * `depositMinor: null` CLEARS the override and restores inheritance.
 * `depositMinor: 0` is an explicit "no deposit on this category", which is a
 * different statement and is preserved as one.
 */
export async function setVehicleCategoryDeposit(
  categoryId: string,
  depositMinor: number | null,
): Promise<VehicleCategoryRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_set_deposit', {
    p_category_id: categoryId,
    p_deposit_minor: depositMinor,
  })
  if (error) throw toAppError(error)
  return data
}

/** The same, for one vehicle. `null` restores inheritance from its category. */
export async function setVehicleDeposit(
  vehicleId: string,
  depositMinor: number | null,
): Promise<unknown> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_set_deposit', {
    p_vehicle_id: vehicleId,
    p_deposit_minor: depositMinor,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * The deposit a vehicle would require today, and which level decided it.
 *
 * Resolved by the database, never by the browser: section 6.5 is explicit
 * that a client-submitted deposit is not authoritative, and the confirmation
 * trigger reads the same function this does.
 */
export async function resolveVehicleDeposit(
  vehicleId: string,
): Promise<{ amountMinor: number; source: DepositPolicySource }> {
  const { data, error } = await getSupabaseClient().rpc('rental_resolve_deposit_requirement', {
    p_vehicle_id: vehicleId,
  })
  if (error) throw toAppError(error)
  const row = Array.isArray(data) ? data[0] : data
  return {
    amountMinor: Number(row?.amount_minor ?? 0),
    source: row?.source ?? 'none',
  }
}

/**
 * The same vehicle's deposit seen from both sides -- RD-UAT-005-01.
 *
 * `effective` is what it requires today, its own override included; that is
 * the figure `resolveVehicleDeposit` also returns, out of the same database
 * function, so the two can never disagree. `fallback` is what it would
 * require if that override were cleared, and it is the only one of the two
 * the editor may describe as inherited. A vehicle cannot inherit from itself.
 *
 * The override ITSELF is not here. It is a persisted column on the vehicle
 * and the editor reads it off the vehicle row, which is what section 4.1
 * requires and what keeps one editable value out of two sources.
 */
export async function fetchVehicleDepositPolicy(vehicleId: string): Promise<{
  effectiveMinor: number
  effectiveSource: DepositPolicySource
  fallbackMinor: number
  fallbackSource: DepositPolicySource
}> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_deposit_policy', {
    p_vehicle_id: vehicleId,
  })
  if (error) throw toAppError(error)
  const row = Array.isArray(data) ? data[0] : data
  return {
    effectiveMinor: Number(row?.effective_minor ?? 0),
    effectiveSource: row?.effective_source ?? 'none',
    fallbackMinor: Number(row?.fallback_minor ?? 0),
    fallbackSource: row?.fallback_source ?? 'none',
  }
}

/**
 * Retires a category. Refused while any vehicle still carries it, and the
 * refusal says how many there are, so the agency knows the size of the job
 * rather than simply being told no.
 */
export async function archiveVehicleCategory(categoryId: string): Promise<VehicleCategoryRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_archive', {
    p_category_id: categoryId,
  })
  if (error) throw toAppError(error)
  return data
}

export async function restoreVehicleCategory(categoryId: string): Promise<VehicleCategoryRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_category_restore', {
    p_category_id: categoryId,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * Assigns one category to one or many vehicles.
 *
 * `null` means Uncategorized and is a legitimate destination. Returns how many
 * vehicles actually moved, which is not the same as how many were selected:
 * a vehicle already in that category is not counted, so a bulk assignment can
 * report "4 of 9 moved" honestly.
 */
export async function setVehicleCategory(
  vehicleIds: readonly string[],
  categoryId: string | null,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_set_category', {
    p_vehicle_ids: [...vehicleIds],
    p_category_id: categoryId,
  })
  if (error) throw toAppError(error)
  return data ?? 0
}

/**
 * Fleet composition, one row per category plus Uncategorized.
 *
 * The Uncategorized row is the point: an agency partway through classifying
 * its fleet needs to see what is left, and a report built by joining from the
 * category table can never show it.
 */
export async function fetchFleetComposition(
  organizationId: string,
): Promise<FleetCompositionRow[]> {
  const { data, error } = await getSupabaseClient().rpc('fleet_composition_by_category', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/** The label a screen shows for an unassigned vehicle. One place, one word. */
export const UNCATEGORIZED_LABEL = 'Uncategorized'

/**
 * Groups vehicles by category for a fleet listing.
 *
 * Uncategorized sorts last whatever orders the agency has chosen, because it
 * is a to-do list rather than a class.
 */
export function groupByCategory<
  T extends { category_id?: string | null; category?: string | null },
>(
  vehicles: readonly T[],
  categories: readonly VehicleCategoryListRow[],
): Array<{ id: string | null; name: string; vehicles: T[] }> {
  const order = new Map(categories.map((c) => [c.id, c.display_order]))
  const names = new Map(categories.map((c) => [c.id, c.name]))
  const buckets = new Map<string | null, T[]>()

  for (const vehicle of vehicles) {
    const key = vehicle.category_id ?? null
    const bucket = buckets.get(key)
    if (bucket) bucket.push(vehicle)
    else buckets.set(key, [vehicle])
  }

  return [...buckets.entries()]
    .map(([id, list]) => ({
      id,
      name: id === null ? UNCATEGORIZED_LABEL : (names.get(id) ?? UNCATEGORIZED_LABEL),
      vehicles: list,
      sort: id === null ? Number.MAX_SAFE_INTEGER : (order.get(id) ?? Number.MAX_SAFE_INTEGER - 1),
    }))
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
    .map(({ id, name, vehicles: list }) => ({ id, name, vehicles: list }))
}
