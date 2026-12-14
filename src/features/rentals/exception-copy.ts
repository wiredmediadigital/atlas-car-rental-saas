import { formatMoney } from '@/lib/money/money'

export type FeeAdjustmentKind = 'cancellation' | 'no_show'

export const CANCELLATION_FEE_DIALOG_DESCRIPTION =
  "The cancellation fee is charged to the customer's account. Any payment exceeding the fee remains as customer credit, which can be refunded or retained on account."

export function feeAdjustmentLabel(kind: FeeAdjustmentKind, settled: boolean): string {
  const label = kind === 'cancellation' ? 'cancellation fee' : 'no-show fee'
  return `${settled ? 'Change' : 'Set'} ${label}`
}

function feeSummary(
  label: string,
  feeMinor: number,
  paidMinor: number,
  currency: string,
  balanceDueMinor?: number,
): string {
  const fee = Math.max(0, feeMinor)
  const paid = Math.max(0, paidMinor)
  const feeText = formatMoney(fee, currency)
  const paidText = formatMoney(paid, currency)

  if (fee === 0)
    return label === 'Cancellation fee' ? 'No cancellation fee applies.' : 'No no-show fee applies.'
  const due = balanceDueMinor === undefined ? fee - paid : balanceDueMinor
  if (due > 0 && paid === 0) {
    return `${label}: ${feeText}. No payment has been received. ${formatMoney(due, currency)} remains outstanding.`
  }
  if (due > 0) {
    return `${label}: ${feeText}. Customer paid: ${paidText}. ${formatMoney(due, currency)} remains outstanding.`
  }
  if (due === 0) {
    return `${label}: ${feeText}. The fee is fully covered by the customer's payment.`
  }
  return `${label}: ${feeText}. Customer paid: ${paidText}. ${formatMoney(Math.abs(due), currency)} remains as customer credit.`
}

export function cancellationFeeSummary(
  feeMinor: number,
  paidMinor: number,
  currency: string,
  balanceDueMinor?: number,
): string {
  return feeSummary('Cancellation fee', feeMinor, paidMinor, currency, balanceDueMinor)
}

export function noShowFeeSummary(
  feeMinor: number,
  paidMinor: number,
  currency: string,
  balanceDueMinor?: number,
): string {
  return feeSummary('No-show fee', feeMinor, paidMinor, currency, balanceDueMinor)
}
