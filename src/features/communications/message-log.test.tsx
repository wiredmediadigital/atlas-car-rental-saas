import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { CustomerMessageLogEntry, CustomerMessageState } from '@/types/database'

import { MessageLog } from './components/MessageLog'

/**
 * What the desk is shown about what the agency has said.
 *
 * THE CASE THAT MATTERS is the suppressed one. A message that was never sent
 * and will not say why is worse than no record at all: it reads as "sent" to
 * anybody scanning the list, and the whole reason this exists is that "did
 * they get the invoice?" used to have no answer.
 *
 * The second is the address. The log shows what the message went to AS IT
 * WAS, because correcting an address next March must not change what last
 * October's history says.
 */

function entry(overrides: Partial<CustomerMessageLogEntry> = {}): CustomerMessageLogEntry {
  return {
    id: 'message-1',
    organization_id: 'org-1',
    customer_id: 'cust-1',
    customer_name: 'Noor Haddad',
    rental_id: 'rental-1',
    rental_reference: 'R-0001',
    kind: 'invoice_issued',
    state: 'sent',
    to_email: 'noor@example.test',
    to_name: 'Noor Haddad',
    context: {},
    attempts: 1,
    next_attempt_at: '2047-03-01T10:00:00Z',
    last_detail: 'The email provider accepted the message.',
    created_at: '2047-03-01T09:00:00Z',
    sent_at: '2047-03-01T09:00:05Z',
    is_reminder: false,
    ...overrides,
  }
}

function renderLog(messages: CustomerMessageLogEntry[], isLoading = false) {
  return render(
    <MessageLog messages={messages} isLoading={isLoading} locale="en-GB" timeZone="UTC" />,
  )
}

describe('the message log', () => {
  it('names what was sent, and when', () => {
    renderLog([entry()])

    expect(screen.getByText('Invoice issued')).toBeInTheDocument()
    expect(screen.getByText('Sent')).toBeInTheDocument()
    expect(screen.getByText(/noor@example\.test/)).toBeInTheDocument()
  })

  it('says why a message was not sent', () => {
    renderLog([
      entry({
        state: 'suppressed',
        sent_at: null,
        kind: 'pickup_reminder',
        is_reminder: true,
        last_detail: 'The customer has asked not to receive reminders.',
      }),
    ])

    expect(screen.getByText('Not sent')).toBeInTheDocument()
    // A row that says "not sent" and will not say why is worse than no row.
    expect(screen.getByText(/asked not to receive reminders/i)).toBeInTheDocument()
    expect(screen.getByText('Reminder')).toBeInTheDocument()
  })

  it('distinguishes a message still being retried from one given up on', () => {
    renderLog([
      entry({ id: 'a', state: 'failed', sent_at: null, last_detail: 'Provider refused it.' }),
      entry({ id: 'b', state: 'abandoned', sent_at: null, last_detail: 'Provider refused it.' }),
    ])

    expect(screen.getByText('Retrying')).toBeInTheDocument()
    expect(screen.getByText('Gave up')).toBeInTheDocument()
  })

  it('does not repeat the provider’s note on a message that went', () => {
    renderLog([entry({ state: 'sent' })])
    // The detail on a successful send says the provider accepted it, which
    // the badge already says. Repeating it is noise in a list somebody is
    // scanning for the one row that went wrong.
    expect(screen.queryByText(/provider accepted/i)).not.toBeInTheDocument()
  })

  it('says plainly when nothing has been sent', () => {
    renderLog([])
    expect(screen.getByText(/Nothing has been sent yet/i)).toBeInTheDocument()
  })

  it('renders every state without inventing a label', () => {
    const states: CustomerMessageState[] = ['pending', 'sent', 'failed', 'suppressed', 'abandoned']
    renderLog(
      states.map((state, index) =>
        entry({
          id: `m-${index}`,
          state,
          sent_at: state === 'sent' ? '2047-03-01T09:00:05Z' : null,
        }),
      ),
    )

    for (const label of ['Queued', 'Sent', 'Retrying', 'Not sent', 'Gave up']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })
})
