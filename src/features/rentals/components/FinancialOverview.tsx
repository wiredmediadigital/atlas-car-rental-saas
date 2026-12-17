import { useRentalExpenseSummary } from '@/features/expenses/queries'
import { formatTaxRatePpm } from '@/features/taxes/precision'
import type { TaxDocumentFacts, TaxDocumentFactComponent } from '@/features/taxes/types'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'

export interface FinancialOverviewProps {
  rentalId: string
  currency: string
  locale: string
  /** Everything below is read straight from the rental row. */
  totalMinor: number
  /** Independent customer concessions applied to the obligation, from the ledger. */
  customerObligationCreditMinor?: number
  amountPaidMinor: number
  balanceDueMinor: number
  depositHeldMinor: number
  /**
   * Deposit money applied to this rental's charges, from the authoritative
   * position. Part of `amountPaidMinor` and NOT a payment the customer made.
   */
  depositAppliedMinor?: number
  /** Agency costs are shown only to staff allowed to see what the hire cost. */
  canViewCosts: boolean
  /** Authoritative tax facts; never recomputed from the rental total here. */
  taxFacts?: TaxDocumentFacts | null
}

interface Figure {
  label: string
  value: string
  hint?: string
  tone?: 'critical' | 'positive'
  isLoading?: boolean
}

/**
 * What this rental is worth, in one line, above everything that explains it.
 *
 * Every figure here is read from the rental row or from the expense summary
 * view — the same values the Charges and Money sections below are built from.
 * NOTHING on this strip is recomputed in the browser. That is the whole point
 * of it: a second, independently derived total is how a screen ends up telling
 * a renter one number and the books another.
 *
 * The two derived figures are the two halves of one database column.
 * `balance_due_minor` is signed; positive means the customer still owes, and
 * negative means they have paid more than they were charged. Splitting it is
 * presentation, not arithmetic — the sign IS the distinction, and showing a
 * negative "outstanding" would read as a debt that does not exist.
 *
 * The deposit stands apart and is never folded into the total. It is the
 * customer's money held against damage, not the agency's income.
 */
