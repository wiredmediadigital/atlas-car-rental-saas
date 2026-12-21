import { Check, Circle, Clock3 } from 'lucide-react'

import { formatMoney } from '@/lib/money/money'

export interface RentalLifecycleProgressProps {
  readonly status: string
  readonly hasCustomer: boolean
  readonly hasPrimaryDriver: boolean
  readonly hasAgreement: boolean
  readonly pickedUpAt: string | null
  readonly returnedAt: string | null
  readonly amountDueMinor: number
  readonly currency: string
}

/**
 * Advisory summary derived from recorded rental facts. It never gates a
 * lifecycle operation and records no duplicate workflow state.
 */
export function RentalLifecycleProgress({
  status,
  hasCustomer,
  hasPrimaryDriver,
  hasAgreement,
  pickedUpAt,
  returnedAt,
  amountDueMinor,
  currency,
}: RentalLifecycleProgressProps) {
  const reserved = status !== 'draft' && status !== 'cancelled' && status !== 'no_show'
  const prepared = reserved && hasCustomer && hasPrimaryDriver
  const checkedOut = Boolean(pickedUpAt)
  const returned = Boolean(returnedAt)
  const stages = [
    {
      name: 'Reservation',
      complete: reserved,
      current: !reserved,
      detail: reserved ? 'Reservation recorded' : 'Reservation not confirmed',
    },
    {
      name: 'Preparation',
      complete: prepared || checkedOut,
      current: reserved && !checkedOut,
      detail:
        [
          !hasCustomer ? 'Customer not recorded' : null,
          !hasPrimaryDriver ? 'Primary driver not recorded' : null,
          !hasAgreement ? 'Agreement not issued' : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Customer and primary driver recorded',
    },
    {
      name: 'Checkout',
      complete: checkedOut,
      current: reserved && !checkedOut,
      detail: checkedOut ? 'Vehicle handed over' : 'Vehicle handover not recorded',
    },
    {
      name: 'Return',
      complete: returned,
      current: checkedOut && !returned,
      detail: returned
        ? 'Vehicle returned'
        : checkedOut
          ? 'Return not recorded'
          : 'Awaiting handover',
    },
  ]
  const activeIndex = stages.findIndex((stage) => stage.current)

  return (
    <section
      className="border-line rounded-lg border bg-surface px-3 py-3"
      aria-label="Rental lifecycle"
    >
      <ol
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
        role="list"
        aria-label="Rental progress"
      >
        {stages.map((stage, index) => {
          const Icon = stage.complete ? Check : stage.current ? Clock3 : Circle
          return (
            <li key={stage.name} className="min-w-0 rounded-md bg-surface-muted px-3 py-2">
              <div className="flex items-center gap-2">
                <Icon aria-hidden="true" className="text-brand-700 size-4 shrink-0" />
                <span className="text-ink text-sm font-medium">{stage.name}</span>
                <span className="text-ink-subtle ml-auto text-xs">
                  {stage.complete ? 'Complete' : index === activeIndex ? 'Current' : 'Next'}
                </span>
              </div>
              <p className="text-ink-subtle mt-1 text-xs">{stage.detail}</p>
            </li>
          )
        })}
      </ol>
      {returned && amountDueMinor > 0 ? (
        <p className="text-ink-subtle mt-2 text-xs">
          Vehicle returned. {formatMoney(amountDueMinor, currency)} remains due; financial
          settlement is separate from physical return.
        </p>
      ) : null}
    </section>
  )
}
