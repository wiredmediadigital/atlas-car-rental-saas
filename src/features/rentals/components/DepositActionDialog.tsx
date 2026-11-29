import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Input, Select } from '@/components/ui'
import { useToast } from '@/components/ui'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { RentalLineItem } from '@/types/database'

import { bindingApplyLimit } from '../deposits'
import { useApplyDeposit, useAuthorizeDepositRelease } from '../queries'

export type DepositActionIntent = 'apply' | 'authorize'

export interface DepositActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  currency: string
  locale: string
  intent: DepositActionIntent
  /** Held, less anything already authorized for release. */
  availableMinor: number
  /** The rental's outstanding balance, which also caps a deduction. */
  outstandingBalanceMinor: number
  /** Charges a deposit could settle. Reversals and discounts are excluded. */
  charges: readonly RentalLineItem[]
}

/**
 * Moving deposit money the agency already holds.
 *
 * Deliberately NOT the payment dialog. Collecting a deposit and refunding one
 * are external cash movements and keep using PaymentDialog. Applying a deposit
 * to a charge and authorizing a release are neither — no money enters or
 * leaves the agency — so they are their own, smaller thing rather than two
 * more intents bolted onto a dialog about cash.
 *
 * Every limit shown here is also enforced in the database. The figures come
 * from the authoritative position; nothing is recomputed in the browser.
 */
export function DepositActionDialog({
  open,
  onOpenChange,
  rentalId,
  currency,
  locale,
  intent,
  availableMinor,
  outstandingBalanceMinor,
  charges,
}: DepositActionDialogProps) {
  const toast = useToast()
  const applyDeposit = useApplyDeposit(rentalId)
  const authorizeRelease = useAuthorizeDepositRelease(rentalId)

  const isApply = intent === 'apply'
  const cash = (minor: number) => formatMoney(minor, currency, { locale })

  const firstCharge = charges[0]
  const [lineItemId, setLineItemId] = useState(firstCharge?.id ?? '')
  const selected = charges.find((charge) => charge.id === lineItemId) ?? firstCharge
  const chargeCeiling = selected ? Number(selected.amount_minor) : 0

  /*
   * A deduction is capped by three separate things and the smallest wins: what
   * is available, what the rental still owes, and what this charge is worth.
   * Suggesting the smallest means the first attempt is the one most likely to
   * be accepted rather than the one most likely to be refused.
   */
  const binding = bindingApplyLimit({
    availableMinor,
    outstandingBalanceMinor,
    chargeMinor: chargeCeiling,
  })
  const ceiling = isApply ? binding.ceilingMinor : Math.max(availableMinor, 0)

  /*
   * Naming which limit was reached, rather than "enter a smaller amount".
   * The three have different answers -- collect more deposit, charge more, or
   * pick a different charge -- and an operator who is told only that the
   * number is too big has to guess which of them they are up against.
   */
  const tooLargeMessage = () => {
    if (!isApply) {
      return availableMinor > 0
        ? `Only ${cash(ceiling)} of the deposit is available to authorize. Anything already authorized is committed and cannot be promised twice.`
        : 'None of this deposit is available to authorize. It has all been applied, refunded, or already authorized for return.'
    }

    switch (binding.limit) {
      case 'available':
        return `Only ${cash(binding.ceilingMinor)} of the deposit is available. The rest has been applied, refunded, or authorized for return.`
      case 'balance':
        return `Only ${cash(binding.ceilingMinor)} is still owed on this rental. A deposit cannot settle more than the customer owes.`
      case 'charge':
        return `That charge is ${cash(binding.ceilingMinor)}. A deposit cannot settle more of a charge than the charge is worth.`
    }
  }

  const [amount, setAmount] = useState(() =>
    ceiling > 0 ? minorToDecimalString(ceiling, currency) : '',
  )
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const pending = applyDeposit.isPending || authorizeRelease.isPending
  const title = isApply ? 'Apply the deposit to a charge' : 'Authorize a return'

  async function submit() {
    setError(null)

    const amountMinor = parseMoneyToMinor(amount, currency)
    if (amountMinor === null || amountMinor <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }
    if (isApply && !lineItemId) {
      setError('Choose the charge this deposit money settles.')
      return
    }
    if (amountMinor > ceiling) {
      setError(tooLargeMessage())
      return
    }

    try {
      if (isApply) {
        await applyDeposit.mutateAsync({
          amountMinor,
          lineItemId,
          reason: reason.trim() || undefined,
        })
        toast.success(`${cash(amountMinor)} of the deposit applied to the charge.`)
      } else {
        await authorizeRelease.mutateAsync({ amountMinor, reason: reason.trim() || undefined })
        toast.success(`${cash(amountMinor)} authorized to return. It has not been paid yet.`)
      }
      onOpenChange(false)
    } catch (failure) {
      setError(toErrorMessage(failure))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description={`In ${currency}, the currency this contract was agreed in.`}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void submit()} isLoading={pending}>
              {title}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {isApply ? (
            <Alert tone="info" title="This is not a refund">
              The money stays with the agency and settles the charge. It shows as
              <strong> applied</strong>, never as refunded, and the charge keeps its own tax
              treatment.
            </Alert>
          ) : (
            <Alert tone="caution" title="The money has not moved yet">
              This reserves the funds so they cannot be applied to a charge or returned twice.
              Record the refund separately when the customer actually has the money back.
            </Alert>
          )}

          {isApply ? (
            <Field label="Charge to settle" required>
              <Select
                value={lineItemId}
                onChange={(event) => setLineItemId(event.target.value)}
                options={charges.map((charge) => ({
                  value: charge.id,
                  label: `${charge.description} — ${cash(Number(charge.amount_minor))}`,
                }))}
              />
            </Field>
          ) : null}

          <Field
            label="Amount"
            required
            {...(error ? { error } : {})}
            hint={
              isApply
                ? `At most ${cash(ceiling)} — the smallest of what is available, what the rental still owes, and what this charge is worth.`
                : `At most ${cash(ceiling)}, which is what is available to return.`
            }
          >
            <Input
              value={amount}
              inputMode="decimal"
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>

          <Field label="Reason" hint="Optional, and kept with the record.">
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={isApply ? 'Damage to the nearside panel' : 'Agreed at return'}
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  )
}
