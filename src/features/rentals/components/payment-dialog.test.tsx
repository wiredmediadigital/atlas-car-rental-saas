import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PaymentDialog, type PaymentDialogProps } from './PaymentDialog'

const useRecordPayment = vi.hoisted(() => vi.fn())
vi.mock('../queries', () => ({ useRecordPayment }))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

useRecordPayment.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

/**
 * The database calculation being right does not establish that the dialog
 * shows the right number. These drive the real component.
 *
 * The defect: the suggested deposit was `agreed - held`, so applying a deposit
 * to a charge or refunding it on purpose — both of which reduce what is held —
 * made the dialog ask the desk to collect it again.
 */
function openDialog(over: Partial<PaymentDialogProps> = {}) {
  const props: PaymentDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    rentalId: 'rental-1',
    currency: 'EUR',
    locale: 'en-IE',
    timeZone: 'Europe/Dublin',
    balanceDueMinor: 0,
    depositHeldMinor: 0,
    depositOutstandingMinor: 0,
    depositAvailableMinor: 0,
    intent: 'deposit',
    ...over,
  }
  return render(<PaymentDialog {...props} />)
}

/** The amount box, which is the thing under test. */
function amountValue(): string {
  const input: HTMLInputElement = screen.getByLabelText(/amount/i)
  return input.value
}

describe('PaymentDialog — taking a deposit', () => {
  it('suggests the full deposit when none has been collected', () => {
    openDialog({ depositOutstandingMinor: 20_000, depositHeldMinor: 0 })
    expect(amountValue()).toBe('200.00')
  })

  it('suggests the shortfall after a partial collection', () => {
    openDialog({ depositOutstandingMinor: 12_000, depositHeldMinor: 8_000 })
    expect(amountValue()).toBe('120.00')
  })

  it('suggests nothing once the deposit is fully collected', () => {
    openDialog({ depositOutstandingMinor: 0, depositHeldMinor: 20_000 })
    expect(amountValue()).toBe('')
  })

  it('does not ask again after the deposit was applied to charges', () => {
    /*
     * Held has fallen to zero because the money settled charges. The old
     * `agreed - held` sum would have suggested 200.00 here.
     */
    openDialog({ depositOutstandingMinor: 0, depositHeldMinor: 0 })
    expect(amountValue()).toBe('')
  })

  it('does not ask again after the deposit was refunded on purpose', () => {
    openDialog({ depositOutstandingMinor: 0, depositHeldMinor: 0 })
    expect(amountValue()).toBe('')
  })

  it('still asks for the uncollected part when a part-collected deposit was applied', () => {
    // 8,000 of 20,000 collected, 5,000 of it spent. 12,000 was never collected.
    openDialog({ depositOutstandingMinor: 12_000, depositHeldMinor: 3_000 })
    expect(amountValue()).toBe('120.00')
  })
})

describe('PaymentDialog — returning a deposit', () => {
  it('suggests what is available, not merely what is held', () => {
    /*
     * 12,000 of the 20,000 held is already authorized for release and cannot
     * be returned twice, so the suggestion is the uncommitted 8,000.
     */
    openDialog({
      intent: 'refund-deposit',
      depositHeldMinor: 20_000,
      depositAvailableMinor: 8_000,
    })
    expect(amountValue()).toBe('80.00')
  })

  it('suggests the whole held balance when nothing is committed', () => {
    openDialog({
      intent: 'refund-deposit',
      depositHeldMinor: 20_000,
      depositAvailableMinor: 20_000,
    })
    expect(amountValue()).toBe('200.00')
  })

  it('suggests nothing when every penny is committed elsewhere', () => {
    openDialog({
      intent: 'refund-deposit',
      depositHeldMinor: 20_000,
      depositAvailableMinor: 0,
    })
    expect(amountValue()).toBe('')
  })
})

describe('PaymentDialog — the other intents are unchanged', () => {
  it('suggests the outstanding balance for a charge', () => {
    openDialog({ intent: 'charge', balanceDueMinor: 15_000 })
    expect(amountValue()).toBe('150.00')
  })

  it('suggests the overpayment for a refund', () => {
    openDialog({ intent: 'refund', balanceDueMinor: -4_500 })
    expect(amountValue()).toBe('45.00')
  })
})
