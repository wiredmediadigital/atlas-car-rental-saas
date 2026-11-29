import { useState } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Textarea,
  useToast,
} from '@/components/ui'
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '@/lib/datetime/timezone'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { PaymentMethod, PaymentPurpose } from '@/types/database'

import { EMPTY_DEPOSIT_POSITION, suggestedCollection } from '../deposits'

import { useRecordPayment } from '../queries'

export interface PaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  currency: string
  locale: string
  timeZone: string
  balanceDueMinor: number
  depositHeldMinor: number
  /** @deprecated kept for callers; the suggestion no longer derives from it. */
  depositAgreedMinor?: number
  /**
   * What is still to COLLECT, measured against what was ever collected rather
   * than against what remains held. Derived in the database.
   */
  depositOutstandingMinor: number
  /** Held less funds already authorized for release. What can be spent now. */
  depositAvailableMinor: number
  /** Opens straight into the case the desk asked for. */
  intent: 'charge' | 'deposit' | 'refund-deposit' | 'refund'
}

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'online', label: 'Online' },
  { value: 'other', label: 'Other' },
]

/**
 * Taking or returning money on a contract.
 *
 * A deposit and a payment for the hire are different kinds of money and are
 * recorded as such: the deposit reduces nothing the customer owes and never
 * counts as revenue, and saying so on this screen is what stops the two being
 * confused at the counter.
 */
export function PaymentDialog({
  open,
  onOpenChange,
  rentalId,
  currency,
  locale,
  timeZone,
  balanceDueMinor,
  depositHeldMinor,
  depositOutstandingMinor,
  depositAvailableMinor,
  intent,
}: PaymentDialogProps) {
  const toast = useToast()
  const recordPayment = useRecordPayment(rentalId)

  const isDepositRefund = intent === 'refund-deposit'
  const isPaymentRefund = intent === 'refund'
  const isRefund = isDepositRefund || isPaymentRefund
  const purpose: PaymentPurpose =
    intent === 'deposit' || isDepositRefund ? 'deposit' : 'rental_charge'

  /*
   * What there is to give back, on a contract whose charges have fallen below
   * what was taken for them. A cancelled booking is the ordinary case --
   * everything paid above the cancellation fee is the customer's -- but an
   * overpaid contract of any status lands here the same way.
   */
  const refundableMinor = Math.max(-balanceDueMinor, 0)

  /*
   * The deposit suggestion used to be `agreed - held`, and that was wrong in a
   * way that mattered. Applying a deposit to a charge or refunding it on
   * purpose both reduce what is held, so the old sum invited the desk to
   * collect a deposit that had deliberately been spent or returned.
   *
   * Collection progress is measured against what was ever COLLECTED. Nothing
   * here forbids a further collection where the business wants one — it only
   * stops the system asking for it unprompted.
   *
   * A deposit refund suggests what is AVAILABLE rather than what is held,
   * because money already authorized for release is committed and cannot be
   * returned twice.
   */
  const suggested =
    intent === 'charge'
      ? Math.max(balanceDueMinor, 0)
      : intent === 'deposit'
        ? suggestedCollection({
            ...EMPTY_DEPOSIT_POSITION,
            outstanding_minor: depositOutstandingMinor,
          })
        : isPaymentRefund
          ? refundableMinor
          : Math.max(depositAvailableMinor, 0)

  const [amount, setAmount] = useState(() =>
    suggested > 0 ? minorToDecimalString(suggested, currency) : '',
  )
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [paidAt, setPaidAt] = useState(() => toDateTimeLocalValue(new Date(), timeZone))
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  /*
   * One key for this payment, generated when the dialog opens and used by
   * every attempt made from it.
   *
   * The button disables itself while a request is in flight, so this is not
   * about double clicks. It is about a connection that drops after the insert
   * committed but before the answer got home: the retry then carries the same
   * key, and the server answers with the payment it already recorded instead
   * of writing a second one.
   */
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  const submit = async () => {
    const minor = parseMoneyToMinor(amount, currency)
    if (minor === null || minor <= 0) {
      setError('Enter an amount above zero.')
      return
    }
    /*
     * Available, not held. Money an open release authorization has committed
     * is still held but is no longer free to refund through this route, and
     * the database now refuses it -- so refusing it here, with the reason and
     * the way forward, is the difference between a clear answer and a raw
     * database message.
     */
    if (isDepositRefund && minor > Math.max(depositAvailableMinor, 0)) {
      const available = formatMoney(Math.max(depositAvailableMinor, 0), currency, { locale })
      const reserved = depositHeldMinor - Math.max(depositAvailableMinor, 0)
      setError(
        reserved > 0
          ? `Only ${available} of the deposit is available to refund. ${formatMoney(reserved, currency, { locale })} is already authorized for return — record that payment against the authorization instead of refunding it separately.`
          : `Only ${formatMoney(depositHeldMinor, currency, { locale })} is being held.`,
      )
      return
    }
    if (isPaymentRefund && minor > refundableMinor) {
      setError(
        refundableMinor > 0
          ? `Only ${formatMoney(refundableMinor, currency, { locale })} is refundable on this contract.`
          : 'There is nothing to refund on this contract.',
      )
      return
    }

    const instant = fromDateTimeLocalValue(paidAt, timeZone)
    if (!instant) {
      setError('Choose a valid date and time.')
      return
    }

    setError(null)

    try {
      await recordPayment.mutateAsync({
        amountMinor: minor,
        direction: isRefund ? 'outbound' : 'inbound',
        purpose,
        method,
        paidAt: instant.toISOString(),
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        idempotencyKey,
      })
      toast.success(
        isDepositRefund
          ? 'Deposit returned'
          : isPaymentRefund
            ? 'Refund recorded'
            : purpose === 'deposit'
              ? 'Deposit taken'
              : 'Payment recorded',
        formatMoney(minor, currency, { locale }),
      )
      onOpenChange(false)
    } catch (failure) {
      toast.error('Could not record this', toErrorMessage(failure))
    }
  }

  const title = isDepositRefund
    ? 'Return the deposit'
    : isPaymentRefund
      ? 'Refund the customer'
      : purpose === 'deposit'
        ? 'Take a deposit'
        : 'Record a payment'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description={`In ${currency}, the currency this contract was agreed in.`}
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={recordPayment.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              isLoading={recordPayment.isPending}
            >
              {title}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {purpose === 'deposit' && !isRefund ? (
            <Alert tone="info" title="A deposit is not payment for the hire">
              It is held against damage and returned at the end. It will not reduce what the
              customer still owes, and it is never counted as revenue.
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount" required {...(error ? { error } : {})}>
              <Input
                value={amount}
                inputMode="decimal"
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>

            <Field label="Method" required>
              <Select
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                options={METHODS}
              />
            </Field>
          </div>

          <Field label={isRefund ? 'Returned at' : 'Received at'} required>
            <Input
              type="datetime-local"
              value={paidAt}
              onChange={(event) => setPaidAt(event.target.value)}
            />
          </Field>

          <Field label="Reference" hint="Receipt number, transaction id, anything you file it by.">
            <Input
              value={reference}
              maxLength={80}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>

          <Field label="Notes">
            <Textarea
              value={notes}
              rows={2}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  )
}
