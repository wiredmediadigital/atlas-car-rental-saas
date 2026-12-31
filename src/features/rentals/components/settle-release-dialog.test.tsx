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
    settled_minor: 0,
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

  it('sends the amount being returned, defaulting to the whole authorization', async () => {
    const { settle } = openDialog({ releases: [release({ amount_minor: 5_000 })] })
    await record()

    // The ceiling is the authorization's, and the database enforces it inside
    // the same locks. What the dialog sends is what the desk is returning.
    expect(settle.mock.calls[0]![0]).toMatchObject({ amountMinor: 5_000 })
  })

  it('offers the outstanding balance, not the approved figure, on a part-paid one', () => {
    /*
     * RC-UAT-008. A $500 approval with $200 already returned has $300 left,
     * and offering $500 would be offering to pay the same approval twice.
     */
    openDialog({ releases: [release({ amount_minor: 50_000, settled_minor: 20_000 })] })

    const amount: HTMLInputElement = screen.getByLabelText(/amount/i)
    expect(amount.value).toContain('300.00')
  })

  it('returns part of an authorization when the desk enters less', async () => {
    const { settle } = openDialog({ releases: [release({ amount_minor: 50_000 })] })
    const user = userEvent.setup()

    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '200.00')
    await record()

    expect(settle.mock.calls[0]![0]).toMatchObject({ amountMinor: 20_000 })
  })

  it('refuses more than the authorization has outstanding, before asking the database', async () => {
    const { settle } = openDialog({ releases: [release({ amount_minor: 50_000 })] })
    const user = userEvent.setup()

    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '501.00')
    await record()

    expect(settle).not.toHaveBeenCalled()
    expect(screen.getByText(/authorize the rest separately/i)).toBeInTheDocument()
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

/*
 * RC-UAT-011. Refusing $121 against $120 outstanding produced the right
 * sentence and put the red state on Reference -- the last Field in the form,
 * which held the error prop unconditionally. The desk was pointed at the one
 * input that was not the problem.
 */
describe('a refused amount marks the amount field, not the reference', () => {
  const partlyDrawn = [release({ amount_minor: 20_000, settled_minor: 8_000 })]

  it('puts the refusal on Amount', async () => {
    openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '121')
    await record()

    expect(screen.getByText(/authorize the rest separately/i)).toBeInTheDocument()
    expect(amount).toHaveAttribute('aria-invalid', 'true')
  })

  it('leaves the reference field unmarked', async () => {
    openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '121')
    await record()

    expect(screen.getByLabelText(/reference/i)).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('preserves what was already typed into reference', async () => {
    openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/reference/i), 'RCPT-4471')
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '121')
    await record()

    expect(screen.getByLabelText(/reference/i)).toHaveValue('RCPT-4471')
  })

  it('clears the stale error once the amount is corrected', async () => {
    openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '121')
    await record()
    expect(screen.getByText(/authorize the rest separately/i)).toBeInTheDocument()

    await user.clear(amount)
    await user.type(amount, '120')

    expect(screen.queryByText(/authorize the rest separately/i)).not.toBeInTheDocument()
    expect(amount).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('does not weaken the refusal itself', async () => {
    const { settle } = openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '121')
    await record()

    // Refused in the client, so nothing was ever sent.
    expect(settle).not.toHaveBeenCalled()
  })

  it('accepts the whole outstanding remainder', async () => {
    const { settle } = openDialog({ releases: partlyDrawn })
    const user = userEvent.setup()
    const amount = screen.getByLabelText(/amount/i)
    await user.clear(amount)
    await user.type(amount, '120')
    await record()

    expect(settle).toHaveBeenCalledTimes(1)
    expect(settle.mock.calls[0]![0]).toMatchObject({ amountMinor: 12_000 })
  })
})
