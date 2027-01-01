import { getSupabaseClient } from '@/lib/supabase/client'
import { AppError, toAppError } from '@/lib/supabase/errors'
import { collectForExport, type CollectedRows } from '@/lib/export/csv-export'
import type {
  BodyType,
  Drivetrain,
  FleetStatusCountsRow,
  FuelType,
  RentalPricingModel,
  TablesInsert,
  TablesUpdate,
  Vehicle,
  VehicleDisposalMethod,
  VehicleDisposalRow,
  VehicleDocument,
  VehicleFleetEntry,
  VehicleImage,
  VehicleStatus,
  VehicleEquipment,
  VehicleUsageRow,
  TransmissionType,
} from '@/types/database'

import type { VehicleLimitStatus } from './limit'
import type { VehicleFormValues } from './schemas'

/** Sort orders offered in the fleet list, mapped to a column and direction. */
export const VEHICLE_SORTS = {
  newest: { column: 'created_at', ascending: false, label: 'Recently added' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  make: { column: 'make', ascending: true, label: 'Make and model' },
  year_desc: { column: 'model_year', ascending: false, label: 'Newest model year' },
  year_asc: { column: 'model_year', ascending: true, label: 'Oldest model year' },
  odometer_desc: { column: 'odometer', ascending: false, label: 'Highest mileage' },
  odometer_asc: { column: 'odometer', ascending: true, label: 'Lowest mileage' },
  rate_desc: { column: 'daily_rate_minor', ascending: false, label: 'Highest daily rate' },
  rate_asc: { column: 'daily_rate_minor', ascending: true, label: 'Lowest daily rate' },
  status: { column: 'effective_status', ascending: true, label: 'Status' },
} as const

export type VehicleSort = keyof typeof VEHICLE_SORTS

export type ComplianceFilter = 'any' | 'attention' | 'expired' | 'unrecorded'

export interface VehicleQuery {
  readonly organizationId: string
  readonly search?: string
  readonly statuses?: readonly VehicleStatus[]
  readonly makes?: readonly string[]
  readonly modelYear?: number | null
  readonly compliance?: ComplianceFilter
  /** An exact body shape, or absent for any. */
  readonly bodyType?: BodyType | null
  /**
   * One rental category, by its identifier, or the string 'none' for
   * Uncategorized.
   *
   * By IDENTIFIER. It was by name while `vehicle_fleet` projected only the
   * mirrored text; the view now carries `category_id`, so the filter is a key
   * comparison that a rename cannot break and that cannot collide with a
   * category of the same name in another agency. Filtering here rather than
   * in the browser keeps the list, its pagination and the CSV export telling
   * the same story.
   */
  readonly category?: string | null
  readonly drivetrain?: Drivetrain | null
  /**
   * A FLOOR, not an exact count, for seats and for doors.
   *
   * Somebody at a counter is being asked for a car that six people fit in, not
   * for a car with exactly six seats: an exact filter would hide the
   * seven-seater sitting on the forecourt. A vehicle whose count is unrecorded
   * is excluded while a floor is set, because including it would be a claim
   * nobody made.
   */
  readonly minSeats?: number | null
  readonly minDoors?: number | null
  /**
   * Equipment the vehicle must have ALL of.
   *
   * `contains`, not `overlaps`: a request for "air conditioning and an
   * automatic reversing camera" means both, and a filter that answered with
   * cars having either would be worse than no filter at all.
   */
  readonly equipment?: readonly VehicleEquipment[]
  readonly includeArchived?: boolean
  readonly sort?: VehicleSort
  readonly page?: number
  readonly pageSize?: number
}

export interface VehiclePage {
  readonly rows: VehicleFleetEntry[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly pageCount: number
}

export const DEFAULT_PAGE_SIZE = 25

/** PostgREST `or=` values are comma-separated, so a comma in the term would split it. */
function escapeForOrFilter(term: string): string {
  return term.replace(/[,()]/g, ' ').trim()
}

/**
 * One query for the fleet list: filtered, sorted and paginated in the database.
 *
 * Reading the whole fleet and filtering in the browser would work for twenty
 * vehicles and quietly stop working somewhere above a few hundred, by which
 * point the filtering logic has spread across components. Pushing it into the
 * query keeps the rules in one place and keeps the payload proportional to what
 * is displayed.
 *
 * Tenancy is not expressed here as a `where` clause the caller could forget: the
 * `vehicle_fleet` view is SECURITY INVOKER, so RLS scopes it. The explicit
 * organization filter is a second, narrowing condition, not the boundary.
 */
export async function fetchVehicles(query: VehicleQuery): Promise<VehiclePage> {
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE))
  const sort = VEHICLE_SORTS[query.sort ?? 'newest']

  let request = getSupabaseClient()
    .from('vehicle_fleet')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (!query.includeArchived) {
    request = request.is('archived_at', null)
  }

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    request = request.or(
      [
        `make.ilike.${pattern}`,
        `model.ilike.${pattern}`,
        `registration_plate.ilike.${pattern}`,
        `vin.ilike.${pattern}`,
      ].join(','),
    )
  }

  if (query.statuses && query.statuses.length > 0) {
    request = request.in('effective_status', [...query.statuses])
  }

  if (query.makes && query.makes.length > 0) {
    request = request.in('make', [...query.makes])
  }

  if (query.modelYear != null) {
    request = request.eq('model_year', query.modelYear)
  }

  /*
   * THE SPECIFICATION FILTERS, every one of them in the database.
   *
   * They read off `vehicle_fleet`, which 20261227100000 taught to project the
   * four new columns. Filtering in the browser instead would work for twenty
   * vehicles, quietly stop agreeing with the pagination above it, and make the
   * CSV export disagree with the list it was started from.
   */
  if (query.bodyType != null) {
    request = request.eq('body_type', query.bodyType)
  }

  if (query.category != null) {
    // Uncategorized is a filter somebody actually wants: it is the to-do list
    // for an agency partway through classifying its fleet.
    request =
      query.category === 'none'
        ? request.is('category_id', null)
        : request.eq('category_id', query.category)
  }

  if (query.drivetrain != null) {
    request = request.eq('drivetrain', query.drivetrain)
  }

  if (query.minSeats != null) {
    request = request.gte('seats', query.minSeats)
  }

  if (query.minDoors != null) {
    request = request.gte('doors', query.minDoors)
  }

  if (query.equipment && query.equipment.length > 0) {
    // `cs` -- array contains. Every feature asked for, not any of them.
    request = request.contains('vehicle_equipment', [...query.equipment])
  }

  // Compliance filters are date comparisons the database can do; only the
  // presentation of the result is the client's business.
  const today = new Date().toISOString().slice(0, 10)
  if (query.compliance === 'expired') {
    request = request.or(
      [
        `insurance_expires_on.lt.${today}`,
        `inspection_expires_on.lt.${today}`,
        `registration_expires_on.lt.${today}`,
      ].join(','),
    )
  } else if (query.compliance === 'unrecorded') {
    request = request.or(
      [
        'insurance_expires_on.is.null',
        'inspection_expires_on.is.null',
        'registration_expires_on.is.null',
      ].join(','),
    )
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order(sort.column, { ascending: sort.ascending, nullsFirst: false })
    // A stable tiebreaker: without one, two vehicles sharing a sort value can
    // swap places between pages and appear twice or not at all.
    .order('vehicle_id', { ascending: true })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)

  const total = count ?? 0
  return {
    rows: data ?? [],
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

/**
 * The distinct makes in a fleet, for the filter menu.
 * Read from the vehicles table rather than assembled from the current page.
 */
export async function fetchVehicleMakes(organizationId: string): Promise<string[]> {
  const { data, error } = await getSupabaseClient()
    .from('vehicles')
    .select('make')
    .eq('organization_id', organizationId)
    .is('archived_at', null)
    .order('make')

  if (error) throw toAppError(error)

  return [...new Set((data ?? []).map((row) => row.make))]
}

export async function fetchFleetCounts(organizationId: string): Promise<FleetStatusCountsRow> {
  const { data, error } = await getSupabaseClient().rpc('fleet_status_counts', {
    p_organization_id: organizationId,
  })

  if (error) throw toAppError(error)

  return (
    data?.[0] ?? {
      total: 0,
      available: 0,
      rented: 0,
      reserved: 0,
      maintenance: 0,
      unavailable: 0,
      archived: 0,
    }
  )
}

/**
 * The fleet against its limit. Goes through public.vehicle_limit_status, which
 * checks membership itself; the resolver functions behind it are not callable
 * from the browser.
 */
export async function fetchVehicleLimit(organizationId: string): Promise<VehicleLimitStatus> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_limit_status', {
    p_organization_id: organizationId,
  })

  if (error) throw toAppError(error)

  const row = data?.[0]
  return {
    limit: row?.vehicle_limit ?? null,
    count: row?.vehicle_count ?? 0,
    tier: row?.tier ?? null,
  }
}

