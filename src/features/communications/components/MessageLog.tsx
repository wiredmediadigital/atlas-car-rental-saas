import { Mail } from 'lucide-react'

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Spinner,
  type BadgeTone,
} from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import type { CustomerMessageLogEntry, CustomerMessageState } from '@/types/database'

/**
 * What the agency has said to this customer about this booking.
 *
 * WHY IT IS ON SCREEN AT ALL. The question "did they get the invoice?" used
 * to have no answer: messages were sent inline and left no record, so the
 * desk could only say "it should have gone". This lists every message the
 * event queue produced, including the ones that were never sent and why —
 * because a message that silently did not go is how an agency ends up
 * believing a customer was told something.
 *
 * It shows the address the message went to AS IT WAS, not as the customer
 * record reads now. Correcting an address next March must not change what
 * last October's history says.
 */

const STATE_TONE: Record<CustomerMessageState, BadgeTone> = {
  pending: 'neutral',
  sent: 'positive',
  failed: 'caution',
  suppressed: 'neutral',
  abandoned: 'critical',
}

const STATE_LABEL: Record<CustomerMessageState, string> = {
  pending: 'Queued',
  sent: 'Sent',
  failed: 'Retrying',
  suppressed: 'Not sent',
  abandoned: 'Gave up',
}

const KIND_LABEL: Record<string, string> = {
  booking_confirmed: 'Booking confirmed',
  rental_started: 'Hire started',
  pickup_reminder: 'Collection reminder',
  return_reminder: 'Return reminder',
  rental_overdue: 'Overdue notice',
  rental_extended: 'Extension confirmed',
  invoice_issued: 'Invoice issued',
  payment_receipt: 'Payment receipt',
  balance_reminder: 'Balance reminder',
  deposit_released: 'Deposit released',
  rental_completed: 'Hire completed',
}

export interface MessageLogProps {
  readonly messages: CustomerMessageLogEntry[]
  readonly isLoading: boolean
  readonly locale: string
  readonly timeZone: string
  readonly title?: string
}

export function MessageLog({
  messages,
  isLoading,
  locale,
  timeZone,
  title = 'Messages',
}: MessageLogProps) {
  const zone = { locale, timeZone }

  return (
    <Card>
      <CardHeader
        title={title}
        description="What was sent, what is queued, and what was deliberately not sent."
      />
      <CardBody className="space-y-2">
        {isLoading ? <Spinner label="Loading messages" /> : null}

        {!isLoading && messages.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="Nothing has been sent yet"
            description="Messages are queued by what happens — a booking confirmed, an invoice issued, a payment received."
          />
        ) : null}

        <ul className="divide-line divide-y">
          {messages.map((message) => (
            <li key={message.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">
                    {KIND_LABEL[message.kind] ?? message.kind}
                  </span>
                  <Badge tone={STATE_TONE[message.state]}>{STATE_LABEL[message.state]}</Badge>
                  {message.is_reminder ? <Badge tone="neutral">Reminder</Badge> : null}
                </div>
                <p className="text-ink-subtle text-sm">
                  {message.to_email} ·{' '}
                  {formatDateTime(new Date(message.sent_at ?? message.created_at), zone)}
                </p>
                {/* The reason, where there is one. A row that says "not sent"
                    and will not say why is worse than no row. */}
                {message.state !== 'sent' && message.last_detail ? (
                  <p className="text-ink-subtle text-sm">{message.last_detail}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}
