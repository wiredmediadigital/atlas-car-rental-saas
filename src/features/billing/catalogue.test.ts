import { describe, expect, it } from 'vitest'

import type { BillingPlanRow } from '@/types/database'

import {
  annualSavingOf,
  annualTotalMinor,
  cadenceOf,
  cadencesOffered,
  catalogueLimitations,
  changeOf,
  describeLimitation,
  ladderSavingPercent,
  monthlyEquivalentMinor,
  offerOfPlanKey,
  planLabel,
  planOf,
  tierOffers,
} from './catalogue'

/**
 * The catalogue, read as the ladder it is.
 *
 * The observed catalogue is the one these tests are built from: three tiers,
 * each sold monthly and yearly, at $59/$590, $119/$1,190 and $199/$1,990 — and
 * with the operator's own typing in the nicknames, "stater monthly" included,
 * because that is the data this page is actually given.
 */

function plan(over: Partial<BillingPlanRow> & { plan_key: string }): BillingPlanRow {
  return {
    display_name: over.plan_key,
    description: null,
    currency: 'usd',
    amount_minor: 5900,
    billing_interval: 'month',
    interval_count: 1,
    entitlements: {},
    is_current: false,
    ...over,
  }
}

/** The six rows as the catalogue hands them over, nicknames and all. */
const CATALOGUE: BillingPlanRow[] = [
  plan({ plan_key: 'starter_monthly', display_name: 'stater monthly', amount_minor: 5900 }),
  plan({
    plan_key: 'starter_yearly',
    display_name: 'Starter Yearly',
    amount_minor: 59000,
    billing_interval: 'year',
  }),
  plan({ plan_key: 'pro_monthly', display_name: 'pro monthly', amount_minor: 11900 }),
  plan({
    plan_key: 'pro_yearly',
    display_name: 'PRO YEARLY',
    amount_minor: 119000,
    billing_interval: 'year',
  }),
  plan({ plan_key: 'business_monthly', display_name: 'Business monthly', amount_minor: 19900 }),
  plan({
    plan_key: 'business_yearly',
    display_name: 'business yearly',
    amount_minor: 199000,
    billing_interval: 'year',
  }),
]

// -----------------------------------------------------------------------------
describe('six catalogue rows are three plans', () => {
  it('groups the rows by tier, smallest first, with both cycles on each', () => {
    const offers = tierOffers(CATALOGUE)

    expect(offers.map((offer) => offer.tier.key)).toEqual(['starter', 'pro', 'business'])
    expect(offers.map((offer) => offer.monthly?.plan_key)).toEqual([
      'starter_monthly',
      'pro_monthly',
      'business_monthly',
    ])
    expect(offers.map((offer) => offer.yearly?.plan_key)).toEqual([
      'starter_yearly',
      'pro_yearly',
      'business_yearly',
    ])
  })

  it('leaves out a tier the catalogue does not sell', () => {
    const offers = tierOffers([CATALOGUE[0]!, CATALOGUE[2]!])
    expect(offers.map((offer) => offer.tier.key)).toEqual(['starter', 'pro'])
  })

  it('finds the offer an agency is on from its plan key, whichever cycle', () => {
    const offers = tierOffers(CATALOGUE)
    expect(offerOfPlanKey(offers, 'pro_yearly')?.tier.key).toBe('pro')
    expect(offerOfPlanKey(offers, 'pro_monthly')?.tier.key).toBe('pro')
    expect(offerOfPlanKey(offers, null)).toBeUndefined()
  })
})

// -----------------------------------------------------------------------------
describe('the name on the card', () => {
  /*
   * The defect this closes: `display_name` is a Stripe price nickname, free
   * text somebody typed into a dashboard. The page showed it verbatim, so the
   * Billing page of a live deployment read "stater monthly".
   */
  it('is the tier, not the nickname an operator typed', () => {
    expect(planLabel(CATALOGUE[0]!)).toBe('Starter')
    expect(planLabel(CATALOGUE[3]!)).toBe('Pro')
    expect(planLabel(CATALOGUE[5]!)).toBe('Business')
  })

  it('is consistent in case, whatever the nickname did', () => {
    const names = CATALOGUE.map(planLabel)
    expect(names).toEqual(['Starter', 'Starter', 'Pro', 'Pro', 'Business', 'Business'])
  })

  it('falls back to the catalogue when the ladder has no name for the key', () => {
    expect(planLabel(plan({ plan_key: 'enterprise_monthly', display_name: 'Enterprise' }))).toBe(
      'Enterprise',
    )
  })
})

// -----------------------------------------------------------------------------
describe('the cycle a plan is billed on', () => {
  it('reads month and year as the two the page shows', () => {
    expect(cadenceOf(CATALOGUE[0]!)).toBe('monthly')
    expect(cadenceOf(CATALOGUE[1]!)).toBe('yearly')
  })

  it('refuses a cycle the page has no column for, rather than calling it monthly', () => {
    expect(cadenceOf(plan({ plan_key: 'pro_monthly', interval_count: 3 }))).toBeNull()
    expect(cadenceOf(plan({ plan_key: 'pro_weekly', billing_interval: 'week' }))).toBeNull()
  })

  it('offers only the cycles the catalogue actually sells', () => {
    expect(cadencesOffered(tierOffers(CATALOGUE))).toEqual(['monthly', 'yearly'])
    expect(cadencesOffered(tierOffers([CATALOGUE[0]!, CATALOGUE[2]!]))).toEqual(['monthly'])
  })
})

