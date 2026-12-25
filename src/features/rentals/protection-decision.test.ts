import { describe, expect, it } from 'vitest'

import type { OptionalProductRow } from './optional-products'
import {
  CHECKOUT_PROTECTION_DECISIONS,
  describeProtectionDecision,
  isCheckoutProtectionDecision,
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

/**
 * `refuse` defaults to the state the desk is normally in: the catalogue read,
 * and the chosen package's charge confirmed by the server. Each test moves the
 * one thing it is about.
 */
function refuse(over: Partial<Parameters<typeof protectionDecisionRefusal>[0]> = {}) {
  return protectionDecisionRefusal({
    decision: null,
    packageId: null,
    availablePackages: 2,
    catalogueState: 'ready',
    chosenPackageChargeKnown: true,
    ...over,
  })
}

describe('refusing an incomplete decision', () => {
  it('refuses silence', () => {
    expect(refuse()).toMatch(/protection decision/i)
  })

  it('refuses an acceptance that does not say what was accepted', () => {
    expect(refuse({ decision: 'accepted' })).toMatch(/choose the protection package/i)
  })

  it('refuses an acceptance when the agency has nothing to accept', () => {
    expect(refuse({ decision: 'accepted', availablePackages: 0 })).toMatch(/no protection package/i)
  })

  it('accepts a decline and a not-applicable without a package', () => {
    expect(refuse({ decision: 'declined' })).toBeNull()
    expect(refuse({ decision: 'not_applicable' })).toBeNull()
    expect(refuse({ decision: 'not_applicable', availablePackages: 0 })).toBeNull()
  })

  it('accepts an acceptance that names its package', () => {
    expect(refuse({ decision: 'accepted', packageId: 'product-1' })).toBeNull()
  })
})

/*
 * An unread catalogue is not an empty one, and the difference is permanent.
 *
 * Both look identical from the dialog -- no packages, nothing to accept -- so
 * the only answer left is "not offered". A decision cannot be revised once the
 * vehicle is out, so a slow network or a failed read would write "protection
 * was never offered" onto a rental where it was. The refusal has to come before
 * anybody can answer.
 */
describe('a catalogue nobody has read refuses the decision outright', () => {
  it('refuses while the packages are still loading, whatever was chosen', () => {
    for (const decision of [null, 'declined', 'not_applicable', 'accepted'] as const) {
      expect(refuse({ decision, catalogueState: 'loading', availablePackages: 0 })).toMatch(
        /wait for the protection packages/i,
      )
    }
  })

  it('refuses when the packages could not be read at all', () => {
    expect(refuse({ decision: 'not_applicable', catalogueState: 'error' })).toMatch(
      /could not be read/i,
    )
  })

  it('will not let not-applicable through on an unread catalogue', () => {
    // The specific false record this exists to prevent.
    expect(refuse({ decision: 'not_applicable', catalogueState: 'loading' })).not.toBeNull()
    expect(refuse({ decision: 'not_applicable', catalogueState: 'error' })).not.toBeNull()
    expect(refuse({ decision: 'not_applicable', catalogueState: 'ready' })).toBeNull()
  })
})

describe('accepting needs a charge the server has confirmed', () => {
  it('refuses an acceptance whose charge is not known', () => {
    expect(
      refuse({ decision: 'accepted', packageId: 'product-1', chosenPackageChargeKnown: false }),
    ).toMatch(/charge for this package could not be confirmed/i)
  })

  it('does not ask a decline for a charge it will never make', () => {
    expect(refuse({ decision: 'declined', chosenPackageChargeKnown: false })).toBeNull()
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

describe('what the server says a package costs on this rental', () => {
  it('carries the quoted charge, tax and days through', () => {
    const pricing = new Map([
      ['product-1', { chargeMinor: 9_000, taxMinor: 1_500, billableDays: 3 }],
    ])
    const [basic] = protectionPackagesFor([product()], 'USD', pricing)
    expect(basic).toMatchObject({ chargeMinor: 9_000, taxMinor: 1_500, billableDays: 3 })
  })

  /*
   * Null is not zero. A package with no quote has not been priced, and the
   * dialog refuses to accept against it rather than reading out a figure the
   * server never agreed to.
   */
  it('answers null, not zero, for a package the server has not priced', () => {
    const [basic] = protectionPackagesFor([product()], 'USD')
    expect(basic?.chargeMinor).toBeNull()
    expect(basic?.taxMinor).toBeNull()
    expect(basic?.billableDays).toBeNull()
  })
})
