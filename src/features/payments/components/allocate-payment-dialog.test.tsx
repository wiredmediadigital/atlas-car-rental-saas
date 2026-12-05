import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { PaymentLedgerEntry } from '@/types/database'

/**
 * MP-022 — the Assign Money screen, driven.
 *
 * The owner was offered $24.00, assigned it, and was told "Some of the values
 * entered are not valid. Check the highlighted fields." Nothing was
 * highlighted, because nothing in the form was wrong: the money had left the
 * customer's account by a path that writes no allocation row, so the database
 * refused — correctly — and the refusal arrived flattened into the generic
 * message for a check violation.
 *
 * Two things are tested here, and they are the two halves of the defect. That
 * the screen no longer offers money the account cannot spend, and that when
 * the database does refuse, the refusal arrives on the box it is about.
 */

const allocateMutation = { mutateAsync: vi.fn(), isPending: false }
const invoicesQuery: { data: unknown[]; isPending: boolean } = { data: [], isPending: false }

vi.mock('../queries', () => ({
  useAllocatePayment: () => allocateMutation,
  useAllocatableInvoices: () => invoicesQuery,
}))

const { AllocatePaymentDialog } = await import('./AllocatePaymentDialog')

/**
 * What PostgREST actually hands back when a plpgsql `raise exception ... using
 * errcode = '23514'` reaches the client. Constructing an `AppError` here
 * instead would skip the very mapping under test.
 */
function refusal(message: string) {
  return { code: '23514', message, details: null, hint: null }
}

function invoice(over: Record<string, unknown> = {}) {
  return {
    invoice_id: 'inv-1',
    invoice_number: 'INV-00004',
    reference: 'RNT-2026-00012',
    balance_due_minor: 26_400,
    currency: 'USD',
    ...over,
  }
}

function payment(over: Partial<PaymentLedgerEntry> = {}): PaymentLedgerEntry {
  return {
    id: 'pay-1',
    organization_id: 'org-1',
    customer_id: 'cus-1',
    customer_name: 'Mary Jane',
    customer_type: 'individual',
    rental_id: null,
    rental_reference: null,
    rental_status: null,
    direction: 'inbound',
    purpose: 'rental_charge',
    method: 'bank_transfer',
    amount_minor: 2_400,
    currency: 'USD',
    paid_at: '2026-11-27T23:59:14Z',
    reference: null,
    notes: null,
    voided_at: null,
    void_reason: null,
    deposit_transfer_id: null,
    settles_line_item_id: null,
    allocated_minor: 0,
    unallocated_minor: 2_400,
    allocatable_minor: 2_400,
    is_allocatable: true,
    allocation_status: 'unallocated',
    recorded_by: null,
    created_at: '2026-11-27T23:59:14Z',
    ...over,
  }
}

function show(row: PaymentLedgerEntry) {
  return render(
    <ToastProvider>
      <AllocatePaymentDialog payment={row} onClose={vi.fn()} />
    </ToastProvider>,
  )
}

beforeEach(() => {
  allocateMutation.mutateAsync = vi.fn().mockResolvedValue('alloc-1')
  invoicesQuery.data = [invoice()]
  invoicesQuery.isPending = false
})

