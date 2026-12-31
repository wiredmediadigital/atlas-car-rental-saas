import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payment } from '@/types/database'

import { PaymentsPanel, type PaymentsPanelProps } from './PaymentsPanel'

const useRentalPayments = vi.hoisted(() => vi.fn())
const useVoidPayment = vi.hoisted(() => vi.fn())
const useReverseDepositApplication = vi.hoisted(() => vi.fn())
const useRentalAllocationPosition = vi.hoisted(() => vi.fn())

vi.mock('../queries', () => ({
  useRentalPayments,
  useVoidPayment,
  useReverseDepositApplication,
  useRentalAllocationPosition,
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

/** One received payment, enough for the row that carries the Void control. */
function paid(amountMinor: number, over: Partial<Payment> = {}): Payment {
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
    deposit_transfer_id: null,
    account_transfer_id: null,
    settles_line_item_id: null,
    created_at: '2026-11-16T10:00:00Z',
    updated_at: '2026-11-16T10:00:00Z',
    ...over,
  }
}

/**
 * The two rows a deposit deduction actually writes: the deposit side going
 * out, the charge side coming in, the same sum and one transfer id.
 */
function deduction(amountMinor: number, over: Partial<Payment> = {}): Payment[] {
  return [
    paid(amountMinor, {
      id: 'transfer-out',
      direction: 'outbound',
      purpose: 'deposit',
      deposit_transfer_id: 'transfer-1',
      settles_line_item_id: 'line-1',
      ...over,
    }),
    paid(amountMinor, {
      id: 'transfer-in',
      direction: 'inbound',
      purpose: 'rental_charge',
      deposit_transfer_id: 'transfer-1',
      settles_line_item_id: 'line-1',
      ...over,
    }),
  ]
}

function renderPanel(
  overrides: Partial<PaymentsPanelProps> & {
    payments?: Payment[]
    reverse?: ReturnType<typeof vi.fn>
    allocatedMinor?: number
    reversedMinor?: number
  } = {},
) {
  const {
    payments = [],
    reverse = vi.fn(),
    allocatedMinor = 0,
    reversedMinor = 0,
    ...props
  } = overrides
  useRentalPayments.mockReturnValue({ data: payments, isPending: false })
  useVoidPayment.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  useReverseDepositApplication.mockReturnValue({ mutateAsync: reverse, isPending: false })
  useRentalAllocationPosition.mockReturnValue({
    data: { allocatedMinor, reversedMinor },
    isPending: false,
  })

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
  useReverseDepositApplication.mockReset()
  useRentalAllocationPosition.mockReset()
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

/*
 * What the transaction history said about a deposit deduction, and why it was
 * wrong.
 *
 * Applying a deposit writes two rows: the deposit side out, the charge side
 * in. Listed separately they read as the customer paying money they did not
 * pay, and each half carried a Void button the database could only refuse --
 * a deduction is reversed whole or not at all.
 */
describe('a deposit deduction in the transaction history', () => {
  it('shows the pair as one entry, not as money arriving', () => {
    renderPanel({ payments: deduction(15_000) })

    const amounts = screen.getAllByText('€150.00')
    expect(amounts).toHaveLength(1)
    expect(screen.getByText(/Internal transfer/i)).toBeInTheDocument()
    expect(screen.getByText(/Deposit applied to a charge/i)).toBeInTheDocument()
  })

  it('says no money changed hands', () => {
    renderPanel({ payments: deduction(15_000) })
    expect(screen.getByText(/No money changed hands/i)).toBeInTheDocument()
  })

  it('offers no Void on either half', () => {
    // Voiding one leg is refused by the database. A control whose only
    // outcome is a refusal is worse than no control.
    renderPanel({ payments: deduction(15_000), canVoid: true, canReverseDeduction: false })
    expect(button(/^void$/i)).not.toBeInTheDocument()
  })

  it('offers the paired reversal to a manager instead', () => {
    renderPanel({ payments: deduction(15_000), canReverseDeduction: true })
    expect(button(/reverse deduction/i)).toBeInTheDocument()
  })

  it('reverses both legs through the authorized function, by transfer id', async () => {
    const reverse = vi.fn().mockResolvedValue({})
    renderPanel({ payments: deduction(15_000), canReverseDeduction: true, reverse })

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /reverse deduction/i }))
    await user.click(screen.getByRole('button', { name: /^reverse deduction$/i }))

    expect(reverse).toHaveBeenCalledWith({ transferId: 'transfer-1', reason: undefined })
  })

  it('says the reversal is not a refund to the customer', async () => {
    renderPanel({ payments: deduction(15_000), canReverseDeduction: true })

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /reverse deduction/i }))

    expect(screen.getByText(/customer is not refunded by this/i)).toBeInTheDocument()
    expect(screen.getByText(/authorize a release/i)).toBeInTheDocument()
  })

  it('marks a reversed deduction once, not twice', () => {
    renderPanel({
      payments: deduction(15_000, { voided_at: '2026-11-17T10:00:00Z' }),
      canReverseDeduction: true,
    })

    expect(screen.getAllByText(/^Reversed$/)).toHaveLength(1)
    expect(button(/reverse deduction/i)).not.toBeInTheDocument()
  })

  it('leaves an ordinary payment alone', () => {
    renderPanel({ payments: [paid(33_000)], canVoid: true })
    expect(screen.getByText(/^Rental$/)).toBeInTheDocument()
    expect(button(/^void$/i)).toBeInTheDocument()
  })
})

describe('money that came from the customer’s account', () => {
  /*
   * MP-025. Voiding one leg of an allocation took the money off the booking
   * while leaving it off the account and still allocated against the invoice.
   * The database refuses it now; the screen must stop offering it, and say
   * what to do instead rather than leaving a dead button.
   */
  it('withholds Void from the payment that carries a live allocation', () => {
    renderPanel({ payments: [paid(8_400)], allocatedMinor: 8_400 })

    expect(button(/^Void$/)).toBeNull()
    expect(screen.getByText(/Reverse the allocation on the Money page/)).toBeInTheDocument()
  })

  it('still offers Void on a payment taken at the desk beside one', () => {
    renderPanel({
      payments: [paid(8_400, { id: 'allocated' }), paid(5_000, { id: 'cash' })],
      allocatedMinor: 8_400,
    })

    expect(button(/^Void$/)).not.toBeNull()
  })

  it('offers Void as before when nothing is allocated', () => {
    renderPanel({ payments: [paid(8_400)] })

    expect(button(/^Void$/)).not.toBeNull()
    expect(screen.queryByText(/Reverse the allocation/)).toBeNull()
  })
})
