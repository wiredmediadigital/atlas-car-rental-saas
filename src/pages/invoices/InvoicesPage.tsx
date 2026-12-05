import { Download, FileText, SearchX } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, Card, EmptyState, ListPagination, PageHeader, useToast } from '@/components/ui'
import { fetchInvoiceDocument, fetchInvoiceLedgerForExport } from '@/features/invoices/api'
import { InvoiceCardList } from '@/features/invoices/components/InvoiceCardList'
import { InvoiceSummaryCards } from '@/features/invoices/components/InvoiceSummaryCards'
import { InvoiceTable } from '@/features/invoices/components/InvoiceTable'
import { InvoiceToolbar } from '@/features/invoices/components/InvoiceToolbar'
import { downloadDocument } from '@/features/invoices/download'
import { exportInvoiceLedger } from '@/features/invoices/export'
import {
  countActiveFilters,
  invoiceFilterLabel,
  type InvoiceKindFilter,
  type InvoiceLedgerFilters,
  type InvoiceSettlementFilter,
  type InvoiceStatusFilter,
} from '@/features/invoices/ledger'
import { useInvoiceLedger, useInvoiceSummary } from '@/features/invoices/queries'
import { useCsvExport } from '@/features/exports/useCsvExport'
import { useOrganization } from '@/features/workspace/workspace-context'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { InvoiceLedgerEntry } from '@/types/database'

/**
 * Every invoice and credit note the agency has raised.
 *
 * ONE ROW PER DOCUMENT, THREE STATUSES PER ROW. The lifecycle, what has been
 * credited and what is left to collect are kept apart all the way to the
 * screen, because the one thing this page must never do is present a fully
 * credited invoice as an active collectible one. Such a document stays listed,
 * stays downloadable and stays immutable — it is simply no longer money
 * anybody will collect, and it says so in as many words.
 *
 * FILTERS LIVE IN THE URL. "Everything unpaid in November" is a view somebody
 * wants to bookmark and send to a colleague. Identifiers never go there: a
 * document number is printed on a document the customer already holds, but
 * the database's own keys have no business in a shareable link.
 *
 * THE FIGURES AT THE TOP ARE NOT THE FIGURES BELOW. The cards are agency-wide
 * totals from the database, one set per currency; the table is a filtered
 * page of at most twenty-five rows. The cards say which they are rather than
 * leaving anybody to infer it.
 */

const KINDS: readonly InvoiceKindFilter[] = ['all', 'invoice', 'credit_note']
const STATUSES: readonly InvoiceStatusFilter[] = ['all', 'draft', 'issued', 'void']
/*
 * `not_applicable` is absent on purpose, and must stay absent: the toolbar
 * does not offer it, so a URL carrying it would leave the Settlement control
 * blank while the list was quietly filtered. It falls back to "all" instead.
 */
const SETTLEMENTS: readonly InvoiceSettlementFilter[] = [
  'all',
  'paid',
  'part_paid',
  'unpaid',
  'not_collectible',
]

function oneOf<T extends string>(allowed: readonly T[], value: string | null, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

/** An ISO date, or nothing. A half-typed one would filter the list to empty. */
function isoDate(value: string | null): string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''
}

