import { useState } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  useToast,
} from '@/components/ui'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

import { useAdjustDepositRequirement } from '../queries'

export interface DepositRequirementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  currency: string
  locale: string
  currentRequiredMinor: number
}

/**
 * Manager-only adjustment of the requirement frozen into a reservation.
 *
 * Two RC-UAT-009 corrections, both of them about the dialog telling the truth
 * about its own state:
 *
 *   THE AMOUNT. Ticking the waiver submits zero, and the disabled field went
 *   on showing $500. The field now shows what will be saved. The typed figure
 *   is kept in its own state and comes back if the waiver is unticked, because
 *   losing somebody's typing to a checkbox is its own small defect.
 *
 *   THE ERROR. It was set on a failed submit and cleared only by the next
 *   submit, so "Provide a reason" stayed on screen while a perfectly good
 *   reason was typed underneath it. Editing anything the message could be
 *   about clears it. The validation itself is unchanged and still runs on
 *   submit; this changes when a STALE message disappears, not what is
 *   required.
 */
export function DepositRequirementDialog({
  open,
  onOpenChange,
  rentalId,
  currency,
  locale,
  currentRequiredMinor,
}: DepositRequirementDialogProps) {
  const toast = useToast()
  const adjust = useAdjustDepositRequirement(rentalId)
  const [amount, setAmount] = useState(() =>
    currentRequiredMinor > 0 ? minorToDecimalString(currentRequiredMinor, currency) : '',
  )
  const [reason, setReason] = useState('')
  const [waive, setWaive] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const zero = minorToDecimalString(0, currency)
  /** What will actually be saved, which is what the field has to show. */
  const shownAmount = waive ? zero : amount

  async function submit() {
    setError(null)
    const requiredMinor = waive ? 0 : parseMoneyToMinor(amount, currency)
    if (requiredMinor === null || requiredMinor < 0 || requiredMinor > Number.MAX_SAFE_INTEGER) {
      setError(`Enter a valid amount in ${currency}.`)
      return
    }
    if (!reason.trim() || reason.trim().length < 3 || reason.trim().length > 1000) {
      setError('Provide a reason between 3 and 1000 characters.')
      return
    }
    if (requiredMinor === currentRequiredMinor) {
      setError('Enter a different amount, or choose to waive the requirement.')
      return
    }

    try {
      await adjust.mutateAsync({ requiredMinor, reason: reason.trim(), waive })
      toast.success(
        waive
          ? 'The deposit requirement was waived.'
          : `Deposit requirement updated to ${formatMoney(requiredMinor, currency, { locale })}.`,
      )
      onOpenChange(false)
    } catch (failure) {
      setError(toErrorMessage(failure))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Change deposit requirement"
        description="This changes the amount required before vehicle handover. Held deposit funds remain separate from rental charges."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={adjust.isPending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void submit()} isLoading={adjust.isPending}>
              Save requirement
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="caution" title="Reason required">
            The adjustment is recorded with the staff member and reason. It applies to this
            reservation only.
          </Alert>

          {/*
            RC-UAT-009. Waiving a requirement is not a disposal of money. The
            owner waived $500 while holding $500 and the two facts never met on
            screen; saying so here is cheaper than explaining it afterwards.
          */}
          <Alert tone="info" title="This does not move any money">
            Changing the requirement does not refund, release or authorize anything already
            collected. Money the agency is holding stays held until a return is authorized and
            recorded.
          </Alert>

          <Field
            label={`Required deposit (${currency})`}
            hint="Enter 0 only by selecting the waiver below."
          >
            <Input
              value={shownAmount}
              inputMode="decimal"
              disabled={waive}
              onChange={(event) => {
                setAmount(event.target.value)
                setError(null)
              }}
            />
          </Field>

          <label className="text-ink flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={waive}
              onChange={(event) => {
                setWaive(event.target.checked)
                setError(null)
              }}
              className="mt-0.5 size-4 accent-current"
            />
            <span>Waive the deposit requirement for this reservation</span>
          </label>

          <Field label="Reason" required>
            <Textarea
              value={reason}
              rows={3}
              maxLength={1000}
              onChange={(event) => {
                setReason(event.target.value)
                setError(null)
              }}
            />
          </Field>

          {error ? <Alert tone="critical">{error}</Alert> : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
