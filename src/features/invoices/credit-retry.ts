import { toAppError } from '@/lib/supabase/errors'
import type { CreditInvoiceInput, InvoiceRow } from './api'

// An ambiguous response may hide a committed payment correction. Store only
// the opaque identity and the observed balance for this tab, never the reason.
export async function issueCreditSafely(
  input: CreditInvoiceInput,
  send: (attempt: CreditInvoiceInput) => Promise<InvoiceRow>,
) {
  const storageKey = 'pevvy:credit:' + input.invoiceId
  const stored = sessionStorage.getItem(storageKey)
  const identity: { key: string; previous?: number } = stored
    ? (JSON.parse(stored) as { key: string; previous?: number })
    : { key: input.idempotencyKey, previous: input.allocation?.previous }
  const attempt = {
    ...input,
    idempotencyKey: identity.key,
    allocation: input.allocation
      ? { ...input.allocation, previous: identity.previous ?? input.allocation.previous }
      : undefined,
  }
  sessionStorage.setItem(storageKey, JSON.stringify(identity))
  for (let tries = 0; ; tries++) {
    try {
      const result = await send(attempt)
      sessionStorage.removeItem(storageKey)
      return result
    } catch (error) {
      const mapped = toAppError(error)
      const unresolved = mapped.kind === 'network' || mapped.kind === 'unknown'
      if (unresolved && tries === 0) continue
      // A mismatched replay means the original committed. Require review, never
      // transparently post the modified correction with a new identity.
      if (!unresolved) sessionStorage.removeItem(storageKey)
      throw mapped
    }
  }
}
