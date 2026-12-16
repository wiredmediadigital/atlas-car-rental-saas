export interface OptionalProductPricingDescription {
  pricingBasis: string
  unitPrice: string
  quantity: number
  billableDays: number
}

export interface OptionalProductLifecycleFact {
  line_item_id: string
  lifecycle_class: string
  rental_is_commenced: boolean
  is_reversed: boolean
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
