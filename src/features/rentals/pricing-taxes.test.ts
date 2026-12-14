import { describe, expect, it } from 'vitest'

import { quoteFromLinesWithTaxes } from './pricing'

describe('tax display facts for a new rental quote', () => {
  it('keeps each selected tax name, rate and rounded amount separate', () => {
    const quote = quoteFromLinesWithTaxes(
      [
        {
          kind: 'base_rental',
          description: 'Hire',
          quantity: 1,
          unitAmountMinor: 10_000,
          amountMinor: 10_000,
          isTaxable: true,
          taxIds: ['gst', 'vat'],
        },
      ],
      'USD',
      [
        { taxId: 'gst', displayName: 'GST1', ratePpm: 99_750 },
        { taxId: 'vat', displayName: 'VAT', ratePpm: 200_000 },
      ],
    )
    expect(quote.taxBreakdown).toEqual([
      { taxId: 'gst', displayName: 'GST1', ratePpm: 99_750, amountMinor: 998 },
      { taxId: 'vat', displayName: 'VAT', ratePpm: 200_000, amountMinor: 2_000 },
    ])
    expect(quote.taxMinor).toBe(2_998)
    expect(quote.totalMinor).toBe(12_998)
  })
})
