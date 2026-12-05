import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Button, Skeleton } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { AllocationLedgerEntry } from '@/types/database'

import { allocationState } from '../status'

/**
 * The allocation history below the table breakpoint.
 *
 * The reversal reason stays on the card rather than being folded away behind
 * a tap. It is the only part of the record that says why a figure changed,
 * and the person reading this on a phone is usually the one being asked.
 */

export interface AllocationLedgerCardListProps {
  allocations: readonly AllocationLedgerEntry[]
  locale: string
  timeZone: string
  canReverse: boolean
  onReverse: (allocation: AllocationLedgerEntry) => void
  isLoading?: boolean
}

export function AllocationLedgerCardList({
  allocations,
  locale,
  timeZone,
  canReverse,
  onReverse,
  isLoading = false,
}: AllocationLedgerCardListProps) {
  if (isLoading) {
    return (
      <ul className="divide-line divide-y lg:hidden">
        {Array.from({ length: 5 }).map((_, index) => (
          <li key={index} className="space-y-2 px-4 py-3.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </li>
        ))}
      </ul>
    )
  }

  const zone = { locale, timeZone }

  return (
    <ul className="divide-line divide-y lg:hidden">
      {allocations.map((allocation) => {
        const state = allocationState(allocation)

        return (
          <li
            key={allocation.id}
            className={cn(
              'px-4 py-3.5',
              !allocation.is_effective && !allocation.is_reversal && 'opacity-60',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-ink truncate text-[0.8125rem] font-medium">
                {allocation.customer_name ?? 'No customer'}
              </p>
              <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem] font-medium">
                {formatMoney(allocation.amount_minor, allocation.currency, { locale })}
              </span>
            </div>

            <p className="text-ink-muted mt-0.5 truncate text-[0.75rem]">
              {allocation.invoice_number ?? 'Unnumbered invoice'} ·{' '}
              {formatDateTime(new Date(allocation.created_at), zone)}
            </p>

            {allocation.reversal_reason ? (
              <p className="text-ink-subtle mt-1 text-[0.6875rem]">{allocation.reversal_reason}</p>
            ) : null}

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={state.tone}>{state.label}</Badge>
                {allocation.rental_id ? (
                  <Link
                    to={rentalDetailPath(allocation.rental_id)}
                    className="text-[0.75rem] underline underline-offset-2"
                  >
                    {allocation.rental_reference ?? 'Booking'}
                  </Link>
                ) : null}
              </div>
              {canReverse && allocation.is_effective ? (
                <Button variant="ghost" size="sm" onClick={() => onReverse(allocation)}>
                  Reverse
                </Button>
              ) : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
