import { Badge } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import type { DistancePosition } from '../distance-pricing'

export interface DistanceSummaryProps {
  position: DistancePosition
  locale: string
  currency: string
  /** Shown on a quote; omitted where the figure is already a posted charge. */
  showCaveat?: boolean
}

/**
 * What the distance is going to cost, and how sure anyone is about it.
 *
 * THE ONE THING THIS MUST NOT DO is let an estimate read as a price. A
 * usage-based hire has no final total until the vehicle comes back, and a
 * screen that prints a confident figure next to the word "Total" has told the
 * customer something that is not true. So there are three states and they look
 * different:
 *
 *   UNKNOWN      nobody said how far. The charge is not zero, it is unknown,
 *                and saying zero would be the worst of the three.
 *   ESTIMATED    somebody guessed. Shown, badged, and never added to a line.
 *   CHARGED      the odometer settled it. This one is money.
 *
 * Nothing here is rendered for a daily hire with unlimited distance, where
 * there is no second question to answer and a panel about it would only teach
 * people to ignore panels.
 */
export function DistanceSummary({
  position,
  locale,
  currency,
  showCaveat = false,
}: DistanceSummaryProps) {
  if (!position.isUsageBased) return null

  const cash = (minor: number) => formatMoney(minor, currency, { locale })
  const unit = position.unit
  const settled = position.actualDistance !== null

  return (
    <div className="border-line space-y-2 rounded-md border px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ink text-[0.8125rem] font-medium">Distance</span>
        {position.isUnknown ? (
          <Badge tone="neutral">Not yet known</Badge>
        ) : settled ? (
          <Badge tone="positive">From the odometer</Badge>
        ) : (
          <Badge tone="caution">Estimate</Badge>
        )}
      </div>

      {position.isUnknown ? (
        <p className="text-ink-subtle text-[0.75rem]">
          This hire is charged by the {unit} at {cash(position.rateMinor)} per {unit}
          {position.allowance > 0
            ? `, after ${position.allowance} ${unit} included in the price`
            : ''}
          . Nobody has said how far the vehicle will go, so the distance charge is{' '}
          <strong>not yet known</strong> — it is not zero, and the total below does not include it.
        </p>
      ) : (
        <dl className="grid gap-x-4 gap-y-1 text-[0.75rem] sm:grid-cols-2">
          <div className="flex justify-between gap-2">
            <dt className="text-ink-subtle">
              {settled ? 'Distance driven' : 'Estimated distance'}
            </dt>
            <dd data-numeric="">
              {position.actualDistance ?? position.billableDistance + position.allowance} {unit}
            </dd>
          </div>
          {position.allowance > 0 ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-subtle">Included</dt>
              <dd data-numeric="">
                {position.allowance} {unit}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-ink-subtle">Charged for</dt>
            <dd data-numeric="">
              {position.billableDistance} {unit}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-subtle">Rate</dt>
            <dd data-numeric="">
              {cash(position.rateMinor)}/{unit}
            </dd>
          </div>
          <div className="text-ink flex justify-between gap-2 font-medium sm:col-span-2">
            <dt>{settled ? 'Distance charge' : 'Estimated distance charge'}</dt>
            <dd data-numeric="">{cash(position.chargeMinor)}</dd>
          </div>
        </dl>
      )}

      {showCaveat && !settled ? (
        <p className="text-ink-subtle text-[0.6875rem]">
          Worked out from the odometer when the vehicle comes back. The figure above is not a
          guaranteed final price, and nothing is charged for distance until the return is recorded.
        </p>
      ) : null}
    </div>
  )
}
