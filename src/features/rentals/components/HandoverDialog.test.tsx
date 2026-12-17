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
type EarlyPreviewInput = {
  enabled: boolean
  odometer: number | null
  reprice: boolean
  baseDailyRateMinor: number | null
  issueAgreement: boolean
}
type EarlyPreviewData = {
  quote_id: string
  scheduled_start: string
  actual_handover_at: string
  original_billable_days: number
  revised_billable_days: number
  original_total_minor: number
  revised_total_minor: number
  original_base_hire_minor: number
  revised_base_hire_minor: number
  original_subtotal_minor: number
  revised_subtotal_minor: number
  original_tax_minor: number
  revised_tax_minor: number
  original_tax_facts: {
    components: never[]
    total_tax_minor: number
    allocation_available: boolean
    legacy: null
  }
  revised_tax_facts: {
    components: never[]
    total_tax_minor: number
    allocation_available: boolean
    legacy: null
  }
  original_settlement: {
    rental_charges_minor: number
    customer_credit_minor: number
    adjusted_obligation_minor: number
    payments_minor: number
    outstanding_minor: number
    available_customer_credit_minor: number
  }
  revised_settlement: {
    rental_charges_minor: number
    customer_credit_minor: number
    adjusted_obligation_minor: number
    payments_minor: number
    outstanding_minor: number
    available_customer_credit_minor: number
  }
  deposit_position: { held_minor: number }
  credit_note_tax_facts: never[]
  invoice_guidance: null
  current_invoice: null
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
    baseDailyRateMinor: number | null
    issueAgreement: boolean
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
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data:
        input.enabled && input.odometer !== null
          ? {
              quote_id: input.reprice ? `reprice-quote-${input.baseDailyRateMinor}` : 'keep-quote',
              scheduled_start: '2099-12-17T09:00:00.000Z',
              actual_handover_at: '2099-12-16T09:00:00.000Z',
              original_billable_days: 3,
              revised_billable_days: 4,
              original_total_minor: 67_162,
              revised_total_minor: input.reprice ? 71_000 : 69_000,
              original_base_hire_minor: 33_000,
              revised_base_hire_minor: input.reprice ? 50_000 : 33_000,
              original_subtotal_minor: 50_000,
              revised_subtotal_minor: 52_000,
              original_tax_minor: 17_162,
              revised_tax_minor: 19_000,
              original_tax_facts: {
                components: [],
                total_tax_minor: 17_162,
                allocation_available: true,
                legacy: null,
              },
              revised_tax_facts: {
                components: [],
                total_tax_minor: 19_000,
                allocation_available: true,
                legacy: null,
              },
              original_settlement: {
                rental_charges_minor: 67_162,
                customer_credit_minor: 0,
                adjusted_obligation_minor: 67_162,
                payments_minor: 0,
                outstanding_minor: 67_162,
                available_customer_credit_minor: 0,
              },
              revised_settlement: {
                rental_charges_minor: 71_000,
                customer_credit_minor: 0,
                adjusted_obligation_minor: 71_000,
                payments_minor: 0,
                outstanding_minor: 71_000,
                available_customer_credit_minor: 0,
              },
              deposit_position: { held_minor: 0 },
              credit_note_tax_facts: [],
              invoice_guidance: null,
              current_invoice: null,
              protection_accepted: false,
              optional_products: [],
            }
          : undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }))
  })

  it.each([
    ['Keep the agreed hire price', false, 'keep-quote'],
    ['Reprice the base hire', true, 'reprice-quote'],
  ])(
    'requests and confirms the %s quote with a formatted odometer',
    async (_label, reprice, quoteId) => {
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
            currentDailyRateMinor={11_000}
          />
        </QueryClientProvider>,
      )

      await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
      await user.selectOptions(
        screen.getByLabelText(/Agreed hire price/),
        reprice ? 'reprice' : 'keep',
      )
      expect(screen.getByLabelText(/Agreed hire price/)).toHaveValue(reprice ? 'reprice' : 'keep')
      if (reprice) {
        await user.type(await screen.findByLabelText(/Revised daily hire rate/), '125')
      }

      await waitFor(() => {
        expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
          expect.objectContaining({
            enabled: true,
            odometer: 54_375,
            reprice,
            baseDailyRateMinor: reprice ? 12_500 : null,
          }),
        )
        expect(
          screen.getByRole('checkbox', {
            name: /I accept this revised schedule and financial preview/,
          }),
        ).toBeInTheDocument()
      })
      expect(
        screen.getByRole('region', { name: 'Early handover financial preview' }),
      ).toBeInTheDocument()

      await user.click(
        screen.getByRole('checkbox', {
          name: /I accept this revised schedule and financial preview/,
        }),
      )
      await waitFor(() => expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled())
      if (reprice) {
        const rate = screen.getByLabelText(/Revised daily hire rate/)
        await user.clear(rate)
        await user.type(rate, '126')
        expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
        await waitFor(() =>
          expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
            expect.objectContaining({ enabled: true, baseDailyRateMinor: 12_600 }),
          ),
        )
        expect(
          screen.getByRole('checkbox', {
            name: /I accept this revised schedule and financial preview/,
          }),
        ).not.toBeChecked()
        await user.click(
          screen.getByRole('checkbox', {
            name: /I accept this revised schedule and financial preview/,
          }),
        )
        await waitFor(() => expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled())
      }
      await user.click(screen.getByRole('button', { name: 'Hand over' }))
      expect(checkOut).toHaveBeenCalled()
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          quoteId: reprice ? `${quoteId}-12600` : quoteId,
        }),
      )
    },
  )
})
