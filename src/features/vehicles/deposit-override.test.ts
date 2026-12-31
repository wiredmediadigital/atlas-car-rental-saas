import { describe, expect, it } from 'vitest'

import { toRow } from './api'
import { buildVehicleSchema, emptyVehicleForm } from './schemas'

/**
 * RD-2, section 6.4. The one rule that makes per-vehicle deposit overrides
 * work, tested where it is actually decided.
 *
 * A BLANK BOX MEANS INHERIT AND MUST NOT BECOME ZERO. If any step of this
 * path -- the schema transform, the row mapping, the form seeding -- folds an
 * empty string into 0, then every vehicle that inherits its deposit silently
 * becomes a vehicle that requires none, and it happens on the next unrelated
 * edit rather than at a moment anybody would connect to deposits.
 */
const schema = buildVehicleSchema('EUR')

function parse(depositOverride: string) {
  const result = schema.safeParse({
    ...emptyVehicleForm('EUR'),
    make: 'Test',
    model: 'Car',
    registrationPlate: 'DEP-0001',
    odometer: '1000',
    dailyRate: '50',
    depositOverride,
  })
  return result
}

describe('the vehicle deposit override', () => {
  it('reads a blank box as inherit, which is null and not zero', () => {
    const result = parse('')

    expect(result.success).toBe(true)
    expect(result.success && result.data.depositOverride).toBeNull()
  })

  it('reads whitespace as inherit too', () => {
    const result = parse('   ')

    expect(result.success).toBe(true)
    expect(result.success && result.data.depositOverride).toBeNull()
  })

  it('reads an explicit zero as zero, which is a different statement', () => {
    const result = parse('0')

    expect(result.success).toBe(true)
    expect(result.success && result.data.depositOverride).toBe(0)
  })

  it('reads an amount in minor units', () => {
    const result = parse('750')

    expect(result.success && result.data.depositOverride).toBe(75_000)
  })

  it('reads a decimal amount', () => {
    const result = parse('750.50')

    expect(result.success && result.data.depositOverride).toBe(75_050)
  })

  it('refuses a negative deposit', () => {
    expect(parse('-1').success).toBe(false)
  })

  it('refuses an unreadable amount rather than treating it as inherit', () => {
    // The dangerous failure mode: silently falling back to null or 0.
    expect(parse('abc').success).toBe(false)
  })

  it('carries null through to the row the save sends', () => {
    const result = parse('')
    expect(result.success).toBe(true)
    if (!result.success) return

    expect(toRow(result.data).deposit_minor).toBeNull()
  })

  it('carries an explicit zero through to the row the save sends', () => {
    const result = parse('0')
    expect(result.success).toBe(true)
    if (!result.success) return

    expect(toRow(result.data).deposit_minor).toBe(0)
  })

  it('carries an amount through to the row the save sends', () => {
    const result = parse('1000')
    expect(result.success).toBe(true)
    if (!result.success) return

    expect(toRow(result.data).deposit_minor).toBe(100_000)
  })
})
