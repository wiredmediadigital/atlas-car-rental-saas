import { Link } from 'react-router-dom'

import { vehicleDetailPath } from '@/app/routes/paths'
import { SkeletonTable } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { ReportFleetAvailabilityRow } from '@/types/database'

import { formatBps, formatDays } from '../domain'

/**
 * F-6 and F-7: how much of the time a car could have earned, and what kept it
 * off the road.
 *
 * TWO UTILISATION FIGURES, AND THEY ARE BOTH TRUE. The first divides days on
 * hire by days the vehicle existed. The second divides them by days it could
 * actually have been hired — the same denominator less the days it spent in
 * the workshop. A car off the road for nine days of a thirty-day month was
 * available for twenty-one, and an agency judging a vehicle on the first
 * figure alone is judging it for the time somebody else had it on a ramp.
 *
 * WHAT THE DOWNTIME IS. Maintenance that actually started, from
 * `maintenance_records.actual_start`, with overlapping jobs on one vehicle
 * merged. Work merely scheduled is not counted: a job in the diary is not a
 * car in the workshop.
 *
 * WHAT IT IS NOT. It does not include off-road time. `vehicles.off_road_at`
 * records when a vehicle went off the road and nothing records when it came
 * back, so a history of off-road periods does not exist — and inventing one
 * would be worse than leaving the figure honest and saying so.
 *
 * AND WHAT THE CAR COST TO BUY, which completes F-8's comparison: revenue,
 * direct expenses and financing are in the performance table above, and the
 * acquisition price is here. It is deliberately NOT a column beside three
 * months of revenue — it is a lifetime figure, and putting it next to a period
 * one invites exactly the subtraction nobody should make.
 *
 * COST IS WHAT WAS SPENT. The expenses an agency recorded against the work,
 * beside the estimate it recorded when the job was raised. They are shown in
 * separate columns and never added together: one is money, the other is a
 * guess made before the work started.
 */

export interface FleetAvailabilityTableProps {
  rows: readonly ReportFleetAvailabilityRow[]
  locale: string
  isLoading?: boolean
}

const days = (value: number | string, locale: string) => formatDays(Number(value), locale)

export function FleetAvailabilityTable({
  rows,
  locale,
  isLoading = false,
}: FleetAvailabilityTableProps) {
  if (isLoading) {
    return (
      <div className="hidden lg:block">
        <SkeletonTable rows={6} />
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <p className="text-ink-subtle px-4 py-6 text-center text-[0.8125rem]">
        No vehicle was in service during this period.
      </p>
    )
  }

  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[64rem] text-[0.8125rem]">
        <caption className="sr-only">
          What each vehicle cost to buy, the days it spent in service, on hire and in the workshop,
          its utilisation against both denominators, and what its maintenance cost.
        </caption>
        <thead>
          <tr className="text-ink-subtle border-line border-b text-left text-[0.75rem]">
            <th scope="col" className="px-3 py-2 font-medium">
              Vehicle
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Cost to buy
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              In service
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              On hire
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              In the workshop
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Could have earned
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Utilised (calendar)
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Utilised (available)
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Maintenance spent
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Estimated
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.map((row) => (
            <tr key={row.vehicle_id}>
              <td className="px-3 py-2">
                <Link to={vehicleDetailPath(row.vehicle_id)} className="hover:underline">
                  {row.registration_plate}
                </Link>
                <span className="text-ink-subtle block text-[0.6875rem]">
                  {row.make} {row.model}
                  {row.archived_at ? ' · retired' : ''}
                </span>
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {row.acquisition_price_minor === null
                  ? '—'
                  : formatMoney(
                      row.acquisition_price_minor,
                      row.acquisition_currency ?? row.currency,
                      { locale },
                    )}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {days(row.in_service_days, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {days(row.rented_days, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {Number(row.maintenance_days) === 0 ? (
                  <span className="text-ink-subtle">—</span>
                ) : (
                  <>
                    {days(row.maintenance_days, locale)}
                    <span className="text-ink-subtle block text-[0.6875rem]">
                      {row.maintenance_jobs} job{row.maintenance_jobs === 1 ? '' : 's'}
                    </span>
                  </>
                )}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {days(row.available_days, locale)}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {formatBps(row.calendar_utilisation_bps, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right font-medium tabular-nums">
                {formatBps(row.available_utilisation_bps, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {row.maintenance_cost_minor === 0
                  ? '—'
                  : formatMoney(row.maintenance_cost_minor, row.currency, { locale })}
              </td>
              <td data-numeric="" className="text-ink-subtle px-3 py-2 text-right tabular-nums">
                {row.maintenance_estimate_minor === 0
                  ? '—'
                  : formatMoney(row.maintenance_estimate_minor, row.currency, { locale })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The same figures on a phone, where nine columns do not fit. */
export function FleetAvailabilityCardList({
  rows,
  locale,
  isLoading = false,
}: FleetAvailabilityTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 p-4 lg:hidden">
        <SkeletonTable rows={4} />
      </div>
    )
  }

  if (rows.length === 0) return null

  return (
    <ul className="divide-line divide-y lg:hidden">
      {rows.map((row) => (
        <li key={row.vehicle_id} className="space-y-1.5 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <Link
              to={vehicleDetailPath(row.vehicle_id)}
              className="text-[0.8125rem] font-medium hover:underline"
            >
              {row.registration_plate}
            </Link>
            <span data-numeric="" className="text-[0.8125rem] font-medium tabular-nums">
              {formatBps(row.available_utilisation_bps, locale)}
            </span>
          </div>
          <p className="text-ink-subtle text-[0.75rem]">
            {days(row.rented_days, locale)} on hire of {days(row.available_days, locale)} it could
            have earned
            {Number(row.maintenance_days) > 0
              ? ` · ${days(row.maintenance_days, locale)} in the workshop`
              : ''}
          </p>
          {row.maintenance_cost_minor > 0 ? (
            <p className="text-ink-subtle text-[0.75rem]">
              Maintenance {formatMoney(row.maintenance_cost_minor, row.currency, { locale })}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
