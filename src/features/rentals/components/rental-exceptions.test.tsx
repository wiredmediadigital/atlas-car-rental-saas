import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { Rental } from '@/types/database'

import { RentalExceptions } from './RentalExceptions'

/**
 * The two exception workflows, driven.
 *
 * WHY A COMPONENT TEST AND NOT ONLY DATABASE TESTS. The database refuses a
 * reading below the one taken at hand-over, refuses a correction with no
 * reason, and refuses either operation to the front desk. All three refusals
 * are correct, and all three arrive AFTER somebody has committed to the
 * action. A screen that offers a thing it knows will be refused is a screen
 * that teaches people the product is unreliable.
 *
 * So these assert what is offered and what is withheld, and read back the
 * payload the dialogs actually send.
 */

const noShow = vi.hoisted(() => vi.fn())
const correct = vi.hoisted(() => vi.fn())

vi.mock('../queries', () => ({
  useRecordNoShow: () => ({ mutateAsync: noShow, isPending: false }),
  useCorrectReturnOdometer: () => ({ mutateAsync: correct, isPending: false }),
}))

vi.mock('@/features/taxes/queries', () => ({
  useOrganizationTaxes: () => ({ data: [], isLoading: false, isError: false }),
}))

function makeRental(overrides: Partial<Rental> = {}): Rental {
  return {
    id: 'rental-1',
    organization_id: 'org-1',
    reference: 'R-0001',
    status: 'reserved',
    currency: 'USD',
    pickup_odometer: 42_000,
    return_odometer: null,
    no_show_at: null,
    ...overrides,
  } as unknown as Rental
}

function renderPanel(rental: Rental, canRecord = true) {
  return render(
    <ToastProvider>
      <RentalExceptions rental={rental} canRecord={canRecord} distanceUnit="km" />
    </ToastProvider>,
  )
}

beforeEach(() => {
  noShow.mockReset()
  noShow.mockResolvedValue(makeRental({ status: 'cancelled' }))
  correct.mockReset()
  correct.mockResolvedValue({ amount_minor: -3_900, currency: 'USD' })
})

describe('what is offered', () => {
  it('offers a no-show on a reservation', () => {
    renderPanel(makeRental())
    expect(screen.getByRole('button', { name: /Record a no-show/i })).toBeInTheDocument()
  })

  it('offers nothing to the front desk', () => {
    renderPanel(makeRental(), false)
    // Nothing to offer and nothing to say, so the card is not rendered at
    // all. An empty card headed "Exceptions" asks the reader to work out why
    // it is empty.
    expect(screen.queryByText('Exceptions')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Record a no-show/i })).not.toBeInTheDocument()
  })

  it('does not offer a no-show once the hire is under way', () => {
    renderPanel(makeRental({ status: 'active', return_odometer: null }))
    expect(screen.queryByRole('button', { name: /Record a no-show/i })).not.toBeInTheDocument()
  })

  it('does not offer a correction before anything was returned', () => {
    renderPanel(makeRental())
    expect(
      screen.queryByRole('button', { name: /Correct the return reading/i }),
    ).not.toBeInTheDocument()
  })

  it('offers a correction once a reading exists', () => {
    renderPanel(makeRental({ status: 'completed', return_odometer: 42_070 }))
    expect(screen.getByRole('button', { name: /Correct the return reading/i })).toBeInTheDocument()
  })

  it('says so when the booking is already a no-show, and offers it no second time', () => {
    renderPanel(makeRental({ status: 'cancelled', no_show_at: '2046-01-01T10:00:00Z' }))
    expect(screen.getByText(/Recorded as a no-show/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Record a no-show/i })).not.toBeInTheDocument()
  })
})

