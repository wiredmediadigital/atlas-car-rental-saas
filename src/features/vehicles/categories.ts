import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type {
  FleetCompositionRow,
  VehicleCategoryListRow,
  VehicleCategoryRow,
} from '@/types/database'

/**
 * Vehicle categories — an agency's own commercial classes.
 *
 * WHAT A CATEGORY IS NOT. It is not a body type, a fuel type, a transmission,
 * a seat count or a drivetrain: those describe the vehicle and stay on the
 * vehicle. And it carries no pricing. Assigning one writes the assignment and
 * nothing else — a daily rate, a mileage allowance, an excess mileage rate, a
 * deposit and a protection charge are all vehicle-level and all authoritative.
 * Category-level pricing templates are a later feature and are deliberately
 * absent here rather than half-built.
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
