import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Textarea, useToast } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { useInvoicePosition, useReissueInvoice } from '../queries'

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

  const position = positionQuery.data

  // Nothing to say while the document and the rental agree, and nothing to
  // say before one has been issued — the panel's own empty state covers that.
  if (!position) return null
  if (position.state === 'current' || position.state === 'not_invoiced') return null

  const understated = position.state === 'understated'
  const creditWithoutRentalChange =
    position.credited_minor > 0 &&
    position.amendments_since === 0 &&
    position.extensions_since === 0 &&
    position.charges_added_minor === 0 &&
    !position.distance_reconciled
  const close = () => {
    setOpen(false)
    setReason('')
  }

  const submit = async () => {
    const trimmed = reason.trim()
    if (trimmed === '') return
    try {
      const invoice = await reissue.mutateAsync({
        rentalId,
        reason: trimmed,
        // Per attempt-set, by the caller: a lost response is
        // indistinguishable from a failure, and the obvious reaction to a
        // failure is to press the button again.
        idempotencyKey: crypto.randomUUID(),
      })
      toast.success(
        `Invoice ${invoice.document_number ?? ''} issued`,
        'The previous document was credited in full and stays on the record.',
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
      : understated
        ? 'This rental now charges more than its invoice says'
        : 'This rental now charges less than its invoice says'

  return (
    <>
      <Alert tone={creditWithoutRentalChange ? 'info' : 'caution'} title={title}>
        <p>
          {position.live_invoice_number ?? 'The invoice'} has a{' '}
          {position.credited_minor > 0 ? 'net invoiced amount of' : 'stated amount of'}{' '}
          {formatMoney(position.net_invoiced_minor, position.currency)}
          {position.credited_minor > 0 ? ' after credits' : ''}; the current rental charges total{' '}
          {formatMoney(position.rental_total_minor, position.currency)} — a difference of{' '}
          {formatMoney(Math.abs(position.difference_minor), position.currency)}.
        </p>
        <p className="mt-2">
          {creditWithoutRentalChange
            ? 'The rental charge history has not changed since this invoice. Replacing it would remove the credit from the document and restore the full current rental amount.'
            : 'The issued document is never rewritten. Replacing it credits the remaining creditable amount and issues a new invoice for the current rental charges.'}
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
          description="The remaining creditable amount of the current invoice is credited, and a new invoice is issued for the current rental charges."
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                onClick={() => void submit()}
                disabled={reason.trim() === ''}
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
