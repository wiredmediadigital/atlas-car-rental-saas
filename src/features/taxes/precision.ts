/** The database rate scale: one unit fraction expressed in millionths. */
export const RATE_PPM_PER_PERCENT = 10_000

/**
 * Parse a percentage without using binary floating point. Four decimal places
 * are supported, which is exact at the ppm scale (and exceeds the B1 minimum
 * of three decimal places).
 */
export function parseTaxRatePpm(value: string): number | null {
  const normalized = value.trim().replace(/%$/, '').replace(',', '.')
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(normalized)
  if (!match) return null

  const whole = Number(match[1])
  const fraction = match[2] ?? ''
  const ppm = whole * RATE_PPM_PER_PERCENT + Number(fraction.padEnd(4, '0'))
  return Number.isSafeInteger(ppm) && ppm >= 0 && ppm <= 10_000_000 ? ppm : null
}

export function formatTaxRatePpm(ratePpm: number): string {
  if (!Number.isSafeInteger(ratePpm) || ratePpm < 0) return '—'
  return `${(ratePpm / RATE_PPM_PER_PERCENT).toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}%`
}
