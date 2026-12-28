import { Link } from 'react-router-dom'

import { vehicleDetailPath } from '@/app/routes/paths'
import { SkeletonTable } from '@/components/ui'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { disposalMethodLabel } from '@/features/vehicles/components/VehicleRetirement'
import type { ReportVehicleDisposalRow } from '@/types/database'

/**
 * F-9: the vehicles that left the fleet in this period.
 *
 * THE COLUMN THAT HAS TO BE READ CAREFULLY is the last money one. It is
 * proceeds less the acquisition price, and it is nothing more than the
 * difference between two figures the agency recorded. It is NOT a gain, NOT a
 * loss, and no depreciation has been applied to either side — a car bought for
 * 18,000 and sold three years later for 11,000 shows −7,000 here, and whether
 * that is a loss depends on a book value this product deliberately does not
 * keep.
 *
 * The difference is empty rather than guessed whenever the two figures are in
 * different currencies or either is missing. Converting them would need an
 * exchange rate on the day, which nothing here has.
 */

export interface VehicleDisposalsTableProps {
  rows: readonly ReportVehicleDisposalRow[]
  locale: string
  timeZone: string
  isLoading?: boolean
}

export function VehicleDisposalsTable({
  rows,
  locale,
  timeZone,
  isLoading = false,
}: VehicleDisposalsTableProps) {
  if (isLoading) {
    return (
      <div className="p-4">
        <SkeletonTable rows={3} />
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <p className="text-ink-subtle px-4 py-6 text-center text-[0.8125rem]">
        No vehicle left the fleet in this period.
      </p>
    )
  }

  const day = (iso: string) => formatDate(new Date(iso), { locale, timeZone })

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[52rem] text-[0.8125rem]">
        <caption className="sr-only">
          Vehicles retired in this period, what the agency received and what each had cost to
          acquire.
        </caption>
        <thead>
          <tr className="text-ink-subtle border-line border-b text-left text-[0.75rem]">
            <th scope="col" className="px-3 py-2 font-medium">
              Vehicle
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              How it left
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              When
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Held for
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Proceeds
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Cost to acquire
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Difference
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.map((row) => (
            <tr key={row.disposal_id}>
              <td className="px-3 py-2">
                <Link to={vehicleDetailPath(row.vehicle_id)} className="hover:underline">
                  {row.registration_plate}
                </Link>
                <span className="text-ink-subtle block text-[0.6875rem]">
                  {row.make} {row.model}
                  {row.model_year ? ` · ${row.model_year}` : ''}
                </span>
              </td>
              <td className="px-3 py-2">
                {disposalMethodLabel(row.method)}
                {row.counterparty ? (
                  <span className="text-ink-subtle block text-[0.6875rem]">{row.counterparty}</span>
                ) : null}
              </td>
              <td className="px-3 py-2">
                {day(row.disposed_on)}
                {row.recorded_by_name ? (
                  <span className="text-ink-subtle block text-[0.6875rem]">
                    recorded by {row.recorded_by_name}
                  </span>
                ) : null}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {row.days_held === null ? '—' : `${row.days_held} days`}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {row.proceeds_minor === null
                  ? '—'
                  : formatMoney(row.proceeds_minor, row.proceeds_currency ?? 'USD', { locale })}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {row.acquisition_price_minor === null
                  ? '—'
                  : formatMoney(row.acquisition_price_minor, row.acquisition_currency ?? 'USD', {
                      locale,
                    })}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right font-medium tabular-nums">
                {row.proceeds_less_acquisition_minor === null ? (
                  <span className="text-ink-subtle" title="The two figures are not comparable.">
                    —
                  </span>
                ) : (
                  formatMoney(row.proceeds_less_acquisition_minor, row.proceeds_currency ?? 'USD', {
                    locale,
                  })
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
