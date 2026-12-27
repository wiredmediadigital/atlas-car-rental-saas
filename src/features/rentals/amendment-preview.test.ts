import { expect, it } from 'vitest'
import {
  parseEarlyHandoverPreview as read,
  parseRentalExtensionPreview as extend,
} from './amendment-preview'
const start = '2030-01-02T09:00:00Z'
const end = '2030-01-05T09:00:00Z'
function component(display_name: string, taxable_base_minor: number, tax_minor: number) {
  return { display_name, tax_version_id: display_name, taxable_base_minor, tax_minor }
}
function products(days: number) {
  return [
    {
      description: 'Airport Delivery',
      amount_minor: 5000,
      pricing_basis: 'per_rental',
      taxes: null,
    },
    {
      description: 'Child Seat',
      amount_minor: 3000,
      pricing_basis: 'per_unit',
      taxes: [component('GST', 3000, 390)],
    },
    {
      description: 'Additional Driver',
      amount_minor: 3000,
      pricing_basis: 'per_rental',
      taxes: [component('GST', 3000, 390), component('VAT', 3000, 600)],
    },
    {
      description: 'Booster Seat',
      amount_minor: days * 500,
      pricing_basis: 'per_day',
      taxes: [component('VAT', days * 500, days * 100)],
    },
  ].map((p, i) => ({
    ...p,
    product_id: String(i),
    line_id: String(i),
    quantity: i === 1 ? 2 : 1,
    billable_days: days,
    unit_price_minor: [5000, 1500, 3000, 500][i],
  }))
}
function settlement(n: number) {
  return {
    rental_charges_minor: n,
    customer_credit_minor: 0,
    adjusted_obligation_minor: n,
    payments_minor: 0,
    outstanding_minor: n,
    available_customer_credit_minor: 0,
  }
}
function facts(vat: number) {
  return {
    total_tax_minor: 780 + vat,
    allocation_available: true,
    legacy: null,
    components: [component('GST', 6000, 780), component('VAT', vat * 5, vat)],
  }
}
function fixture(rate: number | null = null) {
  const base = rate === null ? 19500 : 4 * rate
  const vat = (base + 5000) / 5
  const gross = base + 13000 + 780 + vat
  return {
    quote_id: 'quote-' + String(rate),
    scheduled_start: start,
    scheduled_end: end,
    actual_handover_at: '2030-01-01T22:00:00Z',
    original_billable_days: 3,
    revised_billable_days: 4,
    original_total_minor: 37580,
    revised_total_minor: gross,
    financial_change_minor: gross - 37580,
    base_daily_rate_minor: rate,
    original_base_hire_minor: 19500,
    revised_base_hire_minor: base,
    original_subtotal_minor: 19500,
    revised_subtotal_minor: base,
    original_tax_minor: 5580,
    revised_tax_minor: 780 + vat,
    currency: 'USD',
    original_tax_facts: facts(4800),
    revised_tax_facts: facts(vat),
    original_optional_products: products(3),
    optional_products: products(4),
    original_settlement: settlement(37580),
    revised_settlement: settlement(gross),
    deposit_position: { held_minor: 0 },
    credit_note_tax_facts: [],
    current_invoice: null,
    invoice_guidance: null,
    protection_accepted: false,
  }
}

