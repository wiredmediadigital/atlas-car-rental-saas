import { Skeleton } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { MoneySummaryRow } from '@/types/database'

/**
 * What the agency has, owed to it, and already assigned.
 *
 * EVERY FIGURE HERE IS THE WHOLE AGENCY, NOT THE PAGE BELOW. They come from
 * `money_summary`, which totals the ledgers in the database. A card that
 * added up the twenty-five rows on screen would change when somebody turned
 * the page, and a headline figure that moves with the paging is one people
 * reconcile against once and never trust again.
 *
 * ONE GROUP PER CURRENCY, NEVER A SUM ACROSS THEM. The product holds no
 * exchange rate. An agency taking euros and dirhams has two true answers to
 * "how much is there to assign" and no third one, so the summary states both
 * and names each.
 *
 * EACH CARD IS THE QUESTION AND THE WAY TO ANSWER IT. Clicking one moves to
 * the tab that lists what the figure is made of, with the matching filter
 * applied — otherwise the operator reads a number and then has to work out
 * for themselves which list it came from.
 */

export interface MoneySummaryCardsProps {
  rows: readonly MoneySummaryRow[]
  locale: string
  isLoading?: boolean
  /** Payments still carrying money somebody has to assign. */
  onShowAssignable: (currency: string) => void
  /** Bookings that still owe. */
  onShowOutstanding: (currency: string) => void
  /** Allocation decisions that still stand. */
  onShowAllocations: (currency: string) => void
}

export function MoneySummaryCards({
  rows,
  locale,
  isLoading = false,
  onShowAssignable,
  onShowOutstanding,
  onShowAllocations,
}: MoneySummaryCardsProps) {
  if (isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="bg-surface border-line rounded-lg border p-4">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-2.5 h-7 w-24" />
            <Skeleton className="mt-2 h-3 w-32" />
          </div>
        ))}
      </div>
    )
  }

  /*
   * No summary at all rather than three zeroes. An agency that has taken no
   * money yet is told so by the empty state under the tabs, and a row of
   * confident zeroes above it reads as a figure that was calculated.
   */
  if (rows.length === 0) return null

  return (
    <div className="space-y-4">
      {rows.map((row) => (
        <section key={row.currency} aria-label={`Money summary in ${row.currency}`}>
          {/*
            The currency is named above the group as well as carried by each
            figure, because a narrow symbol is not enough to tell two
            currencies apart at a glance and these must never be read as one
            set of totals.
          */}
          <p className="eyebrow mb-2">Across the agency · {row.currency}</p>

          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryCard
              label="Available to assign"
              value={formatMoney(row.assignable_minor, row.currency, { locale })}
              caption={`${countLabel(row.assignable_payments, 'payment')} · ${countLabel(
                row.assignable_customers,
                'customer',
              )}`}
              actionLabel={`Show the ${row.currency} payments still to assign`}
              onClick={() => onShowAssignable(row.currency)}
            />
            <SummaryCard
              label="Outstanding"
              value={formatMoney(row.outstanding_minor, row.currency, { locale })}
              caption={countLabel(row.outstanding_rentals, 'booking')}
              actionLabel={`Show the ${row.currency} bookings that still owe`}
              onClick={() => onShowOutstanding(row.currency)}
            />
            <SummaryCard
              label="Assigned and standing"
              value={formatMoney(row.allocated_minor, row.currency, { locale })}
              caption={countLabel(row.allocation_count, 'allocation')}
              actionLabel={`Show the ${row.currency} allocations that still stand`}
              onClick={() => onShowAllocations(row.currency)}
            />
          </div>
        </section>
      ))}
    </div>
  )
}

function countLabel(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`
}

interface SummaryCardProps {
  label: string
  /** Already formatted: a currency and locale decision, not this card's. */
  value: string
  caption: string
  /** What the click does, spelled out for a screen reader. */
  actionLabel: string
  onClick: () => void
  className?: string
}

function SummaryCard({ label, value, caption, actionLabel, onClick, className }: SummaryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}. ${actionLabel}.`}
      className={cn(
        'bg-surface border-line shadow-raised rounded-lg border p-4 text-start transition-colors',
        'hover:bg-surface-muted focus-visible:ring-brand-700 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
        className,
      )}
    >
      <p className="eyebrow">{label}</p>
      <p data-numeric="" className="mt-1.5 text-[1.25rem] leading-8 font-semibold tracking-tight">
        {value}
      </p>
      <p className="text-ink-subtle mt-1 text-[0.75rem] leading-4">{caption}</p>
    </button>
  )
}
