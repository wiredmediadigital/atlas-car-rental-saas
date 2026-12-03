import { Download, FileText, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Spinner,
  useToast,
  type BadgeTone,
} from '@/components/ui'
import { rentalDetailPath } from '@/app/routes/paths'
import type { InvoiceKind, InvoiceRow, InvoiceStatus } from '@/features/invoices/api'
import { INVOICE_PAGE_SIZE } from '@/features/invoices/api'
import { downloadDocument } from '@/features/invoices/download'
import { useInvoices } from '@/features/invoices/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

/**
 * Every invoice and credit note the agency has raised.
 *
 * Search is over the document number alone, and deliberately so: the rest of
 * a document lives in frozen jsonb, and a filter that searched half of it
 * would quietly miss rows — which, for somebody checking whether an invoice
 * was ever raised, is the one answer that must not be wrong by omission.
 */

function tone(invoice: InvoiceRow): BadgeTone {
  if (invoice.status === 'void') return 'critical'
  if (invoice.status === 'draft') return 'neutral'
  return invoice.kind === 'credit_note' ? 'caution' : 'positive'
}

function label(invoice: InvoiceRow): string {
  if (invoice.kind === 'credit_note') return 'Credit note'
  if (invoice.status === 'draft') return 'Draft'
  if (invoice.status === 'void') return 'Void'
  return 'Issued'
}

export function InvoicesPage() {
  const toast = useToast()
  const organization = useOrganization()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all')
  const [kind, setKind] = useState<InvoiceKind | 'all'>('all')
  const [page, setPage] = useState(0)
  const [downloading, setDownloading] = useState<string | null>(null)

  const invoicesQuery = useInvoices({ search, status, kind, page })
  const rows = invoicesQuery.data?.rows ?? []
  const total = invoicesQuery.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / INVOICE_PAGE_SIZE))

  const zone = { locale: organization.locale, timeZone: organization.time_zone }

  const download = async (invoice: InvoiceRow) => {
    setDownloading(invoice.id)
    try {
      await downloadDocument(invoice)
    } catch (error) {
      toast.error('Could not produce the document', toErrorMessage(error))
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices"
        description="Issued documents are frozen. Corrections are credit notes, with their own numbers."
      />

      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            placeholder="Document number"
            prefix={<Search className="size-4" />}
            aria-label="Search by document number"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as InvoiceStatus | 'all')
              setPage(0)
            }}
            aria-label="Status"
            options={[
              { value: 'all', label: 'Any status' },
              { value: 'draft', label: 'Draft' },
              { value: 'issued', label: 'Issued' },
              { value: 'void', label: 'Void' },
            ]}
          />
          <Select
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as InvoiceKind | 'all')
              setPage(0)
            }}
            aria-label="Document kind"
            options={[
              { value: 'all', label: 'Invoices and credit notes' },
              { value: 'invoice', label: 'Invoices' },
              { value: 'credit_note', label: 'Credit notes' },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          {invoicesQuery.isPending ? <Spinner label="Loading invoices" /> : null}

          {!invoicesQuery.isPending && rows.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No documents match"
              description="Invoices are raised from a rental, on its documents tab."
            />
          ) : null}

          <ul className="divide-y divide-border">
            {rows.map((invoice) => (
              <li
                key={invoice.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">
                      {invoice.document_number ?? 'Not yet numbered'}
                    </span>
                    <Badge tone={tone(invoice)}>{label(invoice)}</Badge>
                  </div>
                  <p className="text-sm text-muted">
                    {formatMoney(invoice.total_minor, invoice.currency)}
                    {invoice.issued_at
                      ? ` · ${formatDateTime(new Date(invoice.issued_at), zone)}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    to={rentalDetailPath(invoice.rental_id)}
                    className="text-sm underline underline-offset-2"
                  >
                    Rental
                  </Link>
                  {invoice.status !== 'draft' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<Download />}
                      onClick={() => void download(invoice)}
                      isLoading={downloading === invoice.id}
                    >
                      PDF
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          {pages > 1 ? (
            <div className="flex items-center justify-between pt-3">
              <span className="text-sm text-muted">
                Page {page + 1} of {pages} · {total} documents
              </span>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page + 1 >= pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}