export function InvoicesPage() {
  const toast = useToast()
  const organization = useOrganization()
  const [searchParams, setSearchParams] = useSearchParams()
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const filters: InvoiceLedgerFilters = useMemo(
    () => ({
      search: searchParams.get('q') ?? '',
      kind: oneOf(KINDS, searchParams.get('kind'), 'all'),
      status: oneOf(STATUSES, searchParams.get('status'), 'all'),
      settlement: oneOf(SETTLEMENTS, searchParams.get('settlement'), 'all'),
      issuedFrom: isoDate(searchParams.get('from')),
      issuedTo: isoDate(searchParams.get('to')),
    }),
    [searchParams],
  )

  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1)

  const updateParams = useCallback(
    (mutate: (params: URLSearchParams) => void, { resetPage = true } = {}) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          mutate(next)
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const handleFilterChange = useCallback(
    (patch: Partial<InvoiceLedgerFilters>) => {
      updateParams((params) => {
        const set = (key: string, value: string, absent: string) => {
          if (value === absent) params.delete(key)
          else params.set(key, value)
        }

        if (patch.search !== undefined) set('q', patch.search, '')
        if (patch.kind !== undefined) set('kind', patch.kind, 'all')
        if (patch.status !== undefined) set('status', patch.status, 'all')
        if (patch.settlement !== undefined) set('settlement', patch.settlement, 'all')
        if (patch.issuedFrom !== undefined) set('from', patch.issuedFrom, '')
        if (patch.issuedTo !== undefined) set('to', patch.issuedTo, '')
      })
    },
    [updateParams],
  )

  const clearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true })
  }, [setSearchParams])

  const ledgerQuery = useInvoiceLedger({ ...filters, page })
  const summaryQuery = useInvoiceSummary()

  const filterLabel = invoiceFilterLabel(filters)

  const { exportNow, isExporting } = useCsvExport({
    fetchRows: useCallback(
      () => fetchInvoiceLedgerForExport({ ...filters, organizationId: organization.id }),
      [filters, organization.id],
    ),
    build: exportInvoiceLedger,
    filterLabel,
    noun: 'documents',
  })

  /*
   * A ledger row carries no snapshot — the view leaves that large jsonb column
   * behind on purpose — so the document itself is fetched for the one the
   * person asked for, and the renderer gets exactly what it has always got.
   */
  const download = useCallback(
    async (row: InvoiceLedgerEntry) => {
      setDownloadingId(row.id)
      try {
        await downloadDocument(await fetchInvoiceDocument(row.id))
      } catch (error) {
        toast.error('Could not produce the document', toErrorMessage(error))
      } finally {
        setDownloadingId(null)
      }
    },
    [toast],
  )

  const handleDownload = useCallback((row: InvoiceLedgerEntry) => void download(row), [download])

  const rows = ledgerQuery.data?.rows ?? []
  const total = ledgerQuery.data?.total ?? 0
  const pageCount = ledgerQuery.data?.pageCount ?? 1

  const activeFilterCount = countActiveFilters(filters)
  const isFiltered = activeFilterCount > 0 || filters.search !== ''
  const hasAnyDocuments = total > 0 || isFiltered

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        eyebrow="Finance"
        description={
          total > 0
            ? `${total} ${total === 1 ? 'document' : 'documents'} match. Issued documents are frozen; corrections are credit notes, with their own numbers.`
            : 'Issued documents are frozen. Corrections are credit notes, with their own numbers.'
        }
        actions={
          <Button
            variant="secondary"
            leadingIcon={<Download />}
            onClick={() => void exportNow()}
            isLoading={isExporting}
            disabled={isExporting || !hasAnyDocuments}
          >
            Export
          </Button>
        }
      />

      <InvoiceSummaryCards
        rows={summaryQuery.data ?? []}
        locale={organization.locale}
        isLoading={summaryQuery.isPending}
      />

      {hasAnyDocuments ? (
        <InvoiceToolbar
          filters={filters}
          onChange={handleFilterChange}
          activeFilterCount={activeFilterCount}
          onClearAll={clearAll}
        />
      ) : null}

      <Card className="overflow-hidden">
        {ledgerQuery.isError ? (
          <ErrorState error={ledgerQuery.error} onRetry={() => void ledgerQuery.refetch()} />
        ) : ledgerQuery.isPending ? (
          <>
            <InvoiceTable
              rows={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              isLoading
              onDownload={handleDownload}
            />
            <InvoiceCardList
              rows={[]}
              locale={organization.locale}
              timeZone={organization.time_zone}
              isLoading
              onDownload={handleDownload}
            />
          </>
        ) : rows.length === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={SearchX}
              title="No documents match these filters"
              description="Try a different search term, or clear the filters to see every document."
              action={
                <Button variant="secondary" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={FileText}
              title="No invoices yet"
              description="Invoices are raised from a rental, on its documents tab. A credit note follows from the invoice it corrects."
            />
          )
        ) : (
          <>
            <InvoiceTable
              rows={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              downloadingId={downloadingId}
              onDownload={handleDownload}
            />
            <InvoiceCardList
              rows={rows}
              locale={organization.locale}
              timeZone={organization.time_zone}
              downloadingId={downloadingId}
              onDownload={handleDownload}
            />
          </>
        )}

        <ListPagination
          page={page}
          pageCount={pageCount}
          total={total}
          noun="document"
          onPageChange={(next) =>
            updateParams((params) => params.set('page', String(next)), { resetPage: false })
          }
        />
      </Card>
    </div>
  )
}
