import { useMemo, useState } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Spinner,
  useToast,
} from '@/components/ui'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toFieldError } from '@/lib/supabase/errors'
import type { PaymentLedgerEntry } from '@/types/database'

import { useAllocatableInvoices, useAllocatePayment } from '../queries'

/**
 * Assigning money on account to one of the customer's unpaid bookings.
 *
 * WHAT THIS SCREEN IS FOR. A customer pays one sum against several hires —
 * a company settling a month, a renter paying ahead. The money arrives
 * belonging to no booking, and somebody has to say which. That decision is
 * what an allocation records; the money itself moves through the same path it
 * always moves through, so no figure is recognised twice.
 *
 * TWO THINGS THE SCREEN REFUSES TO GUESS.
 *
 * The amount defaults to whichever is smaller — what the account can still
 * spend, or what the booking still owes — because every other default overpays
 * something. The operator can lower it; they cannot raise it past either
 * ceiling, and the database refuses it anyway if they find a way.
 *
 * WHAT THE PAYMENT CAN SPEND IS NOT WHAT IT HAS (MP-022). Allocating moves
 * money off the CUSTOMER'S ACCOUNT, and money leaves that account by paths
 * that write no allocation row — applied to a booking, paid back out, moved.
 * A payment can therefore read "fully unassigned" while the account holds
 * nothing. `allocatable_minor` is the figure the database will actually
 * honour; `unallocated_minor` is still shown, because it is still true and
 * the difference between the two is the thing worth explaining.
 *
 * And the key is minted per ATTEMPT, not per dialog. Retrying after a lost
 * response must return the allocation the first attempt made rather than make
 * a second one, and a key that lived as long as the dialog would make a
 * deliberate second allocation silently return the first.
 */

export interface AllocatePaymentDialogProps {
  readonly payment: PaymentLedgerEntry | null
  readonly onClose: () => void
}

