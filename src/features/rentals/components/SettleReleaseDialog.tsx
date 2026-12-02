import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Input, Select } from '@/components/ui'
import { useToast } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toDateTimeLocalValue, fromDateTimeLocalValue } from '@/lib/datetime/timezone'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { DepositRelease, PaymentMethod } from '@/types/database'

import { useSettleDepositRelease } from '../queries'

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
 * This dialog fulfils the authorization instead. The amount is the authorized
 * amount and is NOT editable: an authorization is a promise of a specific sum,
 * and paying a different one is a different decision that belongs upstream, in
 * cancelling and re-authorizing.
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
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [paidAt, setPaidAt] = useState(() => toDateTimeLocalValue(new Date(), timeZone))
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)

  const cash = (minor: number) => formatMoney(minor, currency, { locale })

  async function submit() {
    setError(null)
    if (!selected) {
      setError('There is no authorized return to pay.')
      return
    }
    const returnedAt = fromDateTimeLocalValue(paidAt, timeZone)
    if (!returnedAt) {
      setError('Enter a valid date and time for the return.')
      return
    }

    try {
      await settle.mutateAsync({
        releaseId: selected.id,
        method,
        paidAt: returnedAt.toISOString(),
        reference: reference.trim() || undefined,
      })
      toast.success(`${cash(Number(selected.amount_minor))} returned to the customer.`)
      onOpenChange(false)
    } catch (failure) {
      setError(toErrorMessage(failure))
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
            authorization is marked as paid. Both happen together.
          </Alert>

          {releases.length > 1 ? (
            <Field label="Which authorization" required>
              <Select
                value={releaseId}
                onChange={(event) => setReleaseId(event.target.value)}
                options={releases.map((release) => ({
                  value: release.id,
                  label: release.reason
                    ? `${cash(Number(release.amount_minor))} — ${release.reason}`
                    : cash(Number(release.amount_minor)),
                }))}
              />
            </Field>
          ) : null}

          <Field
            label="Amount"
            hint="The authorized amount. To return a different sum, cancel this authorization and authorize the new one."
          >
            <Input value={selected ? cash(Number(selected.amount_minor)) : ''} readOnly disabled />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Method" required>
              <Select
                value={method}
                onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                options={METHODS}
              />
            </Field>
            <Field label="Returned on" required>
              <Input
                type="datetime-local"
                value={paidAt}
                onChange={(event) => setPaidAt(event.target.value)}
              />
            </Field>
          </div>

          <Field
            label="Reference"
            hint="Optional, and kept with the payment."
            {...(error ? { error } : {})}
          >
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
