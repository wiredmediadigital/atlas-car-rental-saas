import { Badge } from '@/components/ui'
import type { InvoiceCreditStatus, InvoiceSettlementStatus, InvoiceStatus } from '@/types/database'

import { creditBadge, lifecycleBadge, settlementBadge } from '../ledger'

/**
 * Three badges, and they stay three.
 *
 * A document's lifecycle, what has been credited against it and what is left
 * to collect are three separate facts, and the single combined badge somebody
 * always proposes gets a fully credited invoice labelled "paid" — filed, by
 * whoever reads the row, under money that arrived. These render independently
 * and two of them render nothing when there is nothing to say, so an ordinary
 * unpaid invoice is one badge and not three.
 */

export function DocumentLifecycleBadge({ status }: { status: InvoiceStatus }) {
  const presentation = lifecycleBadge(status)
  return <Badge tone={presentation.tone}>{presentation.label}</Badge>
}

export function CreditStatusBadge({ status }: { status: InvoiceCreditStatus }) {
  const presentation = creditBadge(status)
  if (presentation === null) return null
  return <Badge tone={presentation.tone}>{presentation.label}</Badge>
}

export function SettlementBadge({ status }: { status: InvoiceSettlementStatus }) {
  const presentation = settlementBadge(status)
  if (presentation === null) return null
  return <Badge tone={presentation.tone}>{presentation.label}</Badge>
}
