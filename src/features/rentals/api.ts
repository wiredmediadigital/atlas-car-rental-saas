import {
  parseEarlyHandoverPreview,
  parseRentalExtensionPreview,
  type EarlyHandoverPreview,
  type RentalExtensionPreview,
} from './amendment-preview'
export type {
  EarlyHandoverPreview,
  RentalExtensionPreview,
  EarlyHandoverSettlement,
  EarlyHandoverTaxFacts,
} from './amendment-preview'
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import { collectForExport, EXPORT_ROW_LIMIT, type CollectedRows } from '@/lib/export/csv-export'
import type {
  Database,
  Json,
  RentalAssignmentHistoryRow,
  RentalAssignmentReason,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentPurpose,
  Rental,
  RentalBoardEntry,
  RentalDepositBoardEntry,
  RentalConditionPhoto,
  RentalConflict,
  RentalContract,
  RentalDistanceReconciliationRow,
  RentalOdometerCorrection,
  RentalPricingModel,
  RentalDriver,
  RentalLineItem,
  RentalLineItemWithDeposit,
  RentalPricingAmendment,
  RentalChargeReviewRow,
  RentalDamageAssessmentRow,
  RentalDamageAssessmentSummary,
  RentalProposedChargeRow,
  RentalChargeKind,
  RentalStatus,
  RentalUsageRow,
  DepositRelease,
} from '@/types/database'

import {
  FULLY_SETTLED_STATES,
  PARTIALLY_SETTLED_STATES,
  type DepositSummaryRow,
  type RentalDepositFilter,
} from './deposit-board'
import { EMPTY_DEPOSIT_POSITION, type DepositPosition } from './deposits'
import type { OptionalProductRow } from './optional-products'
import type { CheckoutProtectionDecision } from './protection-decision'
import { NO_ALLOCATION_POSITION, type AllocationPosition } from './ledger'
import type { QuoteLine } from './pricing'

/**
 * Everything the rentals module asks of the database.
 *
 * Multi-record operations go through RPCs rather than a sequence of client
 * writes. Checking a vehicle out, for instance, changes the rental, advances
 * the vehicle's odometer and records who did it: as three requests, a dropped
 * connection between them leaves a rental that is active with no reading, or a
 * vehicle whose mileage moved without a contract to explain it. One function
 * call is one transaction.
 *
 * Tenancy is never a `where` clause the caller could forget. Every table and
 * view is under RLS; the organization filters here narrow a result, they do not
 * guard it.
 */

export const RENTAL_SORTS = {
  starting: { column: 'starts_at', ascending: true, label: 'Starting soonest' },
  starting_desc: { column: 'starts_at', ascending: false, label: 'Starting latest' },
  newest: { column: 'created_at', ascending: false, label: 'Recently added' },
  returning: { column: 'ends_at', ascending: true, label: 'Returning soonest' },
  balance: { column: 'balance_due_minor', ascending: false, label: 'Largest balance' },
} as const

export type RentalSort = keyof typeof RENTAL_SORTS

export type RentalStatusFilter = RentalStatus | 'live' | 'all'
export type RentalPaymentFilter = 'any' | 'outstanding' | 'settled'

/** The four things a rental desk looks at, each a count and a list of the same rows. */
export type RentalDeskView = 'collecting' | 'returning' | 'overdue' | 'outstanding'

export const RENTAL_DESK_VIEWS: readonly RentalDeskView[] = [
  'collecting',
  'returning',
  'overdue',
  'outstanding',
]

export function isRentalDeskView(value: string): value is RentalDeskView {
  return (RENTAL_DESK_VIEWS as readonly string[]).includes(value)
}

/**
 * A predicate over the rental board, in the terms the board itself uses.
 *
 * Deliberately not the toolbar's filter shape. The toolbar asks "which status,
 * paid or not"; the desk asks "which contracts start today", which is a bound on
 * an event, not an overlap with a window.
 */
export interface RentalDeskFilter {
  readonly statuses?: readonly RentalStatus[]
  /** Inclusive lower bound on `starts_at`. */
  readonly startsFrom?: string
  /** Exclusive upper bound on `starts_at`. */
  readonly startsBefore?: string
  /** Inclusive lower bound on `ends_at`. */
  readonly endsFrom?: string
  /** Exclusive upper bound on `ends_at`. */
  readonly endsBefore?: string
  readonly overdueOnly?: boolean
  /** `balance_due_minor > 0`. */
  readonly outstandingOnly?: boolean
}

/**
 * The one definition of each desk view.
 *
 * Read by the counts on the Rentals summary and the Overview's Today card, and
 * by the list those counts link to. They were separate expressions of the same
 * idea and had drifted: the counts bounded the pick-up or return *instant*
 * inside the agency's day, while the list asked for any contract *overlapping*
 * that day — so "Due back today: 1" opened a list of every contract currently
 * out, and "contracts owing money" included drafts and cancellations the count
 * had excluded. A saved query that does not return the rows it counted is a
 * wrong answer, not a loose filter.
 *
 * `day` bounds are half-open [start, end), in the agency's own time zone,
 * resolved by the caller.
 */
export function deskViewFilter(
  view: RentalDeskView,
  day: { readonly start: string; readonly end: string },
): RentalDeskFilter {
  switch (view) {
    case 'collecting':
      return { statuses: ['reserved'], startsFrom: day.start, startsBefore: day.end }
    case 'returning':
      return { statuses: ['active'], endsFrom: day.start, endsBefore: day.end }
    case 'overdue':
      // `is_overdue` is the database's own definition: active, past its return
      // time, not yet returned. No status of our own is added to it.
      return { overdueOnly: true }
    case 'outstanding':
      return { statuses: ['reserved', 'active', 'completed'], outstandingOnly: true }
  }
}

export interface RentalQuery extends RentalDeskFilter {
  readonly organizationId: string
  readonly search?: string
  readonly status?: RentalStatusFilter
  readonly payment?: RentalPaymentFilter
  readonly deposit?: RentalDepositFilter
  readonly vehicleId?: string
  readonly customerId?: string
  readonly sort?: RentalSort
  readonly page?: number
  readonly pageSize?: number
}