/**
 * A single vehicle, with its derived availability.
 *
 * An id from another agency and an id that does not exist produce the same
 * error. Distinguishing them would confirm to a caller that a given identifier
 * belongs to *somebody*, which is exactly the leak deep links must not have.
 */
export async function fetchVehicle(vehicleId: string): Promise<VehicleFleetEntry> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_fleet')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .maybeSingle()

  if (error) throw toAppError(error)
  if (!data) throw new AppError('notFound', 'This vehicle could not be found.')

  return data
}

/**
 * The columns a vehicle form owns.
 *
 * Stated explicitly rather than derived from the Insert type, so it is
 * assignable to both insert and update without dragging in provenance columns
 * (`created_by`, timestamps) that triggers freeze and clients must not send.
 */
interface VehicleWritePayload {
  /** RD-2 deposit override. null inherits; 0 is an explicit no-deposit. */
  deposit_minor?: number | null
  make: string
  model: string
  model_year: number | null
  registration_plate: string
  vin: string | null
  color: string | null
  category_id: string | null
  /*
   * OPTIONAL, AND THE ABSENCE IS THE POINT -- RD-UAT-005-02.
   *
   * `app.set_vehicle_category_mirror` reads a stated category TEXT that
   * differs from the one on the row as a deliberate reassignment by name, and
   * an empty one as a deliberate move to Uncategorized. The edit form carries
   * no name at all -- `vehicleToFormInput` refuses to seed one, so that the
   * name a form was opened with can never be shipped beside a newly chosen
   * identifier -- so every save it made stated "" against a vehicle whose
   * mirror said "Economy", and the trigger did exactly what it is documented
   * to do: it moved the vehicle to Uncategorized. The owner changed a deposit
   * and the car left its class.
   *
   * A caller with no name to state must therefore not name the column at all.
   * An absent key is not in the UPDATE's SET list, the mirror is untouched,
   * and the identifier decides -- which is the contract 20270208100000 states.
   */
  category?: string | null
  fuel_type: FuelType | null
  transmission: TransmissionType | null
  seats: number | null
  doors: number | null
  body_type: BodyType | null
  drivetrain: Drivetrain | null
  luggage_capacity: number | null
  vehicle_equipment: VehicleEquipment[]
  odometer: number
  daily_rate_minor: number
  pricing_model: RentalPricingModel
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  public_booking_enabled: boolean
  currency: string
  insurance_expires_on: string | null
  inspection_expires_on: string | null
  registration_expires_on: string | null
  notes: string | null
}

