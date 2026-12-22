import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'

import { isCountryCode } from '@/lib/i18n/regions'

export interface NormalisedPhoneE164 {
  readonly original: string
  readonly e164: string
  readonly countryCode: string
}

/** Parse only when an operator explicitly selected a country; never infer it for legacy data. */
export function normalisePhoneE164(value: string, countryCode: string): NormalisedPhoneE164 | null {
  const original = value.trim()
  const region = countryCode.trim().toUpperCase()
  if (!original || !isCountryCode(region)) return null

  const parsed = parsePhoneNumberFromString(original, region as CountryCode)
  if (!parsed?.isValid() || parsed.ext || parsed.country !== region) return null

  return { original, e164: parsed.number, countryCode: region }
}
