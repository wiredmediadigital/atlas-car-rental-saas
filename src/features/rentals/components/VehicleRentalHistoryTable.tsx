import { ArrowRight, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Skeleton } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { RentalDepositBoardEntry } from '@/types/database'

import { PaymentStatusBadge, RentalStatusBadge } from './RentalBadges'

export interface VehicleRentalHistoryRowsProps {
  rentals: readonly RentalDepositBoardEntry[]
  locale: string
  timeZone: string
  /** The contract the vehicle is out on, so the row can say so rather than read twice. */
  currentRentalId?: string | null
  /** The contract it is due on next, for the same reason. */
  nextRentalId?: string | null
  isLoading?: boolean
}

/**
 * One vehicle's contracts, as a table on a desk and as cards on a phone.
 *
 * Two presentations of the same rows rather than one table that scrolls
 * sideways: the columns a history needs — scheduled period, what actually
 * happened, money, payment — do not fit a 390px screen, and a horizontal
 * scrollbar inside a tab inside a record page is a place nobody looks.
 *
 * Scheduled and actual are deliberately not separate columns. The scheduled
 * period is what was agreed and is always present; the handover and return are
 * what happened and are often absent, so they read as a second line under the
 * commitment they belong to rather than as two more mostly-empty columns.
 */

/** What a row says about itself beyond its status: out now, or due next. */
function liveLabel(
  rentalId: string,
  currentRentalId: string | null | undefined,
  nextRentalId: string | null | undefined,
): string | null {
  if (currentRentalId && rentalId === currentRentalId) return 'Out now'
  if (nextRentalId && rentalId === nextRentalId) return 'Next booking'
  return null
}

function LiveBadge({ label }: { label: string | null }) {
  if (!label) return null
  return (
    <Badge tone="info" withDot>
      {label}
    </Badge>
  )
}

/** "Collected 12 Mar 2026, 09:30 · Returned 15 Mar 2026, 17:05", or nothing. */
function actualLine(rental: RentalDepositBoardEntry, when: (iso: string) => string): string | null {
  const parts: string[] = []
  if (rental.picked_up_at) parts.push(`Collected ${when(rental.picked_up_at)}`)
  if (rental.returned_at) parts.push(`Returned ${when(rental.returned_at)}`)
  return parts.length > 0 ? parts.join(' · ') : null
}

