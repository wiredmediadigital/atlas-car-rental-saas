import { describe, expect, it } from 'vitest'

import type { Payment } from '@/types/database'

import { groupLedger, voidBlockedReason, type TransferEntry } from './ledger'

function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: 'payment-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    customer_id: 'customer-1',
    direction: 'inbound',
    purpose: 'rental_charge',
    method: 'card',
    amount_minor: 10_000,
    currency: 'EUR',
    paid_at: '2026-11-16T10:00:00Z',
    reference: null,
    notes: null,
    recorded_by: null,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    idempotency_key: null,
    deposit_transfer_id: null,
    account_transfer_id: null,
    settles_line_item_id: null,
    created_at: '2026-11-16T10:00:00Z',
    updated_at: '2026-11-16T10:00:00Z',
    ...over,
  }
}

const legs = (transferId: string, amountMinor: number, over: Partial<Payment> = {}) => [
  payment({
    id: `${transferId}-out`,
    direction: 'outbound',
    purpose: 'deposit',
    amount_minor: amountMinor,
    deposit_transfer_id: transferId,
    ...over,
  }),
  payment({
    id: `${transferId}-in`,
    direction: 'inbound',
    purpose: 'rental_charge',
    amount_minor: amountMinor,
    deposit_transfer_id: transferId,
    ...over,
  }),
]

describe('groupLedger', () => {
  it('leaves ordinary payments one to a row', () => {
    const rows = [payment({ id: 'a' }), payment({ id: 'b' })]
    const entries = groupLedger(rows)

    expect(entries).toHaveLength(2)
    expect(entries.every((entry) => entry.kind === 'payment')).toBe(true)
  })

  it('collapses the two legs of a deduction into one entry', () => {
    const entries = groupLedger(legs('t1', 15_000))

    expect(entries).toHaveLength(1)
    expect(entries[0]!.kind).toBe('transfer')
    expect((entries[0] as TransferEntry).amountMinor).toBe(15_000)
  })

  it('keeps separate deductions separate', () => {
    const entries = groupLedger([...legs('t1', 15_000), ...legs('t2', 2_500)])

    expect(entries).toHaveLength(2)
    expect((entries[0] as TransferEntry).transferId).toBe('t1')
    expect((entries[1] as TransferEntry).transferId).toBe('t2')
  })

  it('holds the pair at the place its first row had', () => {
    // The list arrives newest first and a deduction must not jump.
    const entries = groupLedger([
      payment({ id: 'newest', paid_at: '2026-11-20T10:00:00Z' }),
      ...legs('t1', 15_000),
      payment({ id: 'oldest', paid_at: '2026-11-01T10:00:00Z' }),
    ])

    expect(entries.map((entry) => entry.id)).toEqual(['newest', 't1', 'oldest'])
  })

  it('reports a deduction as reversed only when both legs are voided', () => {
    const both = groupLedger(legs('t1', 15_000, { voided_at: '2026-11-18T10:00:00Z' }))
    expect((both[0] as TransferEntry).isVoided).toBe(true)

    const halves = groupLedger([
      payment({
        id: 'out',
        direction: 'outbound',
        purpose: 'deposit',
        deposit_transfer_id: 't1',
        voided_at: '2026-11-18T10:00:00Z',
      }),
      payment({ id: 'in', deposit_transfer_id: 't1' }),
    ])
    /*
     * A state the database forbids. Reporting it as reversed would grey out an
     * entry that is still counting on one side, so it stays visible.
     */
    expect((halves[0] as TransferEntry).isVoided).toBe(false)
  })

  it('carries the reversal reason through from whichever leg holds it', () => {
    const entries = groupLedger(
      legs('t1', 15_000, { voided_at: '2026-11-18T10:00:00Z', void_reason: 'Wrong charge' }),
    )
    expect((entries[0] as TransferEntry).voidReason).toBe('Wrong charge')
  })

  it('takes the deduction amount from the deposit side', () => {
    const entries = groupLedger([
      payment({ id: 'in', deposit_transfer_id: 't1', amount_minor: 15_000 }),
      payment({
        id: 'out',
        direction: 'outbound',
        purpose: 'deposit',
        deposit_transfer_id: 't1',
        amount_minor: 15_000,
      }),
    ])
    expect((entries[0] as TransferEntry).amountMinor).toBe(15_000)
    expect((entries[0] as TransferEntry).legs).toHaveLength(2)
  })

  it('dates the entry by the earlier of its two legs', () => {
    const entries = groupLedger([
      payment({
        id: 'out',
        direction: 'outbound',
        purpose: 'deposit',
        deposit_transfer_id: 't1',
        paid_at: '2026-11-16T10:00:05Z',
      }),
      payment({ id: 'in', deposit_transfer_id: 't1', paid_at: '2026-11-16T10:00:00Z' }),
    ])
    expect((entries[0] as TransferEntry).at).toBe('2026-11-16T10:00:00Z')
  })

  it('returns nothing for nothing', () => {
    expect(groupLedger([])).toEqual([])
  })
})

