import { describe, expect, it } from 'vitest'
import { isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js'

import { normalizePhoneIdentity } from '../_shared/customer-phone-identity.ts'

const normalize = (rawPhone: string, countryCode: string) =>
  normalizePhoneIdentity(rawPhone, countryCode, (raw, country) => {
    if (!isSupportedCountry(country)) return null
    const parsed = parsePhoneNumberFromString(raw, country)
    return parsed === undefined
      ? null
      : { isValid: parsed.isValid(), country: parsed.country, number: parsed.number }
  })

describe('trusted phone identity normalization', () => {
  it('derives E.164 from the original number and selected country', () => {
    expect(normalize(' 06 12 34 56 78 ', 'fr')).toEqual({
      phoneCountryCode: 'FR',
      phoneE164: '+33612345678',
    })
  })

  it('rejects a valid E.164 number paired with another country', () => {
    expect(normalize('+33 6 12 34 56 78', 'US')).toBeNull()
  })

  it('rejects invalid phone data and malformed country choices', () => {
    expect(normalize('not a number', 'FR')).toBeNull()
    expect(normalize('202 555 0100', 'XX')).toBeNull()
    expect(normalize('', 'US')).toBeNull()
  })
})