export function VehicleRentalHistoryTable({
  rentals,
  locale,
  timeZone,
  currentRentalId,
  nextRentalId,
  isLoading = false,
}: VehicleRentalHistoryRowsProps) {
  const when = (iso: string) => formatDateTime(new Date(iso), { locale, timeZone })

  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[720px] border-collapse text-start">
        <caption className="sr-only">
          Contracts recorded against this vehicle, most recently scheduled first
        </caption>
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="eyebrow px-5 py-2.5 text-start font-semibold">
              Contract
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Renter
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Scheduled
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Total
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Payment
            </th>
            <th scope="col" className="w-10 px-3 py-2.5">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>

        <tbody className="divide-line divide-y">
          {isLoading
            ? Array.from({ length: 4 }).map((_, index) => (
                <tr key={index}>
                  <td className="px-5 py-3">
                    <Skeleton className="h-4 w-28" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-32" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-48" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-16" />
                  </td>
                  <td />
                </tr>
              ))
            : rentals.map((rental) => {
                const actual = actualLine(rental, when)

                return (
                  <tr
                    key={rental.id}
                    className={cn(
                      'group hover:bg-surface-muted transition-colors',
                      rental.status === 'cancelled' && 'opacity-70',
                    )}
                  >
                    {/* `relative` scopes the stretched link to this cell, so the
                        contract number is clickable across it without nesting
                        interactive elements inside one another. */}
                    <td className="relative px-5 py-3 align-top">
                      <Link
                        to={rentalDetailPath(rental.id)}
                        aria-label={`Open contract ${rental.reference}`}
                        className="identifier text-ink focus-visible:outline-brand-500 block hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {rental.reference}
                        <span className="absolute inset-0" aria-hidden="true" />
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <RentalStatusBadge status={rental.status} />
                        <LiveBadge label={liveLabel(rental.id, currentRentalId, nextRentalId)} />
                      </div>
                    </td>

                    <td className="px-3 py-3 align-top">
                      <p className="text-ink text-[0.8125rem]">{rental.customer_name}</p>
                    </td>

                    <td className="px-3 py-3 align-top">
                      <p
                        data-numeric=""
                        className="text-ink flex flex-wrap items-center gap-x-1.5 text-[0.8125rem]"
                      >
                        <span>{when(rental.starts_at)}</span>
                        <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                        <span>{when(rental.ends_at)}</span>
                      </p>
                      {actual ? (
                        <p
                          data-numeric=""
                          className="text-ink-subtle mt-0.5 text-[0.6875rem] leading-4"
                        >
                          {actual}
                        </p>
                      ) : null}
                    </td>

                    <td
                      data-numeric=""
                      className="text-ink px-3 py-3 text-end align-top text-[0.8125rem] whitespace-nowrap"
                    >
                      {formatMoney(rental.total_minor, rental.currency, { locale })}
                    </td>

                    <td className="px-3 py-3 text-end align-top">
                      <PaymentStatusBadge status={rental.payment_status} />
                      {rental.balance_due_minor > 0 ? (
                        <p
                          data-numeric=""
                          className="text-ink-subtle mt-0.5 text-[0.6875rem] whitespace-nowrap"
                        >
                          {formatMoney(rental.balance_due_minor, rental.currency, { locale })} owed
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3 align-top">
                      <ChevronRight
                        className="text-ink-subtle group-hover:text-ink size-4 transition-colors"
                        aria-hidden="true"
                      />
                    </td>
                  </tr>
                )
              })}
        </tbody>
      </table>
    </div>
  )
}

/** The same contracts on a phone, where a six-column table cannot go. */
export function VehicleRentalHistoryCards({
  rentals,
  locale,
  timeZone,
  currentRentalId,
  nextRentalId,
  isLoading = false,
}: VehicleRentalHistoryRowsProps) {
  const when = (iso: string) => formatDateTime(new Date(iso), { locale, timeZone })

  if (isLoading) {
    return (
      <ul className="divide-line divide-y md:hidden">
        {Array.from({ length: 3 }).map((_, index) => (
          <li key={index} className="space-y-2 px-5 py-3.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3.5 w-52" />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <ul className="divide-line divide-y md:hidden">
      {rentals.map((rental) => {
        const actual = actualLine(rental, when)

        return (
          <li key={rental.id} className={cn(rental.status === 'cancelled' && 'opacity-70')}>
            <Link
              to={rentalDetailPath(rental.id)}
              aria-label={`Open contract ${rental.reference}`}
              className="hover:bg-surface-muted focus-visible:outline-brand-500 block px-5 py-3.5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="identifier text-ink">{rental.reference}</p>
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <RentalStatusBadge status={rental.status} />
                  <LiveBadge label={liveLabel(rental.id, currentRentalId, nextRentalId)} />
                </div>
              </div>

              <p className="text-ink mt-1 text-[0.875rem] font-medium">{rental.customer_name}</p>

              <p
                data-numeric=""
                className="text-ink-muted mt-2 flex flex-wrap items-center gap-x-1.5 text-[0.75rem]"
              >
                <span>{when(rental.starts_at)}</span>
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                <span>{when(rental.ends_at)}</span>
              </p>
              {actual ? (
                <p data-numeric="" className="text-ink-subtle mt-0.5 text-[0.6875rem] leading-4">
                  {actual}
                </p>
              ) : null}

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <span data-numeric="" className="text-ink text-[0.8125rem] font-medium">
                  {formatMoney(rental.total_minor, rental.currency, { locale })}
                </span>
                <span className="flex items-center gap-2">
                  {rental.balance_due_minor > 0 ? (
                    <span data-numeric="" className="text-ink-subtle text-[0.75rem]">
                      {formatMoney(rental.balance_due_minor, rental.currency, { locale })} owed
                    </span>
                  ) : null}
                  <PaymentStatusBadge status={rental.payment_status} />
                </span>
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
