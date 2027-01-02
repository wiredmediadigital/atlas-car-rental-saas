import { SkeletonTable } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { ReportFleetByCategoryRow } from '@/types/database'

import { formatBps, formatDays } from '../domain'

/**
 * F-11. The fleet by the class an agency sells it as.
 *
 * WHERE THE FIGURES COME FROM. Not from here. `report_fleet_by_category` sums
 * the rows the per-vehicle reports above already produced for this window, so
 * a class total is the same arithmetic those tables show, grouped. Nothing on
 * this screen recalculates money, and that is why a category line and the
 * vehicle lines it covers cannot disagree.
 *
 * UTILISATION IS WEIGHTED, NOT AVERAGED. A class's figure is total days on
 * hire over total days in service across its vehicles -- not the mean of each
 * vehicle's percentage. The two differ whenever vehicles joined the fleet at
 * different times, and the mean flatters a class that bought a car last week.
 *
 * UNCATEGORIZED IS A LINE. An agency partway through classifying its fleet has
 * cars in no class, and leaving them out would make these rows quietly add up
 * to less than the fleet. It is shown last, named, and counted.
 *
 * A CLASS CARRIES NO PRICE. There are no rates here and there is no "category
 * daily rate" anywhere in the product: a vehicle's own pricing is the only
 * pricing. These are outcomes, not a rate card.
 */

export interface FleetByCategoryTableProps {
  rows: readonly ReportFleetByCategoryRow[]
  locale: string
  isLoading?: boolean
}

const days = (value: number | string, locale: string) => formatDays(Number(value), locale)

export const UNCATEGORIZED = 'Uncategorized'

export function FleetByCategoryTable({
  rows,
  locale,
  isLoading = false,
}: FleetByCategoryTableProps) {
  if (isLoading) {
    return (
      <div className="hidden lg:block">
        <SkeletonTable rows={4} />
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
      <table className="w-full min-w-[56rem] text-[0.8125rem]">
        <caption className="sr-only">
          Each rental category with the vehicles in it, the hires that started and the hires that
          finished in the period, the cash received against them, their operating contribution, the
          days they spent in service, on hire and in the workshop, and utilisation weighted by
          vehicle-days.
        </caption>
        <thead>
          <tr className="text-ink-subtle border-line border-b text-left text-[0.75rem]">
            <th scope="col" className="px-3 py-2 font-medium">
              Class
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Vehicles
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Hires started
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Hires completed
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Cash received
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Direct costs
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Operating contribution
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
              Utilised (calendar)
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Utilised (available)
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.map((row) => (
            <tr key={row.category_id ?? 'uncategorized'}>
              <td className="px-3 py-2">
                <span className={row.category_id === null ? 'text-ink-muted' : 'text-ink'}>
                  {row.category_name ?? UNCATEGORIZED}
                </span>
                {row.category_code ? (
                  <span className="identifier text-ink-subtle block text-[0.6875rem]">
                    {row.category_code}
                  </span>
                ) : null}
                {row.currency_conflict ? (
                  <span className="text-ink-subtle block text-[0.6875rem]">
                    More than one currency — the money here cannot be added up
                  </span>
                ) : null}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {Number(row.vehicles)}
              </td>
              {/*
                RD-UAT-006, owner UAT 2027-01-01. TWO POPULATIONS, TWO COLUMNS.
                One column headed "Hires" carried `hires_completed` while the
                tile above the table carried `hires_started`, so December read
                30 at the top and 16 in the table. Both figures were right
                about different questions; neither said which. They are now
                named, and the started column adds up to the tile.
              */}
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {Number(row.hires_started)}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {Number(row.hires_completed)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {row.currency_conflict
                  ? '—'
                  : formatMoney(row.rental_revenue_minor, row.currency, { locale })}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {row.currency_conflict
                  ? '—'
                  : formatMoney(row.direct_expense_minor, row.currency, { locale })}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {row.currency_conflict
                  ? '—'
                  : formatMoney(row.operating_contribution_minor, row.currency, { locale })}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {days(row.in_service_days, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {days(row.rented_days, locale)}
              </td>
              <td data-numeric="" className="text-ink-muted px-3 py-2 text-right tabular-nums">
                {days(row.maintenance_days, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {formatBps(row.calendar_utilisation_bps, locale)}
              </td>
              <td data-numeric="" className="px-3 py-2 text-right tabular-nums">
                {formatBps(row.available_utilisation_bps, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The same rows on a phone, where eleven columns do not fit. */
export function FleetByCategoryCardList({
  rows,
  locale,
  isLoading = false,
}: FleetByCategoryTableProps) {
  if (isLoading || rows.length === 0) return null

  return (
    <ul className="divide-line divide-y lg:hidden">
      {rows.map((row) => (
        <li key={row.category_id ?? 'uncategorized'} className="space-y-1 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-ink text-[0.8125rem] font-medium">
              {row.category_name ?? UNCATEGORIZED}
            </span>
            <span data-numeric="" className="text-ink text-[0.8125rem] tabular-nums">
              {row.currency_conflict
                ? '—'
                : formatMoney(row.operating_contribution_minor, row.currency, { locale })}
            </span>
          </div>
          <p className="text-ink-subtle text-[0.6875rem]">
            {Number(row.vehicles)} {Number(row.vehicles) === 1 ? 'vehicle' : 'vehicles'} ·{' '}
            {Number(row.hires_started)} hires started · {Number(row.hires_completed)} finished ·{' '}
            {formatBps(row.calendar_utilisation_bps, locale)} utilised
          </p>
          <p className="text-ink-subtle text-[0.6875rem]">
            {days(row.rented_days, locale)} on hire of {days(row.in_service_days, locale)} in
            service
          </p>
        </li>
      ))}
    </ul>
  )
}
