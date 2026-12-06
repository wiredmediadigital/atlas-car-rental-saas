import { Skeleton } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { InvoiceSummaryRow } from '@/types/database'

export interface InvoiceSummaryCardsProps {
  rows: readonly InvoiceSummaryRow[]
  locale: string
  isLoading?: boolean
}

/**
 * What the agency has invoiced, one currency at a time.
 *
 * TWO CURRENCIES ARE NEVER ADDED. This product holds no exchange rate and will
 * not invent one, so an agency invoicing in EUR and MAD gets two sets of
 * figures rather than one meaningless sum. Each group names its currency in
 * the heading, which is also what stops somebody reading the second group as
 * a continuation of the first.
 *
 * THE SCOPE IS SAID OUT LOUD. These totals come from the database over every
 * document the agency has, not from the rows below — which are filtered,
 * paged, and usually twenty-five of several thousand. A summary that silently
 * means something different from the list under it is how a reconciliation
 * goes wrong quietly.
 */
export function InvoiceSummaryCards({ rows, locale, isLoading }: InvoiceSummaryCardsProps) {
  if (isLoading) {
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="border-line bg-surface rounded-lg border px-4 py-3">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="mt-2 h-3 w-20" />
          </div>
        ))}
      </div>
    )
  }

  // Nothing has been invoiced yet. The list below already says so, and a row
  // of zeroes beside it reads as two problems instead of one plain fact.
  if (rows.length === 0) return null

  return (
    <section aria-label="Invoicing totals" className="space-y-4">
      {rows.map((row) => {
        const money = (minor: number) => formatMoney(minor, row.currency, { locale })

        return (
          <div key={row.currency} className="space-y-2">
            <p className="eyebrow">
              {row.currency} · every document on file, not the filtered list below
            </p>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <SummaryTile
                figure={money(row.invoices_total_minor)}
                caption={`Invoices issued · ${row.invoices_issued}`}
              />
              <SummaryTile
                figure={money(Math.max(row.net_invoiced_minor - row.outstanding_minor, 0))}
                caption="Paid or otherwise settled"
              />
              <SummaryTile
                figure={money(row.outstanding_minor)}
                caption={`Outstanding · ${row.outstanding_documents} documents`}
              />
              <SummaryTile
                figure={money(row.credit_notes_total_minor)}
                caption={`Credit notes issued · ${row.credit_notes_issued}`}
              />
              <SummaryTile
                figure={money(row.net_invoiced_minor)}
                caption={`Net invoiced in ${row.currency}`}
              />
            </div>
          </div>
        )
      })}
    </section>
  )
}

function SummaryTile({ figure, caption }: { figure: string; caption: string }) {
  return (
    <div className="border-line bg-surface rounded-lg border px-4 py-3">
      <span data-numeric="" className="text-ink block text-[1.25rem] leading-7 font-semibold">
        {figure}
      </span>
      <span className="text-ink-subtle block truncate text-[0.6875rem]">{caption}</span>
    </div>
  )
}