// -----------------------------------------------------------------------------
describe('the figures beside a price', () => {
  const offers = tierOffers(CATALOGUE)

  it('states a year of the monthly plan as twelve payments', () => {
    expect(annualTotalMinor(CATALOGUE[0]!)).toBe(70800)
  })

  it('states a yearly plan per month, rounded, because it does not divide', () => {
    // $590 / 12 = $49.1666…
    expect(monthlyEquivalentMinor(CATALOGUE[1]!)).toBe(4917)
  })

  it('computes the saving from the two prices, floored like the public page', () => {
    // $708 paid monthly against $590 yearly: $118, and 16.66% stated as 16%.
    expect(annualSavingOf(offers[0]!)).toEqual({
      percent: 16,
      amountMinor: 11800,
      currency: 'usd',
    })
  })

  it('claims no saving it cannot prove', () => {
    const noYearly = tierOffers([CATALOGUE[0]!])[0]!
    expect(annualSavingOf(noYearly)).toBeNull()

    const crossCurrency = tierOffers([
      CATALOGUE[0]!,
      plan({
        plan_key: 'starter_yearly',
        currency: 'eur',
        amount_minor: 59000,
        billing_interval: 'year',
      }),
    ])[0]!
    expect(annualSavingOf(crossCurrency)).toBeNull()

    const dearer = tierOffers([
      CATALOGUE[0]!,
      plan({ plan_key: 'starter_yearly', amount_minor: 90000, billing_interval: 'year' }),
    ])[0]!
    expect(annualSavingOf(dearer)).toBeNull()
  })

  /*
   * The badge sits on the Yearly control and therefore speaks for all three
   * cards. Computing it from the tiers that happen to be comparable would put a
   * claim over a card the claim is not true of.
   */
  it('puts the smallest tier saving on the cycle control, and nothing when one tier cannot be compared', () => {
    expect(ladderSavingPercent(offers)).toBe(16)

    const partial = tierOffers([
      ...CATALOGUE.slice(0, 2),
      CATALOGUE[2]!,
      CATALOGUE[4]!,
      CATALOGUE[5]!,
    ])
    expect(ladderSavingPercent(partial)).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('what a move to another plan is called', () => {
  it('tells the current plan from an upgrade and a downgrade', () => {
    expect(changeOf('pro_monthly', 'pro_monthly')).toBe('current')
    expect(changeOf('pro_monthly', 'business_monthly')).toBe('upgrade')
    expect(changeOf('pro_monthly', 'starter_monthly')).toBe('downgrade')
  })

  /*
   * The case six separate cards could not express at all: the same plan, billed
   * differently. Calling it an upgrade or a downgrade tells an owner their
   * allowance is about to change, and it is not.
   */
  it('calls a change of cycle a change of cycle', () => {
    expect(changeOf('pro_monthly', 'pro_yearly')).toBe('interval')
    expect(changeOf('pro_yearly', 'pro_monthly')).toBe('interval')
  })

  it('claims no direction between plans it cannot place on the ladder', () => {
    expect(changeOf(null, 'pro_monthly')).toBe('switch')
    expect(changeOf('pro_monthly', 'enterprise_monthly')).toBe('switch')
  })
})

// -----------------------------------------------------------------------------
describe('what stops the comparison being accurate', () => {
  it('finds nothing to report in a complete catalogue', () => {
    expect(catalogueLimitations(CATALOGUE)).toEqual([])
  })

  it('reports a tier that is sold on one cycle only', () => {
    const limitations = catalogueLimitations(
      CATALOGUE.filter((p) => p.plan_key !== 'starter_yearly'),
    )

    expect(limitations).toEqual([{ kind: 'cadence_gap', cadence: 'yearly', tiers: ['Starter'] }])
    expect(describeLimitation(limitations[0]!)).toBe('Starter is not sold yearly.')
  })

  it('reports a plan the ladder holds no allowances for', () => {
    const limitations = catalogueLimitations([
      ...CATALOGUE,
      plan({ plan_key: 'enterprise_monthly' }),
    ])

    expect(limitations).toEqual([{ kind: 'unnamed_tier', planKeys: ['enterprise_monthly'] }])
    expect(describeLimitation(limitations[0]!)).toMatch(/left out of the comparison/)
  })

  it('reports a cycle the page cannot show, instead of showing it as monthly', () => {
    const limitations = catalogueLimitations([
      ...CATALOGUE,
      plan({ plan_key: 'pro_quarterly', interval_count: 3 }),
    ])

    expect(limitations.some((l) => l.kind === 'unsupported_cadence')).toBe(true)
  })

  it('reports prices that cannot be compared with each other', () => {
    const limitations = catalogueLimitations([
      ...CATALOGUE,
      plan({ plan_key: 'pro_monthly_eur', currency: 'eur' }),
    ])

    const mixed = limitations.find((l) => l.kind === 'mixed_currency')
    expect(mixed).toBeDefined()
    expect(describeLimitation(mixed!)).toMatch(/EUR and USD/)
  })
})

// -----------------------------------------------------------------------------
describe('reading a plan off an offer', () => {
  it('answers with the plan for that cycle, or nothing', () => {
    const offer = tierOffers([CATALOGUE[0]!])[0]!
    expect(planOf(offer, 'monthly')?.plan_key).toBe('starter_monthly')
    expect(planOf(offer, 'yearly')).toBeNull()
  })
})
