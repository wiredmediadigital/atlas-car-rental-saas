import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Button, Skeleton } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { AllocationLedgerEntry } from '@/types/database'

import { allocationState } from '../status'

/**
 * Which invoice each payment was assigned to, and whether it still stands.
 *
 * THE REVERSALS ARE ROWS, NOT ABSENCES. A reversed decision keeps its row and
 * the reversal keeps its own, carrying the negative amount and the reason
 * somebody had to type. An allocation history with the mistakes edited out is
 * not a history; it is a claim about one, and the pair summing to nothing is
 * what lets an accountant see that the money went back where it came from.
 *
 * REVERSE IS THE ONLY CONTROL ON THIS SCREEN. There is no void and no edit: a
 * decision about where money sits is changed by recording the change, which
 * is the one path the database's concurrency guards cover.
 */

export interface AllocationLedgerTableProps {
  allocations: readonly AllocationLedgerEntry[]
  locale: string
  timeZone: string
  canReverse: boolean
  onReverse: (allocation: AllocationLedgerEntry) => void
  isLoading?: boolean
}

export function AllocationLedgerTable({
  allocations,
  locale,
  timeZone,
  canReverse,
  onReverse,
  isLoading = false,
}: AllocationLedgerTableProps) {
  const zone = { locale, timeZone }

  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[1040px] border-collapse text-start">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="eyebrow px-5 py-2.5 text-start font-semibold">
              Customer
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Invoice
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Booking
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Assigned
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Amount
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Status
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Reversal reason
            </th>
            <th scope="col" className="eyebrow w-28 px-3 py-2.5 text-end font-semibold">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>

        <tbody className="divide-line divide-y">
          {isLoading
            ? Array.from({ length: 6 }).map((_, index) => (
                <tr key={index}>
                  <td className="px-5 py-3">
                    <Skeleton className="h-4 w-32" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-28" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-32" />
                  </td>
                  <td />
                </tr>
              ))
            : allocations.map((allocation) => {
                const state = allocationState(allocation)

                return (
                  <tr
                    key={allocation.id}
                    className={cn(
                      'hover:bg-surface-muted transition-colors',
                      !allocation.is_effective && !allocation.is_reversal && 'opacity-60',
                    )}
                  >
                    <td className="px-5 py-3">
                      <p className="text-ink truncate text-[0.875rem] leading-5 font-medium">
                        {allocation.customer_name ?? 'No customer'}
                      </p>
                    </td>

                    <td className="px-3 py-3 text-[0.8125rem]">
                      <span className="identifier text-ink">
                        {allocation.invoice_number ?? 'Unnumbered invoice'}
                      </span>
                      {allocation.invoice_kind === 'credit_note' ? (
                        <p className="text-ink-subtle mt-0.5 text-[0.6875rem]">Credit note</p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3 text-[0.8125rem]">
                      {allocation.rental_id ? (
                        <Link
                          to={rentalDetailPath(allocation.rental_id)}
                          className="text-ink font-medium hover:underline"
                        >
                          {allocation.rental_reference ?? 'Booking'}
                        </Link>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>

                    <td
                      data-numeric=""
                      className="text-ink-muted px-3 py-3 text-[0.8125rem] whitespace-nowrap"
                    >
                      {formatDateTime(new Date(allocation.created_at), zone)}
                    </td>

                    <td
                      data-numeric=""
                      className="text-ink px-3 py-3 text-end text-[0.8125rem] font-medium whitespace-nowrap"
                    >
                      {/* Negative on a reversal: the pair has to sum to nothing. */}
                      {formatMoney(allocation.amount_minor, allocation.currency, { locale })}
                    </td>

                    <td className="px-3 py-3">
                      <Badge tone={state.tone}>{state.label}</Badge>
                    </td>

                    <td className="text-ink-muted px-3 py-3 text-[0.8125rem]">
                      {allocation.reversal_reason ? (
                        <span className="block max-w-[16rem]">{allocation.reversal_reason}</span>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-end">
                      {canReverse && allocation.is_effective ? (
                        <Button variant="ghost" size="sm" onClick={() => onReverse(allocation)}>
                          Reverse
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
        </tbody>
      </table>
    </div>
  )
}
