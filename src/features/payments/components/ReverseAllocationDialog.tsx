import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Textarea, useToast } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { AllocationLedgerEntry } from '@/types/database'

import { useReverseAllocation } from '../queries'

/**
 * Undoing an allocation, which is not deleting one.
 *
 * The database records the reversal as a second, negative row naming the
 * first, so what the agency decided in March is still legible in December
 * along with the fact that it changed its mind. That is why this dialog asks
 * for a reason and will not submit without one: the reason is the only part
 * of the story the database cannot work out for itself, and a reversal with
 * no explanation is a figure that moved for no recorded cause.
 */

export interface ReverseAllocationDialogProps {
  readonly allocation: AllocationLedgerEntry | null
  readonly onClose: () => void
}

export function ReverseAllocationDialog({ allocation, onClose }: ReverseAllocationDialogProps) {
  const toast = useToast()
  const reverse = useReverseAllocation()
  const [reason, setReason] = useState('')

  const trimmed = reason.trim()
  const tooLong = trimmed.length > 500

  const close = () => {
    setReason('')
    onClose()
  }

  const submit = async () => {
    if (!allocation || trimmed === '' || tooLong) return
    try {
      await reverse.mutateAsync({ allocationId: allocation.id, reason: trimmed })
      toast.success('Reversed', 'The money is back on the customer’s account.')
      close()
    } catch (error) {
      toast.error('Could not reverse that allocation', toErrorMessage(error))
    }
  }

  return (
    <Dialog open={allocation !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent
        title="Reverse this allocation"
        description={
          allocation
            ? `${formatMoney(allocation.amount_minor, allocation.currency)} assigned to ${allocation.invoice_number ?? 'this invoice'}.`
            : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void submit()}
              disabled={trimmed === '' || tooLong}
              isLoading={reverse.isPending}
            >
              Reverse
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Alert tone="info" title="Nothing is deleted">
            The original decision stays on the record and a reversal is written beside it. The money
            goes back to the customer’s account, where it can be assigned again.
          </Alert>

          <Field
            label="Why"
            id="reverse-reason"
            hint="Whoever reads this in a year has only what you write here."
          >
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Applied to the wrong booking."
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  )
}
