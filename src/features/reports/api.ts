import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type {
  ReportBusinessSummaryRow,
  ReportComplianceRow,
  ReportCustomerBalanceRow,
  ReportCustomerCohortRow,
  ReportCustomerRevenueRow,
  ReportExpenseDimension,
  ReportExpenseRow,
  ReportFinancingRow,
  ReportDistanceRevenueRow,
  ReportFleetAvailabilityRow,
  ReportFleetByCategoryRow,
  ReportFleetRow,
  ReportGpsCoverageRow,
  ReportPositionSummaryRow,
  ReportRentalOperationsRow,
  ReportRentalValueRow,
  ReportSeriesRow,
  ReportUtilisationRow,
  ReportVehicleDisposalRow,
} from '@/types/database'

/**
 * What the Reports workspace asks of the database.
 *
 * Every call is one RPC that returns an aggregate. Nothing here downloads rows
 * and adds them up in the browser: an agency with four years of hires has tens
 * of thousands of payments, and a report built by fetching them would be slow,
 * would run out of memory eventually, and — worse — would be a second
 * implementation of revenue that could drift from the one the rest of the
 * product uses.
 *
 * Authorization is not asserted here. Each function refuses on its own, in the
 * database, under the caller's own row-level security, so a hand-made request
 * to the Data API is refused exactly as this module is.
 */

export interface ReportPeriodArgs {
  readonly organizationId: string
  /** ISO `YYYY-MM-DD`, inclusive. */
  readonly from: string
  /** ISO `YYYY-MM-DD`, exclusive. */
  readonly to: string
}

export async function fetchBusinessSummary(
  args: ReportPeriodArgs,
): Promise<ReportBusinessSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_business_summary', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchPositionSummary(
  organizationId: string,
): Promise<ReportPositionSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_position_summary', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchFinancialSeries(
  args: ReportPeriodArgs & { granularity: string; currency: string },
): Promise<ReportSeriesRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_financial_series', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
    p_granularity: args.granularity,
    p_currency: args.currency,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchFleetPerformance(args: ReportPeriodArgs): Promise<ReportFleetRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_fleet_performance', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * What each vehicle earned from distance.
 *
 * A separate read from the fleet report rather than another column on it.
 * Fleet revenue is measured from payments, which is the right basis for cash
 * and cannot be split by what was charged: a payment carries an amount, not a
 * reason. This comes from the charge ledger, which is the only place that
 * knows.
 */
export async function fetchDistanceRevenue(
  args: ReportPeriodArgs,
): Promise<ReportDistanceRevenueRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_distance_revenue', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchUtilisationSeries(
  args: ReportPeriodArgs & { granularity: string },
): Promise<ReportUtilisationRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_utilisation_series', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
    p_granularity: args.granularity,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * F-6 and F-7, which are one measurement from two sides.
 *
 * A separate read from the fleet report rather than more columns on it. The
 * fleet report measures money and occupancy; this measures time, and the two
 * answer different questions. Their shared denominator is asserted to agree in
 * `fleet-retirement-and-availability.test.ts`.
 */
export async function fetchFleetAvailability(
  args: ReportPeriodArgs,
): Promise<ReportFleetAvailabilityRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_fleet_availability', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * F-11. The same fleet, by class.
 *
 * A third read rather than a client-side grouping of the other two, and
 * deliberately so: the server sums the rows the vehicle-level reports already
 * produce, so a category total cannot drift from the report it came from. A
 * grouping done here would be a second calculation, and two calculations of
 * one number eventually disagree.
 *
 * The Uncategorized row carries a null `category_id` and is always present
 * when the agency has unclassified vehicles, so the classes still add up to
 * the fleet.
 */
export async function fetchFleetByCategory(
  args: ReportPeriodArgs,
): Promise<ReportFleetByCategoryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_fleet_by_category', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * F-9. Vehicles that left the fleet in the period.
 *
 * The difference between proceeds and acquisition price is computed by the
 * server and is a difference between two recorded figures. It is not a gain,
 * not a loss, and no depreciation has been applied to either.
 */
export async function fetchVehicleDisposals(
  args: ReportPeriodArgs,
): Promise<ReportVehicleDisposalRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_vehicle_disposals', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchExpenseBreakdown(
  args: ReportPeriodArgs & { dimension: ReportExpenseDimension },
): Promise<ReportExpenseRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_expense_breakdown', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
    p_dimension: args.dimension,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchRentalOperations(
  args: ReportPeriodArgs,
): Promise<ReportRentalOperationsRow | null> {
  const { data, error } = await getSupabaseClient().rpc('report_rental_operations', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data?.[0] ?? null
}

export async function fetchRentalValues(args: ReportPeriodArgs): Promise<ReportRentalValueRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_rental_values', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchCustomerCohorts(
  args: ReportPeriodArgs,
): Promise<ReportCustomerCohortRow | null> {
  const { data, error } = await getSupabaseClient().rpc('report_customer_cohorts', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
  })
  if (error) throw toAppError(error)
  return data?.[0] ?? null
}

export interface CustomerBalancePage {
  readonly rows: ReportCustomerBalanceRow[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly pageCount: number
}

export const BALANCE_PAGE_SIZE = 20

/**
 * Outstanding balances, paginated in the database.
 *
 * An agency with five thousand customers is a realistic agency, and a report
 * that put five thousand rows into the document to show the top twenty would be
 * a page nobody could scroll.
 */
export async function fetchCustomerBalances(
  organizationId: string,
  currency: string | null,
  page = 1,
): Promise<CustomerBalancePage> {
  const request = async (safePage: number) => {
    const { data, error } = await getSupabaseClient().rpc('report_customer_balances', {
      p_organization_id: organizationId,
      p_currency: currency,
      p_limit: BALANCE_PAGE_SIZE,
      p_offset: (safePage - 1) * BALANCE_PAGE_SIZE,
    })
    if (error) throw toAppError(error)
    return data ?? []
  }

  const safePage = Math.max(1, page)
  let rows = await request(safePage)

  /*
   * A page number that has run off the end returns nothing, and nothing looks
   * exactly like "no customer owes anything" — with the pager hidden, because
   * the count comes from the rows. It happens whenever a bookmarked link
   * outlives the balances it pointed at. Falling back to the first page shows
   * the truth instead of an empty screen with no way out.
   */
  let effectivePage = safePage
  if (rows.length === 0 && safePage > 1) {
    rows = await request(1)
    effectivePage = 1
  }

  const total = rows.length > 0 ? Number(rows[0]!.total_rows) : 0
  return {
    rows,
    total,
    page: effectivePage,
    pageSize: BALANCE_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / BALANCE_PAGE_SIZE)),
  }
}

export async function fetchCustomerRevenue(
  args: ReportPeriodArgs & { limit?: number },
): Promise<ReportCustomerRevenueRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_customer_revenue', {
    p_organization_id: args.organizationId,
    p_from: args.from,
    p_to: args.to,
    p_limit: args.limit ?? 10,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchFinancingPosition(
  organizationId: string,
): Promise<ReportFinancingRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_financing_position', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchGpsCoverage(
  organizationId: string,
): Promise<ReportGpsCoverageRow | null> {
  const { data, error } = await getSupabaseClient().rpc('report_gps_coverage', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data?.[0] ?? null
}

export async function fetchComplianceSummary(
  organizationId: string,
): Promise<ReportComplianceRow[]> {
  const { data, error } = await getSupabaseClient().rpc('report_compliance_summary', {
    p_organization_id: organizationId,
    p_lead_days: null,
  })
  if (error) throw toAppError(error)
  return data ?? []
}
