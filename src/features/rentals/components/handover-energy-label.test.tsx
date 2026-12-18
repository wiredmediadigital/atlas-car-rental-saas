import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { FuelType } from '@/types/database'

/**
 * The hand-over and return percentage is labelled for the vehicle in front of
 * the desk.
 *
 * WHAT THIS IS NOT. There is no new column, no battery capacity, no kWh and no
 * state of charge. `pickup_fuel_percent` and `return_fuel_percent` are
 * unchanged, still a percentage, and still written by the same mutation. The
 * only thing under test is which noun the box is labelled with -- because
 * "Fuel (%)" on an electric car asks somebody holding a key fob to translate
 * the dashboard, and the number they type is the one the return settles on.
 *
 * Both phases are covered: the same dialog records the hand-over and the
 * return, so a fix that reached only one of them would be half a fix.
 */

type Mutation = { mutateAsync: () => Promise<void>; isPending: boolean }
type Reconciliation = { data: undefined; isPending: boolean }

const checkOut = vi.fn<() => Mutation>()
const checkIn = vi.fn<() => Mutation>()
const distanceReconciliation = vi.fn<() => Reconciliation>()

vi.mock('../queries', () => ({
  useCheckInRental: () => checkIn(),
  useCheckOutRental: () => checkOut(),
  useDistanceReconciliation: () => distanceReconciliation(),
  useEarlyHandoverPreview: () => ({
    data: undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { HandoverDialog } from './HandoverDialog'

function renderDialog(phase: 'pickup' | 'return', fuelType: FuelType | null) {
  checkOut.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  checkIn.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  distanceReconciliation.mockReturnValue({ data: undefined, isPending: false })

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <HandoverDialog
        open
        onOpenChange={vi.fn()}
        rentalId="rental-1"
        phase={phase}
        timeZone="UTC"
        distanceUnit="km"
        currentOdometer={null}
        fuelType={fuelType}
        locale="en-US"
        currency="USD"
        startsAt="2026-12-17T09:00:00.000Z"
        currentDailyRateMinor={11_000}
      />
    </QueryClientProvider>,
  )
}

describe.each<['pickup' | 'return', string]>([
  ['pickup', 'hand-over'],
  ['return', 'return'],
])('recording a %s', (phase) => {
  it.each<[FuelType, string]>([
    ['electric', 'Battery (%)'],
    ['plug_in_hybrid', 'Battery (%)'],
  ])('labels the reading %s as "%s"', (fuelType, label) => {
    renderDialog(phase, fuelType)

    expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.queryByLabelText('Fuel (%)')).not.toBeInTheDocument()
  })

  it.each<[FuelType, string]>([
    ['petrol', 'Fuel (%)'],
    ['diesel', 'Fuel (%)'],
    ['hybrid', 'Fuel (%)'],
  ])('leaves a %s vehicle reading "%s"', (fuelType, label) => {
    renderDialog(phase, fuelType)

    expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.queryByLabelText('Battery (%)')).not.toBeInTheDocument()
  })

  it('reads Fuel when the vehicle is not known yet', () => {
    // The fleet row is fetched separately from the rental, so the dialog can
    // open before it lands. An unknown vehicle must not invent a battery.
    renderDialog(phase, null)

    expect(screen.getByLabelText('Fuel (%)')).toBeInTheDocument()
  })
})
