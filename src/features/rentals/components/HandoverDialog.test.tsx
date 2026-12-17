import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type CheckoutInput = {
  odometer: number
  fuelPercent: number | null
  notes: string | null
  at: string
  quoteId?: string
}
type EarlyPreviewInput = { enabled: boolean; odometer: number | null; reprice: boolean }
type EarlyPreviewData = {
  quote_id: string
  original_billable_days: number
  revised_billable_days: number
  original_total_minor: number
  revised_total_minor: number
  protection_accepted: boolean
  optional_products: never[]
}

const { checkIn, checkOut, distanceReconciliation, earlyHandoverPreview, mutateAsync } = vi.hoisted(
  () => ({
    checkIn: vi.fn<() => { mutateAsync: () => Promise<void>; isPending: boolean }>(),
    checkOut:
      vi.fn<() => { mutateAsync: (input: CheckoutInput) => Promise<void>; isPending: boolean }>(),
    distanceReconciliation:
      vi.fn<
        (
          rentalId: string | undefined,
          odometer: number | null,
        ) => { data?: undefined; isPending: boolean }
      >(),
    earlyHandoverPreview: vi.fn<
      (input: EarlyPreviewInput) => {
        data?: EarlyPreviewData
        isError: boolean
        isFetching: boolean
        error?: Error
        refetch: () => Promise<{ data?: EarlyPreviewData }>
      }
    >(),
    mutateAsync: vi.fn<(input: CheckoutInput) => Promise<void>>(),
  }),
)

vi.mock('../queries', () => ({
  useCheckInRental: () => checkIn(),
  useCheckOutRental: () => checkOut(),
  useDistanceReconciliation: (rentalId: string | undefined, odometer: number | null) =>
    distanceReconciliation(rentalId, odometer),
  useEarlyHandoverPreview: (input: {
    enabled: boolean
    odometer: number | null
    reprice: boolean
  }) => earlyHandoverPreview(input),
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useToast: () => ({ success: vi.fn(), error: vi.fn() }),
  }
})
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { HandoverDialog } from './HandoverDialog'

describe('early handover preview interaction', () => {
  beforeEach(() => {
    mutateAsync.mockResolvedValue(undefined)
    checkIn.mockReturnValue({ mutateAsync: () => Promise.resolve(), isPending: false })
    checkOut.mockReturnValue({
      mutateAsync,
      isPending: false,
    })
    distanceReconciliation.mockReturnValue({ data: undefined, isPending: false })
    earlyHandoverPreview.mockImplementation(
      (input: { enabled: boolean; odometer: number | null; reprice: boolean }) => ({
        data:
          input.enabled && input.odometer !== null
            ? {
                quote_id: input.reprice ? 'reprice-quote' : 'keep-quote',
                original_billable_days: 3,
                revised_billable_days: 4,
                original_total_minor: 67_162,
                revised_total_minor: input.reprice ? 71_000 : 69_000,
                protection_accepted: false,
                optional_products: [],
              }
            : undefined,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      }),
    )
  })

  it.each([
    ['Keep the agreed hire price', false, 'keep-quote'],
    ['Reprice the base hire', true, 'reprice-quote'],
  ])(
    'requests and confirms the %s quote with a formatted odometer',
    async (label, reprice, quoteId) => {
      const user = userEvent.setup()
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={queryClient}>
          <HandoverDialog
            open
            onOpenChange={vi.fn()}
            rentalId="rental-1"
            phase="pickup"
            timeZone="UTC"
            distanceUnit="km"
            currentOdometer={null}
            locale="en-US"
            currency="USD"
            startsAt="2099-12-17T09:00:00.000Z"
          />
        </QueryClientProvider>,
      )

      await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
      await user.selectOptions(screen.getByLabelText(/Agreed hire price/), label)

      await waitFor(() => {
        expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
          expect.objectContaining({ enabled: true, odometer: 54_375, reprice }),
        )
        expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled()
      })
      expect(
        screen.getByRole('region', { name: 'Early handover financial preview' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Hand over' }))
      expect(checkOut).toHaveBeenCalled()
      expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ quoteId }))
    },
  )
})
