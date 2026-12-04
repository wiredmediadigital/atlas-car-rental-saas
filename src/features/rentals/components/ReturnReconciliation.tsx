import { Spinner } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { RentalDistanceReconciliationRow } from '@/types/database'

/**
 * What recording this return reading would do to the money.
 *
 * Shown before the reading is saved, and updated as it is typed, because the
 * desk is about to tell a customer a number and ought to see it first. Every
 * figure comes from `public.rental_distance_reconciliation` — the same
 * arithmetic the posting trigger performs, asked of a reading that has not
 * been recorded yet, rather than a second implementation in the browser that
 * agrees most of the time.
 *
 * THE OUTSTANDING BALANCE IS SHOWN AND NEVER BLOCKS ANYTHING. A vehicle coming
 * back and a customer paying are two different events, and the one has never
 * depended on the other. The button underneath this panel stays live whatever
 * it says.
 */
export interface ReturnReconciliationProps {
  readonly data: RentalDistanceReconciliationRow | undefined
  readonly isPending: boolean
  readonly locale: string
}

function Row({
  label,
  children,
  strong = false,
}: {
  label: string
  children: React.ReactNode
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt
        className={
          strong ? 'text-ink text-[0.8125rem] font-medium' : 'text-ink-muted text-[0.75rem]'
        }
      >
        {label}
      </dt>
      <dd
        className={
          strong
            ? 'text-ink text-[0.875rem] font-medium tabular-nums'
            : 'text-ink text-[0.8125rem] tabular-nums'
        }
        data-numeric=""
      >
        {children}
      </dd>
    </div>
  )
}

export function ReturnReconciliation({ data, isPending, locale }: ReturnReconciliationProps) {
  if (isPending) {
    return (
      <div className="border-line text-ink-muted flex items-center gap-2 rounded-md border px-3 py-2.5 text-[0.75rem]">
        <Spinner />
        Working out what this reading comes to…
      </div>
    )
  }

  // Nothing to reconcile: a daily hire prices no distance at all, and there is
  // no arithmetic to show somebody.
  if (!data || data.pricing_model === 'daily') return null
  if (data.actual_distance === null || data.adjustment_minor === null) return null

  const money = (minor: number) => formatMoney(minor, data.currency, { locale })
  const unit = data.distance_unit
  const estimated = data.estimated_distance ?? 0
  const adjustment = data.total_adjustment_minor ?? 0
  const billedUpFront = data.distance_billing === 'upfront_estimate'
  const owing = data.balance_after_minor

  return (
    <div className="border-line bg-surface-muted space-y-3 rounded-md border px-3 py-3">
      <p className="text-ink text-[0.8125rem] font-medium">What this return settles</p>

      <dl className="space-y-1">
        <Row label={`Odometer out (${unit})`}>
          {(data.pickup_odometer ?? 0).toLocaleString(locale)}
        </Row>
        <Row label={`Odometer in (${unit})`}>
          {(data.return_odometer ?? 0).toLocaleString(locale)}
        </Row>
        <Row label={`Distance driven (${unit})`}>{data.actual_distance.toLocaleString(locale)}</Row>
        {billedUpFront ? (
          <>
            <Row label={`Distance estimated (${unit})`}>{estimated.toLocaleString(locale)}</Row>
            <Row label={`Difference (${unit})`}>
              {(data.distance_difference ?? 0) > 0 ? '+' : ''}
              {(data.distance_difference ?? 0).toLocaleString(locale)}
            </Row>
          </>
        ) : null}
        {data.allowance > 0 ? (
          <Row label={`Included in the hire (${unit})`}>
            {data.allowance.toLocaleString(locale)}
          </Row>
        ) : null}
        <Row label={`Agreed rate (per ${unit})`}>{money(data.distance_rate_minor)}</Row>
      </dl>

      <hr className="border-line" />

      <dl className="space-y-1">
        {billedUpFront ? (
          <Row label="Estimated distance already charged">{money(data.estimated_charge_minor)}</Row>
        ) : null}
        <Row label="Distance actually driven comes to">{money(data.actual_charge_minor ?? 0)}</Row>
        <Row label={adjustment >= 0 ? 'Additional charge' : 'Reduction'}>
          {money(data.adjustment_minor)}
        </Row>
        <Row label={(data.tax_adjustment_minor ?? 0) >= 0 ? 'Tax on it' : 'Tax correction'}>
          {money(data.tax_adjustment_minor ?? 0)}
        </Row>
        <Row label="Total change" strong>
          {money(adjustment)}
        </Row>
      </dl>

      <hr className="border-line" />

      <dl className="space-y-1">
        <Row label="Rental total before">{money(data.total_before_minor)}</Row>
        <Row label="Revised rental total" strong>
          {money(data.total_after_minor)}
        </Row>
        <Row label="Payments received">{money(data.payments_minor)}</Row>
        <Row label={owing < 0 ? 'Overpayment' : 'Outstanding balance'} strong>
          {money(Math.abs(owing))}
        </Row>
      </dl>

      <p className="text-ink-subtle text-[0.75rem]">
        {owing > 0
          ? 'The vehicle can be taken back now. The balance stays on the rental and can be collected afterwards.'
          : owing < 0
            ? 'The customer has paid more than the hire came to. Refund it or hold it on their account from the rental, once the return is recorded.'
            : 'Nothing is outstanding.'}
      </p>
    </div>
  )
}
