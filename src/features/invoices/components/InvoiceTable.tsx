import { Download } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Button, Skeleton } from '@/components/ui'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { InvoiceLedgerEntry } from '@/types/database'

import { documentTypeLabel, presentOutstanding } from '../ledger'
import { CreditStatusBadge, DocumentLifecycleBadge, SettlementBadge } from './InvoiceStatusBadges'

export interface InvoiceTableProps {
  rows: readonly InvoiceLedgerEntry[]
  locale: string
  timeZone: string
  isLoading?: boolean
  /** Null while nothing is being rendered. */
  downloadingId?: string | null
  onDownload: (row: InvoiceLedgerEntry) => void
}

/**
 * The financial document list as a table.
 *
 * Columns in the order somebody checking the books reads them: which document,
 * what kind, who it was raised against, which booking, when, where it stands,
 * and only then the money. The two monetary columns sit at the end, right
 * aligned and in tabular figures, so an eye running down them compares digits
 * in the same place.
 *
 * No row-wide link. Two things in each row are worth opening — the booking and
 * the PDF — and a stretched link over the whole row makes the first one
 * ambiguous and the second one a trap for anybody using a keyboard.
 */
export function InvoiceTable({
  rows,
  locale,
  timeZone,
  isLoading,
  downloadingId,
  onDownload,
}: InvoiceTableProps) {
  return (
    <div className="hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[1080px] border-collapse text-start">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="eyebrow px-5 py-2.5 text-start font-semibold">
              Document
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Type
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Customer
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Rental
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Issued
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Status
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-start font-semibold">
              Settlement
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Amount
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Paid
            </th>
            <th scope="col" className="eyebrow px-3 py-2.5 text-end font-semibold">
              Outstanding
            </th>
            <th scope="col" className="w-20 px-3 py-2.5">
              <span className="sr-only">Document file</span>
            </th>
          </tr>
        </thead>

        <tbody className="divide-line divide-y">
          {isLoading
            ? Array.from({ length: 6 }).map((_, index) => (
                <tr key={index}>
                  <td className="px-5 py-3">
                    <Skeleton className="h-4 w-28" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-36" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="ms-auto h-4 w-20" />
                  </td>
                  <td />
                </tr>
              ))
            : rows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted transition-colors">
                  <td className="px-5 py-3">
                    <span className="text-ink text-[0.875rem] leading-5 font-medium">
                      {row.document_number ?? 'Not yet numbered'}
                    </span>
                  </td>

                  <td className="text-ink-muted px-3 py-3 text-[0.8125rem]">
                    {documentTypeLabel(row.kind)}
                  </td>

                  <td className="px-3 py-3">
                    <p className="text-ink truncate text-[0.8125rem]">{row.customer_name ?? '—'}</p>
                  </td>

                  <td className="px-3 py-3 text-[0.8125rem]">
                    <Link to={rentalDetailPath(row.rental_id)} className="text-ink hover:underline">
                      {row.rental_reference ?? 'Open rental'}
                    </Link>
                  </td>

                  <td className="text-ink-muted px-3 py-3 text-[0.8125rem]">
                    {row.issued_at
                      ? formatDate(new Date(row.issued_at), { locale, timeZone })
                      : '—'}
                  </td>

                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DocumentLifecycleBadge status={row.status} />
                      {/*
                       * A credit note's credit status is the words "Credit
                       * note", which the Type column two places left already
                       * says. Printing it twice in one row buys nothing and
                       * makes the badge that does carry news — partly or
                       * fully credited — harder to spot.
                       */}
                      {row.credit_status === 'credit_note' ? null : (
                        <CreditStatusBadge status={row.credit_status} />
                      )}
                    </div>
                  </td>

                  <td className="px-3 py-3">
                    <SettlementBadge status={row.settlement} />
                  </td>

                  <td className="px-3 py-3 text-end text-[0.8125rem]">
                    <span data-numeric="" className="text-ink font-medium">
                      {formatMoney(row.total_minor, row.currency, { locale })}
                    </span>
                  </td>

                  <td className="px-3 py-3 text-end text-[0.8125rem]">
                    <span data-numeric="" className="text-ink-muted">
                      {formatMoney(row.settled_minor, row.currency, { locale })}
                    </span>
                  </td>

                  <td className="px-3 py-3 text-end text-[0.8125rem]">
                    <OutstandingAmount row={row} locale={locale} />
                  </td>

                  <td className="px-3 py-3 text-end">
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
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * What this document still has outstanding, or an honest refusal to say.
 *
 * A credit note, a draft, a voided document and an invoice credited in full
 * all have nothing to collect, and none of them should show a zero: a zero in
 * a money column reads as "settled", which claims a payment that never
 * happened. Where the figure comes from allocations, the note beside it says
 * so — that number counts only money named against this document, and a
 * booking with two invoices has payments that belong to neither on their own.
 */
export function OutstandingAmount({ row, locale }: { row: InvoiceLedgerEntry; locale: string }) {
  const outstanding = presentOutstanding(row)

  if (outstanding.amountMinor === null) {
    return (
      <span className="text-ink-subtle" title={outstanding.note ?? undefined}>
        —
      </span>
    )
  }

  return (
    <span className="inline-flex flex-col items-end">
      <span data-numeric="" className="text-ink font-medium">
        {formatMoney(outstanding.amountMinor, row.currency, { locale })}
      </span>
      {outstanding.note ? (
        <span className="text-ink-subtle mt-0.5 max-w-[14rem] text-[0.6875rem] text-balance">
          {outstanding.note}
        </span>
      ) : null}
    </span>
  )
}
