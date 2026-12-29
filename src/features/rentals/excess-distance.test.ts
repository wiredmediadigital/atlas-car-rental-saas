/**
 * UAT P3 — "Distance driven" for a quantity that is not the distance driven.
 *
 * `app.post_rental_distance_charge` posts the `actual` line with
 * `quantity = public.rental_billable_distance(...)`, which is
 * `actual − allowance` floored at zero. On the owner's acceptance reference,
 * RNT-2026-00067, that is 200 km against 1,400 km driven. The label said
 * "Distance driven" and the figure beside it was the excess.
 *
 * THE ACCEPTANCE REFERENCE, in full:
 *
 *   odometer out      34,600 km
 *   odometer in       36,000 km
 *   distance driven    1,400 km
 *   included            1,200 km
 *   excess                200 km
 *   agreed rate          $1.90 per km
 *   net                $380.00
 *   VAT                 $76.00
 *   gross              $456.00
 *
 * NOT ONE MONEY FIGURE IS RECOMPUTED HERE. The excess is the quantity that was
 * charged, the rate is the unit amount that was charged, and the three money
 * figures are the row's own. Only the odometer readings come from the rental,
 * and the allowance is derived as `driven − excess` so that this screen cannot
 * disagree with the engine about what the allowance was.
 */
import { describe, expect, it } from 'vitest'

import { chargeReviewCategoryLabel, explainChargeReviewRow } from './charge-review'
import type { RentalChargeReviewRow } from '@/types/database'

const OPTIONS = {
  currency: 'USD',
  locale: 'en-US',
  timeZone: 'UTC',
  distance: { pickupOdometer: 34_600, returnOdometer: 36_000, unit: 'km' },
}

const ACTUAL: RentalChargeReviewRow = {
  entry_id: 'line-distance',
  entry_kind: 'posted',
  proposal_id: null,
  line_item_id: 'line-distance',
  source: 'distance',
  kind: 'distance',
  status: 'posted',
  description: 'Distance: 200 km',
  quantity: '200',
  unit_amount_minor: 190,
  amount_minor: 38_000,
  tax_minor: 7_600,
  total_minor: 45_600,
  currency: 'USD',
  is_taxable: true,
  basis: { distance_role: 'actual', posted_at: '2026-12-20T11:40:00.000Z' },
  taxes: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 7_600 }],
  incident_id: null,
  occurred_at: '2026-12-20T11:40:00.000Z',
  decided_at: null,
  decided_by_name: null,
  decision_reason: null,
  is_adjusted: false,
  is_automatic: true,
}

const fact = (
  list: ReadonlyArray<{ readonly label: string; readonly value: string }>,
  label: string,
) => list.find((f) => f.label === label)?.value

describe('the label', () => {
  it('calls the actual-role charge Excess distance', () => {
    expect(chargeReviewCategoryLabel(ACTUAL)).toBe('Excess distance')
  })

  it('does not call the estimate an excess', () => {
    expect(
      chargeReviewCategoryLabel({
        ...ACTUAL,
        basis: { distance_role: 'estimate', posted_at: '2026-12-18T09:00:00.000Z' },
      }),
    ).toBe('Estimated distance')
  })

  it('does not call the reconciliation an excess either', () => {
    // Its quantity is the difference against the ESTIMATE, not the excess over
    // an allowance. Renaming it would replace one wrong label with another.
    expect(
      chargeReviewCategoryLabel({
        ...ACTUAL,
        basis: { distance_role: 'reconciliation', posted_at: '2026-12-20T11:40:00.000Z' },
      }),
    ).toBe('Distance against the estimate')
  })

  it('leaves every other category alone', () => {
    expect(chargeReviewCategoryLabel({ ...ACTUAL, source: 'late_return' })).toBe('Late return')
    expect(chargeReviewCategoryLabel({ ...ACTUAL, source: 'damage_assessment' })).toBe('Damage')
  })
})

describe('the calculation the owner asked to see', () => {
  const explanation = explainChargeReviewRow(ACTUAL, OPTIONS)

  it('shows both odometer readings and the distance actually driven', () => {
    expect(fact(explanation.facts, 'Odometer out')).toBe('34,600 km')
    expect(fact(explanation.facts, 'Odometer in')).toBe('36,000 km')
    expect(fact(explanation.facts, 'Distance driven')).toBe('1,400 km')
  })

  it('shows the included allowance and the agreed rate', () => {
    expect(fact(explanation.policy, 'Included allowance')).toBe('1,200 km')
    expect(fact(explanation.policy, 'Agreed rate')).toBe('$1.90 per km')
  })

  it('shows the excess, the arithmetic, the tax and the total', () => {
    expect(fact(explanation.calculation, 'Excess distance')).toBe('200 km')
    expect(fact(explanation.calculation, 'Comes to')).toBe('200 × $1.90 = $380.00')
    expect(fact(explanation.calculation, 'Tax')).toBe('$76.00')
    expect(fact(explanation.calculation, 'Total')).toBe('$456.00')
  })

  it('says the charge posts itself, because an odometer reading is objective', () => {
    expect(explanation.note).toMatch(/excess distance is priced and posted at the return/i)
  })
})

describe('what it refuses to invent', () => {
  it('falls back to the short explanation with no odometer readings', () => {
    const explanation = explainChargeReviewRow(ACTUAL, {
      currency: 'USD',
      locale: 'en-US',
      timeZone: 'UTC',
    })
    expect(explanation.policy).toHaveLength(0)
    expect(fact(explanation.calculation, 'On the contract')).toBe('$380.00')
  })

  it('does not derive an allowance for an estimate line', () => {
    const explanation = explainChargeReviewRow(
      { ...ACTUAL, basis: { distance_role: 'estimate', posted_at: '2026-12-18T09:00:00.000Z' } },
      OPTIONS,
    )
    expect(explanation.policy).toHaveLength(0)
    expect(fact(explanation.calculation, 'On the contract')).toBe('$380.00')
  })

  it('reports the allowance the posted charge implies, not one it recomputed', () => {
    /*
     * A rental with no allowance at all charges every kilometre driven, so
     * the excess IS the distance driven and the allowance is zero. Deriving
     * it as `driven − excess` gets that right without knowing the rule.
     */
    const everyKilometre = { ...ACTUAL, quantity: '1400', amount_minor: 266_000 }
    const explanation = explainChargeReviewRow(everyKilometre, OPTIONS)
    expect(fact(explanation.policy, 'Included allowance')).toBe('0 km')
    expect(fact(explanation.calculation, 'Excess distance')).toBe('1,400 km')
  })
})