export interface RentalPage {
  readonly rows: RentalDepositBoardEntry[]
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
 * Applies a desk predicate to a query over `rental_board`.
 *
 * Shared by the counts and the list on purpose: this function is what makes a
 * summary tile and the page it opens the same question asked twice.
 */
function applyDeskFilter<Builder extends DeskFilterable>(
  request: Builder,
  filter: RentalDeskFilter,
): Builder {
  let next = request
  if (filter.statuses) next = next.in('status', [...filter.statuses]) as Builder
  if (filter.startsFrom) next = next.gte('starts_at', filter.startsFrom) as Builder
  if (filter.startsBefore) next = next.lt('starts_at', filter.startsBefore) as Builder
  if (filter.endsFrom) next = next.gte('ends_at', filter.endsFrom) as Builder
  if (filter.endsBefore) next = next.lt('ends_at', filter.endsBefore) as Builder
  if (filter.overdueOnly) next = next.eq('is_overdue', true) as Builder
  if (filter.outstandingOnly) next = next.gt('balance_due_minor', 0) as Builder
  return next
}

/** The slice of the PostgREST builder `applyDeskFilter` needs, in either shape. */
interface DeskFilterable {
  in(column: string, values: unknown[]): unknown
  gte(column: string, value: unknown): unknown
  lt(column: string, value: unknown): unknown
  eq(column: string, value: unknown): unknown
  gt(column: string, value: unknown): unknown
}

/** What `applyDepositFilter` needs on top of the above. */
interface DepositFilterable extends DeskFilterable {
  or(filters: string): unknown
}

/**
 * The deposit condition, as a query predicate.
 *
 * Every one of these reads columns the database derived in
 * `app.rental_deposit_position`. Nothing here decides what a deposit is doing;
 * it only asks for the rentals whose answer the desk wanted.
 *
 * `matchesDepositFilter` states the same rules as a predicate over a row, and
 * the tests hold the two to each other — a filter whose query says one thing
 * and whose badge says another is worse than no filter. Exported for exactly
 * that: `deposit-query.test.ts` records what each filter asks the database
 * for and requires it to agree with the predicate on every deposit shape.
 */
export function applyDepositFilter<Builder extends DepositFilterable>(
  request: Builder,
  filter: RentalDepositFilter,
): Builder {
  switch (filter) {
    case 'all':
      return request
    case 'unsettled':
      return request.or(
        'deposit_held_minor.gt.0,deposit_outstanding_minor.gt.0,deposit_release_pending_minor.gt.0',
      ) as Builder
    case 'to_collect':
      return request.gt('deposit_outstanding_minor', 0) as Builder
    case 'held':
      return request.gt('deposit_held_minor', 0) as Builder
    // The column, not held minus pending. The database derived it; deriving
    // it again in a query string would be the same arithmetic written twice.
    case 'available':
      return request.gt('deposit_available_minor', 0) as Builder
    case 'authorized':
      return request.gt('deposit_release_pending_minor', 0) as Builder
    case 'partially_settled':
      return request.in('deposit_settlement', [...PARTIALLY_SETTLED_STATES]) as Builder
    case 'settled':
      return request.in('deposit_settlement', [...FULLY_SETTLED_STATES]) as Builder
    case 'none':
      return request.eq('deposit_settlement', 'not_required') as Builder
  }
}

/**
 * The agency's deposit position, one row per currency.
 *
 * Agency-wide by construction: the database walks every rental, not the page
 * on screen. An error is thrown rather than swallowed, because a summary that
 * answers a failed query with four zeros tells a manager the agency holds none
 * of its customers' money.
 */
export async function fetchDepositSummary(organizationId: string): Promise<DepositSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_deposit_summary', {
    p_organization_id: organizationId,
  })

  if (error) throw toAppError(error)
  return (data as unknown as DepositSummaryRow[] | null) ?? []
}

/**
 * Whether this agency has ever written a contract, ignoring every filter.
 *
 * It exists to tell two empty results apart: an agency with no rentals at all,
 * which needs an invitation to write its first, and an agency whose history is
 * simply not in the current view, which needs its filters widened. Answering
 * both with "write your first rental" is what strands somebody on a page whose
 * controls have gone.
 */
export async function fetchRentalCount(organizationId: string): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('rental_board')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', organizationId)

  if (error) throw toAppError(error)
  return count ?? 0
}

export async function fetchRentals(query: RentalQuery): Promise<RentalPage> {
  const supabase = getSupabaseClient()
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE))
  const sort = RENTAL_SORTS[query.sort ?? 'starting']

  /*
   * The deposit-bearing board, always, rather than only when a deposit filter
   * is on. The rows carry deposit figures the list itself shows, and two
   * sources for one screen is how a row's badge ends up disagreeing with the
   * filter that found it.
   */
  let request = supabase
    .from('rental_board_deposits')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  // A desk view states its own statuses; the toolbar's single-status filter
  // applies only when no desk view is in force.
  if (!query.statuses) {
    const status = query.status ?? 'live'
    if (status === 'live') {
      request = request.in('status', ['draft', 'reserved', 'active'])
    } else if (status !== 'all') {
      request = request.eq('status', status)
    }
  }

  request = applyDeskFilter(request, query)

  if (query.payment === 'outstanding') request = request.gt('balance_due_minor', 0)
  if (query.payment === 'settled') request = request.lte('balance_due_minor', 0)
  request = applyDepositFilter(request, query.deposit ?? 'all')
  if (query.vehicleId) request = request.eq('vehicle_id', query.vehicleId)
  if (query.customerId) request = request.eq('customer_id', query.customerId)

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    request = request.or(
      [
        `reference.ilike.${pattern}`,
        `customer_name.ilike.${pattern}`,
        `vehicle_plate.ilike.${pattern}`,
        `vehicle_make.ilike.${pattern}`,
        `vehicle_model.ilike.${pattern}`,
      ].join(','),
    )
  }

  const fromRow = (page - 1) * pageSize
  const { data, error, count } = await request
    .order(sort.column, { ascending: sort.ascending })
    .order('reference', { ascending: false })
    .range(fromRow, fromRow + pageSize - 1)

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
 * The ceiling on one export.
 *
 * Not a performance limit so much as a promise about the browser: every row is
 * held in memory and then turned into one string, and an agency with a decade
 * of history asking for "all" should get a file and a note rather than a tab
 * that stops responding. 10,000 rentals is far beyond any realistic filtered
 * view and still a file of a few megabytes.
 */
/**
 * Kept as a named constant because the Rentals page quotes the figure back to
 * the person in a toast when an export is truncated, and a message that says
 * "the first 10,000" while the loop stops at a different number is the kind of
 * discrepancy nobody reports and everybody notices.
 */
export const RENTAL_EXPORT_LIMIT = EXPORT_ROW_LIMIT

export type RentalExportResult = CollectedRows<RentalDepositBoardEntry>

/**
 * Every rental matching a query, not just the page on screen.
 *
 * Pages through fetchRentals rather than rebuilding the filters, so an export
 * cannot disagree with the list it was started from — the failure that makes
 * somebody distrust every export they are ever given afterwards. The paging,
 * the ceiling and the truncation flag are shared with the other three exports.
 */
export async function fetchRentalsForExport(query: RentalQuery): Promise<RentalExportResult> {
  return collectForExport(
    (page, pageSize) => fetchRentals({ ...query, page, pageSize }),
    RENTAL_EXPORT_LIMIT,
  )
}

export interface RentalSummary {
  readonly collectingToday: number
  readonly returningToday: number
  readonly overdue: number
  readonly outstanding: number
}

/**
 * What the desk has to deal with today.
 *
 * Four counts rather than four lists: the strip above the table is a set of
 * filters with numbers on them, and fetching the rows behind each one would
 * mean four page-sized requests to render four integers. The day boundaries are
 * resolved in the agency's own time zone by the caller — "today" is the
 * agency's day, not the browser's.
 */
