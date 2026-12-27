import { useQuery } from '@tanstack/react-query'

import { listOptionalProducts } from '@/features/rentals/api'
import { optionalProductKeys } from '@/features/rentals/optional-products'
import { useOrganization } from '@/features/workspace/workspace-context'
import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type { OptionalProductListRow, ProtectionClassification } from '@/types/database'

/**
 * What an agency may say a protection package is.
 *
 * The labels describe the arrangement, not the cover. A damage waiver is the
 * agency agreeing not to pursue the renter for certain damage; insurance is a
 * regulated product sold by somebody licensed to sell it. Those are different
 * things in law, and the product must not blur them — Pevvy is neither the
 * insurer nor the waiver provider, and nothing here may imply an agency is
 * licensed to sell insurance.
 *
 * No description editorialises about what is covered. What a package covers is
 * the agency's own text, in its own words, in `coverage_conditions`.
 */
export const PROTECTION_CLASSIFICATIONS: ReadonlyArray<{
  readonly value: ProtectionClassification
  readonly label: string
  readonly hint: string
}> = [
  {
    value: 'damage_waiver',
    label: 'Damage waiver',
    hint: 'A contractual agreement limiting what the renter owes for damage. Not insurance.',
  },
  {
    value: 'theft_waiver',
    label: 'Theft waiver',
    hint: 'A contractual agreement limiting what the renter owes if the vehicle is stolen. Not insurance.',
  },
  {
    value: 'liability_cover',
    label: 'Liability cover',
    hint: 'Cover for what the renter may owe a third party. Usually a regulated insurance product.',
  },
  {
    value: 'roadside_assistance',
    label: 'Roadside assistance',
    hint: 'A service arrangement for breakdowns and recovery.',
  },
  {
    value: 'personal_accident',
    label: 'Personal accident',
    hint: 'Cover for injury to the people in the vehicle. Usually a regulated insurance product.',
  },
  {
    value: 'other',
    label: 'Other',
    hint: 'Anything the categories above do not describe.',
  },
]

export function classificationLabel(value: ProtectionClassification): string {
  return PROTECTION_CLASSIFICATIONS.find((entry) => entry.value === value)?.label ?? value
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
 * `20270117100000_agency_protection_configuration.sql` and the typed return in
 * `src/types/database.ts` — so widening the row back out here reads columns
 * that were always on the wire.
 */
export function useOptionalProductsWithProtection() {
  const organization = useOrganization()

  return useQuery({
    queryKey: optionalProductKeys.list(organization.id, true),
    queryFn: async () => {
      const rows = await listOptionalProducts(organization.id)
      return rows as unknown as OptionalProductListRow[]
    },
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
