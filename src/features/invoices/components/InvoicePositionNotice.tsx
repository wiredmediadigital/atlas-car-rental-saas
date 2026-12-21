import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Textarea, useToast } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { useInvoicePosition, useInvoiceReissuePreview, useReissueInvoice } from '../queries'

/**
 * "This invoice no longer says what the rental says."
 *
 * THE DEFECT THIS CLOSES. An issued invoice is frozen on purpose and a rental
 * is not. Extend the hire, add a damage charge, settle the distance at
 * return, and the document in the customer's hands states a figure that is no
 * longer the agency's position — silently. Nothing in the product put the two
 * numbers beside each other, so the only way to notice was to do it by hand,
 * and the usual way it got noticed was the customer querying the bill.
 *
 * WHY IT DOES NOT FIX ITSELF. Replacing an invoice burns a credit note number
 * and an invoice number. Doing that automatically on every change would fill
 * an agency's sequence with documents nobody decided to send, and an auditor
 * reading that sequence later would have no explanation for any of them. So
 * this states the difference, names what caused it, and leaves the decision
 * with a person.
 */

export interface InvoicePositionNoticeProps {
  readonly rentalId: string
  /** Replacing an invoice credits one, so it needs the correcting permission. */
  readonly canCorrect: boolean
}

export function InvoicePositionNotice({ rentalId, canCorrect }: InvoicePositionNoticeProps) {
  const toast = useToast()
  const positionQuery = useInvoicePosition(rentalId)
  const reissue = useReissueInvoice()

  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const replacementPreview = useInvoiceReissuePreview(rentalId, open)

  const position = positionQuery.data

  // Nothing to say while the document and the rental agree, and nothing to
  // say before one has been issued — the panel's own empty state covers that.
  if (!position) return null
  if (position.state === 'current' || position.state === 'not_invoiced') return null

  const creditWithoutRentalChange =
    position.credited_minor > 0 &&
    position.amendments_since === 0 &&
    position.extensions_since === 0 &&
    position.charges_added_minor === 0 &&
    !position.distance_reconciled
  // The RPC's difference_minor is an adjusted-obligation comparison: it
  // subtracts issued credit notes from invoice gross. This notice labels gross
  // amounts, so its delta must compare the same gross fields directly.
  const grossDifferenceMinor = position.rental_total_minor - position.invoiced_total_minor
  const close = () => {
    setOpen(false)
    setReason('')
  }

  const submit = async () => {
    const trimmed = reason.trim()
    if (trimmed === '' || !replacementPreview.data) return
    try {
      const invoice = await reissue.mutateAsync({
        rentalId,
        reason: trimmed,
        // Per attempt-set, by the caller: a lost response is
        // indistinguishable from a failure, and the obvious reaction to a
        // failure is to press the button again.
        idempotencyKey: crypto.randomUUID(),
        quoteId: replacementPreview.data.quote_id,
      })
      toast.success(
        `Invoice ${invoice.document_number ?? ''} issued`,
        'The previous invoice and its credit history stay unchanged on the record.',
      )
      close()
    } catch (error) {
      toast.error('Could not replace that invoice', toErrorMessage(error))
    }
  }

  const title = creditWithoutRentalChange
    ? 'A credit reduced the amount on this invoice'
    : position.state === 'fully_credited'
      ? 'No invoice stands for this rental'
      : grossDifferenceMinor === 0 && position.credited_minor > 0
        ? 'Credits are reflected in the invoiced amount'
        : grossDifferenceMinor > 0
          ? 'This rental now charges more than its invoice says'
          : 'This rental now charges less than its invoice says'

  return (
    <>
      <Alert tone={creditWithoutRentalChange ? 'info' : 'caution'} title={title}>
        <p>
          {position.live_invoice_number ?? 'The invoice'} had original gross charges of{' '}
          {formatMoney(position.invoiced_total_minor, position.currency)}; current gross rental
          charges are {formatMoney(position.rental_total_minor, position.currency)}.{' '}
          {grossDifferenceMinor === 0
            ? 'Gross charges match.'
            : `Gross charges ${grossDifferenceMinor > 0 ? 'increased' : 'decreased'} by ${formatMoney(Math.abs(grossDifferenceMinor), position.currency)}.`}
        </p>
        {position.credited_minor > 0 ? (
          <p className="mt-2">
            Existing credits of {formatMoney(position.credited_minor, position.currency)} remain
            separately applied to the customer obligation.
          </p>
        ) : null}
        <p className="mt-2">
          {creditWithoutRentalChange
            ? 'The rental charge history has not changed since this invoice. This is a customer concession; keep it in place rather than replacing the invoice.'
            : 'The issued document stays unchanged. The replacement carries forward existing customer credit without issuing it again.'}
        </p>
        {canCorrect && !creditWithoutRentalChange ? (
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setOpen(true)}>
            Replace this invoice
          </Button>
        ) : null}
      </Alert>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent
          title="Replace this invoice"
          description="Review the current financial position. The replacement preserves existing customer credit without issuing it again."
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                onClick={() => void submit()}
                disabled={
                  reason.trim() === '' || !replacementPreview.data || replacementPreview.isPending
                }
                isLoading={reissue.isPending}
              >
                Credit and re-issue
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <Alert tone="info" title="Two documents, not an edit">
              The credit note and the new invoice each take their own number, so the agency&rsquo;s
              sequences stay unbroken and the customer can see what changed.
            </Alert>

            {replacementPreview.isPending ? (
              <p role="status" className="text-sm text-ink-subtle">
                Refreshing the current invoice position…
              </p>
            ) : replacementPreview.isError ? (
              <Alert tone="critical" title="Could not load the replacement preview">
                {toErrorMessage(replacementPreview.error)}
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  onClick={() => void replacementPreview.refetch()}
                >
                  Refresh preview
                </Button>
              </Alert>
            ) : replacementPreview.data ? (
              <dl className="space-y-1 rounded-md border border-line bg-surface-muted p-3 text-sm">
                <FinancialRow
                  label={`Current invoice ${replacementPreview.data.invoice_number}`}
                  value={formatMoney(
                    replacementPreview.data.invoice_total_minor,
                    replacementPreview.data.currency,
                  )}
                />
                {replacementPreview.data.existing_credits_minor > 0 ? (
                  <FinancialRow
                    label="Credits already recorded"
                    value={formatMoney(
                      -replacementPreview.data.existing_credits_minor,
                      replacementPreview.data.currency,
                    )}
                  />
                ) : null}
                <FinancialRow
                  label="Remaining amount credited in replacement"
                  value={formatMoney(
                    -replacementPreview.data.remaining_amount_credit_minor,
                    replacementPreview.data.currency,
                  )}
                />
                {replacementPreview.data.carried_customer_credit_minor > 0 ? (
                  <FinancialRow
                    label="Customer credit carried forward"
                    value={formatMoney(
                      -replacementPreview.data.carried_customer_credit_minor,
                      replacementPreview.data.currency,
                    )}
                  />
                ) : null}
                <FinancialRow
                  label="Replacement invoice total"
                  value={formatMoney(
                    replacementPreview.data.replacement_invoice_total_minor,
                    replacementPreview.data.currency,
                  )}
                />
                <FinancialRow
                  label="Adjusted customer obligation"
                  value={formatMoney(
                    replacementPreview.data.revised_collectible_minor,
                    replacementPreview.data.currency,
                  )}
                  strong
                />
                <FinancialRow
                  label="Customer payments"
                  value={formatMoney(
                    replacementPreview.data.customer_payments_minor,
                    replacementPreview.data.currency,
                  )}
                />
                <FinancialRow
                  label="Amount due"
                  value={formatMoney(
                    replacementPreview.data.outstanding_minor,
                    replacementPreview.data.currency,
                  )}
                  strong
                />
                {replacementPreview.data.available_customer_credit_minor > 0 ? (
                  <FinancialRow
                    label="Available customer credit"
                    value={formatMoney(
                      replacementPreview.data.available_customer_credit_minor,
                      replacementPreview.data.currency,
                    )}
                  />
                ) : null}
              </dl>
            ) : null}

            <Field
              label="Why"
              id="reissue-reason"
              hint="This is printed on the credit note. Whoever reads it later has only what you write here."
            >
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                maxLength={500}
                placeholder="The hire was extended by two days after the invoice was sent."
              />
            </Field>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function FinancialRow({
  label,
  value,
  strong = false,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${strong ? 'font-semibold text-ink' : 'text-ink-subtle'}`}
    >
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums" data-numeric>
        {value}
      </dd>
    </div>
  )
}
