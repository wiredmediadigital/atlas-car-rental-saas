import { Download } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Button, Skeleton } from '@/components/ui'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { InvoiceLedgerEntry } from '@/types/database'

import { documentTypeLabel } from '../ledger'
import { CreditStatusBadge, DocumentLifecycleBadge, SettlementBadge } from './InvoiceStatusBadges'
import { OutstandingAmount } from './InvoiceTable'

export interface InvoiceCardListProps {
  rows: readonly InvoiceLedgerEntry[]
  locale: string
  timeZone: string
  isLoading?: boolean
  downloadingId?: string | null
  onDownload: (row: InvoiceLedgerEntry) => void
}

/**
 * The document list below the table breakpoint.
 *
 * The same facts reordered for a narrow screen rather than the table squeezed
 * onto a phone. The document number and its amount lead, because somebody
 * looking this up on a phone is answering "did we invoice that, and for how
 * much" — and the statuses sit under them rather than beside, so none of the
 * three has to be dropped to make the row fit.
 */
export function InvoiceCardList({
  rows,
  locale,
  timeZone,
  isLoading,
  downloadingId,
  onDownload,
}: InvoiceCardListProps) {
  if (isLoading) {
    return (
      <ul className="divide-line divide-y lg:hidden">
        {Array.from({ length: 5 }).map((_, index) => (
          <li key={index} className="space-y-2 px-4 py-3.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <ul className="divide-line divide-y lg:hidden">
      {rows.map((row) => (
        <li key={row.id} className="px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-ink truncate text-[0.8125rem] font-medium">
                {row.document_number ?? 'Not yet numbered'}
              </p>
              <p className="text-ink-subtle mt-0.5 truncate text-[0.75rem]">
                {documentTypeLabel(row.kind)}
                {row.customer_name ? ` · ${row.customer_name}` : ''}
              </p>
            </div>
            <span data-numeric="" className="text-ink shrink-0 text-[0.8125rem] font-medium">
              {formatMoney(row.total_minor, row.currency, { locale })}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <DocumentLifecycleBadge status={row.status} />
            {/* The line above already names the type; see InvoiceTable. */}
            {row.credit_status === 'credit_note' ? null : (
              <CreditStatusBadge status={row.credit_status} />
            )}
            <SettlementBadge status={row.settlement} />
          </div>

          <div className="text-ink-muted mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.75rem]">
            <span>
              {row.issued_at
                ? formatDate(new Date(row.issued_at), { locale, timeZone })
                : 'Not yet issued'}
            </span>
            <span>
              Paid {formatMoney(row.settled_minor, row.currency, { locale })}
            </span>
            <span className="inline-flex items-center gap-1">
              Outstanding
              <OutstandingAmount row={row} locale={locale} />
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Link
              to={rentalDetailPath(row.rental_id)}
              className="text-ink text-[0.75rem] underline underline-offset-2"
            >
              {row.rental_reference ?? 'Open rental'}
            </Link>
            {row.status === 'draft' ? null : (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Download />}
                onClick={() => onDownload(row)}
                isLoading={downloadingId === row.id}
                aria-label={`Download ${row.document_number ?? 'this document'} as a PDF`}
              >
                PDF
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
