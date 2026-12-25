import { describe, expect, it } from 'vitest'

import {
  describeOptionalProductPricing,
  isOptionalProductCommitted,
} from './optional-product-period'

/**
 * `isOptionalProductCommitted` mirrors `app.guard_optional_product_reversal`.
 *
 * It had no direct coverage at all: it was exercised only sideways, through
 * ChargesPanel's rendering. That is the wrong place to pin a rule that has to
 * match the database exactly -- an interface that disagrees with the server
 * either offers an action that fails or hides one that would have worked, and
 * both of those are how the vague refusal reached the desk in the first place.
 */
describe('when an optional product is committed', () => {
  const fact = (over: Partial<Parameters<typeof isOptionalProductCommitted>[0]> = {}) => ({
    lifecycle_class: 'standard',
    service_starts_at: '2026-01-01T00:00:00.000Z',
    ...over,
  })
  const now = Date.parse('2026-06-01T00:00:00.000Z')

  it('commits nothing before the vehicle has actually gone out', () => {
    /*
     * R4.3 exists because this used to key on the clock. A reserved rental
     * whose scheduled start had passed had its products locked although the
     * customer had not collected anything.
     */
    expect(isOptionalProductCommitted(fact(), false, now)).toBe(false)
    expect(
      isOptionalProductCommitted(fact({ lifecycle_class: 'full_duration_protection' }), false, now),
    ).toBe(false)
  })

  it('locks protection outright once the vehicle has gone out', () => {
    expect(
      isOptionalProductCommitted(
        fact({
          lifecycle_class: 'full_duration_protection',
          service_starts_at: '2099-01-01T00:00:00.000Z',
        }),
        true,
        now,
      ),
    ).toBe(true)
  })

  it('commits a standard product only once its own frozen service has begun', () => {
    expect(isOptionalProductCommitted(fact(), true, now)).toBe(true)
    expect(
      isOptionalProductCommitted(
        fact({ service_starts_at: '2099-01-01T00:00:00.000Z' }),
        true,
        now,
      ),
    ).toBe(false)
  })

  it('commits nothing for a lifecycle it does not recognise', () => {
    expect(isOptionalProductCommitted(fact({ lifecycle_class: 'something_new' }), true, now)).toBe(
      false,
    )
  })
})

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