export function FinancialOverview({
  rentalId,
  currency,
  locale,
  totalMinor,
  customerObligationCreditMinor = 0,
  amountPaidMinor,
  balanceDueMinor,
  depositHeldMinor,
  depositAppliedMinor = 0,
  canViewCosts,
  taxFacts,
}: FinancialOverviewProps) {
  const costs = useRentalExpenseSummary(canViewCosts ? rentalId : undefined)
  const cash = (minor: number) => formatMoney(minor, currency, { locale })

  const outstandingMinor = Math.max(balanceDueMinor, 0)
  const creditMinor = Math.max(-balanceDueMinor, 0)

  const costRow = costs.data?.find((row) => row.currency === currency) ?? costs.data?.[0]

  /*
   * "Payments received" was one figure covering two different things, and its
   * hint said "deposits excluded" when the opposite had become true.
   *
   * Applying a deposit to a charge settles that charge, so the inbound leg of
   * the transfer counts towards `amount_paid_minor` -- correctly, because the
   * charge IS settled. But the customer did not hand over that money a second
   * time; it was already the agency's to hold. Labelling the sum "payments
   * received" counts an internal transfer as a new external receipt, which is
   * the distinction this whole work package exists to keep.
   *
   * So the strip splits it: what the customer actually paid, what came from
   * the deposit, and the total settled. The arithmetic is subtraction of two
   * authoritative figures, not a second derivation of either.
   */
  const applied = Math.max(depositAppliedMinor, 0)
  const paidByCustomerMinor = Math.max(amountPaidMinor - applied, 0)

  const figures: Figure[] = [
    {
      label: 'Rental charges',
      value: cash(totalMinor),
      hint: 'Original charges, less discounts, plus tax',
    },
    ...(customerObligationCreditMinor > 0
      ? [
          {
            label: 'Customer credits applied',
            value: `−${cash(customerObligationCreditMinor)}`,
            hint: 'Standalone customer credits that reduce the amount payable',
          },
          {
            label: 'Adjusted rental total',
            value: cash(totalMinor - customerObligationCreditMinor),
            hint: 'Current customer obligation',
          },
        ]
      : []),
    /*
     * The split appears only when there is one. With no deposit applied,
     * "paid by customer" and "total settled" are the same number, and showing
     * one figure twice under two labels invites a reader to look for the
     * difference between them.
     */
    ...(applied > 0
      ? [
          {
            label: 'Paid by customer',
            value: cash(paidByCustomerMinor),
            hint: 'Cash, card and transfers',
          },
          {
            label: 'Applied from deposit',
            value: cash(applied),
            hint: 'Moved, not paid again',
          },
          {
            label: 'Total settled',
            value: cash(amountPaidMinor),
            hint: 'Paid, plus applied',
          },
        ]
      : [
          {
            label: 'Paid by customer',
            value: cash(amountPaidMinor),
            hint:
              customerObligationCreditMinor > 0
                ? 'Applied against the adjusted rental total'
                : 'Against the rental total',
          },
        ]),
    {
      label: 'Outstanding',
      value: cash(outstandingMinor),
      hint: outstandingMinor > 0 ? 'Still to collect' : 'Nothing to collect',
      ...(outstandingMinor > 0 ? { tone: 'critical' as const } : {}),
    },
    {
      label: 'Customer credit',
      value: cash(creditMinor),
      hint: creditMinor > 0 ? 'Overpaid — refund or keep on account' : 'None',
      ...(creditMinor > 0 ? { tone: 'positive' as const } : {}),
    },
    { label: 'Deposit still held', value: cash(depositHeldMinor), hint: 'Not part of the total' },
  ]

  if (canViewCosts) {
    figures.push({
      label: 'Agency costs',
      value: costRow ? cash(costRow.total_minor) : cash(0),
      hint: costs.isError
        ? 'Could not be read'
        : costRow
          ? `${costRow.expense_count} recorded`
          : 'None recorded',
      isLoading: costs.isPending,
    })
  }

  const taxRows: TaxDocumentFactComponent[] = [
    ...(taxFacts?.legacy ? [taxFacts.legacy] : []),
    ...(taxFacts?.components ?? []),
  ]

  return (
    <>
      <dl
        className={cn(
          'border-line bg-surface grid grid-cols-2 gap-x-4 gap-y-4 rounded-lg border p-4',
          'sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5',
        )}
      >
        {figures.map((figure) => (
          <div key={figure.label} className="min-w-0">
            <dt className="text-ink-subtle text-[0.6875rem] tracking-wide break-words uppercase">
              {figure.label}
            </dt>
            <dd
              data-numeric=""
              className={cn(
                'mt-1 break-words text-[1.0625rem] font-semibold tabular-nums',
                figure.tone === 'critical' && 'text-critical-700',
                figure.tone === 'positive' && 'text-positive-700',
                !figure.tone && 'text-ink',
              )}
            >
              {figure.isLoading ? '—' : figure.value}
            </dd>
            {figure.hint ? (
              <p className="text-ink-subtle mt-0.5 text-[0.6875rem] break-words">{figure.hint}</p>
            ) : null}
          </div>
        ))}
      </dl>
      {taxFacts && taxRows.length > 0 ? (
        <section
          className="border-line bg-surface rounded-lg border p-4"
          aria-label="Tax breakdown"
        >
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 className="text-ink text-sm font-semibold">Tax breakdown</h3>
            <span className="text-ink-subtle text-xs">Original rental charge tax</span>
          </div>
          <div className="space-y-2">
            {taxRows.map((row, index) => (
              <div
                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3 text-sm"
                key={`${row.tax_version_id ?? row.tax_code ?? 'tax'}-${index}`}
              >
                <span className="min-w-0 break-words">
                  {row.display_name ?? row.tax_code ?? 'Tax'}
                  {typeof row.rate_ppm === 'number' ? ` (${formatTaxRatePpm(row.rate_ppm)})` : ''}
                </span>
                <span className="text-ink-subtle whitespace-nowrap">
                  base {cash(row.taxable_base_minor ?? 0)}
                </span>
                <span data-numeric="" className="text-ink whitespace-nowrap">
                  {cash(row.tax_minor ?? 0)}
                </span>
              </div>
            ))}
          </div>
          {taxFacts.tax_treatment === 'legacy_unallocated' || taxFacts.tax_treatment === 'mixed' ? (
            <p className="text-ink-subtle mt-3 text-xs">
              Historical line-level tax allocation was not recorded for the legacy portion.
            </p>
          ) : null}
          {customerObligationCreditMinor > 0 ? (
            <p className="text-ink-subtle mt-3 text-xs">
              Tax adjustments recorded by customer credit notes are shown with those documents; a
              consolidated net tax figure is not inferred here.
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  )
}
