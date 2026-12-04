/**
 * What the agency says to a customer, and the rule about who it may be said
 * to.
 *
 * ELEVEN MESSAGES, ONE SHAPE. Each is a short statement of fact about a
 * booking, signed by the agency rather than by this product. None of them
 * asks for anything, none carries a link that bypasses authentication, and
 * none repeats more of the customer's details back to them than the message
 * needs to make sense — an email is forwarded, printed and left open on
 * screens, and a receipt that restates somebody's address has told a room
 * something it did not need to know.
 *
 * NO DOCUMENT LINKS. An invoice message says the invoice has been issued and
 * what it comes to; it does not attach the PDF or link to it. The documents
 * live in a private bucket behind a second factor, and a URL in an email that
 * reached the wrong inbox would be a way around that for anybody who found
 * it. A customer who wants the document asks the agency, which is the same
 * answer the product gives everywhere else.
 *
 * THE RECIPIENT RULE IS THE IMPORTANT PART OF THIS FILE. `resolveRecipient`
 * decides whether an address may be written to at all, and it defaults to
 * refusing. A staging project draining a queue full of real customers'
 * addresses is the failure this work package names explicitly, and the only
 * safe default is one where sending requires someone to have said so.
 */

import {
  PRODUCT_NAME,
  renderEmailHtml,
  renderEmailText,
  type EmailDocument,
  type Paragraph,
} from './email-layout.ts'
import type { OutgoingMessage } from './team-email.ts'

export type CustomerMessageKind =
  | 'booking_confirmed'
  | 'rental_started'
  | 'pickup_reminder'
  | 'return_reminder'
  | 'rental_overdue'
  | 'rental_extended'
  | 'invoice_issued'
  | 'payment_receipt'
  | 'balance_reminder'
  | 'deposit_released'
  | 'rental_completed'

export interface QueuedMessage {
  readonly id: string
  readonly kind: CustomerMessageKind
  readonly toEmail: string
  readonly toName: string
  readonly organizationName: string
  readonly timeZone: string
  readonly context: Record<string, unknown>
}

/* -------------------------------------------------------------------------- */
/* Recipient safety                                                           */
/* -------------------------------------------------------------------------- */

export type RecipientDecision =
  { readonly send: true } | { readonly send: false; readonly detail: string }

export interface RecipientPolicy {
  /** `live` sends to whoever the booking names. Anything else does not. */
  readonly mode: string | undefined
  /** Comma-separated addresses or `@domain` suffixes that may be written to. */
  readonly allowlist: string | undefined
}

/**
 * Whether this address may be written to.
 *
 * DEFAULTS TO NO, and that is the whole point. The work package forbids
 * automated test communications reaching real customers, and a guard that has
 * to be switched ON to protect anybody is a guard that will be off on the day
 * it matters. A project that has not said `live` sends to nobody except the
 * addresses it has named.
 *
 * The allowlist takes whole addresses or `@domain` suffixes, so a staging
 * project can nominate its own domain without listing every tester.
 */
export function resolveRecipient(to: string, policy: RecipientPolicy): RecipientDecision {
  const address = to.trim().toLowerCase()

  if (address === '' || !address.includes('@')) {
    return { send: false, detail: 'The recipient address is not an address.' }
  }

  const entries = (policy.allowlist ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== '')

  const allowed = entries.some((entry) =>
    entry.startsWith('@') ? address.endsWith(entry) : address === entry,
  )
  if (allowed) return { send: true }

  if ((policy.mode ?? '').trim().toLowerCase() === 'live') return { send: true }

  return {
    send: false,
    detail:
      entries.length > 0
        ? 'Held: this project only writes to its allowlisted recipients.'
        : 'Held: this project is not configured to write to customers.',
  }
}

/* -------------------------------------------------------------------------- */
/* Wording                                                                    */
/* -------------------------------------------------------------------------- */

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}

function minor(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * An amount, written the way the currency writes it.
 *
 * Through `Intl`, with the currency's own fraction digits: a product that
 * divides by a hundred everywhere tells a Japanese agency its ¥4,900 hire
 * cost ¥49.
 */
function money(amountMinor: unknown, currency: unknown): string {
  const amount = minor(amountMinor)
  const code = text(currency, 'USD').toUpperCase()
  if (amount === null) return ''
  try {
    const digits =
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: code,
      }).resolvedOptions().maximumFractionDigits ?? 2
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(
      amount / 10 ** digits,
    )
  } catch {
    return `${(amount / 100).toFixed(2)} ${code}`
  }
}

/** A date and time as the agency's counter would say it. */
function when(value: unknown, timeZone: string): string {
  const raw = text(value)
  if (raw === '') return ''
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(raw))
  } catch {
    return raw.slice(0, 16).replace('T', ' ')
  }
}

interface Wording {
  readonly subject: string
  readonly preheader: string
  readonly paragraphs: readonly Paragraph[]
  readonly footnotes?: readonly Paragraph[]
}

/**
 * The eleven messages.
 *
 * Written as statements an agency would make, not as notifications a system
 * would emit. "Your booking is confirmed" rather than "Booking status
 * changed to RESERVED".
 */
