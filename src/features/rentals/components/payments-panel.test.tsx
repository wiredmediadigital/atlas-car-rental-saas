import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payment } from '@/types/database'

import { PaymentsPanel, type PaymentsPanelProps } from './PaymentsPanel'

const useRentalPayments = vi.hoisted(() => vi.fn())
const useVoidPayment = vi.hoisted(() => vi.fn())

vi.mock('../queries', () => ({ useRentalPayments, useVoidPayment }))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

/** One received payment, enough for the row that carries the Void control. */
function paid(amountMinor: number): Payment {
  return {
    id: 'payment-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    customer_id: 'customer-1',
    direction: 'inbound',
    purpose: 'rental_charge',
    method: 'card',
    amount_minor: amountMinor,
    currency: 'EUR',
    paid_at: '2026-11-16T10:00:00Z',
    reference: null,
    notes: null,
    recorded_by: null,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    idempotency_key: null,
    created_at: '2026-11-16T10:00:00Z',
    updated_at: '2026-11-16T10:00:00Z',
  }
}

function renderPanel(overrides: Partial<PaymentsPanelProps> & { payments?: Payment[] } = {}) {
  const { payments = [], ...props } = overrides
  useRentalPayments.mockReturnValue({ data: payments, isPending: false })
  useVoidPayment.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  return render(
    <PaymentsPanel
      rentalId="rental-1"
      currency="EUR"
      locale="en"
      timeZone="Europe/Lisbon"
      canRecord
      canVoid
      isCancelled={false}
      onRecordCharge={vi.fn()}
      onTakeDeposit={vi.fn()}
      onRefundDeposit={vi.fn()}
      onRefund={vi.fn()}
      onKeepOnAccount={vi.fn()}
      depositHeldMinor={0}
      depositAgreedMinor={0}
      balanceDueMinor={0}
      {...props}
    />,
  )
}

const button = (name: RegExp | string) => screen.queryByRole('button', { name })

beforeEach(() => {
  useRentalPayments.mockReset()
  useVoidPayment.mockReset()
})

describe('money on a booking that was called off', () => {
  it('offers to take the cancellation fee the customer owes', () => {
    /*
     * The gap this closes. Every payment control was hidden on a cancelled
     * booking, so the fee introduced in 20261115100200 was a receivable with
     * no way to settle it.
     */
    renderPanel({ isCancelled: true, balanceDueMinor: 5_000 })
    expect(button('Record payment')).toBeInTheDocument()
  })

  it('offers nothing to pay when the booking charges nothing', () => {
    renderPanel({ isCancelled: true, balanceDueMinor: 0 })
    expect(button('Record payment')).not.toBeInTheDocument()
  })

  it('never offers to take a deposit on a car that is not going anywhere', () => {
    renderPanel({ isCancelled: true, depositAgreedMinor: 30_000, depositHeldMinor: 0 })
    expect(button(/take deposit/i)).not.toBeInTheDocument()
  })

  it('leaves returning a held deposit to the deposit panel', () => {
    /*
     * This used to assert a "Return deposit" button here. The deposit actions
     * moved to the Security Deposit panel, which can tell "still to collect"
     * from "currently held" -- the either/or in this section could not, and
     * stranded a deposit collected in two parts. The behaviour is covered by
     * deposit-panel.test.tsx, not dropped.
     */
    renderPanel({ isCancelled: true, depositHeldMinor: 30_000 })
    expect(button(/return deposit/i)).not.toBeInTheDocument()
  })

  it('offers the refund, and says how much', () => {
    // 120 taken, 50 kept as the fee, so the balance is -70.
    renderPanel({ isCancelled: true, balanceDueMinor: -7_000 })
    expect(button(/refund/i)).toHaveTextContent('€70.00')
  })

  it('offers to keep the money on the account instead of refunding it', () => {
    // The same money going the other way: against their next hire rather than
    // out of the till. Before this, doing that meant two unrelated actions and
    // the booking went on reporting money it no longer held.
    renderPanel({ isCancelled: true, balanceDueMinor: -7_000 })
    expect(button(/keep on account/i)).toBeInTheDocument()
  })

  it('offers no refund when nothing is owed back', () => {
    renderPanel({ isCancelled: true, balanceDueMinor: 5_000 })
    expect(button(/^refund/i)).not.toBeInTheDocument()
    expect(button(/keep on account/i)).not.toBeInTheDocument()
  })
})

