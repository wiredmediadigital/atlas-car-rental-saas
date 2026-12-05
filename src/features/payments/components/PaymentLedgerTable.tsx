import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Badge, Button, Skeleton } from '@/components/ui'
import { PAYMENT_METHOD_LABELS } from '@/features/rentals/schemas'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { PaymentLedgerEntry } from '@/types/database'

import { allocationStatusTone, ALLOCATION_STATUS_NOTES, allocationStatusLabel } from '../status'
import { describeTransaction } from '../transaction-type'

/**
 * Every receipt, and what is still looking for a home.
 *
 * TWO MONEY COLUMNS, AND ONLY ONE OF THEM IS AVAILABLE FUNDS. "Amount" is
 * what the original transaction was for; "Available to assign" is
 * `allocatable_minor`, the authoritative figure under MP-024. The receipt's
 * own `unallocated_minor` appears nowhere, on purpose: it is a property of
 * the row rather than of the balance behind it, and showing it as available
 * money is precisely how the same funds came to be offered on two receipts at
 * once.
 *
 * THE TYPE COLUMN SAYS WHETHER CASH MOVED. A deposit applied to a bill and a
 * payment taken at the desk are the same shape of row and very different
 * events; adding them together overstates a month's takings. See
 * `transaction-type.ts` for what the records can and cannot be asked.
 *
 * THERE IS NO VOID ACTION HERE, DELIBERATELY. Voiding a payment that an
 * allocation depends on has to go through controlled reversal, and the only
 * place that control exists is the booking's own payments panel, where the
 * database now guards it. A Void button on this screen would be a second way
 * in (MP-025).
 */

export interface PaymentLedgerTableProps {
  payments: readonly PaymentLedgerEntry[]
  locale: string
  timeZone: string
  canAllocate: boolean
  onAllocate: (payment: PaymentLedgerEntry) => void
  isLoading?: boolean
}

const SKELETON_WIDTHS = ['w-32', 'w-28', 'w-20', 'w-24', 'w-20', 'w-24'] as const

export function PaymentLedgerTable({
  payments,
  locale,
  timeZone,
  canAllocate,
  onAllocate,
  isLoading = false,
}: PaymentLedgerTableProps) {
  const zone = { locale, timeZone }

  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[1180px] border-collapse text-start">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="eyebrow px-5 py-2.5 text-start font-semibold">
              Customer
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Paid
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Reference
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Method
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Booking
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Transaction
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Amount
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Available to assign
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Status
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
                  {SKELETON_WIDTHS.map((width, cell) => (
                    <td key={cell} className={cn('py-3', cell === 0 ? 'px-5' : 'px-3')}>
                      <Skeleton className={cn('h-4', width)} />
                    </td>
                  ))}
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-24 rounded-full" />
                  </td>
                  <td />
                </tr>
              ))
            : payments.map((payment) => {
                const transaction = describeTransaction(payment)
                const note = ALLOCATION_STATUS_NOTES[payment.allocation_status]

                return (
                  <tr
                    key={payment.id}
                    className={cn(
                      'hover:bg-surface-muted transition-colors',
                      payment.voided_at && 'opacity-60',
                    )}
                  >
                    <td className="px-5 py-3">
                      <p className="text-ink truncate text-[0.875rem] leading-5 font-medium">
                        {payment.customer_name ?? 'No customer'}
                      </p>
                      {payment.voided_at ? (
                        <span className="mt-0.5 inline-flex">
                          <Badge tone="critical">Voided</Badge>
                        </span>
                      ) : null}
                    </td>

                    <td
                      data-numeric=""
                      className="text-ink-muted px-3 py-3 text-[0.8125rem] whitespace-nowrap"
                    >
                      {formatDateTime(new Date(payment.paid_at), zone)}
                    </td>

                    <td className="px-3 py-3">
                      <span className="identifier text-ink-muted text-[0.8125rem]">
                        {payment.reference ?? '—'}
                      </span>
                    </td>

                    <td className="text-ink-muted px-3 py-3 text-[0.8125rem]">
                      {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                    </td>

                    <td className="px-3 py-3 text-[0.8125rem]">
                      {payment.rental_id ? (
                        <Link
                          to={rentalDetailPath(payment.rental_id)}
                          className="text-ink font-medium hover:underline"
                        >
                          {payment.rental_reference ?? 'Booking'}
                        </Link>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <p className="text-ink text-[0.8125rem]">{transaction.label}</p>
                      <p className="text-ink-subtle mt-0.5 text-[0.6875rem]">
                        {transaction.group === 'cash' ? 'Cash movement' : 'Internal movement'}
                      </p>
                    </td>

                    <td
                      data-numeric=""
                      className="text-ink px-3 py-3 text-end text-[0.8125rem] font-medium whitespace-nowrap"
                    >
                      {formatMoney(payment.amount_minor, payment.currency, { locale })}
                    </td>

                    <td
                      data-numeric=""
                      className="px-3 py-3 text-end text-[0.8125rem] whitespace-nowrap"
                    >
                      {payment.allocatable_minor > 0 ? (
                        <span className="text-ink font-medium">
                          {formatMoney(payment.allocatable_minor, payment.currency, { locale })}
                        </span>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <Badge tone={allocationStatusTone(payment.allocation_status)}>
                        {allocationStatusLabel(payment.allocation_status)}
                      </Badge>
                      {note ? (
                        <p className="text-ink-subtle mt-0.5 max-w-[14rem] text-[0.6875rem]">
                          {note}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3 text-end">
                      {/*
                        One figure decides this, and it is the same one the
                        dialog caps the amount at. Testing `unallocated_minor`
                        here would put an Assign button on money another
                        receipt is already offering (MP-024).
                      */}
                      {canAllocate && payment.allocatable_minor > 0 ? (
                        <Button variant="secondary" size="sm" onClick={() => onAllocate(payment)}>
                          Assign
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
