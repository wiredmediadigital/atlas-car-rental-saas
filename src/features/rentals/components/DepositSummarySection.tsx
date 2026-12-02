import { ShieldAlert, ShieldCheck } from 'lucide-react'

import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils/cn'

import {
  depositSummaryFigures,
  type DepositSummaryRow,
  type RentalDepositFilter,
} from '../deposit-board'

export interface DepositSummarySectionProps {
  rows: readonly DepositSummaryRow[] | undefined
  isLoading: boolean
  error: unknown
  locale: string
  /** Which deposit filter the list is showing, so the matching card reads as selected. */
  active: RentalDepositFilter
  onSelect: (filter: RentalDepositFilter) => void
  /**
   * Drops the deposit condition and leaves every other filter alone.
   *
   * Distinct from `onSelect('all')`, which is a choice of condition and
   * clears whatever else conflicts with it. This is the way back out, and
   * taking the desk's search or status with it would be a second, unasked-for
   * change wearing one button.
   */
  onClearFilter: () => void
  onRetry: () => void
}

/**
 * What the agency is holding, across every contract.
 *
 * Owner acceptance scenario 9 found there was no way to ask this. Every figure
 * existed, one rental at a time, on that rental's own screen; nothing added
 * them up, so "how much of our customers' money are we holding" meant opening
 * contracts one by one.
 *
 * Three things this section has to get right, because each of them is a way of
 * being confidently wrong:
 *
 *   AGENCY-WIDE, not this page. The totals come from
 *   `organization_deposit_summary`, which walks every rental in the database.
 *   A figure summed from the twenty-five rows on screen would change when
 *   somebody paged, which is not a property a liability should have.
 *
 *   PER CURRENCY, never added together. An agency trading in two currencies
 *   has two deposit liabilities. One number adding them would be true of
 *   neither, so each currency gets its own block and there is no grand total
 *   anywhere in this component.
 *
 *   A FAILURE IS NOT A ZERO. If the query fails this says so and offers to try
 *   again. Four zeros would tell a manager the agency holds none of its
 *   customers' money, which is the most dangerous sentence this screen could
 *   say.
 *
 * Authorized-but-unpaid returns are a SUBSET of what is held, not an addition
 * to it. The money is still in the agency's hands; it is promised. Available
 * is the subtraction, and the section says so rather than leaving four figures
 * for the reader to work out the relationship between.
 */
export function DepositSummarySection({
  rows,
  isLoading,
  error,
  locale,
  active,
  onSelect,
  onClearFilter,
  onRetry,
}: DepositSummarySectionProps) {
  if (error) {
    return (
      <Card>
        <CardHeader
          title="Security deposits"
          description="The agency's deposit position could not be read."
          actions={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Try again
            </Button>
          }
        />
        <CardBody>
          <p className="text-critical-700 text-[0.8125rem]">{toErrorMessage(error)}</p>
          <p className="text-ink-subtle mt-1 text-[0.75rem]">
            These figures are deliberately left blank rather than shown as zero. Nothing here should
            be read as the agency holding no deposits.
          </p>
        </CardBody>
      </Card>
    )
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader title="Security deposits" description="Across every contract in the agency." />
        <CardBody>
          <p className="text-ink-subtle text-[0.8125rem]">Reading the deposit position…</p>
        </CardBody>
      </Card>
    )
  }

  const currencies = rows ?? []

  if (currencies.length === 0) {
    return (
      <Card>
        <CardHeader title="Security deposits" description="Across every contract in the agency." />
        <CardBody>
          <p className="text-ink-subtle flex items-center gap-2 text-[0.8125rem]">
            <ShieldCheck className="text-positive-700 size-4" aria-hidden="true" />
            Nothing held, nothing promised back and nothing left to collect.
          </p>
        </CardBody>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader
        title="Security deposits"
        description="Across every contract in the agency, not just the ones listed below."
        actions={
          active !== 'all' ? (
            /*
             * Named for what it does. It used to read "Show all contracts",
             * which describes a result it does not produce: the status,
             * payment state and search stay exactly as they were, and only
             * the deposit condition goes.
             */
            <Button variant="ghost" size="sm" onClick={onClearFilter}>
              Clear deposit filter
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-5">
        {currencies.map((row) => {
          const cash = (minor: number) => formatMoney(minor, row.currency, { locale })
          const figures = depositSummaryFigures(row)

          return (
            <div key={row.currency}>
              {currencies.length > 1 ? (
                <h3 className="text-ink-subtle mb-2 text-[0.75rem] font-medium tracking-wide uppercase">
                  {row.currency}
                </h3>
              ) : null}

              {/*
                A plain grid rather than a description list. Half of these
                cells are buttons, and a <button> wrapping <dt>/<dd> is not
                valid inside a <dl> -- the browser is entitled to reparent it,
                and a screen reader is entitled to read the result.
              */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {figures.map((figure) => {
                  const isActive = figure.filter !== null && figure.filter === active
                  const isActionable = figure.filter !== null && figure.amountMinor > 0

                  const body = (
                    <>
                      <span className="text-ink-subtle flex items-center gap-1.5 text-[0.75rem]">
                        {figure.label}
                        {figure.key === 'authorized' && figure.amountMinor > 0 ? (
                          <ShieldAlert
                            className="text-caution-700 size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : null}
                      </span>
                      <span
                        data-numeric=""
                        className="text-ink mt-0.5 block truncate text-[1.0625rem] font-semibold"
                      >
                        {cash(figure.amountMinor)}
                      </span>
                      <span className="text-ink-subtle mt-0.5 block text-[0.6875rem]">
                        {figure.hint}
                        {figure.count !== null && figure.count > 0
                          ? ` · ${figure.count} ${figure.count === 1 ? 'rental' : 'rentals'}`
                          : ''}
                      </span>
                    </>
                  )

                  const className = cn(
                    'border-line rounded-md border px-3 py-2 text-start transition-colors',
                    isActive && 'border-brand-700 bg-brand-50',
                    isActionable && !isActive && 'hover:border-ink-subtle',
                  )

                  /*
                   * Only a card with rentals behind it is a control. A card
                   * reading zero would open an empty list, which is a worse
                   * answer than not being clickable.
                   *
                   * Every figure here is a sum over per-rental figures, so a
                   * positive total always has at least one contract behind
                   * it — including "available", whose total is the sum of the
                   * per-rental available balances rather than a subtraction
                   * of two other totals.
                   */
                  return isActionable ? (
                    <button
                      key={figure.key}
                      type="button"
                      onClick={() => onSelect(figure.filter!)}
                      aria-pressed={isActive}
                      className={cn(className, 'block w-full')}
                    >
                      {body}
                    </button>
                  ) : (
                    <div key={figure.key} className={className}>
                      {body}
                    </div>
                  )
                })}
              </div>

              <p className="text-ink-subtle mt-2 text-[0.6875rem]">
                A return that is authorized but unpaid is part of what is <strong>held</strong>, not
                money on top of it: {cash(Number(row.held_minor))} held, less{' '}
                {cash(Number(row.release_pending_minor))} promised back, leaves{' '}
                {cash(Number(row.available_minor))} available.
              </p>
            </div>
          )
        })}

        <p className="text-ink-subtle text-[0.6875rem]">
          <Badge tone="neutral">Agency-wide</Badge> These totals ignore the search, filters and page
          below. Choosing a card filters the list; it does not change these figures.
        </p>
      </CardBody>
    </Card>
  )
}