describe('voidBlockedReason', () => {
  const allocated = (minor: number) => ({ allocatedMinor: minor, reversedMinor: 0 })
  const reversed = (minor: number) => ({ allocatedMinor: 0, reversedMinor: minor })
  const nothing = { allocatedMinor: 0, reversedMinor: 0 }

  it('allows voiding a payment on a booking with nothing allocated', () => {
    const cash = payment({ id: 'cash', amount_minor: 8_400 })
    expect(voidBlockedReason(cash, [cash], nothing)).toBeNull()
  })

  it('refuses the only payment covering a live allocation', () => {
    const leg = payment({ id: 'leg', amount_minor: 8_400 })
    expect(voidBlockedReason(leg, [leg], allocated(8_400))).toContain('Reverse the allocation')
  })

  it('allows a genuine payment taken beside a live allocation', () => {
    const leg = payment({ id: 'leg', amount_minor: 8_400 })
    const cash = payment({ id: 'cash', amount_minor: 5_000 })
    expect(voidBlockedReason(cash, [leg, cash], allocated(8_400))).toBeNull()
  })

  it('refuses the refund leg of a reversed allocation', () => {
    const leg = payment({ id: 'leg', amount_minor: 8_400 })
    const back = payment({ id: 'back', amount_minor: 8_400, direction: 'outbound' })
    expect(voidBlockedReason(back, [leg, back], reversed(8_400))).toContain('reversed')
  })

  it('allows a genuine refund beside a reversal', () => {
    const leg = payment({ id: 'leg', amount_minor: 17_400 })
    const back = payment({ id: 'back', amount_minor: 8_400, direction: 'outbound' })
    const refund = payment({ id: 'refund', amount_minor: 2_000, direction: 'outbound' })
    expect(voidBlockedReason(refund, [leg, back, refund], reversed(8_400))).toBeNull()
  })

  it('ignores entries that are already voided', () => {
    const leg = payment({ id: 'leg', amount_minor: 8_400, voided_at: '2026-12-05T10:00:00Z' })
    const cash = payment({ id: 'cash', amount_minor: 8_400 })
    expect(voidBlockedReason(cash, [leg, cash], allocated(8_400))).toContain(
      'Reverse the allocation',
    )
  })

  it('says so when the payment is already voided', () => {
    const voided = payment({ id: 'voided', voided_at: '2026-12-05T10:00:00Z' })
    expect(voidBlockedReason(voided, [voided], nothing)).toContain('already voided')
  })

  it('refuses a receipt a refund was drawn from', () => {
    const cash = payment({ id: 'cash', amount_minor: 8_400 })
    const refund = payment({ id: 'refund', amount_minor: 8_400, direction: 'outbound' })
    expect(voidBlockedReason(cash, [cash, refund], nothing)).toContain('more than was received')
  })

  it('refuses a deposit a return was drawn from', () => {
    const taken = payment({ id: 'taken', amount_minor: 20_000, purpose: 'deposit' })
    const back = payment({
      id: 'back',
      amount_minor: 20_000,
      purpose: 'deposit',
      direction: 'outbound',
    })
    expect(voidBlockedReason(taken, [taken, back], nothing)).toContain('more than was taken')
  })

  it('counts only this booking’s deposit rows against the deposit question', () => {
    const taken = payment({ id: 'taken', amount_minor: 20_000, purpose: 'deposit' })
    const cash = payment({ id: 'cash', amount_minor: 8_400 })
    expect(voidBlockedReason(taken, [taken, cash], nothing)).toBeNull()
  })
})
