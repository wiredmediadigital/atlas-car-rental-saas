import type { RentalChargeKind } from '@/types/database'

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
