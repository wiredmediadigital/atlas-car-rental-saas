import { Download, FileText, Receipt, Undo2 } from 'lucide-react'
import { recoverIssuedCredit } from '../credit-retry'
import { useEffect, useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  EmptyState,
  Field,
  Input,
  useToast,
  type BadgeTone,
} from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

import type { InvoiceRow } from '../api'
import {
  useCreditInvoice,
  useInvoicePosition,
  useIssueInvoice,
  useRentalInvoices,
  useVoidInvoice,
} from '../queries'
import { downloadDocument } from '../download'
import { CreditLines } from './CreditLines'
import { InvoicePositionNotice } from './InvoicePositionNotice'

export interface InvoicePanelProps {
  rentalId: string
  canIssue: boolean
  canCorrect: boolean
  /** Why issuing is unavailable, when it is. */
  unavailableReason?: string
  locale: string
  timeZone: string
}

function statusTone(invoice: InvoiceRow): BadgeTone {
  if (invoice.status === 'void') return 'critical'
  if (invoice.status === 'draft') return 'neutral'
  return invoice.kind === 'credit_note' ? 'caution' : 'positive'
}

function label(invoice: InvoiceRow): string {
  if (invoice.kind === 'credit_note') return 'Credit note'
  if (invoice.status === 'draft') return 'Draft'
  if (invoice.status === 'void') return 'Voided'
  if (invoice.credit_status === 'fully_credited') return 'Fully credited'
  if (invoice.credit_status === 'partly_credited') return 'Partially credited'
  if (invoice.settlement === 'paid') return 'Issued / Paid'
  if (invoice.settlement === 'part_paid') return 'Issued / Part paid'
  if (invoice.settlement === 'unpaid') return 'Issued / Unpaid'
  return 'Issued'
}

function remainingCreditableMinor(invoice: InvoiceRow): number {
  return Math.max(invoice.total_minor - (invoice.credited_minor ?? 0), 0)
}

function creditEligible(invoice: InvoiceRow): boolean {
  return (
    invoice.kind === 'invoice' &&
    invoice.status === 'issued' &&
    invoice.credit_status !== 'fully_credited' &&
    (invoice.credited_minor === undefined || invoice.credited_minor < invoice.total_minor)
  )
}

function voidEligible(invoice: InvoiceRow): boolean {
  return (
    invoice.kind === 'invoice' &&
    invoice.status === 'issued' &&
    invoice.credit_status !== 'partly_credited' &&
    invoice.credit_status !== 'fully_credited' &&
    (invoice.allocated_minor === undefined || invoice.allocated_minor <= 0) &&
    (invoice.settlement === undefined || invoice.settlement === 'unpaid')
  )
}

/**
 * The invoices raised against one rental.
 *
 * Issuing freezes what the rental's charges said at that moment and takes a
 * number from the agency's own sequence. Amending the rental afterwards
 * changes the rental and leaves the invoice exactly as it was — which is the
 * whole point of issuing a document rather than displaying one, and the
 * reason the correction below is a credit note and not an edit.
 */
