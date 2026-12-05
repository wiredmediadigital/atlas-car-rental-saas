import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Button, Skeleton } from '@/components/ui'
import { PAYMENT_METHOD_LABELS } from '@/features/rentals/schemas'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { PaymentLedgerEntry } from '@/types/database'

import { ALLOCATION_STATUS_NOTES, allocationStatusLabel, allocationStatusTone } from '../status'
import { describeTransaction } from '../transaction-type'

/**
 * The payment list below the table breakpoint.
 *
 * The same facts in the order a narrow screen can carry them: who paid, how
 * much, and whether any of it is still waiting to be assigned. The available
 * figure is still `allocatable_minor` and the Assign control is still gated on
 * it — a compact layout is a different shape, not a different rule.
 */

export interface PaymentLedgerCardListProps {
  payments: readonly PaymentLedgerEntry[]
  locale: string
  timeZone: string
  canAllocate: boolean
  onAllocate: (payment: PaymentLedgerEntry) => void
  isLoading?: boolean
}

export function PaymentLedgerCardList({
  payments,
  locale,
  timeZone,
  canAllocate,
  onAllocate,
  isLoading = false,
}: PaymentLedgerCardListProps) {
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

  const zone = { locale, timeZone }

  return (
    <ul className="divide-line divide-y lg:hidden">
      {payments.map((payment) => {
        const transaction = describeTransaction(payment)
        const note = ALLOCATION_STATUS_NOTES[payment.allocation_status]

        return (
          <li key={payment.id} className={cn('px-4 py-3.5', payment.voided_at && 'opacity-60')}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-ink truncate text-[0.8125rem] font-medium">
                {payment.customer_name ?? 'No customer'}
              </p>
              <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem] font-medium">
                {formatMoney(payment.amount_minor, payment.currency, { locale })}
              </span>
            </div>

            <p className="text-ink-muted mt-0.5 truncate text-[0.75rem]">
              {transaction.label} · {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method} ·{' '}
              {formatDateTime(new Date(payment.paid_at), zone)}
            </p>

            {payment.reference ? (
              <p className="identifier text-ink-subtle mt-0.5 truncate text-[0.6875rem]">
                {payment.reference}
              </p>
            ) : null}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone={allocationStatusTone(payment.allocation_status)}>
                {allocationStatusLabel(payment.allocation_status)}
              </Badge>
              {transaction.group === 'internal' ? <Badge tone="neutral">Internal</Badge> : null}
              {payment.voided_at ? <Badge tone="critical">Voided</Badge> : null}
              {payment.rental_id ? (
                <Link
                  to={rentalDetailPath(payment.rental_id)}
                  className="text-[0.75rem] underline underline-offset-2"
                >
                  {payment.rental_reference ?? 'Booking'}
                </Link>
              ) : null}
            </div>

            {note ? <p className="text-ink-subtle mt-1 text-[0.6875rem]">{note}</p> : null}

            {payment.allocatable_minor > 0 ? (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-ink-subtle text-[0.75rem]">
                  <span data-numeric="" className="text-ink font-medium">
                    {formatMoney(payment.allocatable_minor, payment.currency, { locale })}
                  </span>{' '}
                  available to assign
                </span>
                {canAllocate ? (
                  <Button variant="secondary" size="sm" onClick={() => onAllocate(payment)}>
                    Assign
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