describe('money on a booking that stands', () => {
  it('takes payment for the hire, and only that', () => {
    // Record payment is now exclusively a rental payment; the deposit actions
    // are on the Security Deposit panel.
    renderPanel({ balanceDueMinor: 40_000, depositAgreedMinor: 30_000 })
    expect(button('Record payment')).toBeInTheDocument()
    expect(button(/take deposit/i)).not.toBeInTheDocument()
  })

  it('offers to refund an overpaid contract too', () => {
    // Not only cancellations: anything taken beyond what is charged.
    renderPanel({ balanceDueMinor: -2_500 })
    expect(button(/refund/i)).toHaveTextContent('€25.00')
  })

  it('shows nothing at all to somebody who may not record money', () => {
    renderPanel({ canRecord: false, balanceDueMinor: 40_000 })
    expect(button('Record payment')).not.toBeInTheDocument()
  })
})

describe('what voiding means', () => {
  const openVoid = async () => {
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /void/i }))
  }

  it('says voiding means the payment never happened', async () => {
    /*
     * The confusion this closes, reported from live use: somebody owed a
     * customer money, reached for Void because it sits on the payment itself,
     * and ended up telling the system it had never taken the money at all.
     */
    renderPanel({ balanceDueMinor: 0, payments: [paid(33_000)] })
    await openVoid()

    expect(screen.getByText(/Did you receive this money\?/i)).toBeInTheDocument()
    expect(screen.getByText(/customer will owe it again/i)).toBeInTheDocument()
  })

  it('names the refund, and its amount, when there is one to make', async () => {
    renderPanel({ balanceDueMinor: -8_250, payments: [paid(33_000)] })
    await openVoid()

    expect(screen.getByText(/use Refund €82\.50 instead/i)).toBeInTheDocument()
  })

  it('points at reducing the charge when nothing is refundable yet', async () => {
    renderPanel({ balanceDueMinor: 5_000, payments: [paid(33_000)] })
    await openVoid()

    expect(screen.getByText(/reduce what the booking charges/i)).toBeInTheDocument()
  })
})

/*
 * The defect owner acceptance scenario 2 found.
 *
 * "Take deposit" and "Return deposit" were an either/or: the moment ANY deposit
 * was held, the collect action was replaced by the return action. A deposit
 * collected in two parts therefore had no route to its second part -- the
 * ternary assumed a deposit is taken once, in full.
 *
 * The collect action now lives on the Security Deposit panel, which knows the
 * authoritative outstanding figure. These assert the Money section keeps doing
 * its own job and no longer pretends to offer collection.
 */
describe('the Money section after the deposit actions moved', () => {
  it('offers Record payment for the hire', () => {
    renderPanel({ balanceDueMinor: 52_200, depositAgreedMinor: 20_000 })
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument()
  })

  it('does not offer deposit collection, which belongs to the deposit panel', () => {
    // Partly collected: held is non-zero and 100.00 is still to collect.
    renderPanel({
      balanceDueMinor: 52_200,
      depositAgreedMinor: 20_000,
      depositHeldMinor: 10_000,
    })
    expect(screen.queryByRole('button', { name: /take deposit/i })).not.toBeInTheDocument()
  })

  it('does not offer deposit return either', () => {
    renderPanel({ depositAgreedMinor: 20_000, depositHeldMinor: 10_000 })
    expect(screen.queryByRole('button', { name: /return deposit/i })).not.toBeInTheDocument()
  })
})
