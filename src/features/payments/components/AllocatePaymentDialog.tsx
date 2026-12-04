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
import { toErrorMessage } from '@/lib/supabase/errors'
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
 * The amount defaults to whichever is smaller — what is left of the payment,
 * or what the booking still owes — because every other default overpays
 * something. The operator can lower it; they cannot raise it past either
 * ceiling, and the database refuses it anyway if they find a way.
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

  const options = useMemo(
    () => (invoices.data ?? []).filter((row) => row.invoice_id !== null),
    [invoices.data],
  )

  const chosen = options.find((row) => row.invoice_id === invoiceId) ?? null

  // Whichever ceiling is lower. Neither is a suggestion: the database holds
  // both, and the form holding them too is what keeps the operator from
  // typing a figure that will be refused after they have committed to it.
  const ceiling = chosen ? Math.min(unallocated, chosen.balance_due_minor) : unallocated

  const effective = touched ? amount : ceiling > 0 ? minorToDecimalString(ceiling, currency) : ''
  const parsed = parseMoneyToMinor(effective, currency)

  const problem = (() => {
    if (!chosen) return 'Choose the booking this payment settles.'
    if (parsed === null) return 'Enter an amount.'
    if (parsed <= 0) return 'An allocation of nothing says nothing. Enter an amount above zero.'
    if (parsed > unallocated) {
      return `Only ${formatMoney(unallocated, currency)} of this payment is still unassigned.`
    }
    if (parsed > chosen.balance_due_minor) {
      return `That booking only owes ${formatMoney(chosen.balance_due_minor, currency)}.`
    }
    if (chosen.currency !== currency) {
      return 'That booking is in a different currency. Money cannot be moved between currencies here.'
    }
    return null
  })()

  const close = () => {
    setInvoiceId('')
    setAmount('')
    setTouched(false)
    onClose()
  }

  const submit = async () => {
    if (problem !== null || !chosen || parsed === null) return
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
      toast.error('Could not allocate that payment', toErrorMessage(error))
    }
  }

  return (
    <Dialog open={payment !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent
        title="Assign this payment"
        description={
          payment
            ? `${formatMoney(payment.amount_minor, currency)} from ${payment.customer_name ?? 'this customer'}, ${formatMoney(unallocated, currency)} still unassigned.`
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
              disabled={problem !== null}
              isLoading={allocate.isPending}
            >
              Assign
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {invoices.isPending ? <Spinner label="Loading this customer's bookings" /> : null}

          {!invoices.isPending && options.length === 0 ? (
            <Alert tone="info" title="Nothing to assign this to">
              This customer has no invoiced booking with a balance outstanding. Raise the invoice on
              the booking first — an allocation names a document, so there has to be one.
            </Alert>
          ) : null}

          {options.length > 0 ? (
            <>
              <Field label="Booking" id="allocate-invoice">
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
                hint={
                  chosen
                    ? `At most ${formatMoney(ceiling, currency)} — the lower of what is left of this payment and what the booking owes.`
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
