import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Input, Select } from '@/components/ui'
import { useToast } from '@/components/ui'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toDateTimeLocalValue, fromDateTimeLocalValue } from '@/lib/datetime/timezone'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { DepositRelease, PaymentMethod } from '@/types/database'

import { useSettleDepositRelease } from '../queries'
import { settleErrorField, type SettleError } from '../settle-errors'

export interface SettleReleaseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currency: string
  locale: string
  timeZone: string
  /** The authorizations awaiting payment. At least one, or the dialog is not opened. */
  releases: readonly DepositRelease[]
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
 * What to call the reference, given how the money went back. A cash return has
 * no transaction id to quote, so it asks for the thing a desk would actually
 * write down.
 */
const REFERENCE_PLACEHOLDERS: Readonly<Record<PaymentMethod, string>> = {
  cash: 'Receipt number',
  card: 'Card transaction id',
  bank_transfer: 'Bank transfer reference',
  cheque: 'Cheque number',
  online: 'Payment reference',
  other: 'Reference',
}

/**
 * Paying an authorized refund.
 *
 * Owner acceptance scenario 6 found this missing. "Record refund" opened the
 * ordinary deposit refund dialog, which knew nothing about the authorization:
 * it wrote an unlinked outbound payment, drained the held balance, and left
 * the authorization open. The interface then reported the deposit as settled
 * while the authorization still read "awaiting payment" — both true of what
 * had been written, and together a contradiction.
 *
 * This dialog fulfils the authorization instead.
 *
 * RC-UAT-008 made the amount editable, downwards. The owner's required
 * sequence returns $200 of a $500 authorization and expects $300 to stay
 * authorized, so a refund has to be able to draw part of an approval. It can
 * never exceed what the approval has left: that ceiling is enforced in
 * `public.rental_settle_deposit_release`, inside the same locks, and this only
 * saves the desk a refusal it can see coming.
 */