it('retains Airport Delivery through the four-day quote with the two tax identities', () => {
  const q = read(fixture(), null)
  expect([q.original_total_minor, q.revised_total_minor, q.financial_change_minor]).toEqual([
    37580, 38180, 600,
  ])
  expect(q.optional_products.map((p) => [p.amount_minor, p.taxes.map((t) => t.tax_minor)])).toEqual(
    [
      [5000, []],
      [3000, [390]],
      [3000, [390, 600]],
      [2000, [400]],
    ],
  )
  expect(q.revised_tax_facts.components.map((t) => t.tax_minor)).toEqual([780, 4900])
})
it('accepts an empty tax collection and binds the rate', () => {
  const q = fixture(10500)
  expect(
    read(
      { ...q, optional_products: q.optional_products.map((p) => ({ ...p, taxes: p.taxes ?? [] })) },
      10500,
    ).revised_total_minor,
  ).toBe(65180)
  expect(() => read(q, 10000)).toThrow()
})
it('refuses malformed product facts and inconsistent aggregate tax', () => {
  const q = fixture()
  for (const taxes of [{}, [{}], false, undefined, [{ tax_minor: '600' }]]) {
    expect(() =>
      read({ ...q, optional_products: [{ ...q.optional_products[2], taxes }] }, null),
    ).toThrow()
  }
  expect(() => read({ ...q, revised_tax_minor: 0 }, null)).toThrow()
})
it('validates extension products before rendering', () => {
  const q = {
    quote_id: 'extend',
    current_starts_at: start,
    current_ends_at: end,
    proposed_ends_at: '2030-01-06T09:00:00Z',
    additional_billable_days: 1,
    current_total_minor: 38180,
    revised_total_minor: 38680,
    additional_hire_minor: 0,
    additional_gross_minor: 500,
    additional_tax_facts: { total_tax_minor: 0, components: [] },
    currency: 'USD',
  }
  for (const taxes of [null, []])
    expect(
      extend({ ...q, additional_products: [{ ...products(1)[3], taxes }] }).additional_products[0]
        ?.taxes,
    ).toEqual([])
  expect(() => extend({ ...q, additional_products: [{ ...products(1)[3], taxes: 42 }] })).toThrow()
})

/*
 * The protection decision, as both previews now carry it.
 *
 * The totals above are untouched by any of this: a decision is a fact about
 * what the customer chose, not a line of money, and widening the field must not
 * move a single figure.
 */
it('reads a recorded protection decision straight off the quote', () => {
  for (const decision of ['accepted', 'declined', 'not_applicable', 'not_recorded'] as const) {
    expect(read({ ...fixture(), protection_decision: decision }, null).protection_decision).toBe(
      decision,
    )
  }
})

it('never turns the old derived boolean into a decline', () => {
  /*
   * `protection_accepted: false` meant "no protection line exists", which is
   * equally true of a rental nobody was offered cover on. The quote used to
   * print "declined" for it.
   */
  const q = read({ ...fixture(), protection_accepted: false }, null)
  expect(q.protection_decision).toBe('not_recorded')
  expect(q.protection_decision).not.toBe('declined')
  expect(read({ ...fixture(), protection_accepted: true }, null).protection_decision).toBe(
    'accepted',
  )
})

it('still parses a quote from a server that sends neither field', () => {
  const { protection_accepted: _dropped, ...withoutProtection } = fixture()
  const q = read(withoutProtection, null)
  expect(q.protection_decision).toBe('not_recorded')
  // And the money is exactly what it was.
  expect([q.original_total_minor, q.revised_total_minor, q.financial_change_minor]).toEqual([
    37580, 38180, 600,
  ])
})

it('refuses a protection decision that is not one of the four', () => {
  expect(() => read({ ...fixture(), protection_decision: 'maybe' }, null)).toThrow()
})

it('carries the decision through an extension without promoting it', () => {
  const q = {
    quote_id: 'extend',
    current_starts_at: start,
    current_ends_at: end,
    proposed_ends_at: '2030-01-06T09:00:00Z',
    additional_billable_days: 1,
    current_total_minor: 38180,
    revised_total_minor: 38680,
    additional_hire_minor: 0,
    additional_gross_minor: 500,
    additional_products: [],
    additional_tax_facts: { total_tax_minor: 0, components: [] },
    currency: 'USD',
  }
  expect(extend({ ...q, protection_decision: 'accepted' }).protection_decision).toBe('accepted')
  // A decline stays a decline across an extension; it is never promoted.
  expect(extend({ ...q, protection_decision: 'declined' }).protection_decision).toBe('declined')
  expect(extend({ ...q, protection_decision: 'not_applicable' }).protection_decision).toBe(
    'not_applicable',
  )
  expect(extend(q).protection_decision).toBe('not_recorded')
})
