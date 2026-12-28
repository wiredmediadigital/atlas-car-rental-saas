import type { ProtectionClassification, RentalChargeKind } from '@/types/database'

export type OptionalProductLifecycle = 'standard' | 'full_duration_protection'
export type OptionalProductBasis = 'per_day' | 'per_rental' | 'per_unit'

export const OPTIONAL_PRODUCT_CHARGE_KINDS: readonly RentalChargeKind[] = [
  'additional_driver',
  'delivery',
  'collection',
  'child_seat',
  'insurance',
  'cleaning',
  'administrative_fee',
  'other',
]

export interface OptionalProductRow {
  id: string
  organization_id: string
  name: string
  description: string | null
  charge_kind: RentalChargeKind
  lifecycle_class: OptionalProductLifecycle
  unit_price_minor: number
  currency: string
  pricing_basis: OptionalProductBasis
  archived_at: string | null
  tax_ids: string[]
  tax_version_ids: string[]
  tax_names: string[]
  tax_rates_ppm: number[]
  /**
   * The protection configuration, which `optional_product_list` has always
   * returned and this type used not to declare.
   *
   * It is on the wire for every product; it is null on every product that is
   * not a protection package, because nothing about protection is defaulted
   * for anybody. The rental screen reads it so that a package is shown as what
   * the agency says it is — a damage waiver, a theft waiver — rather than as
   * its underlying financial charge kind, and so that a package restricted to
   * some vehicles is not offered on one it does not cover.
   */
  package_group: string | null
  protection_classification: ProtectionClassification | null
  customer_excess_minor: number | null
  coverage_conditions: string | null
  coverage_exclusions: string | null
  display_order: number | null
  offered_at_checkout: boolean | null
  /** Empty means the product applies to every vehicle in the agency. */
  vehicle_ids: string[]
}

export const optionalProductKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'optional-products'] as const,
  list: (organizationId: string, includeArchived = false) =>
    [...optionalProductKeys.all(organizationId), includeArchived] as const,
}

export const OPTIONAL_PRODUCT_BASIS_LABELS: Record<OptionalProductBasis, string> = {
  per_day: 'Per day',
  per_rental: 'Per rental',
  per_unit: 'Per unit',
}