/**
 * The columns a general vehicle edit owns.
 *
 * `next_service_on` is deliberately absent. Preventive servicing is owned by
 * Maintenance Management, and a vehicle edit must not be able to overwrite it
 * -- but the stored legacy values are history and are not to be discarded, so
 * the column is left out of the payload entirely rather than sent as null.
 * `updateVehicle` issues an UPDATE naming only these columns, so one that is
 * not named here cannot be touched by editing a vehicle. Putting the key back
 * and leaving the form field out would clear the column for every vehicle
 * anybody edits, silently and one at a time.
 *
 * EXPORTED FOR TESTS, deliberately. RC-UAT-004 was a defect in exactly this
 * mapping — the payload omitted `category_id` — and it reached the owner
 * because nothing asserted what a save actually sends. The form test proves
 * the field produces an identifier; this is the half that proves the
 * identifier reaches the write.
 */
export function toRow(values: VehicleFormValues): VehicleWritePayload {
  const row: VehicleWritePayload = {
    make: values.make,
    model: values.model,
    model_year: values.modelYear,
    registration_plate: values.registrationPlate,
    vin: values.vin,
    color: values.color,
    /*
     * THE IDENTIFIER IS ALWAYS STATED. It is the authoritative relationship,
     * and a caller that leaves it out is a caller that cannot reassign --
     * RC-UAT-004, where a save stated new TEXT and left this untouched.
     *
     * The NAME is added below, and only when the caller actually has one.
     */
    category_id: values.categoryId,
    /*
     * RD-2. null means "inherit from the category, then the agency default",
     * and it is NOT the same as 0, which means this vehicle requires no
     * deposit. The schema already keeps the two apart; this line must not
     * fold them together with a `?? 0`.
     */
    deposit_minor: values.depositOverride,
    fuel_type: values.fuelType,
    transmission: values.transmission,
    seats: values.seats,
    /*
     * `importVehicles` sends this same payload to `vehicles_import_batch`,
     * whose `jsonb_to_recordset` column list does not name `doors`. The extra
     * key is ignored there rather than refused, so an import still cannot set
     * doors -- unchanged from today, and recorded as a follow-up rather than
     * fixed here, because teaching the RPC a new column is its own migration.
     */
    doors: values.doors,
    body_type: values.bodyType,
    drivetrain: values.drivetrain,
    luggage_capacity: values.luggageCapacity,
    /*
     * Already normalised by the schema: known values only, catalogue order, no
     * duplicates. Sent on every write, including an import -- the batch RPC's
     * `jsonb_to_recordset` column list does not name it, so an import still
     * cannot set equipment and the extra key is ignored rather than refused,
     * exactly as `doors` is. Teaching that RPC the new columns is its own
     * migration and its own decision.
     */
    vehicle_equipment: values.equipment,
    odometer: values.odometer,
    daily_rate_minor: values.dailyRate,
    pricing_model: values.pricingModel,
    base_charge_minor: values.baseCharge,
    distance_rate_minor: values.distanceRate,
    included_distance: values.includedDistance,
    currency: values.currency,
    public_booking_enabled: values.publicBookingEnabled,
    insurance_expires_on: values.insuranceExpiresOn,
    inspection_expires_on: values.inspectionExpiresOn,
    registration_expires_on: values.registrationExpiresOn,
    notes: values.notes,
  }

  /*
   * THE NAME, AND ONLY IF THERE IS ONE -- RD-UAT-005-02.
   *
   * The CSV IMPORT has a `category` column and no identifier, because an
   * identifier is not something a person types into a spreadsheet. It states
   * the name and the database resolves it, exactly as before.
   *
   * The EDIT FORM has an identifier and no name. It must not state an empty
   * one: the mirror trigger reads emptied text against an unchanged
   * identifier as "move this vehicle to Uncategorized", which is how editing
   * a deposit took DEMO-001 and DEMO-003 out of Economy. Leaving the key off
   * keeps the column out of the UPDATE altogether, so the mirror is not
   * touched and the identifier decides.
   *
   * Clearing a category is still possible and still works: it is
   * `categoryId` going to null, which the trigger handles on its own branch.
   */
  if (values.category !== null) {
    row.category = values.category
  }

  return row
}

