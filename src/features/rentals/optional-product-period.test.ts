import { describe, expect, it } from 'vitest'

import { describeOptionalProductPricing } from './optional-product-period'

describe('optional product frozen pricing presentation', () => {
  it('shows a daily rate multiplied by the recorded billable days', () => {
    expect(
      describeOptionalProductPricing({
        pricingBasis: 'per_day',
        unitPrice: '$25.00',
        quantity: 3,
        billableDays: 3,
      }),
    ).toBe('3 days × $25.00 per day')
  })

  it('shows per-rental pricing once, independent of duration', () => {
    expect(
      describeOptionalProductPricing({
        pricingBasis: 'per_rental',
        unitPrice: '$30.00',
        quantity: 1,
        billableDays: 5,
      }),
    ).toBe('Once per rental · $30.00')
  })

  it('shows the recorded quantity for per-unit pricing', () => {
    expect(
      describeOptionalProductPricing({
        pricingBasis: 'per_unit',
        unitPrice: '$15.00',
        quantity: 2,
        billableDays: 5,
      }),
    ).toBe('2 units × $15.00 per unit')
  })
})