export async function fetchRentalSummary(
  organizationId: string,
  dayStart: string,
  dayEnd: string,
): Promise<RentalSummary> {
  const supabase = getSupabaseClient()
  const base = () =>
    supabase
      .from('rental_board')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)

  const day = { start: dayStart, end: dayEnd }
  // Built from the same definitions the list uses, so a tile cannot count rows
  // the page it opens would not show.
  const countOf = (view: RentalDeskView) => applyDeskFilter(base(), deskViewFilter(view, day))

  const [collecting, returning, overdue, outstanding] = await Promise.all([
    countOf('collecting'),
    countOf('returning'),
    countOf('overdue'),
    countOf('outstanding'),
  ])

  for (const result of [collecting, returning, overdue, outstanding]) {
    if (result.error) throw toAppError(result.error)
  }

  return {
    collectingToday: collecting.count ?? 0,
    returningToday: returning.count ?? 0,
    overdue: overdue.count ?? 0,
    outstanding: outstanding.count ?? 0,
  }
}

export async function fetchRental(rentalId: string): Promise<Rental> {
  const { data, error } = await getSupabaseClient()
    .from('rentals')
    .select('*')
    .eq('id', rentalId)
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function fetchRentalBoardEntry(rentalId: string): Promise<RentalBoardEntry> {
  const { data, error } = await getSupabaseClient()
    .from('rental_board')
    .select('*')
    .eq('id', rentalId)
    .single()

  if (error) throw toAppError(error)
  return data
}

/**
 * The charges on a rental, each with the deposit money applied to it.
 *
 * Reads the projection rather than the table so the screen can say a charge
 * cannot be reversed yet, and by how much, BEFORE the desk writes a reason and
 * presses the button. Summing the payment rows here instead would be
 * `app.deposit_applied_to_line` written a second time in another language.
 */
export async function fetchRentalLineItems(rentalId: string): Promise<RentalLineItemWithDeposit[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_line_item_deposits')
    .select('*')
    .eq('rental_id', rentalId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * What authorized pricing operations have done to this rental's hire.
 *
 * Read-only by construction: nothing in the browser holds insert, update or
 * delete on this table, so there is no writing counterpart to this function.
 */
export async function fetchRentalPricingAmendments(
  rentalId: string,
): Promise<RentalPricingAmendment[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_pricing_amendments')
    .select('*')
    .eq('rental_id', rentalId)
    .order('amended_at', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}

export interface RentalDriverWithCustomer extends RentalDriver {
  readonly customer: { id: string; display_name: string } | null
}

export async function fetchRentalDrivers(rentalId: string): Promise<RentalDriverWithCustomer[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_drivers')
    .select('*, customer:customers(id, display_name)')
    .eq('rental_id', rentalId)
    .order('driver_role', { ascending: true })

  if (error) throw toAppError(error)
  return (data ?? []) as unknown as RentalDriverWithCustomer[]
}

export async function fetchRentalPayments(rentalId: string): Promise<Payment[]> {
  const { data, error } = await getSupabaseClient()
    .from('payments')
    .select('*')
    .eq('rental_id', rentalId)
    .order('paid_at', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * What the allocation ledger holds against this booking.
 *
 * Asked of `public.rental_allocation_position`, which reads
 * `payment_allocations` under row level security. The booking screen needs it
 * to know which of its payments the database will refuse to void; working the
 * figure out from the payment rows instead is what let an allocation be
 * undone without a reversal.
 */
export async function fetchRentalAllocationPosition(rentalId: string): Promise<AllocationPosition> {
  const { data, error } = await getSupabaseClient().rpc('rental_allocation_position', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)

  const row = (data as unknown as { allocated_minor: number; reversed_minor: number }[] | null)?.[0]
  if (!row) return NO_ALLOCATION_POSITION

  return {
    allocatedMinor: Number(row.allocated_minor),
    reversedMinor: Number(row.reversed_minor),
  }
}

export async function fetchRentalContracts(rentalId: string): Promise<RentalContract[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_contracts')
    .select('*')
    .eq('rental_id', rentalId)
    .order('version', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchConditionPhotos(rentalId: string): Promise<RentalConditionPhoto[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_condition_photos')
    .select('*')
    .eq('rental_id', rentalId)
    .order('uploaded_at', { ascending: true })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchRentalUsage(rentalId: string): Promise<RentalUsageRow> {
  const { data, error } = await getSupabaseClient().rpc('rental_usage', { p_rental_id: rentalId })
  if (error) throw toAppError(error)
  return (
    data?.[0] ?? {
      line_item_count: 0,
      payment_count: 0,
      contract_count: 0,
      photo_count: 0,
      driver_count: 0,
      can_delete: false,
    }
  )
}

// -----------------------------------------------------------------------------
// Availability
// -----------------------------------------------------------------------------

/**
 * The vehicles bookable for a period.
 *
 * The answer comes from the same rows the exclusion constraint protects, so it
 * agrees with what the database will accept. It is still only an answer as of
 * now: between this call and the save, someone else may take the last car. The
 * constraint is what makes that safe, and the save is what settles it.
 */
export async function fetchAvailableVehicleIds(
  organizationId: string,
  from: string,
  to: string,
  excludeRentalId?: string,
): Promise<string[]> {
  const { data, error } = await getSupabaseClient().rpc('vehicles_available_between', {
    p_organization_id: organizationId,
    p_from: from,
    p_to: to,
    p_exclude_rental_id: excludeRentalId ?? null,
  })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchPeriodConflicts(
  vehicleId: string,
  from: string,
  to: string,
  excludeRentalId?: string,
): Promise<RentalConflict[]> {
  const { data, error } = await getSupabaseClient().rpc('rental_period_conflicts', {
    p_vehicle_id: vehicleId,
    p_starts_at: from,
    p_ends_at: to,
    p_exclude_rental_id: excludeRentalId ?? null,
  })

  if (error) throw toAppError(error)
  return data ?? []
}

export interface DriverAvailabilityRow {
  customer_id: string
  available: boolean
  conflict_reference: string | null
  conflict_vehicle_plate: string | null
  conflict_vehicle_make: string | null
  conflict_vehicle_model: string | null
  conflict_starts_at: string | null
  conflict_ends_at: string | null
  conflict_is_custody: boolean | null
}

export async function fetchDriverAvailability(
  organizationId: string,
  customerIds: readonly string[],
  from: string,
  to: string,
  excludeRentalId?: string,
): Promise<DriverAvailabilityRow[]> {
  const { data, error } = await getSupabaseClient().rpc('driver_availability', {
    p_organization_id: organizationId,
    p_customer_ids: [...customerIds],
    p_starts_at: from,
    p_ends_at: to,
    p_exclude_rental_id: excludeRentalId ?? null,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

// -----------------------------------------------------------------------------
// Creating a rental
// -----------------------------------------------------------------------------

export interface CreateRentalInput {
  readonly vehicleId: string
  readonly customerId: string
  readonly primaryDriverId: string
  readonly additionalDriverIds: readonly string[]
  readonly startsAt: string
  readonly endsAt: string
  readonly pickupLocation: string | null
  readonly returnLocation: string | null
  readonly dailyRateMinor: number
  readonly billableDays: number
  readonly depositMinor: number
  readonly baseTaxIds: readonly string[]
  readonly notes: string | null
  /**
   * The pricing terms AGREED for this contract, snapshotted from the vehicle.
   *
   * Sent explicitly rather than read from the vehicle by the database, because
   * the desk may negotiate: the daily rate has always been overtypeable here
   * and the distance terms are no different. What the snapshot guarantees is
   * that once the contract is committed these figures stop moving, whatever
   * the vehicle's price list does afterwards.
   */
  readonly pricingModel: RentalPricingModel
  readonly baseChargeMinor: number
  readonly distanceRateMinor: number
  readonly includedDistance: number
  /**
   * Minted once per attempt by the caller.
   *
   * At the call site, deliberately: a key generated inside the mutation would
   * be new on every retry, which is the same as having none — and react-query
   * retries with the variables it was given, so a key placed there survives
   * exactly as long as it should.
   */
  readonly idempotencyKey: string
  /** What the customer thinks they will drive. Never charged. */
  readonly estimatedDistance: number | null
  readonly lines: readonly QuoteLine[]
  readonly optionalProducts?: readonly {
    productId: string
    quantity: number
    expectedPriceMinor: number
    expectedTaxVersionIds: readonly string[]
    requestId: string
  }[]
  /** Confirm immediately, which is what a booked reservation means. */
  readonly confirm: boolean
}

/**
 * Creates a rental with its drivers and charges.
 *
 * PostgREST has no multi-table transaction, so the parts are written in
 * dependency order and the rental is removed again if a later part fails. That
 * leaves no half-built contract behind — and because a draft holds no vehicle,
 * a failure here never blocks anyone else's booking in the meantime.
 */
/**
 * Creates a reservation.
 *
 * ONE CALL, ONE TRANSACTION. This used to be four requests — the rental, the
 * drivers, the charges, the confirmation — with a fifth that deleted the
 * rental if any of the later ones failed. That compensation is not a
 * transaction: it fails when the connection drops, when the tab is closed and
 * when the delete is itself refused, and what it leaves behind is a rental
 * with no driver and no charges, holding a vehicle nobody booked. A retry made
 * it worse, because nothing tied the second attempt to the first and a
 * customer who clicked twice got two contracts for one hire.
 *
 * `public.rental_create` is SECURITY INVOKER, so every check that applied to
 * those four requests applies to this one: row level security, the billing
 * gate, and the manager rule for a rate other than the vehicle's. What changed
 * is atomicity, not authority.
 *
 * THE HIRE CHARGE IS NOT SENT. The database works it out from the agreed
 * terms — days at a rate, or one starting charge — so there is no second
 * pricing engine in the browser to disagree with it. `lines` carries the
 * extras the desk added, and nothing else.
 */
export async function createRental(input: CreateRentalInput): Promise<Rental> {
  const rentalInput = {
    p_vehicle_id: input.vehicleId,
    p_customer_id: input.customerId,
    p_primary_driver_id: input.primaryDriverId,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_billable_days: input.billableDays,
    p_base_tax_ids: [...input.baseTaxIds],
    p_additional_driver_ids: input.additionalDriverIds.filter((id) => id !== input.primaryDriverId),
    p_pickup_location: input.pickupLocation,
    p_return_location: input.returnLocation,
    p_notes: input.notes,
    p_deposit_minor: input.depositMinor,
    p_pricing_model: input.pricingModel,
    p_daily_rate_minor: input.dailyRateMinor,
    p_base_charge_minor: input.baseChargeMinor,
    p_distance_rate_minor: input.distanceRateMinor,
    p_included_distance: input.includedDistance,
    p_estimated_distance: input.estimatedDistance,
    p_extras: input.lines.map((line) => ({
      kind: line.kind,
      description: line.description,
      quantity: line.quantity,
      unit_amount_minor: line.unitAmountMinor,
      amount_minor: line.amountMinor,
      is_taxable: line.isTaxable,
      tax_ids: line.taxIds ?? [],
    })),
    p_confirm: input.confirm,
    p_idempotency_key: input.idempotencyKey,
  }
  const { data, error } = input.optionalProducts?.length
    ? await getSupabaseClient().rpc('rental_create_taxed_with_optional_products', {
        p_rental_input: Object.fromEntries(
          Object.entries(rentalInput).map(([key, value]) => [key.replace(/^p_/, ''), value]),
        ),
        p_optional_products: input.optionalProducts.map((product) => ({
          product_id: product.productId,
          quantity: product.quantity,
          expected_price_minor: product.expectedPriceMinor,
          expected_tax_version_ids: [...product.expectedTaxVersionIds],
          request_id: product.requestId,
        })),
      })
    : await getSupabaseClient().rpc('rental_create_taxed', rentalInput)

  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface UpdateRentalInput {
  readonly rentalId: string
  readonly pickupLocation: string | null
  readonly returnLocation: string | null
  readonly notes: string | null
  readonly depositMinor: number
  readonly taxRateBps: number
  readonly taxLabel: string | null
}

export async function updateRental(input: UpdateRentalInput): Promise<Rental> {
  const { data, error } = await getSupabaseClient()
    .from('rentals')
    .update({
      pickup_location: input.pickupLocation,
      return_location: input.returnLocation,
      notes: input.notes,
      deposit_minor: input.depositMinor,
      tax_rate_bps: input.taxRateBps,
      tax_label: input.taxLabel,
    })
    .eq('id', input.rentalId)
    .select()
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function deleteRental(rentalId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('rentals').delete().eq('id', rentalId)
  if (error) throw toAppError(error)
}

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

function firstRow<T>(data: T | T[] | null): T {
  if (Array.isArray(data)) {
    const row = data[0]
    if (!row) throw toAppError(new Error('The database returned nothing for that operation.'))
    return row
  }
  if (data === null)
    throw toAppError(new Error('The database returned nothing for that operation.'))
  return data
}

/**
 * What recording this return reading would do to the money.
 *
 * Asked of the server rather than worked out here, and with a reading that
 * has not been recorded yet, so the desk sees the consequence of what it is
 * about to type — and sees the arithmetic that will actually be performed
 * rather than a second implementation of it that agrees most of the time.
 */
export async function fetchDistanceReconciliation(
  rentalId: string,
  returnOdometer: number | null,
): Promise<RentalDistanceReconciliationRow> {
  const { data, error } = await getSupabaseClient().rpc('rental_distance_reconciliation', {
    p_rental_id: rentalId,
    p_return_odometer: returnOdometer,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function confirmRental(rentalId: string): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_confirm', { p_rental_id: rentalId })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface HandoverInput {
  readonly rentalId: string
  readonly odometer: number
  readonly fuelPercent: number | null
  readonly notes: string | null
  readonly at: string
  readonly quoteId?: string
  /**
   * What checkout does about protection. Absent on a return.
   *
   * There is no `accepted` here any more. Accepting protection means buying
   * it, and buying happens under Optional products on the rental. Checkout
   * either records that the customer declined or that it did not apply, or --
   * where protection WAS bought -- records that a member of staff went through
   * the agreed terms with them.
   */
  readonly protection?: {
    readonly decision: CheckoutProtectionDecision | null
    readonly packageId: string | null
    /** What the rental already records, so an unchanged decision is not rewritten. */
    readonly currentDecision?: string | null
    /** Protection was bought, and this member of staff reviewed it with the customer. */
    readonly acknowledge?: boolean
  }
}

/**
 * Record that the agreed protection was reviewed with the customer.
 *
 * NOT A SIGNATURE. The customer's signature is captured on the contract and
 * binds them; this is a member of staff saying they went through the cover
 * before handing the keys over. The server records who and when, creates no
 * charge, and clears the acknowledgement again if the protection afterwards
 * changes -- because what was reviewed would no longer be what is agreed.
 */
export async function acknowledgeProtectionTerms(rentalId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('rental_acknowledge_protection_terms', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
}

/**
 * Record the protection decision, before the vehicle is handed over.
 *
 * It is its own call rather than another argument to `rental_check_out`,
 * deliberately. That function is resolved by its exact five-argument signature
 * in `rental_early_handover_confirm` and again in the lifecycle-integrity test
 * that reads its definition out of `pg_get_functiondef`; a sixth parameter with
 * a default would make every five-argument call ambiguous and break early
 * handover at runtime. The transition itself is guarded by a trigger, which is
 * what a direct PostgREST status update would have to get past as well.
 *
 * ACCEPTANCE IS NOT RECORDED HERE, AND IS NO LONGER SOLD HERE EITHER.
 * `rental_record_protection_decision` has always refused `accepted` outright:
 * accepting cover means buying a product, so it is sold the way every other
 * optional product is sold, and `app.sync_protection_decision` derives
 * `accepted` from the presence of that non-reversed line. A decision column
 * reading `accepted` with no charge behind it would be a rental that says the
 * customer is covered and bills them nothing.
 *
 * Until the Release B amendment this function ALSO sold the package, by
 * calling `rental_add_optional_product` on an `accepted` answer -- a second
 * buying path beside the one on the rental itself, and therefore a second
 * place for the price, the tax, the excess and the vehicle eligibility to
 * disagree. That branch is gone. The two decisions that remain carry the
 * package that was OFFERED and refused, so a decline records what was declined
 * rather than only that something was.
 */
export async function recordProtectionDecision(input: {
  rentalId: string
  decision: CheckoutProtectionDecision
  packageId: string | null
  /** What the rental already records. */
  currentDecision?: string | null
}): Promise<void> {
  /*
   * An unchanged decision is not written again.
   *
   * `rental_record_protection_decision` stamps `protection_decision_at` on
   * every call, so re-recording the same answer would move the recorded time of
   * a decision nobody made twice. The timestamp is meant to say when the
   * customer answered, not when somebody last pressed the button.
   */
  if (input.currentDecision === input.decision) return

  const { error } = await getSupabaseClient().rpc('rental_record_protection_decision', {
    p_rental_id: input.rentalId,
    p_decision: input.decision,
    p_offered_product_id: input.packageId,
  })
  if (error) throw toAppError(error)
}

export async function checkOutRental(input: HandoverInput): Promise<Rental> {
  /*
   * Recorded first, and on its own. If this refuses, nothing has been handed
   * over and the rental is still reserved -- which is the right way round: a
   * vehicle that has left without a recorded decision cannot be called back.
   */
  /*
   * Recording this before the quote is confirmed is safe, and was not always.
   *
   * The decision lives in columns on `public.rentals`, and
   * `app.r4_rental_fingerprint` hashes that row, so writing one used to move
   * the fingerprint and make `rental_early_handover_confirm` refuse the quote
   * it had just issued. Section 6b of 20270123100000 excludes the five decision
   * columns, and `updated_at` with them, for a reason worth keeping in mind
   * here: every financial consequence of a decision is hashed elsewhere.
   * Accepting posts a rental line and still invalidates the quote -- correctly,
   * because the money changed -- while a decline moves no money and no longer
   * moves the hash.
   */
  if (input.protection) {
    const { acknowledge, decision, ...rest } = input.protection
    if (decision !== null) {
      await recordProtectionDecision({ rentalId: input.rentalId, decision, ...rest })
    }
    /*
     * Second, and only when there is something to acknowledge. The server
     * refuses an acknowledgement on a rental with no decision recorded, so the
     * order matters: decide, then confirm the review.
     */
    if (acknowledge === true) {
      await acknowledgeProtectionTerms(input.rentalId)
    }
  }
  const request = input.quoteId
    ? getSupabaseClient().rpc('rental_early_handover_confirm', { p_quote_id: input.quoteId })
    : getSupabaseClient().rpc('rental_check_out', {
        p_rental_id: input.rentalId,
        p_odometer: input.odometer,
        p_fuel_percent: input.fuelPercent,
        p_notes: input.notes,
        p_picked_up_at: input.at,
      })
  const { data, error } = await request
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function fetchEarlyHandoverPreview(input: {
  rentalId: string
  at: string
  reprice: boolean
  baseDailyRateMinor: number | null
  odometer: number
  fuelPercent: number | null
  notes: string | null
  issueAgreement: boolean
}): Promise<EarlyHandoverPreview> {
  const { data, error } = await getSupabaseClient().rpc('rental_early_handover_preview', {
    p_rental_id: input.rentalId,
    p_handover_at: input.at,
    p_reprice: input.reprice,
    p_odometer: input.odometer,
    p_fuel_percent: input.fuelPercent,
    p_notes: input.notes,
    p_issue_agreement: input.issueAgreement,
    p_base_daily_rate_minor: input.baseDailyRateMinor,
  })
  if (error) throw toAppError(error)
  return parseEarlyHandoverPreview(data, input.baseDailyRateMinor)
}

export async function checkInRental(input: HandoverInput): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_check_in', {
    p_rental_id: input.rentalId,
    p_odometer: input.odometer,
    p_fuel_percent: input.fuelPercent,
    p_notes: input.notes,
    p_returned_at: input.at,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function completeRental(rentalId: string): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_complete', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface CancelRentalInput {
  readonly reason: string | null
  /** What the agency keeps. Zero is the ordinary case and means nothing is kept. */
  readonly feeMinor: number
  readonly taxIds: readonly string[]
}

export async function cancelRental(rentalId: string, input: CancelRentalInput): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_cancel_taxed', {
    p_rental_id: rentalId,
    p_reason: input.reason,
    p_fee_minor: input.feeMinor,
    p_tax_ids: [...input.taxIds],
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

/**
 * Changes what is kept from a booking that was already cancelled.
 *
 * Also the way a booking cancelled before fees existed is brought up to date:
 * a fee of nothing settles it, clearing a hire charge that is not happening.
 */
export async function setCancellationFee(
  rentalId: string,
  feeMinor: number,
  taxIds: readonly string[],
): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_set_cancellation_fee_taxed', {
    p_rental_id: rentalId,
    p_fee_minor: feeMinor,
    p_tax_ids: [...taxIds],
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

/**
 * Moves what a booking holds over its charge onto the customer's account.
 *
 * The alternative to refunding it, for a customer who would rather it went
 * against their next hire. One transaction: off the booking and onto the
 * account, or neither.
 */
export async function moveRentalMoneyToAccount(
  rentalId: string,
  amountMinor: number,
  idempotencyKey: string,
): Promise<Payment> {
  const { data, error } = await getSupabaseClient().rpc('rental_move_to_account', {
    p_rental_id: rentalId,
    p_amount_minor: amountMinor,
    p_idempotency_key: idempotencyKey,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface ExtendRentalInput {
  readonly rentalId: string
  readonly newEndsAt: string
  readonly chargeMinor: number
  readonly description: string | null
  readonly additionalDays: number
  readonly quoteId: string
}

export async function extendRental(input: ExtendRentalInput): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_extension_confirm', {
    p_quote_id: input.quoteId,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function fetchRentalExtensionPreview(
  input: Omit<ExtendRentalInput, 'rentalId' | 'quoteId' | 'additionalDays'> & { rentalId: string },
): Promise<RentalExtensionPreview> {
  const { data, error } = await getSupabaseClient().rpc('rental_extension_preview', {
    p_rental_id: input.rentalId,
    p_new_ends_at: input.newEndsAt,
    p_charge_minor: input.chargeMinor,
    p_description: input.description ?? 'Extension',
  })
  if (error) throw toAppError(error)
  return parseRentalExtensionPreview(data)
}

export async function substituteVehicle(rentalId: string, vehicleId: string): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_substitute_vehicle', {
    p_rental_id: rentalId,
    p_vehicle_id: vehicleId,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface ActiveSwapInput {
  readonly organizationId: string
  readonly rentalId: string
  readonly vehicleId: string
  readonly reason: Exclude<RentalAssignmentReason, 'initial' | 'pre_checkout_swap' | 'active_swap'>
  readonly reasonNotes: string
  readonly swapAt: string
  readonly odometer: number
  readonly fuelPercent: number | null
  readonly consentReference: string | null
  readonly operationKey: string
}

export async function swapActiveVehicle(input: ActiveSwapInput): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_swap_vehicle', {
    p_rental_id: input.rentalId,
    p_vehicle_id: input.vehicleId,
    p_reason: input.reason,
    p_reason_notes: input.reasonNotes,
    p_swap_at: input.swapAt,
    p_odometer: input.odometer,
    p_fuel_percent: input.fuelPercent,
    p_consent_reference: input.consentReference,
    p_operation_key: input.operationKey,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function fetchRentalAssignmentHistory(
  organizationId: string,
  rentalId: string,
): Promise<RentalAssignmentHistoryRow[]> {
  void organizationId
  const { data, error } = await getSupabaseClient().rpc('rental_assignment_history', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

// -----------------------------------------------------------------------------
// Charges
// -----------------------------------------------------------------------------

export interface AddChargeInput {
  readonly organizationId: string
  readonly rentalId: string
  readonly kind: QuoteLine['kind']
  readonly description: string
  readonly quantity: number
  readonly unitAmountMinor: number
  readonly amountMinor: number
  readonly isTaxable: boolean
  readonly taxIds: readonly string[]
  readonly sortOrder: number
}

export async function addCharge(input: AddChargeInput): Promise<RentalLineItem> {
  const { data, error } = await getSupabaseClient().rpc('rental_add_charge', {
    p_rental_id: input.rentalId,
    p_kind: input.kind,
    p_description: input.description,
    p_quantity: input.quantity,
    p_unit_amount_minor: input.unitAmountMinor,
    p_is_taxable: input.isTaxable,
    p_tax_ids: [...input.taxIds],
    p_sort_order: input.sortOrder,
  })

  if (error) throw toAppError(error)
  return data
}

export async function listOptionalProducts(organizationId: string): Promise<OptionalProductRow[]> {
  const { data, error } = await getSupabaseClient().rpc('optional_product_list', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return (data ?? []) as OptionalProductRow[]
}

export interface SaveOptionalProductInput {
  organizationId: string
  productId?: string
  name: string
  description: string | null
  chargeKind: RentalChargeKind
  unitPriceMinor: number
  currency: string
  pricingBasis: string
  lifecycleClass: string
  taxIds: readonly string[]
}

export async function saveOptionalProduct(input: SaveOptionalProductInput): Promise<void> {
  const client = getSupabaseClient()
  const invoke = client.rpc.bind(client) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<unknown>
  const args = {
    p_name: input.name,
    p_description: input.description,
    p_charge_kind: String(input.chargeKind),
    p_unit_price_minor: input.unitPriceMinor,
    p_currency: input.currency,
    p_pricing_basis: input.pricingBasis,
    p_lifecycle_class: input.lifecycleClass,
    p_tax_ids: [...input.taxIds],
  }
  if (input.productId) {
    const result: unknown = await invoke('optional_product_update', {
      p_product_id: input.productId,
      ...args,
    })
    const error = rpcError(result)
    if (error) throw toAppError(error)
  } else {
    const result: unknown = await invoke('optional_product_create', {
      p_organization_id: input.organizationId,
      ...args,
    })
    const error = rpcError(result)
    if (error) throw toAppError(error)
  }
}

function rpcError(response: unknown): unknown {
  return typeof response === 'object' && response !== null && 'error' in response
    ? response.error
    : null
}

export async function setOptionalProductArchived(productId: string, archived: boolean) {
  const { error } = await getSupabaseClient().rpc(
    archived ? 'optional_product_archive' : 'optional_product_restore',
    { p_product_id: productId },
  )
  if (error) throw toAppError(error)
}

export async function addOptionalProduct(input: {
  rentalId: string
  product: OptionalProductRow
  quantity: number
  requestId: string
}) {
  const { data, error } = await getSupabaseClient().rpc('rental_add_optional_product', {
    p_rental_id: input.rentalId,
    p_product_id: input.product.id,
    p_quantity: input.quantity,
    p_expected_price_minor: input.product.unit_price_minor,
    p_expected_tax_version_ids: input.product.tax_version_ids,
    p_request_id: input.requestId,
  })
  if (error) throw toAppError(error)
  return data
}

export interface OptionalProductPreview {
  product_id: string
  name: string
  lifecycle_class: string
  pricing_basis: string
  currency: string
  unit_price_minor: number
  quantity: number
  billable_days: number
  service_starts_at: string
  service_ends_at: string
  net_minor: number
  tax_components: { tax_id: string; display_name: string; rate_ppm: number; tax_minor: number }[]
  tax_minor: number
  gross_minor: number
}

export async function previewOptionalProduct(
  rentalId: string,
  productId: string,
  quantity = 1,
): Promise<OptionalProductPreview> {
  const { data, error } = await getSupabaseClient().rpc('rental_optional_product_preview', {
    p_rental_id: rentalId,
    p_product_id: productId,
    p_quantity: quantity,
  })
  if (error) throw toAppError(error)
  return data as unknown as OptionalProductPreview
}

export async function fetchOptionalProductTimeline(rentalId: string): Promise<Json[]> {
  const { data, error } = await getSupabaseClient().rpc('rental_optional_product_timeline', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * Deletes a charge outright. The database permits this only while the rental is
 * still a draft: once it is reserved, contracted or paid against, the delete is
 * refused and `reverseCharge` is the way to correct it.
 */
export async function removeCharge(lineItemId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('rental_line_items')
    .delete()
    .eq('id', lineItemId)
  if (error) throw toAppError(error)
}

/**
 * Corrects a posted charge by mirroring it, leaving both lines on the contract.
 *
 * This goes through the RPC rather than inserting the mirrored line directly:
 * the function is what checks that the original is reversible, that it has not
 * been reversed already, and that the amounts and tax treatment match. Doing it
 * from here would mean re-implementing those rules in the browser, where they
 * could drift.
 */
export async function reverseCharge(lineItemId: string, reason: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('rental_reverse_charge', {
    p_line_item_id: lineItemId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
}

// -----------------------------------------------------------------------------
// Money
// -----------------------------------------------------------------------------

export interface RecordPaymentInput {
  readonly rentalId: string
  readonly amountMinor: number
  readonly direction: PaymentDirection
  readonly purpose: PaymentPurpose
  readonly method: PaymentMethod
  readonly paidAt: string
  readonly reference: string | null
  readonly notes: string | null
  /**
   * One per payment the person is making, not one per attempt.
   *
   * Sending the same key twice records one payment and answers with it, so a
   * connection that drops after the insert committed cannot turn one payment
   * into two when the client retries.
   */
  readonly idempotencyKey: string | null
}

export async function recordPayment(input: RecordPaymentInput): Promise<Payment> {
  const { data, error } = await getSupabaseClient().rpc('rental_record_payment', {
    p_rental_id: input.rentalId,
    p_amount_minor: input.amountMinor,
    p_direction: input.direction,
    p_purpose: input.purpose,
    p_method: input.method,
    p_paid_at: input.paidAt,
    p_reference: input.reference,
    p_notes: input.notes,
    p_idempotency_key: input.idempotencyKey,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export async function voidPayment(paymentId: string, reason: string | null): Promise<Payment> {
  const { data, error } = await getSupabaseClient().rpc('rental_void_payment', {
    p_payment_id: paymentId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

// -----------------------------------------------------------------------------
// Contracts
// -----------------------------------------------------------------------------

export async function issueContract(
  rentalId: string,
  reason: string | null,
): Promise<RentalContract> {
  const { data, error } = await getSupabaseClient().rpc('rental_issue_contract', {
    p_rental_id: rentalId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface SignContractInput {
  readonly contractId: string
  readonly renterSignatureName: string
  readonly renterSignaturePath: string | null
  readonly agencySignatureName: string | null
}

export async function signContract(input: SignContractInput): Promise<RentalContract> {
  const { data, error } = await getSupabaseClient()
    .from('rental_contracts')
    .update({
      status: 'signed',
      signed_at: new Date().toISOString(),
      renter_signature_name: input.renterSignatureName,
      renter_signature_path: input.renterSignaturePath,
      agency_signature_name: input.agencySignatureName,
    })
    .eq('id', input.contractId)
    .eq('status', 'issued')
    .is('signed_at', null)
    .select()
    .single()

  if (error) throw toAppError(error)
  return data
}

/**
 * Rewrites the base charge from the rate and the day count the booking carries.
 *
 * Deliberately a separate call from rescheduling and from substituting a
 * vehicle: neither of those reprices on its own, because a reservation is
 * something a customer has been quoted and rewriting that silently is how an
 * agency ends up arguing at a counter.
 */
export async function repriceRental(rentalId: string): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_reprice', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as Rental | Rental[])
}

// -----------------------------------------------------------------------------
// Security deposits
//
// Every figure comes from app.rental_deposit_position, which derives all of
// them from the payment rows. Nothing is recomputed here.
// -----------------------------------------------------------------------------

export async function fetchDepositPosition(rentalId: string): Promise<DepositPosition> {
  const { data, error } = await getSupabaseClient().rpc('rental_deposit_position', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return (data as unknown as DepositPosition[] | null)?.[0] ?? EMPTY_DEPOSIT_POSITION
}

export async function fetchDepositReleases(rentalId: string): Promise<DepositRelease[]> {
  const { data, error } = await getSupabaseClient()
    .from('rental_deposit_releases')
    .select('*')
    .eq('rental_id', rentalId)
    .order('authorized_at', { ascending: false })

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * One recorded change to a rental's frozen deposit requirement.
 *
 * W2-F01. `reason` is null for a member of staff because the server returns it
 * to management only — this is not a client-side hiding of something that
 * arrived anyway.
 */
export interface DepositRequirementChange {
  readonly id: string
  readonly previousMinor: number
  readonly requiredMinor: number
  readonly kind: 'adjust' | 'waive'
  readonly reason: string | null
  readonly actorId: string
  readonly createdAt: string
}

function requirementChange(
  row: Database['public']['Functions']['rental_deposit_requirement_history']['Returns'][number],
): DepositRequirementChange {
  return {
    id: row.id,
    previousMinor: Number(row.previous_minor),
    requiredMinor: Number(row.required_minor),
    kind: row.adjustment_kind,
    reason: row.reason && row.reason.length > 0 ? row.reason : null,
    actorId: row.actor_id,
    createdAt: row.created_at,
  }
}

/**
 * How this rental's deposit requirement got where it is, oldest first.
 *
 * W2-F01. The original inherited requirement is the first row's
 * `previousMinor`; a rental with no rows has never had its requirement changed,
 * which is how an explicit waiver is told apart from a rental that never
 * required a deposit at all.
 *
 * Reads no money. Collected, held, applied and refunded figures stay with the
 * deposit position, because a requirement changing and funds moving are
 * different events and conflating them is what made the panel unreadable.
 */
export async function fetchDepositRequirementHistory(
  rentalId: string,
): Promise<DepositRequirementChange[]> {
  const { data, error } = await getSupabaseClient().rpc('rental_deposit_requirement_history', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return (data ?? []).map(requirementChange)
}

/**
 * Changes the frozen deposit requirement on a confirmed reservation. The
 * database requires manager authorization and writes the actor/reason audit
 * fact atomically with the rental update.
 */
export async function adjustDepositRequirement(input: {
  rentalId: string
  requiredMinor: number
  reason: string
  waive: boolean
}): Promise<Rental> {
  // The local cast that used to stand here said the contract was "not
  // represented in the generated database type snapshot yet". It had been
  // represented for some time; the comment outlived the reason for it.
  const { data, error } = await getSupabaseClient().rpc('rental_adjust_deposit_requirement', {
    p_rental_id: input.rentalId,
    p_required_minor: input.requiredMinor,
    p_reason: input.reason,
    p_waive: input.waive,
  })
  if (error) throw toAppError(error)
  return firstRow(data as Rental | Rental[])
}

/**
 * Applies held deposit money to a charge.
 *
 * One atomic internal transfer, written by the database as two linked payment
 * rows. No external cash moves and the charge line, including its tax, is
 * untouched.
 */
export async function applyDeposit(input: {
  rentalId: string
  amountMinor: number
  lineItemId: string
  reason?: string
  idempotencyKey?: string
}): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_apply_deposit', {
    p_rental_id: input.rentalId,
    p_amount_minor: input.amountMinor,
    p_line_item_id: input.lineItemId,
    p_reason: input.reason ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as Rental | Rental[])
}

export async function reverseDepositApplication(
  transferId: string,
  reason?: string,
): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_reverse_deposit_application', {
    p_transfer_id: transferId,
    p_reason: reason ?? null,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as Rental | Rental[])
}

/** Authorizes a refund. This is NOT a refund: no money has moved yet. */
export async function authorizeDepositRelease(input: {
  rentalId: string
  amountMinor: number
  reason?: string
}): Promise<DepositRelease> {
  const { data, error } = await getSupabaseClient().rpc('rental_authorize_deposit_release', {
    p_rental_id: input.rentalId,
    p_amount_minor: input.amountMinor,
    p_reason: input.reason ?? null,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as DepositRelease | DepositRelease[])
}

export async function cancelDepositRelease(
  releaseId: string,
  reason?: string,
): Promise<DepositRelease> {
  const { data, error } = await getSupabaseClient().rpc('rental_cancel_deposit_release', {
    p_release_id: releaseId,
    p_reason: reason ?? null,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as DepositRelease | DepositRelease[])
}

/**
 * Records that the authorized money has actually gone back to the customer.
 *
 * RC-UAT-008. `amountMinor` may be less than the authorization, which consumes
 * that much of it and leaves the rest standing: a $500 approval settled $200
 * at a time is two refunds against one approval, not two approvals. Omitted,
 * it returns whatever the authorization still has outstanding.
 */
export async function settleDepositRelease(input: {
  releaseId: string
  method: PaymentMethod
  paidAt?: string
  reference?: string
  idempotencyKey?: string
  amountMinor?: number
}): Promise<DepositRelease> {
  const { data, error } = await getSupabaseClient().rpc('rental_settle_deposit_release', {
    p_release_id: input.releaseId,
    p_method: input.method,
    p_paid_at: input.paidAt ?? null,
    p_reference: input.reference ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
    p_amount_minor: input.amountMinor ?? null,
  })
  if (error) throw toAppError(error)
  return firstRow(data as unknown as DepositRelease | DepositRelease[])
}

/**
 * Records that a customer never collected the vehicle.
 *
 * One call rather than "cancel, then keep a fee", because the two halves must
 * not come apart: the car is released and whatever the policy keeps is
 * settled, or neither happens.
 *
 * The fee is an ordinary cancellation fee, deliberately. What distinguishes a
 * no-show is a fact about the booking, not a different kind of money —
 * `app.settle_cancelled_rental` zeroes every other line on a cancelled
 * booking, so a fee posted under its own name would be reversed the instant
 * the booking closed.
 */
export async function recordNoShow(
  rentalId: string,
  feeMinor: number,
  reason: string | null,
  taxIds: readonly string[],
): Promise<Rental> {
  const { data, error } = await getSupabaseClient().rpc('rental_record_no_show_taxed', {
    p_rental_id: rentalId,
    p_fee_minor: feeMinor,
    p_reason: reason,
    p_tax_ids: [...taxIds],
  })
  if (error) throw toAppError(error)
  return firstRow(data)
}

export interface CorrectOdometerInput {
  rentalId: string
  returnOdometer: number
  reason: string
  /** Minted per attempt: a retry must return the first correction, not make a second. */
  idempotencyKey: string
}

/**
 * Puts a finalised return reading right.
 *
 * The original charge is left exactly as it stands — an invoice may already
 * state it — and the difference is posted beside it as a signed correction.
 * The previous reading is preserved, so the contract shows both what was
 * charged and what was put right.
 */
export async function correctReturnOdometer(
  input: CorrectOdometerInput,
): Promise<RentalOdometerCorrection> {
  const { data, error } = await getSupabaseClient().rpc('rental_correct_return_odometer', {
    p_rental_id: input.rentalId,
    p_return_odometer: input.returnOdometer,
    p_reason: input.reason,
    p_idempotency_key: input.idempotencyKey,
  })
  if (error) throw toAppError(error)
  return data
}

// -----------------------------------------------------------------------------
// Proposed charges
//
// What the agreed policy calculated, before anybody agreed to it. None of
// these reads or writes touches a total: a proposal becomes money only through
// `rental_proposed_charge_confirm`, which posts it down the ordinary taxed
// line-item path.
// -----------------------------------------------------------------------------

/**
 * Everything the desk decides at a return, in one read.
 *
 * One call rather than a proposal list plus a tax lookup plus a line-item
 * scan: the figures on the screen come from a single consistent answer, and
 * none of the tax arithmetic happens in the browser.
 */
export async function fetchChargeReview(rentalId: string): Promise<RentalChargeReviewRow[]> {
  const { data, error } = await getSupabaseClient().rpc('rental_charge_review', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export interface ConfirmProposedChargeInput {
  readonly proposalId: string
  /**
   * The amount actually being charged. Null means "what the policy proposed";
   * anything else is an adjustment and the database requires a reason for it.
   */
  readonly amountMinor: number | null
  readonly reason: string | null
  /**
   * Null means the taxes the rental already carries. An empty array means no
   * tax, deliberately. They are different answers and the caller gives either.
   */
  readonly taxIds: readonly string[] | null
}

export async function confirmProposedCharge(
  input: ConfirmProposedChargeInput,
): Promise<RentalProposedChargeRow> {
  const { data, error } = await getSupabaseClient().rpc('rental_proposed_charge_confirm', {
    p_proposal_id: input.proposalId,
    p_amount_minor: input.amountMinor,
    p_reason: input.reason,
    p_tax_ids: input.taxIds === null ? null : [...input.taxIds],
  })
  if (error) throw toAppError(error)
  return data
}

export async function waiveProposedCharge(
  proposalId: string,
  reason: string,
): Promise<RentalProposedChargeRow> {
  const { data, error } = await getSupabaseClient().rpc('rental_proposed_charge_waive', {
    p_proposal_id: proposalId,
    p_reason: reason,
  })
  if (error) throw toAppError(error)
  return data
}

export interface ProposeDamageChargeInput {
  readonly rentalId: string
  readonly incidentId: string
  readonly assessedAmountMinor: number
  readonly assessmentNotes: string
}

/**
 * A manager's assessment of one incident.
 *
 * The ASSESSMENT is what comes back, because the assessment is what is always
 * recorded. Where the customer is liable for something after the agreed
 * protection, it also raises a proposal that still has to be confirmed, and
 * `proposed_charge_id` points at it. Where the protection covers the damage in
 * full — an agreed excess of zero, which is what a premium package sells —
 * `customer_liable_minor` is zero, `proposed_charge_id` is null, and no charge
 * is invented to fill the gap. The excess is a ceiling, never an amount owed.
 */
export async function proposeDamageCharge(
  input: ProposeDamageChargeInput,
): Promise<RentalDamageAssessmentRow> {
  const { data, error } = await getSupabaseClient().rpc('rental_propose_damage_charge', {
    p_rental_id: input.rentalId,
    p_incident_id: input.incidentId,
    p_assessed_amount_minor: input.assessedAmountMinor,
    p_assessment_notes: input.assessmentNotes,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * Every damage assessment on one rental, including those covered in full.
 *
 * An assessment that raised no charge appears in no charge review — there is
 * nothing to decide — but an agency that assessed $350 of damage and charged
 * nothing still has to be able to show that it did so.
 */
export async function fetchDamageAssessments(
  rentalId: string,
): Promise<RentalDamageAssessmentSummary[]> {
  const { data, error } = await getSupabaseClient().rpc('rental_damage_assessment_list', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}
