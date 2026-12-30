import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DepositRequirementDialog } from './DepositRequirementDialog'

const mutateAsync = vi.hoisted(() => vi.fn())

vi.mock('@/features/rentals/queries', () => ({
  useAdjustDepositRequirement: () => ({ mutateAsync, isPending: false }),
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

function renderDialog(currentRequiredMinor = 20_000, onOpenChange = vi.fn()) {
  return render(
    <DepositRequirementDialog
      open
      onOpenChange={onOpenChange}
      rentalId="rental-1"
      currency="USD"
      locale="en-US"
      currentRequiredMinor={currentRequiredMinor}
    />,
  )
}

describe('DepositRequirementDialog', () => {
  beforeEach(() => mutateAsync.mockReset())

  it('requires an amount change and a reason before adjusting', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Save requirement' }))
    expect(mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByText(/provide a reason/i)).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/Required deposit/))
    await user.type(screen.getByLabelText(/Required deposit/), '250')
    await user.type(screen.getByLabelText(/Reason/), 'Owner approved adjustment')
    await user.click(screen.getByRole('button', { name: 'Save requirement' }))

    expect(mutateAsync).toHaveBeenCalledWith({
      requiredMinor: 25_000,
      reason: 'Owner approved adjustment',
      waive: false,
    })
  })

  it('records a waiver as an explicit reasoned action', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('checkbox', { name: /waive the deposit requirement/i }))
    await user.type(screen.getByLabelText(/Reason/), 'Owner approved waiver')
    await user.click(screen.getByRole('button', { name: 'Save requirement' }))

    expect(mutateAsync).toHaveBeenCalledWith({
      requiredMinor: 0,
      reason: 'Owner approved waiver',
      waive: true,
    })
  })
})

/*
 * RC-UAT-009, the two things the owner watched this dialog do wrong while
 * waiving a requirement that eventually saved correctly.
 */
describe('what the dialog says about its own state', () => {
  beforeEach(() => mutateAsync.mockReset())

  it('shows the amount it will actually save when the waiver is ticked', async () => {
    const user = userEvent.setup()
    renderDialog(50_000)

    const amount: HTMLInputElement = screen.getByLabelText(/Required deposit/)
    expect(amount.value).toContain('500.00')

    await user.click(screen.getByRole('checkbox', { name: /waive the deposit requirement/i }))

    // It submits zero. It used to go on displaying $500.00 while doing so.
    expect(amount.value).toBe('0.00')
    expect(amount).toBeDisabled()
  })

  it('gives the typed amount back when the waiver is unticked', async () => {
    const user = userEvent.setup()
    renderDialog(50_000)

    const amount: HTMLInputElement = screen.getByLabelText(/Required deposit/)
    await user.clear(amount)
    await user.type(amount, '250')
    await user.click(screen.getByRole('checkbox', { name: /waive the deposit requirement/i }))
    expect(amount.value).toBe('0.00')

    await user.click(screen.getByRole('checkbox', { name: /waive the deposit requirement/i }))
    expect(amount.value).toBe('250')
  })

  it('clears a stale reason error once a reason is typed', async () => {
    const user = userEvent.setup()
    renderDialog(50_000)

    await user.click(screen.getByRole('button', { name: 'Save requirement' }))
    expect(screen.getByText(/provide a reason/i)).toBeInTheDocument()

    // The owner watched this message stay on screen under a perfectly good
    // reason. The validation is unchanged; the stale message now goes.
    await user.type(screen.getByLabelText(/Reason/), 'managers approval - premium client')
    expect(screen.queryByText(/provide a reason/i)).not.toBeInTheDocument()
  })

  it('clears a stale error when the waiver is ticked instead', async () => {
    const user = userEvent.setup()
    renderDialog(50_000)

    await user.click(screen.getByRole('button', { name: 'Save requirement' }))
    expect(screen.getByText(/provide a reason/i)).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /waive the deposit requirement/i }))
    expect(screen.queryByText(/provide a reason/i)).not.toBeInTheDocument()
  })

  it('says plainly that changing the requirement moves no money', () => {
    renderDialog(50_000)
    expect(screen.getByText(/does not refund, release or authorize anything/i)).toBeInTheDocument()
  })
})
