import { formatMoney, type CurrencyCode } from '@/lib/money/money'

/**
 * Never divide a fixed amount by the amended duration. Only a matching daily
 * contract and its original unit-price line establish a daily rate.
 *
 * QUANTITY IS SOMETIMES A STRING, AND THAT USED TO SILENCE THIS FUNCTION.
 * `quantity` is a Postgres numeric, so it reaches the browser as a string
 * whenever it will not round-trip as a JS number — which is why `InvoiceLine`
 * types it `number | string | null`. This function declared it `number | null`.
 * The compiler caught the mismatch when the two branches were integrated, but
 * the runtime consequence was the quieter half: a string `days` fails
 * `days !== rental.billable_days` on type alone, so the function returned null
 * and the agreed daily rate silently did not print — the exact defect it exists
 * to fix. The value is coerced once, here, and every comparison below stays
 * strict so a malformed quantity still disqualifies the disclosure.
 */
function finiteNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function dailyHireDisclosure(
  presentation: string | undefined,
  currency: CurrencyCode,
  line: {
    kind?: string | null
    quantity?: number | string | null
    unit_amount_minor?: number | null
    amount_minor?: number | null
  },
  rental: { billable_days?: number | null; daily_rate_minor?: number | null },
  model?: string | null,
): string | null {
  const rate = line.unit_amount_minor
  const days = finiteNumber(line.quantity)
  if (
    presentation !== 'hire-unit-v1' ||
    model !== 'daily' ||
    line.kind !== 'base_rental' ||
    days == null ||
    days <= 0 ||
    days !== rental.billable_days ||
    rate == null ||
    rate < 0 ||
    rate !== rental.daily_rate_minor ||
    days * rate !== line.amount_minor
  )
    return null
  return `${days} ${days === 1 ? 'day' : 'days'} × ${formatMoney(rate, currency)} = ${formatMoney(line.amount_minor, currency)}`
}
