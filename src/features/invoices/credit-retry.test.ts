import { it, expect, vi } from 'vitest'
import { issueCreditSafely, recoverIssuedCredit } from './credit-retry'
import type { CreditInvoiceInput, InvoiceRow } from './api'

it('retains one request identity across a lost response, refresh and changed displayed balance', async () => {
  const original: CreditInvoiceInput = {
    invoiceId: 'original',
    amountMinor: null,
    allocation: { lines: { hire: 2000 }, previous: 0 },
    idempotencyKey: 'first-key',
    reason: 'Correction',
  }
  const send = vi
    .fn<(input: CreditInvoiceInput) => Promise<InvoiceRow>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ id: 'note' } as InvoiceRow)
  await expect(issueCreditSafely(original, send)).rejects.toThrow()
  const issued = {
    kind: 'credit_note',
    status: 'issued',
    credits_invoice_id: 'original',
    issue_idempotency_key: 'first-key',
  } as InvoiceRow
  expect(recoverIssuedCredit({ ...issued, issue_idempotency_key: 'different' })).toBe(false)
  const pending = sessionStorage.getItem('pevvy:credit:original')!
  expect(recoverIssuedCredit(issued)).toBe(true)
  expect(recoverIssuedCredit(issued)).toBe(false)
  sessionStorage.setItem('pevvy:credit:original', pending)
  const note = await issueCreditSafely(
    {
      ...original,
      allocation: { lines: { hire: 2000 }, previous: 2300 },
      idempotencyKey: 'new-key',
    },
    send,
  )
  expect(note.id).toBe('note')
  expect(send.mock.calls.map(([arg]) => arg)).toEqual([original, original, original])
  expect(sessionStorage.getItem('pevvy:credit:original')).toBeNull()
})
