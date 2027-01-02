import { Check, Circle, Clock3 } from 'lucide-react'

import { depositStatus, type DepositPosition } from '@/features/rentals/deposits'
import type { RentalTab } from '@/features/rentals/components/RentalTabs'
import { formatMoney } from '@/lib/money/money'

export interface RentalLifecycleProgressProps {
  readonly status: string
  readonly hasCustomer: boolean
  readonly hasPrimaryDriver: boolean
  readonly hasAgreement: boolean
  readonly pickedUpAt: string | null
  readonly returnedAt: string | null
  readonly paymentStatus: string
  readonly amountDueMinor: number
  readonly depositPosition: DepositPosition
  readonly currency: string
  readonly factsState?: 'loading' | 'error' | 'ready'
  readonly onRetryFacts?: () => void
  readonly onSelectTab: (tab: RentalTab) => void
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
  paymentStatus,
  amountDueMinor,
  depositPosition,
  currency,
  factsState = 'ready',
  onRetryFacts,
  onSelectTab,
}: RentalLifecycleProgressProps) {
  const reserved = status !== 'draft' && status !== 'cancelled' && status !== 'no_show'
  const prepared = reserved && hasCustomer && hasPrimaryDriver && hasAgreement
  const checkedOut = Boolean(pickedUpAt)
  const returned = Boolean(returnedAt)
  const factsReady = factsState === 'ready'
  const stages = [
    {
      name: 'Reservation',
      complete: reserved,
      current: !reserved,
      detail: reserved ? 'Reservation recorded' : 'Reservation not confirmed',
    },
    {
      name: 'Preparation',
      complete: prepared,
      current: reserved && !checkedOut,
      detail:
        factsState === 'loading'
          ? 'Checking customer, driver and agreement details…'
          : factsState === 'error'
            ? 'Preparation details are unavailable.'
            : [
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
  /*
   * W2-UAT-UX01. A completed rental whose preparation facts were never
   * recorded showed "Preparation -- Next". The badge had three states, and on
   * a rental with nothing left to do `findIndex` returned -1, so every
   * unfinished stage fell through to "Next" -- including the ones the contract
   * had long since passed. RNT-2026-00040 is the case: completed, returned,
   * paid in full, and still being told to prepare the car.
   *
   * A milestone nobody recorded is not marked complete, because it was not.
   * It is marked as what it is: not recorded, on a rental that is over. The
   * recorded facts are untouched either way -- this derives presentation from
   * them and writes nothing.
   */
  const settled = status === 'completed'
  const abandoned = status === 'cancelled' || status === 'no_show'
  const closed = settled || abandoned
  const reachedIndex = stages.reduce((last, stage, index) => (stage.complete ? index : last), -1)
  const activeIndex = closed ? -1 : stages.findIndex((stage) => stage.current)

  const stageStatus = (stage: (typeof stages)[number], index: number): string => {
    if (stage.complete) return 'Complete'
    // Cancelled before it got here, so it was never going to happen.
    if (abandoned) return 'Not applicable'
    // Over, or overtaken: either way the lifecycle is past this point.
    if (settled || index < reachedIndex) return 'Not recorded'
    if (index === activeIndex) return 'Current'
    return 'Next'
  }
  const paymentLabel = paymentStatus
    .replaceAll('_', ' ')
    .replace(/^./, (first) => first.toUpperCase())
  const paymentPosition =
    amountDueMinor > 0
      ? `${formatMoney(amountDueMinor, currency)} due`
      : amountDueMinor < 0
        ? `${formatMoney(Math.abs(amountDueMinor), currency)} customer credit`
        : 'No balance due'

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
          const badge =
            !factsReady && index === 1
              ? factsState === 'loading'
                ? 'Checking'
                : 'Unavailable'
              : stageStatus(stage, index)
          const Icon = badge === 'Complete' ? Check : badge === 'Current' ? Clock3 : Circle
          return (
            <li key={stage.name} className="min-w-0 rounded-md bg-surface-muted px-3 py-2">
              <div className="flex items-center gap-2">
                <Icon aria-hidden="true" className="text-brand-700 size-4 shrink-0" />
                <span className="text-ink text-sm font-medium">{stage.name}</span>
                <span className="text-ink-subtle ml-auto text-xs">{badge}</span>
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
      <p className="text-ink-subtle mt-2 text-xs">
        <span>Payment: {paymentLabel}</span> · {paymentPosition}
        {factsReady ? (
          <>
            {' · '}Deposit:{' '}
            {
              depositStatus(depositPosition, {
                // The same reading the deposit panel uses: a returned, completed
                // or cancelled rental is finished as far as its deposit goes.
                isConcluded: status === 'completed' || status === 'cancelled' || returned,
              }).label
            }
            {depositPosition.held_minor > 0
              ? ` · ${formatMoney(depositPosition.held_minor, currency)} held`
              : ''}
            {depositPosition.outstanding_minor > 0
              ? ` · ${formatMoney(depositPosition.outstanding_minor, currency)} still to collect`
              : ''}
          </>
        ) : factsState === 'loading' ? (
          ' · Deposit details checking'
        ) : (
          ' · Deposit details unavailable'
        )}
      </p>
      {factsState === 'error' && onRetryFacts ? (
        <button
          type="button"
          className="text-brand-700 focus-visible:outline-brand-700 mt-2 rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={onRetryFacts}
        >
          Retry rental details
        </button>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {factsReady && !abandoned && (!hasCustomer || !hasPrimaryDriver) ? (
          <button
            type="button"
            className="text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onSelectTab('overview')}
          >
            Open overview
          </button>
        ) : null}
        {factsReady && !abandoned && !hasAgreement ? (
          <button
            type="button"
            className="text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onSelectTab('documents')}
          >
            Review agreement
          </button>
        ) : null}
        {amountDueMinor !== 0 || (factsReady && depositPosition.outstanding_minor > 0) ? (
          <button
            type="button"
            className="text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onSelectTab('financials')}
          >
            Review financials
          </button>
        ) : null}
        {checkedOut && !returned ? (
          <button
            type="button"
            className="text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onSelectTab('inspections')}
          >
            Review return
          </button>
        ) : null}
        {reserved && !checkedOut ? (
          <button
            type="button"
            className="text-brand-700 underline-offset-2 hover:underline"
            onClick={() => onSelectTab('inspections')}
          >
            Open handover
          </button>
        ) : null}
      </div>
    </section>
  )
}