describe('money the account no longer holds', () => {
  it('says so, instead of offering an Assign button that cannot work', async () => {
    show(
      payment({
        allocatable_minor: 0,
        is_allocatable: false,
        allocation_status: 'spent_elsewhere',
      }),
    )

    expect(await screen.findByText(/there is nothing left to assign/i)).toBeInTheDocument()
    expect(
      screen.getByText(/the money has been applied to a booking, paid back out, or moved/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeDisabled()
  })

  /**
   * MP-024. The same money, reachable through two receipts. The dialog must
   * not tell somebody their balance has gone when it is sitting on the account
   * under an earlier receipt — that sends them looking for a problem that is
   * not there.
   */
  it('says the balance is on an earlier receipt, rather than that it has gone', async () => {
    show(
      payment({
        allocatable_minor: 0,
        is_allocatable: false,
        allocation_status: 'counted_elsewhere',
      }),
    )

    expect(
      await screen.findByText(/this balance is offered on an earlier receipt/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/the customer’s account still holds this money/i)).toBeInTheDocument()

    // And not the sentence for money that really has left the account.
    expect(
      screen.queryByText(/the money has been applied to a booking, paid back out, or moved/i),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeDisabled()
  })

  it('describes the payment by what can be assigned, not by what was never allocated', async () => {
    show(payment({ allocatable_minor: 1_400 }))

    // $24.00 arrived; $14.00 is what the account can still spend.
    expect(await screen.findByText(/\$14\.00 available to assign/i)).toBeInTheDocument()
  })

  it('caps the amount at the account rather than at the payment', async () => {
    const user = userEvent.setup()
    show(payment({ allocatable_minor: 1_400 }))

    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    expect(screen.getByText(/at most \$14\.00/i)).toBeInTheDocument()

    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '24.00')

    expect(
      screen.getByText(/only \$14\.00 of this payment can still be assigned/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign' })).toBeDisabled()
  })
})

describe('a refusal from the database', () => {
  it('lands on the amount, with the reason the owner never saw', async () => {
    const user = userEvent.setup()
    allocateMutation.mutateAsync = vi
      .fn()
      .mockRejectedValue(refusal("Nothing is held on this customer's account in USD."))

    show(payment())
    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    await user.click(screen.getByRole('button', { name: 'Assign' }))

    const shown = await screen.findAllByText(
      /there is nothing left on this customer’s account in this currency/i,
    )
    expect(shown.length).toBeGreaterThan(0)

    // And not the sentence that sent the owner to look at the form.
    expect(screen.queryByText(/some of the values entered are not valid/i)).not.toBeInTheDocument()
  })

  it('lands on the booking when the booking is what is wrong', async () => {
    const user = userEvent.setup()
    allocateMutation.mutateAsync = vi
      .fn()
      .mockRejectedValue(refusal('Only an issued invoice can be paid.'))

    show(payment())
    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    await user.click(screen.getByRole('button', { name: 'Assign' }))

    // On the booking field and in the toast: both are the same refusal.
    const onTheField = await screen.findAllByText(/that invoice has not been issued/i)
    expect(onTheField.length).toBeGreaterThan(0)
  })

  it('shows a refusal that belongs to no field above the form', async () => {
    const user = userEvent.setup()
    allocateMutation.mutateAsync = vi
      .fn()
      .mockRejectedValue(refusal('A deposit is not settlement. Apply it to the rental instead.'))

    show(payment())
    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    await user.click(screen.getByRole('button', { name: 'Assign' }))

    expect(await screen.findByText(/could not assign this payment/i)).toBeInTheDocument()
    expect(
      screen.getAllByText(/a deposit is the customer’s money being held/i).length,
    ).toBeGreaterThan(0)
  })
})

describe('the ordinary case, which must keep working', () => {
  it('assigns what the account holds', async () => {
    const user = userEvent.setup()
    show(payment())

    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    await user.click(screen.getByRole('button', { name: 'Assign' }))

    expect(allocateMutation.mutateAsync).toHaveBeenCalledTimes(1)
    const call = allocateMutation.mutateAsync.mock.calls[0]![0] as {
      paymentId: string
      invoiceId: string
      amountMinor: number
      idempotencyKey: string
    }
    expect(call.paymentId).toBe('pay-1')
    expect(call.invoiceId).toBe('inv-1')
    expect(call.amountMinor).toBe(2_400)
    expect(call.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    )
  })

  it('never offers more than the booking owes', async () => {
    const user = userEvent.setup()
    invoicesQuery.data = [invoice({ balance_due_minor: 1_000 })]
    show(payment())

    await user.selectOptions(await screen.findByLabelText(/booking/i), 'inv-1')
    expect(screen.getByText(/at most \$10\.00/i)).toBeInTheDocument()
  })
})
