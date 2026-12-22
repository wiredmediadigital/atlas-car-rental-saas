export interface ParsedPhoneIdentity {
  isValid: boolean
  country: string | undefined
  number: string
}

export type PhoneIdentityParser = (
  rawPhone: string,
  countryCode: string,
) => ParsedPhoneIdentity | null

/** Returns canonical identity only when the selected ISO country matches. */
export function normalizePhoneIdentity(
  rawPhone: string,
  countryCode: string,
  parse: PhoneIdentityParser,
): { phoneCountryCode: string; phoneE164: string } | null {
  const raw = rawPhone.trim()
  const country = countryCode.trim().toUpperCase()
  if (!raw || !/^[A-Z]{2}$/.test(country)) return null
  const parsed = parse(raw, country)
  if (
    !parsed?.isValid ||
    parsed.country !== country ||
    !/^\+[1-9][0-9]{1,14}$/.test(parsed.number)
  ) {
    return null
  }
  return { phoneCountryCode: country, phoneE164: parsed.number }
}