export function SettleReleaseDialog({
  open,
  onOpenChange,
  currency,
  locale,
  timeZone,
  releases,
}: SettleReleaseDialogProps) {
  const toast = useToast()
  const settle = useSettleDepositRelease()

  const first = releases[0]
  const [releaseId, setReleaseId] = useState(first?.id ?? '')
  const selected = releases.find((release) => release.id === releaseId) ?? first
  const outstanding = selected ? Number(selected.amount_minor) - Number(selected.settled_minor) : 0
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [paidAt, setPaidAt] = useState(() => toDateTimeLocalValue(new Date(), timeZone))
  const [reference, setReference] = useState('')
  /*
   * RC-UAT-011. This was a bare `string | null` attached, unconditionally, to
   * the Reference field -- the last Field in the form. So a refused amount
   * ("Only $120.00 of this authorization is still outstanding") put its red
   * state on Reference, pointing the desk at the one input that was not the
   * problem. The message was right and the highlight was wrong.
   *
   * The error now carries the field it belongs to, and each Field asks for
   * its own. `form` covers anything that cannot honestly be attributed to a
   * single input, such as a refusal raised by the database.
   */
  const [error, setError] = useState<SettleError | null>(null)
  const [amount, setAmount] = useState(() =>
    first
      ? minorToDecimalString(Number(first.amount_minor) - Number(first.settled_minor), currency)
      : '',
  )

  const cash = (minor: number) => formatMoney(minor, currency, { locale })

  /*
   * Choosing a different authorization refills the amount with that one's
   * outstanding balance. Leaving the previous figure in place would offer to
   * pay one approval the sum another was approved for, which is the kind of
   * carry-over a desk does not look twice at.
   */
  function chooseRelease(id: string) {
    setReleaseId(id)
    setError(null)
    const next = releases.find((release) => release.id === id)
    if (next) {
      setAmount(
        minorToDecimalString(Number(next.amount_minor) - Number(next.settled_minor), currency),
      )
    }
  }

  async function submit() {
    setError(null)
    if (!selected) {
      setError({ field: 'release', message: 'There is no authorized return to pay.' })
      return
    }
    const returnedAt = fromDateTimeLocalValue(paidAt, timeZone)
    if (!returnedAt) {
      setError({ field: 'paidAt', message: 'Enter a valid date and time for the return.' })
      return
    }

    const amountMinor = parseMoneyToMinor(amount, currency)
    if (amountMinor === null || amountMinor <= 0) {
      setError({ field: 'amount', message: `Enter the amount being returned, in ${currency}.` })
      return
    }
    if (amountMinor > outstanding) {
      setError({
        field: 'amount',
        message:
          `Only ${cash(outstanding)} of this authorization is still outstanding.` +
          ' Authorize the rest separately if more is to be returned.',
      })
      return
    }

    try {
      await settle.mutateAsync({
        releaseId: selected.id,
        method,
        paidAt: returnedAt.toISOString(),
        reference: reference.trim() || undefined,
        amountMinor,
      })
      toast.success(`${cash(amountMinor)} returned to the customer.`)
      onOpenChange(false)
    } catch (failure) {
      const message = toErrorMessage(failure)
      setError({ field: settleErrorField(message), message })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Record the authorized return"
        description={`In ${currency}, the currency this contract was agreed in.`}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={settle.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              isLoading={settle.isPending}
              disabled={!selected}
            >
              Record the return
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="info" title="This pays an authorization">
            The deposit money that was authorized for return goes back to the customer, and the
            authorization is drawn down by the same amount. Both happen together. Returning less
            than the full amount leaves the rest authorized.
          </Alert>

          {/*
            Refusals that belong to no single input are shown here rather than
            pinned to whichever field happens to be last in the form.
          */}
          {error && (error.field === 'form' || error.field === 'release') ? (
            <Alert tone="critical" title="This return was not recorded">
              {error.message}
            </Alert>
          ) : null}

          {releases.length > 1 ? (
            <Field label="Which authorization" required>
              <Select
                value={releaseId}
                onChange={(event) => chooseRelease(event.target.value)}
                options={releases.map((release) => {
                  const left = Number(release.amount_minor) - Number(release.settled_minor)
                  return {
                    value: release.id,
                    label: release.reason ? `${cash(left)} — ${release.reason}` : cash(left),
                  }
                })}
              />
            </Field>
          ) : null}

          <Field
            label={`Amount (${currency})`}
            hint={
              selected && Number(selected.settled_minor) > 0
                ? `${cash(outstanding)} of the ${cash(Number(selected.amount_minor))} authorized is still outstanding. Returning less leaves the rest authorized.`
                : `${cash(outstanding)} is authorized. Returning less leaves the rest authorized.`
            }
            {...(error?.field === 'amount' ? { error: error.message } : {})}
          >
            <Input
              value={amount}
              inputMode="decimal"
              aria-invalid={error?.field === 'amount' ? true : undefined}
              onChange={(event) => {
                setAmount(event.target.value)
                /*
                 * Correcting the amount clears an amount refusal and leaves
                 * anything else standing. The entered reference, method and
                 * date are untouched throughout -- only the error goes.
                 */
                setError((current) => (current?.field === 'amount' ? null : current))
              }}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Method" required>
              <Select
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                options={METHODS}
              />
            </Field>
            <Field
              label="Returned on"
              required
              {...(error?.field === 'paidAt' ? { error: error.message } : {})}
            >
              <Input
                type="datetime-local"
                value={paidAt}
                aria-invalid={error?.field === 'paidAt' ? true : undefined}
                onChange={(event) => {
                  setPaidAt(event.target.value)
                  setError((current) => (current?.field === 'paidAt' ? null : current))
                }}
              />
            </Field>
          </div>

          {/*
            Reference carries no error state of its own. It is optional, there
            is nothing to get wrong in it, and it used to display every
            refusal in the dialog -- RC-UAT-011.
          */}
          <Field label="Reference" hint="Optional, and kept with the payment.">
            <Input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              /*
               * The placeholder follows the method. It used to read "Bank
               * transfer reference" whatever was selected, which tells a desk
               * recording a cash return that it is filling in the wrong field.
               */
              placeholder={REFERENCE_PLACEHOLDERS[method]}
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  )
}
