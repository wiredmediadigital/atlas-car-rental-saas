import { describe, expect, it } from 'vitest'

import {
  renderCustomerMessage,
  resolveRecipient,
  type CustomerMessageKind,
  type QueuedMessage,
} from '../_shared/customer-messages.ts'

/**
 * What the agency says, and who it may be said to.
 *
 * THE RECIPIENT RULE IS THE ONE THAT MATTERS. The work package forbids
 * automated test communications reaching real customers, and the only guard
 * that holds is one that has to be switched OFF to be unsafe. These cases
 * assert the default is silence — including the case nobody writes down,
 * which is a project with no configuration at all.
 *
 * THE WORDING CASES assert two things the messages must not do: link to a
 * document that lives behind a second factor, and divide by a hundred in a
 * currency that does not have hundredths.
 */

function message(kind: CustomerMessageKind, context: Record<string, unknown> = {}): QueuedMessage {
  return {
    id: 'message-1',
    kind,
    toEmail: 'noor@example.test',
    toName: 'Noor Haddad',
    organizationName: 'Atlas Cars',
    timeZone: 'Europe/Paris',
    context: { reference: 'R-0001', currency: 'EUR', ...context },
  }
}

describe('who a message may be sent to', () => {
  it('sends to nobody when nothing is configured', () => {
    const decision = resolveRecipient('real.customer@example.com', {
      mode: undefined,
      allowlist: undefined,
    })
    expect(decision.send).toBe(false)
    // The failure this guards against is a staging project draining a queue
    // full of real addresses. Defaulting to "send" would mean the protection
    // is off exactly where it is needed.
    expect(decision.send === false && decision.detail).toMatch(/not configured to write/i)
  })

  it('sends to an allowlisted address', () => {
    const decision = resolveRecipient('qa@pevvy-automation.invalid', {
      mode: undefined,
      allowlist: 'qa@pevvy-automation.invalid',
    })
    expect(decision.send).toBe(true)
  })

  it('sends to an allowlisted domain, so a tester need not be listed by name', () => {
    expect(
      resolveRecipient('anybody@pevvy-automation.invalid', {
        mode: undefined,
        allowlist: '@pevvy-automation.invalid',
      }).send,
    ).toBe(true)
  })

  it('still refuses an address outside the allowlist', () => {
    const decision = resolveRecipient('real.customer@example.com', {
      mode: undefined,
      allowlist: '@pevvy-automation.invalid',
    })
    expect(decision.send).toBe(false)
    expect(decision.send === false && decision.detail).toMatch(/allowlisted/i)
  })

  it('sends to whoever the booking names once the project says live', () => {
    expect(
      resolveRecipient('real.customer@example.com', { mode: 'live', allowlist: undefined }).send,
    ).toBe(true)
  })

  it('refuses something that is not an address at all', () => {
    expect(resolveRecipient('   ', { mode: 'live', allowlist: undefined }).send).toBe(false)
    expect(resolveRecipient('not-an-address', { mode: 'live', allowlist: undefined }).send).toBe(
      false,
    )
  })
})

describe('what the messages say', () => {
  it('signs the agency’s name, not the product’s', () => {
    const rendered = renderCustomerMessage(message('booking_confirmed'))
    expect(rendered.subject).toContain('Atlas Cars')
    expect(rendered.subject).not.toContain('Pevvy')
    // Named once, in the footnote: a recipient is entitled to know what sent
    // them an email.
    expect(rendered.text).toContain('Pevvy')
  })

  it('never links to a document that lives behind a second factor', () => {
    const rendered = renderCustomerMessage(
      message('invoice_issued', { document_number: 'INV-0007', total_minor: 18_000 }),
    )
    expect(rendered.text).toContain('INV-0007')
    expect(rendered.text).toContain('180.00')
    // No URL of any kind. One in a forwarded email would be a way around the
    // second factor for anybody who found it.
    expect(rendered.html).not.toMatch(/https?:\/\//)
  })

  it('writes an amount the way its currency writes it', () => {
    const yen = renderCustomerMessage(
      message('payment_receipt', { currency: 'JPY', amount_minor: 4_900, balance_due_minor: 0 }),
    )
    // Dividing by a hundred everywhere would tell a Japanese agency its
    // ¥4,900 hire cost ¥49.
    expect(yen.text).toContain('4,900')
    expect(yen.text).not.toContain('49.00')
  })

  it('says what is still owed, and says when nothing is', () => {
    const owing = renderCustomerMessage(
      message('payment_receipt', { amount_minor: 5_000, balance_due_minor: 10_000 }),
    )
    expect(owing.text).toMatch(/100\.00.*outstanding/s)

    const settled = renderCustomerMessage(
      message('payment_receipt', { amount_minor: 15_000, balance_due_minor: 0 }),
    )
    expect(settled.text).toMatch(/Nothing further is outstanding/i)
  })

  it('renders every kind without falling back to a template', () => {
    const kinds: CustomerMessageKind[] = [
      'booking_confirmed',
      'rental_started',
      'pickup_reminder',
      'return_reminder',
      'rental_overdue',
      'rental_extended',
      'invoice_issued',
      'payment_receipt',
      'balance_reminder',
      'deposit_released',
      'rental_completed',
    ]

    for (const kind of kinds) {
      const rendered = renderCustomerMessage(
        message(kind, {
          starts_at: '2047-03-01T09:00:00Z',
          ends_at: '2047-03-04T09:00:00Z',
          amount_minor: 5_000,
          total_minor: 18_000,
          balance_due_minor: 3_000,
          document_number: 'INV-0007',
        }),
      )
      expect(rendered.subject.length).toBeGreaterThan(0)
      expect(rendered.text).toContain('R-0001')
      expect(rendered.html).toContain('Atlas Cars')
      // Nothing half-rendered: an "undefined" in a customer's inbox is the
      // product saying it does not know what it is talking about.
      expect(rendered.text).not.toMatch(/undefined|NaN|\[object/)
      expect(rendered.subject).not.toMatch(/undefined|NaN/)
    }
  })

  it('does not guess a total it was not given', () => {
    const rendered = renderCustomerMessage(message('rental_extended', { total_minor: undefined }))
    expect(rendered.text).toMatch(/confirm the revised total/i)
    expect(rendered.text).not.toMatch(/undefined|NaN/)
  })

  it('escapes an agency that named itself after a tag', () => {
    const rendered = renderCustomerMessage({
      ...message('booking_confirmed'),
      organizationName: '<img onerror=alert(1)>',
    })
    expect(rendered.html).not.toContain('<img onerror')
    expect(rendered.html).toContain('&lt;img')
  })
})
