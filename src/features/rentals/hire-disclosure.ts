import { formatMoney, type CurrencyCode } from '@/lib/money/money'

// Never divide a fixed amount by the amended duration. Only a matching
// daily contract and its original unit-price line establish a daily rate.
export function dailyHireDisclosure(
  presentation: string | undefined,
  currency: CurrencyCode,
  line: {
    kind?: string | null
    quantity?: number | null
    unit_amount_minor?: number | null
    amount_minor?: number | null
  },
  rental: { billable_days?: number | null; daily_rate_minor?: number | null },
  model?: string | null,
): string | null {
  const rate = line.unit_amount_minor
  const days = line.quantity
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
