export interface OptionalProductPricingDescription {
  pricingBasis: string
  unitPrice: string
  quantity: number
  billableDays: number
}

export interface OptionalProductLifecycleFact {
  line_item_id: string
  /**
   * The catalogue product this line came from.
   *
   * `rental_optional_product_timeline` has always returned it; nothing read it
   * until the hand-over had to know which protection package a customer had
   * already taken. Optional, because a caller that does not select it should
   * not have to invent one.
   */
  product_id?: string
  lifecycle_class: string
  /** True once the vehicle has actually been handed over, not merely when the scheduled collection time has passed. */
  rental_is_commenced: boolean
  is_reversed: boolean
  service_starts_at: string
}

/**
 * Whether this product line is closed to ordinary removal.
 *
 * This mirrors `app.guard_optional_product_reversal` exactly, and it has to:
 * the server is the authority, and an interface that disagrees either offers
 * an action that fails or hides one that would have worked. Before the vehicle
 * is handed over nothing is committed, whatever the scheduled collection time
 * says and whatever prospective service start was recorded when the product
 * was sold. After handover, protection is locked outright and a standard
 * product is committed once its own frozen service has begun.
 */
export function isOptionalProductCommitted(
  fact: Pick<OptionalProductLifecycleFact, 'lifecycle_class' | 'service_starts_at'>,
  rentalHandedOver: boolean,
  now: number = Date.now(),
): boolean {
  if (!rentalHandedOver) return false
  if (fact.lifecycle_class === 'full_duration_protection') return true
  if (fact.lifecycle_class !== 'standard') return false
  return Date.parse(fact.service_starts_at) <= now
}

/** Describe the frozen price basis recorded with this product charge. */
export function describeOptionalProductPricing({
  pricingBasis,
  unitPrice,
  quantity,
  billableDays,
}: OptionalProductPricingDescription): string {
  switch (pricingBasis) {
    case 'per_day':
      return `${billableDays} ${billableDays === 1 ? 'day' : 'days'} × ${unitPrice} per day`
    case 'per_rental':
      return `Once per rental · ${unitPrice}`
    case 'per_unit':
      return `${quantity} ${quantity === 1 ? 'unit' : 'units'} × ${unitPrice} per unit`
    default:
      return unitPrice
  }
}
