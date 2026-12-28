import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { VehicleDisposalRow } from '@/types/database'

/**
 * F-9: a vehicle leaving the fleet.
 *
 * WHAT THESE TESTS GUARD. The owner's instruction was explicit: do not invent
 * accounting treatment, depreciation rules or automatic gain-or-loss
 * postings. The database enforces the posting half — a disposal writes to no
 * ledger table, and `fleet-retirement-and-availability.test.ts` counts the
 * rows to prove it. What the interface can still get wrong is the LANGUAGE:
 * calling the proceeds a gain, implying a book value, or presenting a figure
 * as though an accountant had blessed it. So the assertions below are partly
 * about words.
 *
 * The rest is the ordinary shape of a destructive, reversible action: the
 * reason is required to undo it, nothing is deleted, and the history of a
 * vehicle retired twice reads in order.
 */

const dispose = vi.fn<(input: unknown) => Promise<unknown>>()
const reverse = vi.fn<(reason: string) => Promise<unknown>>()

vi.mock('../queries', () => ({
  useDisposeVehicle: () => ({ mutateAsync: dispose, isPending: false }),
  useReverseVehicleDisposal: () => ({ mutateAsync: reverse, isPending: false }),
}))

import { VehicleRetirement, type VehicleRetirementProps } from './VehicleRetirement'

const DISPOSAL: VehicleDisposalRow = {
  id: 'disposal-1',
  organization_id: 'org-1',
  vehicle_id: 'vehicle-1',
  method: 'sold',
  disposed_on: '2026-11-04',
  proceeds_minor: 1_100_000,
  proceeds_currency: 'EUR',
  counterparty: 'Trade buyer',
  reference: 'INV-4471',
  notes: 'Collected from the depot.',
  recorded_by: 'user-1',
  recorded_at: '2026-11-04T10:00:00.000Z',
  reversed_at: null,
  reversed_by: null,
  reversal_reason: null,
  created_at: '2026-11-04T10:00:00.000Z',
  updated_at: '2026-11-04T10:00:00.000Z',
}

function renderRetirement(overrides: Partial<VehicleRetirementProps> = {}) {
  const props: VehicleRetirementProps = {
    vehicleId: 'vehicle-1',
    isArchived: false,
    archivedAt: null,
    currency: 'EUR',
    locale: 'en-GB',
    timeZone: 'UTC',
    canRetire: true,
    disposals: [],
    disposalsLoading: false,
    isRetiring: false,
    onRetiringChange: vi.fn(),
    ...overrides,
  }
  return render(
    <ToastProvider>
      <VehicleRetirement {...props} />
    </ToastProvider>,
  )
}

beforeEach(() => {
  dispose.mockReset().mockResolvedValue(undefined)
  reverse.mockReset().mockResolvedValue(undefined)
})

describe('retiring a vehicle', () => {
  it('records what happened, when, and what it fetched', async () => {
    const user = userEvent.setup()
    renderRetirement({ isRetiring: true })

    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText(/what happened to it/i), 'sold')
    await user.clear(within(dialog).getByLabelText(/date it left the fleet/i))
    await user.type(within(dialog).getByLabelText(/date it left the fleet/i), '2026-11-04')
    await user.type(within(dialog).getByLabelText(/proceeds/i), '11000')
    await user.type(within(dialog).getByLabelText(/who took it/i), 'Trade buyer')
    await user.click(within(dialog).getByRole('button', { name: /retire this vehicle/i }))

    await waitFor(() =>
      expect(dispose).toHaveBeenCalledWith({
        method: 'sold',
        disposedOn: '2026-11-04',
        proceedsMinor: 1_100_000,
        proceedsCurrency: 'EUR',
        counterparty: 'Trade buyer',
        reference: null,
        notes: null,
      }),
    )
  })

  it('keeps "not recorded" different from "nothing"', async () => {
    const user = userEvent.setup()
    renderRetirement({ isRetiring: true })

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /retire this vehicle/i }))

    await waitFor(() => expect(dispose).toHaveBeenCalled())
    const input = dispose.mock.calls[0]![0] as { proceedsMinor: number | null }
    expect(input.proceedsMinor).toBeNull()
  })

  it('refuses proceeds that are not money, and names the box', async () => {
    const user = userEvent.setup()
    renderRetirement({ isRetiring: true })

    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/proceeds/i), 'a good price')
    await user.click(within(dialog).getByRole('button', { name: /retire this vehicle/i }))

    expect(await screen.findByText(/Enter what the vehicle fetched in EUR/i)).toBeInTheDocument()
    expect(dispose).not.toHaveBeenCalled()
  })

  it('says plainly that it changes no accounts', () => {
    renderRetirement({ isRetiring: true })
    expect(screen.getByText(/posts nothing to the ledger/i)).toBeInTheDocument()
    expect(screen.getByText(/calculates no gain or loss/i)).toBeInTheDocument()
  })

  it('never calls the proceeds a gain, a loss or a book value', () => {
    renderRetirement({ isRetiring: true, isArchived: true, disposals: [DISPOSAL] })
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/book value/i)
    expect(text).not.toMatch(/depreciat/i)
    expect(text).not.toMatch(/\bprofit\b/i)
    // "gain or loss" appears only in the sentence denying that one is computed.
    expect(text).toMatch(/no gain or loss has been calculated|calculates no gain or loss/i)
  })
})

describe('a vehicle that has left', () => {
  it('says how it left, and what was received', () => {
    renderRetirement({ isArchived: true, disposals: [DISPOSAL] })

    expect(screen.getByText(/This vehicle left the fleet: Sold/)).toBeInTheDocument()
    expect(screen.getByText(/Trade buyer/)).toBeInTheDocument()
    expect(screen.getByText(/INV-4471/)).toBeInTheDocument()
    expect(screen.getByText(/Proceeds €11,000\.00/)).toBeInTheDocument()
  })

  it('is honest about a vehicle retired before any of this existed', () => {
    renderRetirement({
      isArchived: true,
      archivedAt: '2026-01-05T09:00:00.000Z',
      disposals: [],
    })

    expect(screen.getByText('This vehicle is retired')).toBeInTheDocument()
    expect(screen.getByText(/How it left the fleet was not recorded/i)).toBeInTheDocument()
  })

  it('offers no way back to somebody who may not retire a vehicle', () => {
    renderRetirement({ isArchived: true, disposals: [DISPOSAL], canRetire: false })
    expect(screen.queryByRole('button', { name: /bring it back/i })).not.toBeInTheDocument()
  })

  it('will not bring it back without a reason', async () => {
    const user = userEvent.setup()
    renderRetirement({ isArchived: true, disposals: [DISPOSAL] })

    await user.click(screen.getByRole('button', { name: /bring it back/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /bring it back/i }))

    expect(await screen.findByText(/Say why this vehicle is coming back/i)).toBeInTheDocument()
    expect(reverse).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText(/why is it coming back/i), 'Wrong car')
    await user.click(within(dialog).getByRole('button', { name: /bring it back/i }))
    await waitFor(() => expect(reverse).toHaveBeenCalledWith('Wrong car'))
  })

  it('shows a vehicle retired before, so a second retirement is not a surprise', () => {
    renderRetirement({
      isArchived: false,
      disposals: [
        {
          ...DISPOSAL,
          id: 'disposal-0',
          reversed_at: '2026-11-10T09:00:00.000Z',
          reversal_reason: 'Sale fell through',
        },
      ],
    })

    expect(screen.getByText('This vehicle has been retired before')).toBeInTheDocument()
    expect(screen.getByText(/Sale fell through/)).toBeInTheDocument()
  })
})
