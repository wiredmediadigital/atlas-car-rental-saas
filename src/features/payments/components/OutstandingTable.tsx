import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Skeleton } from '@/components/ui'
import { RentalStatusBadge } from '@/features/rentals/components/RentalBadges'
import { formatMoney } from '@/lib/money/money'
import type { OutstandingBalance } from '@/types/database'

import { outstandingAgeLabel } from '../status'

/**
 * What is still owed, finished hires included.
 *
 * THE FINISHED ONES ARE THE POINT. An outstanding balance never blocks a
 * check-in — a deliberate rule, so a car is not held hostage at the desk over
 * an unpaid figure. The consequence is that a hire can complete with money
 * still owing, and a list that showed only live bookings would hide the one
 * case most likely to go uncollected.
 *
 * THERE IS NO DUE DATE IN THE RECORDS, AND THE COLUMN SAYS SO. Pevvy stores
 * no agreed payment date; `outstanding_balances` carries only how long the
 * balance has stood and whether the vehicle is late back. Deriving a due date
 * from the end of the hire would invent an obligation the customer never
 * agreed to, and an agency would then chase people over it. The age column is
 * the real figure and the due date column is honest about its absence.
 */

export interface OutstandingTableProps {
  balances: readonly OutstandingBalance[]
  locale: string
  isLoading?: boolean
}

export function OutstandingTable({ balances, locale, isLoading = false }: OutstandingTableProps) {
  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[1100px] border-collapse text-start">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="eyebrow px-5 py-2.5 text-start font-semibold">
              Customer
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Booking
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Vehicle
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Invoice
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Rental status
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Rental total
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Paid
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Outstanding
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Due date
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Outstanding for
            </th>
            <th scope="col" className="eyebrow w-32 px-3 py-2.5 text-end font-semibold">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>

        <tbody className="divide-line divide-y">
          {isLoading
            ? Array.from({ length: 6 }).map((_, index) => (
                <tr key={index}>
                  <td className="px-5 py-3">
                    <Skeleton className="h-4 w-36" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-16" />
                  </td>
                  <td />
                </tr>
              ))
            : balances.map((balance) => (
                <tr key={balance.rental_id} className="hover:bg-surface-muted transition-colors">
                  <td className="px-5 py-3">
                    <p className="text-ink truncate text-[0.875rem] leading-5 font-medium">
                      {balance.customer_name}
                    </p>
                    {balance.customer_email ? (
                      <p className="text-ink-subtle truncate text-[0.75rem]">
                        {balance.customer_email}
                      </p>
                    ) : null}
                  </td>

                  <td className="px-3 py-3 text-[0.8125rem]">
                    <Link
                      to={rentalDetailPath(balance.rental_id)}
                      className="text-ink font-medium hover:underline"
                    >
                      {balance.reference}
                    </Link>
                  </td>

                  <td className="px-3 py-3">
                    <span className="identifier text-ink-muted text-[0.8125rem]">
                      {balance.vehicle_plate}
                    </span>
                  </td>

                  <td className="px-3 py-3 text-[0.8125rem]">
                    {balance.invoice_number ? (
                      <span className="identifier text-ink">{balance.invoice_number}</span>
                    ) : (
                      <Badge tone="neutral">Not invoiced</Badge>
                    )}
                  </td>

                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RentalStatusBadge status={balance.status} />
                      {balance.is_overdue ? <Badge tone="critical">Overdue return</Badge> : null}
                    </div>
                  </td>

                  <td
                    data-numeric=""
                    className="text-ink-muted px-3 py-3 text-end text-[0.8125rem] whitespace-nowrap"
                  >
                    {formatMoney(balance.total_minor, balance.currency, { locale })}
                  </td>
                  <td
                    data-numeric=""
                    className="text-ink-muted px-3 py-3 text-end text-[0.8125rem] whitespace-nowrap"
                  >
                    {formatMoney(balance.amount_paid_minor, balance.currency, { locale })}
                  </td>
                  <td
                    data-numeric=""
                    className="text-ink px-3 py-3 text-end text-[0.8125rem] font-medium whitespace-nowrap"
                  >
                    {formatMoney(balance.balance_due_minor, balance.currency, { locale })}
                  </td>

                  <td className="text-ink-subtle px-3 py-3 text-[0.8125rem]">Not recorded</td>

                  <td
                    data-numeric=""
                    className="text-ink-muted px-3 py-3 text-end text-[0.8125rem] whitespace-nowrap"
                  >
                    {outstandingAgeLabel(balance.days_outstanding)}
                  </td>

                  <td className="px-3 py-3 text-end">
                    <Link
                      to={rentalDetailPath(balance.rental_id)}
                      className="text-[0.8125rem] underline underline-offset-2"
                    >
                      Open booking
                    </Link>
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  )
}