export function AllocatePaymentDialog({ payment, onClose }: AllocatePaymentDialogProps) {
  const toast = useToast()
  const allocate = useAllocatePayment()
  const invoices = useAllocatableInvoices(payment?.customer_id ?? null)

  const [invoiceId, setInvoiceId] = useState('')
  const [amount, setAmount] = useState('')
  const [touched, setTouched] = useState(false)

  const currency = payment?.currency ?? 'USD'
  const unallocated = payment?.unallocated_minor ?? 0
  const spendable = payment?.allocatable_minor ?? 0

  /*
   * Nothing was assigned, and there is nothing this receipt can assign. Worth
   * saying outright rather than leaving a dead button — but the two reasons
   * are different and an operator needs to know which one they are looking at.
   *
   * `spent_elsewhere` (MP-022): the money is gone from the account.
   * `counted_elsewhere` (MP-024): the money is still there, and an earlier
   * receipt is the one offering it. Telling somebody their money has "been
   * applied, paid back out or moved" when it is sitting on the account under a
   * different receipt would send them looking for a problem that is not there.
   */
  const nothingToAssign = payment !== null && unallocated > 0 && spendable === 0
  const countedElsewhere = payment?.allocation_status === 'counted_elsewhere'

  const options = useMemo(
    () => (invoices.data ?? []).filter((row) => row.invoice_id !== null),
    [invoices.data],
  )

  const chosen = options.find((row) => row.invoice_id === invoiceId) ?? null

  // Whichever ceiling is lower. Neither is a suggestion: the database holds
  // both, and the form holding them too is what keeps the operator from
  // typing a figure that will be refused after they have committed to it.
  const ceiling = chosen ? Math.min(spendable, chosen.balance_due_minor) : spendable

  const effective = touched ? amount : ceiling > 0 ? minorToDecimalString(ceiling, currency) : ''
  const parsed = parseMoneyToMinor(effective, currency)

  const problem = (() => {
    if (!chosen) return 'Choose the booking this payment settles.'
    if (parsed === null) return 'Enter an amount.'
    if (parsed <= 0) return 'An allocation of nothing says nothing. Enter an amount above zero.'
    if (parsed > spendable) {
      return `Only ${formatMoney(spendable, currency)} of this payment can still be assigned — that is what the customer’s account holds.`
    }
    if (parsed > chosen.balance_due_minor) {
      return `That booking only owes ${formatMoney(chosen.balance_due_minor, currency)}.`
    }
    if (chosen.currency !== currency) {
      return 'That booking is in a different currency. Money cannot be moved between currencies here.'
    }
    return null
  })()

  /*
   * A refusal from the database, kept where it can be acted on.
   *
   * It used to go only to a toast, flattened by the generic 23514 fallback
   * into "some of the values entered are not valid. Check the highlighted
   * fields." Nothing was highlighted, because nothing in the form was wrong.
   * `toFieldError` reads the field the message belongs to, so the amount
   * lands on the amount and the booking on the booking — and a refusal that
   * belongs to neither is shown above both rather than attached to one at
   * random.
   */
  const [refusal, setRefusal] = useState<{ field?: string; message: string } | null>(null)

  const close = () => {
    setInvoiceId('')
    setAmount('')
    setTouched(false)
    setRefusal(null)
    onClose()
  }

  const submit = async () => {
    if (problem !== null || !chosen || parsed === null) return
    setRefusal(null)
    try {
      await allocate.mutateAsync({
        paymentId: payment!.id,
        invoiceId: chosen.invoice_id!,
        amountMinor: parsed,
        idempotencyKey: crypto.randomUUID(),
      })
      toast.success(
        'Allocated',
        `${formatMoney(parsed, currency)} assigned to ${chosen.invoice_number ?? chosen.reference}.`,
      )
      close()
    } catch (error) {
      const { field, message } = toFieldError(error)
      setRefusal({ field, message })
      toast.error('Could not allocate that payment', message)
    }
  }

  return (
    <Dialog open={payment !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent
        title="Assign this payment"
        description={
          payment
            ? `${formatMoney(payment.amount_minor, currency)} from ${payment.customer_name ?? 'this customer'}, ${formatMoney(spendable, currency)} available to assign.`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              onClick={() => void submit()}
              disabled={problem !== null || nothingToAssign}
              isLoading={allocate.isPending}
            >
              Assign
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {invoices.isPending ? <Spinner label="Loading this customer's bookings" /> : null}

          {nothingToAssign && countedElsewhere ? (
            <Alert tone="caution" title="This balance is offered on an earlier receipt">
              The customer’s account still holds this money. It is offered against the earliest
              receipt that can carry it, so that the same balance is never listed twice — assign it
              from there. This receipt stays on the record with its own history.
            </Alert>
          ) : null}

          {nothingToAssign && !countedElsewhere ? (
            <Alert tone="caution" title="There is nothing left to assign">
              {formatMoney(unallocated, currency)} of this payment was never assigned to an invoice,
              but the customer’s account no longer holds it: the money has been applied to a
              booking, paid back out, or moved. Open this customer’s payments to see where it went.
            </Alert>
          ) : null}

          {refusal !== null && refusal.field === undefined ? (
            <Alert tone="caution" title="Could not assign this payment">
              {refusal.message}
            </Alert>
          ) : null}

          {!invoices.isPending && options.length === 0 ? (
            <Alert tone="info" title="Nothing to assign this to">
              This customer has no invoiced booking with a balance outstanding. Raise the invoice on
              the booking first — an allocation names a document, so there has to be one.
            </Alert>
          ) : null}

          {options.length > 0 ? (
            <>
              <Field
                label="Booking"
                id="allocate-invoice"
                error={refusal?.field === 'invoice' ? refusal.message : undefined}
              >
                <Select
                  value={invoiceId}
                  onChange={(event) => {
                    setInvoiceId(event.target.value)
                    setTouched(false)
                  }}
                  options={[
                    { value: '', label: 'Choose a booking' },
                    ...options.map((row) => ({
                      value: row.invoice_id!,
                      label: `${row.invoice_number ?? 'Unnumbered'} · ${row.reference} · ${formatMoney(row.balance_due_minor, row.currency)} owing`,
                    })),
                  ]}
                />
              </Field>

              <Field
                label="Amount"
                id="allocate-amount"
                error={refusal?.field === 'amount' ? refusal.message : undefined}
                hint={
                  chosen
                    ? `At most ${formatMoney(ceiling, currency)} — the lower of what this customer’s account still holds and what the booking owes.`
                    : undefined
                }
              >
                <Input
                  inputMode="decimal"
                  value={effective}
                  onChange={(event) => {
                    setTouched(true)
                    setAmount(event.target.value)
                  }}
                  suffix={currency}
                />
              </Field>
            </>
          ) : null}

          {problem !== null && options.length > 0 && (touched || invoiceId !== '') ? (
            <Alert tone="caution" title="Not yet">
              {problem}
            </Alert>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