export function InvoicePanel({
  rentalId,
  canIssue,
  canCorrect,
  unavailableReason,
  locale,
  timeZone,
}: InvoicePanelProps) {
  const toast = useToast()
  const invoicesQuery = useRentalInvoices(rentalId)
  const positionQuery = useInvoicePosition(rentalId)
  const issue = useIssueInvoice()
  const voidInvoice = useVoidInvoice()
  const credit = useCreditInvoice()

  const [downloading, setDownloading] = useState<string | null>(null)
  const [voiding, setVoiding] = useState<InvoiceRow | null>(null)
  const [crediting, setCrediting] = useState<InvoiceRow | null>(null)
  const [reason, setReason] = useState('')
  const [creditAmount, setCreditAmount] = useState('')

  useEffect(() => {
    if (!canCorrect) return
    for (const note of invoicesQuery.data ?? []) {
      if (recoverIssuedCredit(note)) {
        if (crediting?.id === note.credits_invoice_id) {
          // Finish processing the refreshed document list before closing its draft.
          queueMicrotask(() => {
            setCrediting(null)
            setReason('')
            setCreditAmount('')
          })
        }
        toast.success(
          'Credit note ' + (note.document_number ?? '') + ' confirmed',
          'The earlier request succeeded. Review the issued note before making another correction.',
        )
      }
    }
  }, [canCorrect, crediting, invoicesQuery.data, toast])
  const invoices = invoicesQuery.data ?? []
  const zone = { locale, timeZone }
  const position = positionQuery.data
  const hasCompetingLiveInvoice = invoices.some(
    (invoice) =>
      invoice.kind === 'invoice' &&
      invoice.status === 'issued' &&
      invoice.credit_status !== 'fully_credited',
  )
  const canRaiseInvoice =
    canIssue &&
    !hasCompetingLiveInvoice &&
    (!position || position.state === 'not_invoiced' || position.state === 'fully_credited')

  const raise = async () => {
    try {
      // Generated here, once, and reused by every retry the mutation makes.
      // A key minted inside the request would make each attempt a new
      // invoice, which is the failure it exists to prevent.
      const invoice = await issue.mutateAsync({
        rentalId,
        idempotencyKey: crypto.randomUUID(),
      })
      toast.success(
        `Invoice ${invoice.document_number ?? ''} issued`,
        'The document is frozen as the charges stand now.',
      )
    } catch (error) {
      toast.error('Could not issue the invoice', toErrorMessage(error))
    }
  }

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

  const confirmVoid = async () => {
    if (!voiding) return
    try {
      await voidInvoice.mutateAsync({ invoiceId: voiding.id, reason })
      toast.success('Invoice voided', 'Its number stays used, so the sequence keeps no gap.')
      setVoiding(null)
      setReason('')
    } catch (error) {
      toast.error('Could not void the invoice', toErrorMessage(error))
    }
  }

  const confirmCredit = async () => {
    if (!crediting) return
    const trimmed = creditAmount.trim()
    const amountMinor = trimmed === '' ? null : parseMoneyToMinor(trimmed, crediting.currency)
    if (trimmed !== '' && amountMinor === null) {
      toast.error(
        'That amount could not be read',
        'Enter a figure, or leave it blank to credit the balance.',
      )
      return
    }
    const remainingMinor = remainingCreditableMinor(crediting)
    if (amountMinor !== null && amountMinor > remainingMinor) {
      toast.error(
        'Credit amount is too high',
        `Enter no more than ${formatMoney(remainingMinor, crediting.currency)}.`,
      )
      return
    }
    try {
      const note = await credit.mutateAsync({
        invoiceId: crediting.id,
        reason,
        amountMinor,
        idempotencyKey: crypto.randomUUID(),
      })
      toast.success(
        `Credit note ${note.document_number ?? ''} issued`,
        'The invoice it corrects is unchanged.',
      )
      setCrediting(null)
      setReason('')
      setCreditAmount('')
    } catch (error) {
      toast.error('Could not raise the credit note', toErrorMessage(error))
    }
  }

  return (
    <Card>
      <CardHeader
        title="Invoices"
        description="Issued invoices are frozen. Corrections are credit notes."
        actions={
          canRaiseInvoice ? (
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Receipt />}
              onClick={() => void raise()}
              isLoading={issue.isPending}
            >
              Issue invoice
            </Button>
          ) : null
        }
      />

      <CardBody className="space-y-3">
        {!canRaiseInvoice && (unavailableReason || position?.state === 'current') ? (
          <Alert tone="info" title="Invoice already issued">
            {unavailableReason ?? 'An invoice has already been issued for this rental.'}
          </Alert>
        ) : null}

        {/* An issued document is frozen and the rental is not. This says so
            when the two have drifted, rather than leaving the customer to
            notice. */}
        <InvoicePositionNotice rentalId={rentalId} canCorrect={canCorrect} />

        {invoices.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No invoice yet"
            description="Issuing one freezes the charges as they stand and gives the document a number."
          />
        ) : null}

        {invoices.map((invoice) => (
          <div
            key={invoice.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {/* A draft has no number yet, and saying so beats repeating
                    the badge beside it. */}
                <span className="font-medium">{invoice.document_number ?? 'Not yet numbered'}</span>
                <Badge tone={statusTone(invoice)}>{label(invoice)}</Badge>
              </div>
              <p className="text-sm text-muted">
                {formatMoney(invoice.total_minor, invoice.currency)}
                {invoice.issued_at
                  ? ` · issued ${formatDateTime(new Date(invoice.issued_at), zone)}`
                  : ''}
                {invoice.void_reason ? ` · ${invoice.void_reason}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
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

              {canCorrect && creditEligible(invoice) ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCreditAmount('')
                      setReason('')
                      setCrediting(invoice)
                    }}
                  >
                    Credit
                  </Button>
                  {voidEligible(invoice) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<Undo2 />}
                      onClick={() => setVoiding(invoice)}
                    >
                      Void
                    </Button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        ))}
      </CardBody>

      <Dialog open={voiding !== null} onOpenChange={(open) => !open && setVoiding(null)}>
        <DialogContent title="Void this invoice?">
          <p className="text-sm text-muted">
            The document stays on record and keeps its number, so the agency&rsquo;s sequence has no
            gap. This invoice is no longer collectible. The underlying rental charges remain
            unchanged.
          </p>
          <Field label="Reason" hint="Recorded on the document.">
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVoiding(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmVoid()}
              isLoading={voidInvoice.isPending}
              disabled={reason.trim() === ''}
            >
              Void invoice
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={crediting !== null} onOpenChange={(open) => !open && setCrediting(null)}>
        <DialogContent title="Raise a credit note">
          <p className="text-sm text-muted">
            The invoice is left exactly as it was. The credit note gets its own number and reduces
            the net invoiced amount. The underlying rental charges remain unchanged.
          </p>
          {crediting &&
          (crediting.tax_minor > 0 ||
            crediting.tax_rate_bps > 0 ||
            ('lines' in crediting.snapshot &&
              crediting.snapshot.lines?.some(
                (line) => line.tax_selection_recorded || line.amount_minor <= 0,
              ))) ? (
            <CreditLines
              key={crediting.id}
              invoice={crediting}
              pending={credit.isPending}
              onClose={() => setCrediting(null)}
              onIssue={async (input) => {
                const note = await credit.mutateAsync(input)
                toast.success(
                  'Credit note ' + (note.document_number ?? '') + ' issued',
                  'The invoice it corrects is unchanged.',
                )
                setCrediting(null)
              }}
            />
          ) : (
            <>
              <p className="text-sm">
                Historical line tax attribution is unavailable. Amounts are gross. Taxed invoices
                with prior unallocated credits require evidence review.
              </p>
              <Field
                label="Amount"
                hint="Leave blank to credit the remaining creditable invoice amount."
              >
                {crediting ? (
                  <p className="mb-1 text-sm text-muted">
                    Remaining creditable amount:{' '}
                    {formatMoney(remainingCreditableMinor(crediting), crediting.currency)}
                  </p>
                ) : null}
                <Input
                  value={creditAmount}
                  onChange={(event) => setCreditAmount(event.target.value)}
                  placeholder={
                    crediting
                      ? formatMoney(remainingCreditableMinor(crediting), crediting.currency)
                      : undefined
                  }
                />
              </Field>
              <Field label="Reason" hint="Printed on the credit note.">
                <Input value={reason} onChange={(event) => setReason(event.target.value)} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setCrediting(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void confirmCredit()}
                  isLoading={credit.isPending}
                  disabled={reason.trim() === ''}
                >
                  Issue credit note
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
