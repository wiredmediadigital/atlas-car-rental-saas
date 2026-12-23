import { Trash2 } from 'lucide-react'

import { Button } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import { describeChargeLine } from '../charge-description'
import { CHARGE_KIND_LABELS, formatTaxRate, type Quote } from '../pricing'

export interface QuoteSummaryProps {
  quote: Quote
  locale: string
  depositMinor: number
  taxLabel: string | null
  /** Omitted where the lines are not editable — a signed contract, for one. */
  onRemoveLine?: (index: number) => void
  /** Marks lines the desk cannot remove, such as the hire itself. */
  isRemovable?: (index: number) => boolean
}

/**
 * What the customer is being asked to pay, itemised.
 *
 * The deposit is shown apart from the total and never added to it. It is the
 * customer's money held against damage, not income — and a total that quietly
 * included it would be the single most expensive mistake this screen could make.
 */
export function QuoteSummary({
  quote,
  locale,
  depositMinor,
  taxLabel,
  onRemoveLine,
  isRemovable,
}: QuoteSummaryProps) {
  const cash = (minor: number) => formatMoney(minor, quote.currency, { locale })

  /*
   * A quote line is the same charge the ledger will hold, in camelCase. The
   * distance rate on it is in minor units, so it goes through the same
   * rewriting as every other rendering of a charge (MP-023).
   */
  const shown = (line: Quote['lines'][number]) =>
    describeChargeLine(
      {
        kind: line.kind,
        description: line.description,
        unit_amount_minor: line.unitAmountMinor,
      },
      quote.currency,
    )

  return (
    <div className="space-y-3">
      <ul className="divide-line divide-y">
        {quote.lines.map((line, index) => (
          <li key={`${line.kind}-${index}`} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-ink truncate text-[0.8125rem]">{shown(line)}</p>
              <p className="text-ink-subtle text-[0.6875rem]">
                {CHARGE_KIND_LABELS[line.kind]}
                {line.quantity !== 1 ? ` · ${line.quantity} × ${cash(line.unitAmountMinor)}` : ''}
                {line.isTaxable ? '' : ' · not taxed'}
              </p>
            </div>
            <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem]">
              {cash(line.amountMinor)}
            </span>
            {onRemoveLine && (isRemovable?.(index) ?? true) ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRemoveLine(index)}
                aria-label={`Remove ${shown(line)}`}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </li>
        ))}
        {quote.lines.length === 0 ? (
          <li className="text-ink-subtle py-4 text-center text-[0.8125rem]">
            Nothing charged yet.
          </li>
        ) : null}
      </ul>

      <QuoteTotals quote={quote} locale={locale} depositMinor={depositMinor} taxLabel={taxLabel} />
    </div>
  )
}

export interface QuoteTotalsProps {
  quote: Quote
  locale: string
  depositMinor: number
  taxLabel: string | null
}

/**
 * The subtotal, tax and total of a quote, without the lines above them.
 *
 * Split out because the rental screen now draws the charge lines itself, so
 * that a reversed charge can be shown struck through beside the line that took
 * it back. The totals are the same totals either way, and keeping one copy is
 * what stops the two screens quietly disagreeing about what tax is called.
 */
export function QuoteTotals({ quote, locale, depositMinor, taxLabel }: QuoteTotalsProps) {
  const cash = (minor: number) => formatMoney(minor, quote.currency, { locale })

  return (
    <dl className="border-line space-y-1 border-t pt-3">
      <div className="flex justify-between gap-3">
        <dt className="text-ink-muted text-[0.8125rem]">Rental</dt>
        <dd data-numeric="" className="text-ink text-[0.8125rem]">
          {cash(quote.subtotalMinor)}
        </dd>
      </div>
      {quote.extrasMinor > 0 ? (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted text-[0.8125rem]">Extras</dt>
          <dd data-numeric="" className="text-ink text-[0.8125rem]">
            {cash(quote.extrasMinor)}
          </dd>
        </div>
      ) : null}
      {quote.discountMinor > 0 ? (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted text-[0.8125rem]">Discount</dt>
          <dd data-numeric="" className="text-ink text-[0.8125rem]">
            −{cash(quote.discountMinor)}
          </dd>
        </div>
      ) : null}
      {/*
        A reversal is not a discount. Both reduce the total by the same
        arithmetic, and only one of them is something the agency agreed with
        the customer -- "Discount" on a contract where nobody agreed a discount
        misreports the deal. The charges list above shows each reversal against
        the charge it corrects, with its reason and its timestamp; this is the
        same money, totalled.
      */}
      {quote.reversalMinor > 0 ? (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted text-[0.8125rem]">
            Reversed charges
            <span className="text-ink-subtle block text-[0.6875rem]">
              Corrections, not discounts
            </span>
          </dt>
          <dd data-numeric="" className="text-ink text-[0.8125rem]">
            −{cash(quote.reversalMinor)}
          </dd>
        </div>
      ) : null}
      {quote.taxBreakdown?.length ? (
        quote.taxBreakdown.map((tax) => (
          <div key={tax.taxId} className="flex justify-between gap-3">
            <dt className="text-ink-muted text-[0.8125rem]">
              {tax.displayName}
              {typeof tax.ratePpm === 'number'
                ? ` (${(tax.ratePpm / 10_000).toLocaleString(locale, { maximumFractionDigits: 4 })}%)`
                : ''}
            </dt>
            <dd data-numeric="" className="text-ink text-[0.8125rem]">
              {cash(tax.amountMinor)}
            </dd>
          </div>
        ))
      ) : quote.taxRateBps > 0 || quote.taxMinor !== 0 ? (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted text-[0.8125rem]">
            {quote.taxBreakdown !== undefined ? (
              'Total tax'
            ) : (
              <>
                {taxLabel || 'Tax'}{' '}
                {quote.taxRateBps > 0 ? `(${formatTaxRate(quote.taxRateBps)})` : ''}
              </>
            )}
          </dt>
          <dd data-numeric="" className="text-ink text-[0.8125rem]">
            {cash(quote.taxMinor)}
          </dd>
        </div>
      ) : null}

      <div className="border-line mt-2 flex justify-between gap-3 border-t pt-2">
        <dt className="text-ink text-[0.9375rem] font-semibold">Total</dt>
        <dd data-numeric="" className="text-ink text-[0.9375rem] font-semibold">
          {cash(quote.totalMinor)}
        </dd>
      </div>

      {depositMinor > 0 ? (
        <div className="flex justify-between gap-3 pt-1">
          <dt className="text-ink-subtle text-[0.75rem]">Refundable deposit, held separately</dt>
          <dd data-numeric="" className="text-ink-subtle text-[0.75rem]">
            {cash(depositMinor)}
          </dd>
        </div>
      ) : null}
    </dl>
  )
}
