import { describe, expect, it } from 'vitest'

import type { OptionalProductRow } from './optional-products'
import {
  CHECKOUT_PROTECTION_DECISIONS,
  describeProtectionDecision,
  isCheckoutProtectionDecision,
  protectionChargeMinor,
  protectionDecisionRefusal,
  protectionPackagesFor,
  resolveProtectionDecision,
} from './protection-decision'

function product(over: Partial<OptionalProductRow> = {}): OptionalProductRow {
  return {
    id: 'product-1',
    organization_id: 'org-1',
    name: 'Basic protection',
    description: null,
    charge_kind: 'insurance',
    lifecycle_class: 'full_duration_protection',
    unit_price_minor: 2_500,
    currency: 'USD',
    pricing_basis: 'per_day',
    archived_at: null,
    tax_ids: ['vat'],
    tax_version_ids: ['vat-v1'],
    tax_names: ['VAT'],
    tax_rates_ppm: [200_000],
    ...over,
  }
}

describe('reading a protection decision off a payload', () => {
  it('reads a recorded decision exactly as recorded', () => {
    for (const decision of ['accepted', 'declined', 'not_applicable', 'not_recorded'] as const) {
      expect(resolveProtectionDecision({ protection_decision: decision })).toBe(decision)
    }
  })

  /*
   * THE BUG THIS MODULE EXISTS FOR.
   *
   * `protection_accepted` is `EXISTS(select 1 from ... where lifecycle_class =
   * 'full_duration_protection' and not reversed)`. False means "no protection
   * line exists". That is true of a decline, true of an offer never made, and
   * true of a rental nobody discussed cover on. Reading it as a decline put a
   * sentence on the early-handover quote -- "Protection: declined" -- about a
   * conversation that never happened, and the desk read it to the customer.
   */
  it('never reads the old boolean false as a decline', () => {
    expect(resolveProtectionDecision({ protection_accepted: false })).toBe('not_recorded')
    expect(resolveProtectionDecision({ protection_accepted: false })).not.toBe('declined')
  })

  it('reads the old boolean true as accepted, which it did mean', () => {
    expect(resolveProtectionDecision({ protection_accepted: true })).toBe('accepted')
  })

  it('says nothing was recorded when nothing was sent', () => {
    expect(resolveProtectionDecision({})).toBe('not_recorded')
  })

  it('prefers the recorded decision over the derived boolean', () => {
    expect(
      resolveProtectionDecision({ protection_decision: 'declined', protection_accepted: false }),
    ).toBe('declined')
  })

  it('describes each of the four as a different thing', () => {
    const said = (['accepted', 'declined', 'not_applicable', 'not_recorded'] as const).map(
      describeProtectionDecision,
    )
    expect(new Set(said).size).toBe(4)
    expect(describeProtectionDecision('not_applicable')).not.toMatch(/declin/i)
    expect(describeProtectionDecision('not_recorded')).not.toMatch(/declin/i)
  })
})

describe('what a member of staff may choose', () => {
  it('offers three answers and not the absence of one', () => {
    expect([...CHECKOUT_PROTECTION_DECISIONS]).toEqual(['accepted', 'declined', 'not_applicable'])
    expect(isCheckoutProtectionDecision('not_recorded')).toBe(false)
    expect(isCheckoutProtectionDecision('accepted')).toBe(true)
    expect(isCheckoutProtectionDecision('')).toBe(false)
  })
})

describe('refusing an incomplete decision', () => {
  it('refuses silence', () => {
    expect(protectionDecisionRefusal(null, null, 2)).toMatch(/protection decision/i)
  })

  it('refuses an acceptance that does not say what was accepted', () => {
    expect(protectionDecisionRefusal('accepted', null, 2)).toMatch(/choose the protection package/i)
  })

  it('refuses an acceptance when the agency has nothing to accept', () => {
    expect(protectionDecisionRefusal('accepted', null, 0)).toMatch(/no protection package/i)
  })

  it('accepts a decline and a not-applicable without a package', () => {
    expect(protectionDecisionRefusal('declined', null, 2)).toBeNull()
    expect(protectionDecisionRefusal('not_applicable', null, 2)).toBeNull()
    expect(protectionDecisionRefusal('not_applicable', null, 0)).toBeNull()
  })

  it('accepts an acceptance that names its package', () => {
    expect(protectionDecisionRefusal('accepted', 'product-1', 2)).toBeNull()
  })
})

describe('the packages a rental can be offered', () => {
  it('keeps only full-duration protection in the rental currency', () => {
    const packages = protectionPackagesFor(
      [
        product({ id: 'a' }),
        product({ id: 'b', lifecycle_class: 'standard', charge_kind: 'child_seat' }),
        product({ id: 'c', currency: 'EUR' }),
      ],
      'USD',
    )
    expect(packages.map((row) => row.id)).toEqual(['a'])
  })

  it('carries the daily rate and the taxes the catalogue froze', () => {
    const [basic] = protectionPackagesFor([product()], 'USD')
    expect(basic).toMatchObject({
      name: 'Basic protection',
      dailyRateMinor: 2_500,
      taxNames: ['VAT'],
      taxRatesPpm: [200_000],
    })
  })

  it('answers null for an excess and terms the catalogue does not record yet', () => {
    const [basic] = protectionPackagesFor([product()], 'USD')
    expect(basic?.excessMinor).toBeNull()
    expect(basic?.terms).toBeNull()
  })
})

describe('disclosing the protection charge', () => {
  it('is the daily rate across the billable days', () => {
    expect(protectionChargeMinor(2_500, 3)).toBe(7_500)
    expect(protectionChargeMinor(2_500, 1)).toBe(2_500)
  })

  it('answers nothing rather than a negative or a NaN', () => {
    expect(protectionChargeMinor(2_500, 0)).toBe(0)
    expect(protectionChargeMinor(2_500, -4)).toBe(0)
    expect(protectionChargeMinor(Number.NaN, 3)).toBe(0)
  })
})
