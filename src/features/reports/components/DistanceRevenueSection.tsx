import { Card, CardBody, CardHeader, EmptyState, Spinner } from '@/components/ui'
import { Gauge } from 'lucide-react'

import { formatMoney } from '@/lib/money/money'
import type { ReportDistanceRevenueRow } from '@/types/database'

/**
 * What each vehicle earned from distance.
 *
 * WHY IT IS NOT A COLUMN ON THE FLEET TABLE. Fleet revenue is measured from
 * payments, which is the right basis for cash and cannot be split by what was
 * charged: a payment carries an amount, not a reason. This comes from the
 * charge ledger, which is the only place that knows. Putting the two side by
 * side in one table would invite somebody to subtract them, and they are not
 * the same kind of figure.
 *
 * COUNTED ONCE. A hire billed up front carries an estimated distance charge
 * and, after return, a reconciliation for the difference. They are two rows of
 * one charge; the figure below is their sum, never the estimate added to a
 * full actual charge.
 *
 * Only vehicles with contracts in the period appear — a vehicle hired by the
 * day has no distance revenue and a row of noughts for it would say nothing.
 */

export interface DistanceRevenueSectionProps {
  readonly rows: readonly ReportDistanceRevenueRow[]
  readonly isLoading: boolean
}

export function DistanceRevenueSection({ rows, isLoading }: DistanceRevenueSectionProps) {
  const earning = rows.filter((row) => row.distance_revenue_minor !== 0)

  return (
    <Card>
      <CardHeader
        title="Charged for distance"
        description="What each vehicle was charged out for on distance driven, read from the charge ledger. These are charges raised, paid or not — a different basis from the cash figures on the Business tab, and the two must not be added together."
      />
      <CardBody>
        {isLoading ? <Spinner label="Loading distance revenue" /> : null}

        {!isLoading && earning.length === 0 ? (
          <EmptyState
            icon={Gauge}
            title="Nothing was charged for distance"
            description="No hire in this period was priced on a rate per unit of distance."
          />
        ) : null}

        {earning.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="text-ink-subtle text-left">
              <tr>
                <th className="py-2 font-medium">Vehicle</th>
                <th className="py-2 text-right font-medium">Distance billed</th>
                <th className="py-2 text-right font-medium">Charged for distance</th>
                <th className="py-2 text-right font-medium">Hire charges</th>
                <th className="py-2 text-right font-medium">Contracts</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {earning.map((row) => (
                <tr key={`${row.vehicle_id}-${row.currency}`}>
                  <td className="py-2">
                    <span className="font-medium">{row.registration_plate}</span>{' '}
                    <span className="text-ink-subtle">
                      {row.make} {row.model}
                    </span>
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {row.billed_units} {row.distance_unit}
                  </td>
                  <td className="py-2 text-right font-medium tabular-nums">
                    {formatMoney(row.distance_revenue_minor, row.currency)}
                  </td>
                  <td className="text-ink-subtle py-2 text-right tabular-nums">
                    {formatMoney(row.hire_revenue_minor, row.currency)}
                  </td>
                  <td className="text-ink-subtle py-2 text-right tabular-nums">
                    {row.contracts}
                    {row.upfront_contracts > 0 ? ` (${row.upfront_contracts} billed up front)` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {earning.some((row) => row.upfront_contracts > 0) ? (
          <p className="text-ink-subtle pt-3 text-sm">
            A hire billed up front is charged an estimate and settled at return. Both are part of
            one charge, and the figure above counts them once.
          </p>
        ) : null}
      </CardBody>
    </Card>
  )
}
