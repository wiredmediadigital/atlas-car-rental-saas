import { describe, expect, it } from 'vitest'

import type { OptionalProductRow } from './optional-products'
import {
  CHECKOUT_PROTECTION_DECISIONS,
  checkoutProtectionRefusal,
  describeProtectionClassification,
  PROTECTION_CLASSIFICATIONS,
  describeProtectionDecision,
  isCheckoutProtectionDecision,
  protectionPackagesFor,
  readAgreedProtection,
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
    package_group: null,
    protection_classification: null,
    customer_excess_minor: null,
    coverage_conditions: null,
    coverage_exclusions: null,
    display_order: null,
    offered_at_checkout: true,
    vehicle_ids: [],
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
  it('never offers the absence of a decision as one', () => {
    expect(isCheckoutProtectionDecision('not_recorded')).toBe(false)
    expect(isCheckoutProtectionDecision('')).toBe(false)
    expect(isCheckoutProtectionDecision('declined')).toBe(true)
  })
})

/**
 * `refuse` defaults to the state the desk is normally in on a rental where
 * NOTHING was bought: the catalogue read, no protection agreed, no decision
 * made yet. Each test moves the one thing it is about.
 */
function refuse(over: Partial<Parameters<typeof checkoutProtectionRefusal>[0]> = {}) {
  return checkoutProtectionRefusal({
    agreed: null,
    acknowledged: false,
    decision: null,
    catalogueState: 'ready',
    ...over,
  })
}

type Agreed = NonNullable<ReturnType<typeof readAgreedProtection>>

const agreed = (over: Partial<Agreed> = {}): Agreed => ({
  productId: 'product-1',
  productName: 'Vehicle Protection',
  classification: 'damage_waiver',
  unitPriceMinor: 2500,
  pricingBasis: 'per_day',
  billableDays: 3,
  serviceStartsAt: null,
  serviceEndsAt: null,
  currency: 'USD',
  chargeMinor: 7500,
  taxes: [],
  taxMinor: 0,
  totalMinor: 7500,
  excessMinor: 50000,
  conditions: null,
  exclusions: null,
  ...over,
})

/**
 * Accepting is no longer a choice at the desk.
 *
 * It was, and that is what the Release B amendment removes: a package could be
 * bought here AND under Optional products, so the price, the tax, the excess
 * and the vehicle eligibility had two places to disagree. There is one buying
 * path now, and this screen either records a refusal or confirms a review.
 */
describe('what the desk may answer', () => {
  it('offers exactly two answers, and accepting is not one of them', () => {
    expect([...CHECKOUT_PROTECTION_DECISIONS]).toEqual(['declined', 'not_applicable'])
    expect(isCheckoutProtectionDecision('accepted')).toBe(false)
  })
})

describe('a rental where nothing was bought', () => {
  it('refuses silence', () => {
    expect(refuse()).toMatch(/protection decision/i)
  })

  it('accepts a decline and a not-applicable', () => {
    expect(refuse({ decision: 'declined' })).toBeNull()
    expect(refuse({ decision: 'not_applicable' })).toBeNull()
  })
})

describe('a rental where protection was bought', () => {
  it('asks for nothing to be decided, only for the terms to have been gone through', () => {
    const refusal = refuse({ agreed: agreed(), decision: null })
    expect(refusal).toMatch(/been through the agreed protection/i)
    expect(refusal).not.toMatch(/decision/i)
  })

  it('lets the hand-over proceed once somebody confirms the review', () => {
    expect(refuse({ agreed: agreed(), acknowledged: true })).toBeNull()
  })

  it('does not need a decision as well, because the purchase was the decision', () => {
    expect(refuse({ agreed: agreed(), acknowledged: true, decision: null })).toBeNull()
  })

  /*
   * An unread catalogue cannot make an agreed rental wait. The catalogue says
   * what is for sale; this rental has already bought. Blocking here would stop
   * a hand-over over a list nobody needs to read.
   */
  it('is not held up by a catalogue it does not need', () => {
    expect(refuse({ agreed: agreed(), acknowledged: true, catalogueState: 'loading' })).toBeNull()
    expect(refuse({ agreed: agreed(), acknowledged: true, catalogueState: 'error' })).toBeNull()
  })
})

/*
 * An unread catalogue is not an empty one, and the difference is permanent.
 *
 * Both look identical from the dialog -- no packages, nothing on offer -- so
 * the only answer left is "not offered". A decision cannot be revised once the
 * vehicle is out, so a slow network or a failed read would write "protection
 * was never offered" onto a rental where it was. The refusal has to come
 * before anybody can answer.
 */
