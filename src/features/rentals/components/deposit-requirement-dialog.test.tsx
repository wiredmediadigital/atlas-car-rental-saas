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
