import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Skeleton } from '@/components/ui'
import { RentalStatusBadge } from '@/features/rentals/components/RentalBadges'
import { formatMoney } from '@/lib/money/money'
import type { OutstandingBalance } from '@/types/database'

import { outstandingAgeSentence } from '../status'

/**
 * What is still owed, below the table breakpoint.
 *
 * The whole row is the link to the booking, because on a phone this list is
 * read by somebody about to telephone the customer, and the next thing they
 * need is the booking itself.
 */

export interface OutstandingCardListProps {
  balances: readonly OutstandingBalance[]
  locale: string
  isLoading?: boolean
}

export function OutstandingCardList({
  balances,
  locale,
  isLoading = false,
}: OutstandingCardListProps) {
  if (isLoading) {
    return (
      <ul className="divide-line divide-y lg:hidden">
        {Array.from({ length: 5 }).map((_, index) => (
          <li key={index} className="space-y-2 px-4 py-3.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <ul className="divide-line divide-y lg:hidden">
      {balances.map((balance) => (
        <li key={balance.rental_id}>
          <Link
            to={rentalDetailPath(balance.rental_id)}
            className="hover:bg-surface-muted block px-4 py-3.5 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-ink truncate text-[0.8125rem] font-medium">
                {balance.customer_name}
              </p>
              <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem] font-medium">
                {formatMoney(balance.balance_due_minor, balance.currency, { locale })}
              </span>
            </div>

            <p className="text-ink-muted mt-0.5 truncate text-[0.75rem]">
              {balance.reference} · {balance.vehicle_plate} ·{' '}
              {outstandingAgeSentence(balance.days_outstanding)}
            </p>
            <p className="text-ink-subtle mt-1 text-[0.6875rem]">
              Paid {formatMoney(balance.amount_paid_minor, balance.currency, { locale })} of{' '}
              {formatMoney(balance.total_minor, balance.currency, { locale })}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <RentalStatusBadge status={balance.status} />
              {balance.is_overdue ? <Badge tone="critical">Overdue return</Badge> : null}
              {balance.invoice_number ? (
                <span className="identifier text-ink-subtle text-[0.6875rem]">
                  {balance.invoice_number}
                </span>
              ) : (
                <Badge tone="neutral">Not invoiced</Badge>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