function wording(message: QueuedMessage): Wording {
  const c = message.context
  const agency = message.organizationName
  const reference = text(c.reference, 'your booking')
  const zone = message.timeZone

  switch (message.kind) {
    case 'booking_confirmed':
      return {
        subject: `${agency}: your booking ${reference} is confirmed`,
        preheader: `From ${when(c.starts_at, zone)} to ${when(c.ends_at, zone)}.`,
        paragraphs: [
          [
            `Your booking with ${agency} is confirmed. The reference is `,
            { strong: reference },
            '.',
          ],
          [`It runs from ${when(c.starts_at, zone)} to ${when(c.ends_at, zone)}.`],
          ['Please bring your driving licence and the card used to book.'],
        ],
      }

    case 'rental_started':
      return {
        subject: `${agency}: ${reference} has started`,
        preheader: `Due back ${when(c.ends_at, zone)}.`,
        paragraphs: [
          [`The vehicle for ${reference} has been handed over. Enjoy the trip.`],
          [`It is due back on ${when(c.ends_at, zone)}.`],
        ],
      }

    case 'pickup_reminder':
      return {
        subject: `${agency}: collecting ${reference} tomorrow`,
        preheader: `Collection at ${when(c.starts_at, zone)}.`,
        paragraphs: [
          [`A reminder that ${reference} is due for collection at ${when(c.starts_at, zone)}.`],
          ['If anything has changed, replying to this message reaches the agency.'],
        ],
      }

    case 'return_reminder':
      return {
        subject: `${agency}: ${reference} is due back tomorrow`,
        preheader: `Due back ${when(c.ends_at, zone)}.`,
        paragraphs: [
          [`A reminder that ${reference} is due back at ${when(c.ends_at, zone)}.`],
          ['If you need longer, it is better to ask before the hire ends than after.'],
        ],
      }

    case 'rental_overdue':
      return {
        subject: `${agency}: ${reference} is overdue`,
        preheader: `It was due back ${when(c.ends_at, zone)}.`,
        paragraphs: [
          [`${reference} was due back at ${when(c.ends_at, zone)} and has not been returned.`],
          ['Please get in touch so the agency knows where things stand.'],
        ],
      }

    case 'rental_extended':
      return {
        subject: `${agency}: ${reference} now ends ${when(c.ends_at, zone)}`,
        preheader: 'The hire has been extended.',
        paragraphs: [
          [`${reference} has been extended and now ends on ${when(c.ends_at, zone)}.`],
          minor(c.total_minor) === null
            ? ['The agency will confirm the revised total.']
            : [`The revised total is `, { strong: money(c.total_minor, c.currency) }, '.'],
        ],
      }

    case 'invoice_issued':
      return {
        subject: `${agency}: invoice ${text(c.document_number, 'for ' + reference)}`,
        preheader: `${money(c.total_minor, c.currency)} for ${reference}.`,
        paragraphs: [
          [
            `Invoice `,
            { strong: text(c.document_number, '') },
            ` has been issued for ${reference}, for `,
            { strong: money(c.total_minor, c.currency) },
            '.',
          ],
          // Deliberately no link and no attachment: the document lives behind
          // a second factor, and a URL in a forwarded email is a way round it.
          ['Ask the agency if you would like a copy of the document.'],
        ],
      }

    case 'payment_receipt':
      return {
        subject: `${agency}: payment received for ${reference}`,
        preheader: `${money(c.amount_minor, c.currency)} received.`,
        paragraphs: [
          [
            `Thank you — `,
            { strong: money(c.amount_minor, c.currency) },
            ` has been received against ${reference}.`,
          ],
          minor(c.balance_due_minor) === null || minor(c.balance_due_minor) === 0
            ? ['Nothing further is outstanding.']
            : [`${money(c.balance_due_minor, c.currency)} remains outstanding.`],
        ],
      }

    case 'balance_reminder':
      return {
        subject: `${agency}: ${money(c.balance_due_minor, c.currency)} outstanding on ${reference}`,
        preheader: 'A balance is still outstanding.',
        paragraphs: [
          [
            `${reference} still has `,
            { strong: money(c.balance_due_minor, c.currency) },
            ' outstanding.',
          ],
          ['If this has already been paid, please ignore this message.'],
        ],
      }

    case 'deposit_released':
      return {
        subject: `${agency}: your deposit for ${reference}`,
        preheader: 'The deposit has been released.',
        paragraphs: [
          [
            `The deposit held against ${reference} has been released: `,
            { strong: money(c.amount_minor, c.currency) },
            '.',
          ],
          ['How long it takes to appear depends on your bank.'],
        ],
      }

    case 'rental_completed':
      return {
        subject: `${agency}: ${reference} is complete`,
        preheader: 'Thank you for the hire.',
        paragraphs: [
          [`${reference} is complete. Thank you for hiring with ${agency}.`],
          minor(c.balance_due_minor) !== null && minor(c.balance_due_minor)! > 0
            ? [
                `There is `,
                { strong: money(c.balance_due_minor, c.currency) },
                ' still outstanding.',
              ]
            : ['Nothing further is outstanding.'],
        ],
      }
  }
}

/**
 * The message, rendered.
 *
 * Signed by the agency: the footnote names the product once, because a
 * recipient is entitled to know what sent them an email, and never puts the
 * product's name where the agency's belongs.
 */
export function renderCustomerMessage(message: QueuedMessage): OutgoingMessage {
  const copy = wording(message)

  const document: EmailDocument = {
    preheader: copy.preheader,
    paragraphs: copy.paragraphs,
    footnotes: [
      ...(copy.footnotes ?? []),
      [`Sent by ${message.organizationName} using ${PRODUCT_NAME}.`],
    ],
  }

  return {
    to: message.toEmail,
    subject: copy.subject,
    html: renderEmailHtml(document),
    text: renderEmailText(document),
  }
}
