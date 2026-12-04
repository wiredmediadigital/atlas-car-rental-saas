import { Alert, Card, CardBody, CardHeader, Switch, useToast } from '@/components/ui'
import { toErrorMessage } from '@/lib/supabase/errors'

import { useReminderPreference, useSetReminderPreference } from '../queries'

/**
 * Whether this customer wants to be reminded.
 *
 * WHAT IT REACHES, AND WHAT IT DOES NOT. Reminders are a courtesy: a
 * collection the day before, a return due tomorrow, a balance still owing.
 * They can be switched off, and the card says so plainly.
 *
 * An invoice, a receipt and a completion record are not in scope and cannot
 * be, here or anywhere else — the database decides which kinds are reminders,
 * in one function. A preference that could silence an invoice would make the
 * product a way to bill people without telling them, and that is not a switch
 * this product is going to offer.
 */

export interface ReminderPreferenceProps {
  readonly customerId: string
  readonly canEdit: boolean
}

export function ReminderPreference({ customerId, canEdit }: ReminderPreferenceProps) {
  const toast = useToast()
  const current = useReminderPreference(customerId)
  const preference = useSetReminderPreference(customerId)
  const optedOutAt = current.data ?? null

  const change = async (wantsReminders: boolean) => {
    try {
      await preference.mutateAsync(!wantsReminders)
      toast.success(
        wantsReminders ? 'Reminders on' : 'Reminders off',
        wantsReminders
          ? 'This customer will be reminded about collections, returns and balances.'
          : 'Invoices, receipts and completion records are still sent.',
      )
    } catch (error) {
      toast.error('Could not change that preference', toErrorMessage(error))
    }
  }

  return (
    <Card>
      <CardHeader
        title="Reminders"
        description="Collection and return reminders, overdue notices and balance reminders."
      />
      <CardBody className="space-y-3">
        <label className="flex items-center gap-3 text-sm">
          <Switch
            checked={optedOutAt === null}
            onChange={(event) => void change(event.target.checked)}
            disabled={!canEdit || current.isPending || preference.isPending}
            aria-label="Send this customer reminders"
          />
          <span>Send this customer reminders</span>
        </label>

        {optedOutAt !== null ? (
          <Alert tone="info" title="Reminders are off">
            Invoices, receipts and the record that a hire is complete are still sent. Those are what
            the agency owes them, not a courtesy they can decline.
          </Alert>
        ) : null}
      </CardBody>
    </Card>
  )
}