export async function createVehicle(
  organizationId: string,
  values: VehicleFormValues,
): Promise<Vehicle> {
  const { data, error } = await getSupabaseClient()
    .from('vehicles')
    .insert({ organization_id: organizationId, ...toRow(values) })
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

/**
 * Imports a whole batch in one transaction: the database checks the agency's
 * vehicle limit before writing any row, so the batch lands whole or not at all.
 */
export async function importVehicles(
  organizationId: string,
  rows: readonly VehicleFormValues[],
): Promise<Vehicle[]> {
  const { data, error } = await getSupabaseClient().rpc('vehicles_import_batch', {
    p_organization_id: organizationId,
    p_rows: rows.map((values) => ({ ...toRow(values) })),
  })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function updateVehicle(
  vehicleId: string,
  values: VehicleFormValues,
): Promise<Vehicle> {
  const { data, error } = await getSupabaseClient()
    .from('vehicles')
    .update(toRow(values))
    .eq('id', vehicleId)
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

/**
 * Takes a vehicle off the road for a reason that is not maintenance.
 *
 * The status column is no longer writable from here: the database refuses an
 * edit that changes it, so a restriction can only be applied or released by
 * the action that names it. The reason is recorded with the restriction, and
 * Return to service releases that restriction and nothing else.
 */
export async function takeVehicleOffRoad(vehicleId: string, reason: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('vehicle_take_off_road', {
    p_vehicle_id: vehicleId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
}

/** Releases the independent off-road restriction, and only that one. */
export async function returnVehicleToService(vehicleId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('vehicle_return_to_service', {
    p_vehicle_id: vehicleId,
  })
  if (error) throw toAppError(error)
}

/**
 * Clears a maintenance restriction left behind by the old manual status, on a
 * vehicle with no maintenance record to resolve. Refused while real work is
 * still open, so it cannot be used to release a vehicle that is being repaired.
 */
export async function resolveLegacyMaintenance(vehicleId: string, reason: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('vehicle_resolve_legacy_maintenance', {
    p_vehicle_id: vehicleId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
}

/** Records a new odometer reading and stamps when it was taken. */
export async function updateOdometer(vehicleId: string, odometer: number): Promise<Vehicle> {
  const { data, error } = await getSupabaseClient()
    .from('vehicles')
    .update({ odometer, odometer_updated_at: new Date().toISOString() })
    .eq('id', vehicleId)
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function fetchVehicleUsage(vehicleId: string): Promise<VehicleUsageRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_usage', {
    p_vehicle_id: vehicleId,
  })

  if (error) throw toAppError(error)
  const row = data?.[0]
  if (!row) throw new AppError('notFound', 'This vehicle could not be found.')

  return row
}

/**
 * Archiving retires a vehicle while leaving every contract, payment and expense
 * that references it intact. The database refuses to archive a vehicle that is
 * still committed to a contract.
 */
export async function archiveVehicle(vehicleId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('vehicles')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', vehicleId)

  if (error) throw toAppError(error)
}

export async function restoreVehicle(vehicleId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('vehicles')
    .update({ archived_at: null })
    .eq('id', vehicleId)

  if (error) throw toAppError(error)
}

/**
 * Permanent removal, allowed only for a vehicle nothing financial refers to.
 * The foreign keys are ON DELETE RESTRICT, so this fails rather than cascading
 * through an agency's books; `fetchVehicleUsage` lets the interface say so first.
 */
export async function deleteVehicle(vehicleId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('vehicles').delete().eq('id', vehicleId)
  if (error) throw toAppError(error)
}

// -----------------------------------------------------------------------------
// Documents
// -----------------------------------------------------------------------------

export async function fetchVehicleDocuments(vehicleId: string): Promise<VehicleDocument[]> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_documents')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .order('expires_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function createVehicleDocument(
  input: TablesInsert<'vehicle_documents'>,
): Promise<VehicleDocument> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_documents')
    .insert(input)
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function updateVehicleDocument(
  documentId: string,
  changes: TablesUpdate<'vehicle_documents'>,
): Promise<VehicleDocument> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_documents')
    .update(changes)
    .eq('id', documentId)
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function deleteVehicleDocument(documentId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('vehicle_documents')
    .delete()
    .eq('id', documentId)

  if (error) throw toAppError(error)
}

// -----------------------------------------------------------------------------
// Photos
// -----------------------------------------------------------------------------

export async function fetchVehicleImages(vehicleId: string): Promise<VehicleImage[]> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_images')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .order('is_primary', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw toAppError(error)
  return data ?? []
}

/** Primary photos for a page of vehicles, in one request rather than N. */
export async function fetchPrimaryImages(vehicleIds: readonly string[]): Promise<VehicleImage[]> {
  if (vehicleIds.length === 0) return []

  const { data, error } = await getSupabaseClient()
    .from('vehicle_images')
    .select('*')
    .in('vehicle_id', [...vehicleIds])
    .eq('is_primary', true)

  if (error) throw toAppError(error)
  return data ?? []
}

export async function setPrimaryImage(imageId: string): Promise<void> {
  // The database trigger demotes whichever photo was primary before, so this
  // stays a single write and cannot leave a vehicle with two or none.
  const { error } = await getSupabaseClient()
    .from('vehicle_images')
    .update({ is_primary: true })
    .eq('id', imageId)

  if (error) throw toAppError(error)
}

/**
 * Every vehicle matching a query, not just the page on screen.
 *
 * Pages through `fetchVehicles` rather than rebuilding the filters, so an export
 * cannot disagree with the list it was started from. The ceiling, the ordering
 * and the truncation flag all live in `collectForExport`, which is shared with
 * the other three exports — one place to change how much a file may hold.
 */
export async function fetchVehiclesForExport(
  query: VehicleQuery,
): Promise<CollectedRows<VehicleFleetEntry>> {
  return collectForExport((page, pageSize) => fetchVehicles({ ...query, page, pageSize }))
}

// -----------------------------------------------------------------------------
// Retirement and disposal (F-9)
//
// A record of fact, not an accounting entry. Recording a disposal posts
// nothing to any ledger, applies no depreciation and computes no gain or loss;
// see 20270201100000 for why, at length.
// -----------------------------------------------------------------------------

export interface DisposeVehicleInput {
  readonly vehicleId: string
  readonly method: VehicleDisposalMethod
  /** ISO date. */
  readonly disposedOn: string
  /** Null means nobody recorded what it fetched, which is not the same as nothing. */
  readonly proceedsMinor: number | null
  readonly proceedsCurrency: string | null
  readonly counterparty: string | null
  readonly reference: string | null
  readonly notes: string | null
}

export async function disposeVehicle(input: DisposeVehicleInput): Promise<VehicleDisposalRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_dispose', {
    p_vehicle_id: input.vehicleId,
    p_method: input.method,
    p_disposed_on: input.disposedOn,
    p_proceeds_minor: input.proceedsMinor,
    p_proceeds_currency: input.proceedsCurrency,
    p_counterparty: input.counterparty,
    p_reference: input.reference,
    p_notes: input.notes,
  })
  if (error) throw toAppError(error)
  return data
}

export async function reverseVehicleDisposal(
  vehicleId: string,
  reason: string,
): Promise<VehicleDisposalRow> {
  const { data, error } = await getSupabaseClient().rpc('vehicle_disposal_reverse', {
    p_vehicle_id: vehicleId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * The disposals on one vehicle, newest first.
 *
 * A reversed one is returned too. A vehicle that was retired, brought back and
 * retired again has a history, and a screen that showed only the live record
 * could not answer why it left the first time.
 */
export async function fetchVehicleDisposals(vehicleId: string): Promise<VehicleDisposalRow[]> {
  const { data, error } = await getSupabaseClient()
    .from('vehicle_disposals')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .order('recorded_at', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}