describe('a catalogue nobody has read refuses the decision outright', () => {
  it('refuses while the packages are still loading, whatever was chosen', () => {
    for (const decision of [null, 'declined', 'not_applicable'] as const) {
      expect(refuse({ decision, catalogueState: 'loading' })).toMatch(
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

describe('reading what was actually agreed', () => {
  const snapshot = {
    product_id: 'product-1',
    product_name: 'Premium Vehicle Protection',
    protection_classification: 'damage_waiver',
    pricing_basis: 'per_day',
    unit_price_minor: 4000,
    currency: 'USD',
    billable_days: 3,
    charge_minor: 12000,
    customer_excess_minor: 10000,
    coverage_conditions: 'Covers bodywork, glass and the interior.',
    coverage_exclusions: 'Does not cover the roof.',
    tax_components: [{ display_name: 'VAT', rate_ppm: 200000, tax_minor: 2400 }],
  }

  it('reads the rental own figures, with the tax summed and the total derived', () => {
    const result = readAgreedProtection({
      protection_decision: 'accepted',
      protection_terms: snapshot,
    })
    expect(result).not.toBeNull()
    expect(result!.productName).toBe('Premium Vehicle Protection')
    expect(result!.unitPriceMinor).toBe(4000)
    expect(result!.billableDays).toBe(3)
    expect(result!.chargeMinor).toBe(12000)
    expect(result!.taxMinor).toBe(2400)
    // The owner's own staging figure: $120 net plus 20% VAT is $144.
    expect(result!.totalMinor).toBe(14400)
    expect(result!.excessMinor).toBe(10000)
    expect(result!.taxes[0]!.displayName).toBe('VAT')
  })

  it('reads nothing for a rental that did not accept', () => {
    for (const decision of ['declined', 'not_applicable', 'not_recorded']) {
      expect(
        readAgreedProtection({ protection_decision: decision, protection_terms: snapshot }),
      ).toBeNull()
    }
  })

  /*
   * An accepted rental with no attributable terms is the legacy
   * multi-protection shape: more than one package was sold, and the server
   * deliberately leaves the snapshot empty rather than naming an arbitrary one
   * of them. There is nothing that can honestly be read aloud, so nothing is.
   */
  it('reads nothing when acceptance could not be attributed to one package', () => {
    expect(
      readAgreedProtection({ protection_decision: 'accepted', protection_terms: null }),
    ).toBeNull()
  })

  it('survives a snapshot that is missing pieces rather than inventing them', () => {
    const result = readAgreedProtection({
      protection_decision: 'accepted',
      protection_terms: { product_name: 'Bare' },
    })
    expect(result!.productName).toBe('Bare')
    expect(result!.chargeMinor).toBeNull()
    expect(result!.totalMinor).toBeNull()
    expect(result!.excessMinor).toBeNull()
    expect(result!.taxes).toEqual([])
  })
})

/*
 * Pevvy does not underwrite anything and must never say it does. Every
 * protection package carries `charge_kind = 'insurance'` because that is the
 * financial classification the ledger and the tax engine have always used --
 * it is not what the thing is.
 */
describe('what a package is called in front of a customer', () => {
  it('names every classification the database can actually store', () => {
    /*
     * The six values `optional_products_classification_supported` allows.
     *
     * This used to name three the database cannot store and omit three it
     * can, so a package an agency had classified as liability cover or
     * personal accident read as the bare word "Protection" everywhere a
     * customer saw it. The list is shared with Settings now; if the two ever
     * drift again, one of these pairs stops matching.
     */
    expect(describeProtectionClassification('damage_waiver')).toBe('Damage waiver')
    expect(describeProtectionClassification('theft_waiver')).toBe('Theft waiver')
    expect(describeProtectionClassification('liability_cover')).toBe('Liability cover')
    expect(describeProtectionClassification('roadside_assistance')).toBe('Roadside assistance')
    expect(describeProtectionClassification('personal_accident')).toBe('Personal accident')
    expect(describeProtectionClassification('other')).toBe('Other')
  })

  it('offers exactly those six and nothing the database would refuse', () => {
    expect(PROTECTION_CLASSIFICATIONS.map((entry) => entry.value)).toEqual([
      'damage_waiver',
      'theft_waiver',
      'liability_cover',
      'roadside_assistance',
      'personal_accident',
      'other',
    ])
  })

  it('never calls a package insurance, whatever it is classified as', () => {
    for (const entry of PROTECTION_CLASSIFICATIONS) {
      expect(entry.label.toLowerCase()).not.toContain('insurance')
    }
  })

  it('never calls an unclassified package insurance', () => {
    expect(describeProtectionClassification(null)).toBe('Protection')
    expect(describeProtectionClassification('something_new')).toBe('Protection')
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
