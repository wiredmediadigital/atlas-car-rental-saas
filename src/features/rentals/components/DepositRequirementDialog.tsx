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

/** Manager-only adjustment of the requirement frozen into a reservation. */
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

          <Field
            label={`Required deposit (${currency})`}
            hint="Enter 0 only by selecting the waiver below."
          >
            <Input
              value={amount}
              inputMode="decimal"
              disabled={waive}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>

          <label className="text-ink flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={waive}
              onChange={(event) => setWaive(event.target.checked)}
              className="mt-0.5 size-4 accent-current"
            />
            <span>Waive the deposit requirement for this reservation</span>
          </label>

          <Field label="Reason" required>
            <Textarea
              value={reason}
              rows={3}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>

          {error ? <Alert tone="critical">{error}</Alert> : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
