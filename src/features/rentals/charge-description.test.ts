import { describe, expect, it } from 'vitest'

import { describeChargeLine, describeDistanceCharge } from './charge-description'

const distance = (description: string, rateMinor: number) => ({
  kind: 'distance',
  description,
  unit_amount_minor: rateMinor,
})

describe('the charge the owner reported', () => {
  it('writes the rate as money rather than as minor units', () => {
    // UAT P3 renames the actual-role line at the same time: a legacy sentence
    // with no prefix is an `actual` line, and its quantity is the excess.
    expect(describeChargeLine(distance('300 km at 190 per km', 190), 'USD')).toBe(
      'Excess distance: 300 km at $1.90 per km',
    )
  })

  it('does the same for the estimate posted with the contract', () => {
    expect(
      describeChargeLine(
        distance('Estimated distance: 900 km at 190 per km (reconciled at return)', 190),
        'USD',
      ),
    ).toBe('Estimated distance: 900 km at $1.90 per km (reconciled at return)')
  })

  it('composes the sentence for a line posted after the migration', () => {
    expect(describeChargeLine(distance('Distance: 300 km', 190), 'USD')).toBe(
      'Excess distance: 300 km at $1.90 per km',
    )
    expect(
      describeChargeLine(distance('Estimated distance: 900 km (reconciled at return)', 190), 'USD'),
    ).toBe('Estimated distance: 900 km at $1.90 per km (reconciled at return)')
  })
})

describe('every rate the directive named', () => {
  const cases: ReadonlyArray<readonly [number, string]> = [
    [35, '$0.35'],
    [75, '$0.75'],
    [109, '$1.09'],
    [190, '$1.90'],
    [195, '$1.95'],
    [1000, '$10.00'],
  ]

  for (const [minor, shown] of cases) {
    it(`writes ${minor} minor units as ${shown}`, () => {
      expect(describeChargeLine(distance(`300 km at ${minor} per km`, minor), 'USD')).toBe(
        `Excess distance: 300 km at ${shown} per km`,
      )
    })
  }
})

describe('agencies that are not American and do not use kilometres', () => {
  it('keeps the agency’s own distance unit', () => {
    expect(describeChargeLine(distance('120 mi at 250 per mi', 250), 'USD')).toBe(
      'Excess distance: 120 mi at $2.50 per mi',
    )
  })

  it('writes a currency with no minor unit without inventing decimals', () => {
    // JPY has no subdivision: 190 is ¥190, not ¥1.90.
    expect(describeChargeLine(distance('300 km at 190 per km', 190), 'JPY')).toBe(
      'Excess distance: 300 km at ¥190 per km',
    )
  })

  it('writes a currency with three decimals at three decimals', () => {
    // KWD is subdivided into 1,000 fils.
    const written = describeChargeLine(distance('300 km at 1900 per km', 1900), 'KWD')
    expect(written).toContain('Excess distance: 300 km at ')
    expect(written).toContain('1.900')
    expect(written).toContain(' per km')
  })

  it('writes euros as euros', () => {
    expect(describeChargeLine(distance('300 km at 190 per km', 190), 'EUR')).toContain('€1.90')
  })
})

describe('what it refuses to touch', () => {
  it('leaves a charge that is not a distance charge exactly as it is', () => {
    expect(
      describeChargeLine(
        {
          kind: 'base_rental',
          description: '3 days of hire',

          unit_amount_minor: 7500,
        },
        'USD',
      ),
    ).toBe('3 days of hire')
  })

  it('leaves a distance line with no rate alone', () => {
    expect(describeChargeLine(distance('Distance waived', 0), 'USD')).toBe('Distance waived')
    expect(
      describeChargeLine(
        { kind: 'distance', description: 'Goodwill', unit_amount_minor: null },
        'USD',
      ),
    ).toBe('Goodwill')
  })

  it('leaves a description it cannot parse alone', () => {
    expect(
      describeChargeLine(
        {
          kind: 'distance',
          description: 'Agreed with the customer',

          unit_amount_minor: 190,
        },
        'USD',
      ),
    ).toBe('Agreed with the customer')
  })

  it('refuses to rewrite a number that is not this line’s rate', () => {
    // 250 is not what this line charges. Rewriting it as $1.90 would turn a
    // sentence that is merely odd into one that is false.
    expect(describeChargeLine(distance('300 km at 250 per km', 190), 'USD')).toBe(
      '300 km at 250 per km',
    )
  })

  it('leaves the estimate and the reconciliation lines named as they were', () => {
    // UAT P3 renames only the line whose quantity is mileage beyond the
    // allowance. The estimate carries the estimate, and the reconciliation
    // carries the difference against it; neither is an excess.
    expect(
      describeChargeLine(distance('Estimated distance: 900 km (reconciled at return)', 190), 'USD'),
    ).toBe('Estimated distance: 900 km at $1.90 per km (reconciled at return)')
    expect(
      describeChargeLine(
        distance('Distance over the estimate: 200 km driven against 900 km estimated', 190),
        'USD',
      ),
    ).toBe('Distance over the estimate: 200 km at $1.90 per km driven against 900 km estimated')
  })

  it('passes a null or empty description straight through', () => {
    expect(
      describeChargeLine({ kind: 'distance', description: null, unit_amount_minor: 190 }, 'USD'),
    ).toBeNull()
    expect(
      describeChargeLine({ kind: 'distance', description: '', unit_amount_minor: 190 }, 'USD'),
    ).toBe('')
  })
})

describe('composing one from the pieces', () => {
  it('writes the sentence the posting functions describe', () => {
    expect(
      describeDistanceCharge({ quantity: 300, unit: 'km', rateMinor: 190, currency: 'USD' }),
    ).toBe('300 km at $1.90 per km')
  })

  it('carries a prefix and a suffix through', () => {
    expect(
      describeDistanceCharge({
        quantity: 900,
        unit: 'mi',
        rateMinor: 109,
        currency: 'USD',
        prefix: 'Estimated distance: ',
        suffix: ' (reconciled at return)',
      }),
    ).toBe('Estimated distance: 900 mi at $1.09 per mi (reconciled at return)')
  })
})
