import { useQuery } from '@tanstack/react-query'

import { listOptionalProducts } from '@/features/rentals/api'
import { describeProtectionClassification } from '@/features/rentals/protection-decision'
import { optionalProductKeys } from '@/features/rentals/optional-products'
import { useOrganization } from '@/features/workspace/workspace-context'
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type { ProtectionClassification } from '@/types/database'

/**
 * The classifications, re-exported from the rentals feature where they are
 * defined.
 *
 * They used to be declared here as well, with the same six values — and the
 * rental screen's own label map had drifted to three values the database
 * cannot store. One list, in the feature that owns protection on a rental, is
 * the only arrangement in which Settings and the desk cannot disagree about
 * what a package is called.
 */
export { PROTECTION_CLASSIFICATIONS } from '@/features/rentals/protection-decision'

export function classificationLabel(value: ProtectionClassification): string {
  return describeProtectionClassification(value)
}

/** The lifecycle class a product must carry before it can be protection. */
export const PROTECTION_LIFECYCLE = 'full_duration_protection'

/**
 * The agency's optional products, with their protection configuration.
 *
 * Deliberately the same query key and the same fetch as the Optional products
 * section: protection packages ARE optional products, and two caches would let
 * the two screens disagree about what a product is. `listOptionalProducts`
 * narrows its rows to the catalogue columns it needs; the RPC itself returns
 * the protection columns and `vehicle_ids` too — see `optional_product_list` in
 * `20270123100000_agency_protection_configuration.sql` and the typed return in
 * `src/types/database.ts` — so widening the row back out here reads columns
 * that were always on the wire.
 */
export function useOptionalProductsWithProtection() {
  const organization = useOrganization()

  return useQuery({
    queryKey: optionalProductKeys.list(organization.id, true),
    queryFn: () => listOptionalProducts(organization.id),
  })
}

export interface ProtectionConfigurationInput {
  productId: string
  /** Every field is cleared by null. The RPC replaces the whole configuration. */
  packageGroup: string | null
  classification: ProtectionClassification | null
  customerExcessMinor: number | null
  coverageConditions: string | null
  coverageExclusions: string | null
  displayOrder: number | null
  /** Null is "not configured". Only `true` arms the checkout guard. */
  offeredAtCheckout: boolean | null
}

export async function setProtectionConfiguration(
  input: ProtectionConfigurationInput,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('optional_product_set_protection_configuration', {
    p_product_id: input.productId,
    p_package_group: input.packageGroup,
    p_protection_classification: input.classification,
    p_customer_excess_minor: input.customerExcessMinor,
    p_coverage_conditions: input.coverageConditions,
    p_coverage_exclusions: input.coverageExclusions,
    p_display_order: input.displayOrder,
    p_offered_at_checkout: input.offeredAtCheckout,
  })
  if (error) throw toAppError(error)
}

/**
 * Which vehicles a package applies to.
 *
 * An empty array means every vehicle in the fleet, and that is stored as no
 * rows at all rather than as a row per vehicle. The fleet is never written
 * out: a package that applied to everything would otherwise silently stop
 * applying to the next car the agency buys.
 */
export async function setProductVehicles(
  productId: string,
  vehicleIds: readonly string[],
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('optional_product_set_vehicles', {
    p_product_id: productId,
    p_vehicle_ids: [...vehicleIds],
  })
  if (error) throw toAppError(error)
}

export interface ProtectionPackageInput {
  readonly organizationId: string
  /** Null creates. An id updates that package and nothing else. */
  readonly productId: string | null
  readonly name: string
  readonly description: string | null
  readonly unitPriceMinor: number
  readonly currency: string
  readonly taxIds: readonly string[]
  readonly classification: ProtectionClassification | null
  readonly customerExcessMinor: number | null
  readonly coverageConditions: string | null
  readonly coverageExclusions: string | null
  readonly packageGroup: string | null
  readonly displayOrder: number | null
  readonly availableForSelection: boolean
  /** Empty means the whole fleet, which is how the table already stores it. */
  readonly vehicleIds: readonly string[]
}

/**
 * A protection package, written whole.
 *
 * One call, one transaction. The product, its taxes, its protection
 * configuration and the vehicles it applies to are four records, and
 * configuring them one request at a time gives three chances to stop halfway
 * and leave a package that is priced but covers nothing. The server function
 * delegates to the same three it always did, so none of their rules are
 * restated here or there.
 */
export async function saveProtectionPackage(input: ProtectionPackageInput): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('protection_package_upsert', {
    p_organization_id: input.organizationId,
    p_product_id: input.productId,
    p_name: input.name,
    p_description: input.description,
    p_unit_price_minor: input.unitPriceMinor,
    p_currency: input.currency,
    p_tax_ids: [...input.taxIds],
    p_protection_classification: input.classification,
    p_customer_excess_minor: input.customerExcessMinor,
    p_coverage_conditions: input.coverageConditions,
    p_coverage_exclusions: input.coverageExclusions,
    p_package_group: input.packageGroup,
    p_display_order: input.displayOrder,
    p_available_for_selection: input.availableForSelection,
    p_vehicle_ids: [...input.vehicleIds],
  })
  if (error) throw toAppError(error)
  return data
}