describe('recording a no-show', () => {
  it('keeps nothing when nothing is entered', async () => {
    const user = userEvent.setup()
    renderPanel(makeRental())

    await user.click(screen.getByRole('button', { name: /Record a no-show/i }))
    await user.click(screen.getByRole('button', { name: /^Record$/i }))

    expect(noShow).toHaveBeenCalledWith({ feeMinor: 0, reason: null, taxIds: [] })
  })

  it('sends what the agency keeps, and why', async () => {
    const user = userEvent.setup()
    renderPanel(makeRental())

    await user.click(screen.getByRole('button', { name: /Record a no-show/i }))
    await user.type(screen.getByLabelText('No-show fee'), '45')
    await user.type(screen.getByLabelText('What happened'), 'Waited until 18:00.')
    await user.click(screen.getByRole('button', { name: /^Record$/i }))

    expect(noShow).toHaveBeenCalledWith({
      feeMinor: 4_500,
      reason: 'Waited until 18:00.',
      taxIds: [],
    })
  })

  it('describes an unpaid no-show as a fee and an outstanding charge', () => {
    renderPanel(
      makeRental({
        status: 'cancelled',
        no_show_at: '2046-01-01T10:00:00Z',
        total_minor: 10_000,
        amount_paid_minor: 0,
        balance_due_minor: 10_000,
      }),
    )

    expect(
      screen.getByText(
        /No-show fee: \$100\.00\. No payment has been received\. \$100\.00 remains outstanding\./,
      ),
    ).toBeInTheDocument()
  })
})

describe('correcting a return reading', () => {
  const completed = () => makeRental({ status: 'completed', return_odometer: 42_070 })

  it('will not send a reading below the one taken at hand-over', async () => {
    const user = userEvent.setup()
    renderPanel(completed())

    await user.click(screen.getByRole('button', { name: /Correct the return reading/i }))
    await user.type(screen.getByLabelText('Correct reading (km)'), '41000')
    await user.type(screen.getByLabelText('Why'), 'Misread.')

    expect(screen.getByText(/reading at hand-over was 42000 km/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Correct$/i })).toBeDisabled()
    expect(correct).not.toHaveBeenCalled()
  })

  it('will not send the reading already recorded', async () => {
    const user = userEvent.setup()
    renderPanel(completed())

    await user.click(screen.getByRole('button', { name: /Correct the return reading/i }))
    await user.type(screen.getByLabelText('Correct reading (km)'), '42070')
    await user.type(screen.getByLabelText('Why'), 'Misread.')

    expect(screen.getByText(/already recorded/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Correct$/i })).toBeDisabled()
  })

  it('will not send without a reason', async () => {
    const user = userEvent.setup()
    renderPanel(completed())

    await user.click(screen.getByRole('button', { name: /Correct the return reading/i }))
    await user.type(screen.getByLabelText('Correct reading (km)'), '42050')

    expect(screen.getByRole('button', { name: /^Correct$/i })).toBeDisabled()
    expect(correct).not.toHaveBeenCalled()
  })

  it('sends the reading, the reason and a fresh idempotency key', async () => {
    const user = userEvent.setup()
    renderPanel(completed())

    await user.click(screen.getByRole('button', { name: /Correct the return reading/i }))
    await user.type(screen.getByLabelText('Correct reading (km)'), '42050')
    await user.type(screen.getByLabelText('Why'), 'Read the trip meter.')
    await user.click(screen.getByRole('button', { name: /^Correct$/i }))

    expect(correct).toHaveBeenCalledTimes(1)
    const sent = correct.mock.calls[0]![0] as Record<string, unknown>
    expect(sent.returnOdometer).toBe(42_050)
    expect(sent.reason).toBe('Read the trip meter.')
    expect(typeof sent.idempotencyKey).toBe('string')
  })

  it('tells the desk the original is not being overwritten', async () => {
    const user = userEvent.setup()
    renderPanel(completed())

    await user.click(screen.getByRole('button', { name: /Correct the return reading/i }))

    expect(screen.getByText(/Nothing is overwritten/i)).toBeInTheDocument()
    expect(screen.getByText(/invoice has been issued it will need replacing/i)).toBeInTheDocument()
  })
})
