import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as UiModule from '@/components/ui'
import type { RentalScheduleEntry } from '@/types/database'
import { RescheduleDialog } from './RescheduleDialog'

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

vi.mock('../queries', () => ({
  useRescheduleRental: () => ({ mutateAsync, isPending: false }),
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof UiModule>()
  return {
    ...actual,
    useToast: () => ({ success: vi.fn(), error: vi.fn() }),
  }
})

function rental(overrides: Partial<RentalScheduleEntry> = {}) {
  return {
    id: 'rental-1',
    reference: 'RNT-TEST-1',
    customer_name: 'Pat Renter',
    vehicle_id: 'vehicle-1',
    vehicle_plate: 'TEST-1',
    starts_at: '2027-01-01T10:00:00.000Z',
    ends_at: '2027-01-02T10:00:00.000Z',
    has_live_contract: true,
    ...overrides,
  } as RentalScheduleEntry
}

function renderDialog(overrides: Partial<RentalScheduleEntry> = {}) {
  return render(
    <RescheduleDialog
      open
      onOpenChange={vi.fn()}
      rental={rental(overrides)}
      proposedStartsAt={new Date('2027-01-01T10:00:00.000Z')}
      proposedEndsAt={new Date('2027-01-03T10:00:00.000Z')}
      targetVehicle={null}
      locale="en"
      timeZone="UTC"
    />,
  )
}

describe('Move this booking pricing choice', () => {
  beforeEach(() => mutateAsync.mockReset().mockResolvedValue(undefined))

  it('requires an explicit keep-or-reprice choice and only issues the agreement after the move succeeds', async () => {
    const user = userEvent.setup()
    renderDialog()

    const move = screen.getByRole('button', { name: 'Move booking' })
    await user.click(screen.getByLabelText(/issue an updated contract after the change/i))
    await user.click(move)
    expect(
      await screen.findByText(/choose whether to keep the agreed hire price or reprice/i),
    ).toBeTruthy()
    expect(mutateAsync).not.toHaveBeenCalled()

    await user.click(screen.getByLabelText(/keep the agreed hire price/i))
    await user.click(move)

    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ amendContract: true, reprice: false }),
    )
  })
})
