import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { DepositRelease } from '@/types/database'

import { SettleReleaseDialog, type SettleReleaseDialogProps } from './SettleReleaseDialog'

const useSettleDepositRelease = vi.hoisted(() => vi.fn())
vi.mock('../queries', () => ({ useSettleDepositRelease }))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

function release(over: Partial<DepositRelease> = {}): DepositRelease {
  return {
    id: 'release-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    amount_minor: 5_000,
    currency: 'EUR',
    reason: 'Agreed at return',
    authorized_at: '2026-11-28T10:00:00Z',
    authorized_by: 'user-1',
    settled_payment_id: null,
    settled_at: null,
    cancelled_at: null,
    cancelled_by: null,
    cancel_reason: null,
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
    ...over,
  }
}

function openDialog(over: Partial<SettleReleaseDialogProps> = {}) {
  const settle = vi.fn().mockResolvedValue({})
  useSettleDepositRelease.mockReturnValue({ mutateAsync: settle, isPending: false })

  const props: SettleReleaseDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    currency: 'EUR',
    locale: 'en-IE',
    timeZone: 'Europe/Dublin',
    releases: [release()],
    ...over,
  }
  render(<SettleReleaseDialog {...props} />)
  return { settle, props }
}

const record = async () => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /record the return/i }))
}

/**
 * The defect owner acceptance scenario 6 found, tested at the point it went
 * wrong: not whether a dialog appears, but WHICH remote procedure the desk's
 * click reaches.
 *
 * "Record refund" called rental_record_payment, the ordinary refund path. That
 * wrote an unlinked outbound payment, drained the held balance, and left the
 * authorization open — so the deposit reported as settled while the
 * authorization still read "awaiting payment".
 */
describe('paying an authorized return', () => {
  it('calls the authorized settlement, not the ordinary payment path', async () => {
    const { settle } = openDialog()
    await record()

    expect(settle).toHaveBeenCalledTimes(1)
    expect(settle.mock.calls[0]![0]).toMatchObject({ releaseId: 'release-1' })
  })

  it('sends no amount of its own: the authorization decides the sum', async () => {
    const { settle } = openDialog()
    await record()

    // rental_settle_deposit_release reads the amount from the authorization.
    // A dialog that sent its own could pay a different sum than was approved.
    expect(settle.mock.calls[0]![0]).not.toHaveProperty('amountMinor')
  })

  it('shows the authorized amount, and will not let it be edited', () => {
    openDialog({ releases: [release({ amount_minor: 5_000 })] })

    const amount: HTMLInputElement = screen.getByLabelText(/amount/i)
    expect(amount.value).toContain('50.00')
    expect(amount).toHaveAttribute('readonly')
  })

  it('says plainly that this pays the authorization', () => {
    openDialog()
    expect(screen.getByText(/pays an authorization/i)).toBeInTheDocument()
  })

  it('carries the method and the reference the desk entered', async () => {
    const { settle } = openDialog()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/reference/i), 'BANK-9931')
    await record()

    expect(settle.mock.calls[0]![0]).toMatchObject({
      method: 'cash',
      reference: 'BANK-9931',
    })
  })

  it('pays the authorization the desk chose when there is more than one', async () => {
    const { settle } = openDialog({
      releases: [release({ id: 'release-1' }), release({ id: 'release-2', amount_minor: 3_000 })],
    })
    const user = userEvent.setup()

    await user.selectOptions(screen.getByLabelText(/which authorization/i), 'release-2')
    await record()

    expect(settle.mock.calls[0]![0]).toMatchObject({ releaseId: 'release-2' })
  })

  it('reports a refusal from the database instead of closing on it', async () => {
    /*
     * Shaped like what PostgREST actually returns, because the refusal reaches
     * the operator through toErrorMessage: a plain Error carries no code and
     * matches no pattern, so it would arrive as "Something went wrong" and
     * prove nothing about this refusal in particular.
     */
    const settle = vi.fn().mockRejectedValue({
      message: 'That release has already been paid.',
      code: '23514',
      details: '',
      hint: '',
    })
    useSettleDepositRelease.mockReturnValue({ mutateAsync: settle, isPending: false })
    const onOpenChange = vi.fn()

    render(
      <SettleReleaseDialog
        open
        onOpenChange={onOpenChange}
        currency="EUR"
        locale="en-IE"
        timeZone="Europe/Dublin"
        releases={[release()]}
      />,
    )
    await record()

    expect(screen.getByText(/already been paid/i)).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it('closes once the return is recorded', async () => {
    const onOpenChange = vi.fn()
    openDialog({ onOpenChange })
    await record()

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

/*
 * WP5-UI-03. The reference field asked for a "Bank transfer reference"
 * whatever method was selected, which tells a desk recording a cash return
 * that it is filling in the wrong field.
 */
describe('the reference placeholder follows the method', () => {
  it('asks for a receipt number when the money went back in cash', () => {
    openDialog()
    expect(screen.getByLabelText(/reference/i)).toHaveAttribute('placeholder', 'Receipt number')
  })

  it('asks for a bank reference once a transfer is chosen', async () => {
    openDialog()
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText(/method/i), 'bank_transfer')

    expect(screen.getByLabelText(/reference/i)).toHaveAttribute(
      'placeholder',
      'Bank transfer reference',
    )
  })

  it('asks for a cheque number for a cheque', async () => {
    openDialog()
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText(/method/i), 'cheque')

    expect(screen.getByLabelText(/reference/i)).toHaveAttribute('placeholder', 'Cheque number')
  })

  it('keeps the field optional', async () => {
    const { settle } = openDialog()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /record the return/i }))

    expect(settle).toHaveBeenCalledTimes(1)
    expect(settle.mock.calls[0]![0]).toMatchObject({ reference: undefined })
  })
})
