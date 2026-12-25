import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type CheckoutInput = {
  odometer: number
  fuelPercent: number | null
  notes: string | null
  at: string
  quoteId?: string
}
type EarlyPreviewInput = {
  enabled: boolean
  at: string | null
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
  protection_decision: ProtectionDecision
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
        refetch: () => Promise<{ data?: EarlyPreviewData; error?: Error }>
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
    at: string | null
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
import type { ProtectionDecision } from '../protection-decision'

/**
 * Answer the protection question so a test about the early-handover quote can
 * reach it. No package is configured in these fixtures, so "not offered" is the
 * only available answer and the honest one.
 */
async function recordProtection(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/customer.s decision/i), 'not_applicable')
}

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
              protection_decision: 'not_recorded' as const,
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
      await recordProtection(user)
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

/*
 * DR-D R4.2. What the owner's failed acceptance round actually met.
 *
 * The suite above only ever handed this dialog a preview that succeeded, so the
 * whole refusal path — the one the owner hit twice — had no coverage at all.
 * These exercise it: a real server refusal reaching the screen intact, an
 * amendment dated into the future never leaving the browser, and an accepted
 * quote that stops being accepted the moment the server refuses the next one.
 */

/** A rental collected well into the future, so every earlier time is an amendment. */
const FUTURE_STARTS_AT = '2099-12-17T09:00:00.000Z'

/** The authenticated staging response that ended the last acceptance round. */
const DRIVER_CONFLICT = Object.assign(
  new Error(
    'Driver availability conflict: NOW TEST is already assigned on rental RNT-2026-00035 ' +
      'from 2026-12-17 14:00 +00:00 to 2026-12-20 14:00 +00:00. Vehicle: DEMO-012 - Honda CR-V. ' +
      'Select another driver or adjust the rental dates.',
  ),
  { code: '23P01', details: null, hint: null },
)

function previewFixture(quoteId: string): EarlyPreviewData {
  return {
    quote_id: quoteId,
    scheduled_start: FUTURE_STARTS_AT,
    actual_handover_at: '2099-12-16T09:00:00.000Z',
    original_billable_days: 3,
    revised_billable_days: 4,
    original_total_minor: 67_162,
    revised_total_minor: 69_000,
    original_base_hire_minor: 33_000,
    revised_base_hire_minor: 33_000,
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
      rental_charges_minor: 69_000,
      customer_credit_minor: 0,
      adjusted_obligation_minor: 69_000,
      payments_minor: 0,
      outstanding_minor: 69_000,
      available_customer_credit_minor: 0,
    },
    deposit_position: { held_minor: 0 },
    credit_note_tax_facts: [],
    invoice_guidance: null,
    current_invoice: null,
    protection_accepted: false,
    protection_decision: 'not_recorded' as const,
    optional_products: [],
  }
}

function renderDialog(props: { timeZone?: string } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <HandoverDialog
        open
        onOpenChange={vi.fn()}
        rentalId="rental-1"
        phase="pickup"
        timeZone={props.timeZone ?? 'UTC'}
        distanceUnit="km"
        currentOdometer={null}
        locale="en-US"
        currency="USD"
        startsAt={FUTURE_STARTS_AT}
        currentDailyRateMinor={11_000}
      />
    </QueryClientProvider>,
  )
}

describe('early handover preview refusals', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    // Call history is module-level; without this a later "was never called"
    // assertion would be reading an earlier test's handover.
    vi.clearAllMocks()
    mutateAsync.mockResolvedValue(undefined)
    checkIn.mockReturnValue({ mutateAsync: () => Promise.resolve(), isPending: false })
    checkOut.mockReturnValue({ mutateAsync, isPending: false })
    distanceReconciliation.mockReturnValue({ data: undefined, isPending: false })
  })

  it('shows the driver conflict the server named instead of a generic sentence', async () => {
    const user = userEvent.setup()
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: undefined,
      isError: input.enabled,
      isFetching: false,
      error: DRIVER_CONFLICT,
      refetch: vi.fn(),
    }))
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('NOW TEST')
    expect(alert).toHaveTextContent('RNT-2026-00035')
    expect(alert).toHaveTextContent('DEMO-012 - Honda CR-V')
    expect(alert).toHaveTextContent('2026-12-17 14:00 +00:00')
    expect(alert).not.toHaveTextContent(/values entered are not valid/i)
    expect(alert).not.toHaveTextContent(/check the highlighted fields/i)
  })

  it('keeps the handover disabled and shows no financial preview while refused', async () => {
    const user = userEvent.setup()
    // The worst case: a quote is still cached from an earlier success.
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: input.enabled ? previewFixture('stale-quote') : undefined,
      isError: input.enabled,
      isFetching: false,
      error: DRIVER_CONFLICT,
      refetch: vi.fn(),
    }))
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')

    await screen.findByRole('alert')
    expect(
      screen.queryByRole('region', { name: 'Early handover financial preview' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', {
        name: /I accept this revised schedule and financial preview/,
      }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
  })

  it('withdraws an accepted quote when the next preview is refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2099-12-16T12:00:00.000Z'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    // The first chosen time is quotable; the one the desk corrects to is not.
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => {
      const refused = input.at === '2099-12-16T09:00:00.000Z'
      return {
        data: input.enabled && !refused ? previewFixture('keep-quote') : undefined,
        isError: input.enabled && refused,
        isFetching: false,
        error: DRIVER_CONFLICT,
        refetch: vi.fn(),
      }
    })
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await recordProtection(user)
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    await user.click(
      await screen.findByRole('checkbox', {
        name: /I accept this revised schedule and financial preview/,
      }),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled())

    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-16T09:00' },
    })

    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
    expect(
      screen.queryByRole('region', { name: 'Early handover financial preview' }),
    ).not.toBeInTheDocument()
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('lets a corrected input ask for a fresh preview and accept it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2099-12-16T12:00:00.000Z'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => {
      const refused = input.at === '2099-12-16T09:00:00.000Z'
      return {
        data: input.enabled && !refused ? previewFixture('keep-quote') : undefined,
        isError: input.enabled && refused,
        isFetching: false,
        error: DRIVER_CONFLICT,
        refetch: vi.fn(),
      }
    })
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await recordProtection(user)
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-16T09:00' },
    })
    await screen.findByRole('alert')

    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-15T09:00' },
    })

    const accept = await screen.findByRole('checkbox', {
      name: /I accept this revised schedule and financial preview/,
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Odometer \(km\)/)).toHaveValue('54,375')
    await user.click(accept)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hand over' })).toBeEnabled())
  })

  it('passes the agreement choice through to the quote request', async () => {
    const user = userEvent.setup()
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: input.enabled ? previewFixture('keep-quote') : undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }))
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    await user.click(screen.getByRole('checkbox', { name: /Issue an updated rental agreement/ }))

    await waitFor(() =>
      expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true, issueAgreement: true }),
      ),
    )
  })

  /*
   * DR-D R4.3. Base hire and the tax-exclusive charge total are different
   * amounts, and the preview used to print the first under the name of the
   * second. On a rental carrying optional products that reads as an invoice
   * subtotal that is short by the price of every product on the contract.
   *
   * The fixture is deliberately built so the two cannot be confused: base hire
   * is 330.00 while all charges before tax are 500.00, because 671.62 of
   * charges carry 171.62 of tax.
   */
  it('separates base hire from all charges before tax when keeping the agreed price', async () => {
    const user = userEvent.setup()
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: input.enabled ? previewFixture('keep-quote') : undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }))
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')

    const preview = await screen.findByLabelText(/Early handover financial preview/i)

    // The agreed hire is held, which is what this path means.
    expect(within(preview).getByText('Base hire before')).toBeInTheDocument()
    expect(within(preview).getByText('Base hire after')).toBeInTheDocument()
    expect(within(preview).getAllByText(/330\.00/)).toHaveLength(2)

    // And the figure that reconciles against an invoice is named for what it
    // actually contains, and is not the base hire number.
    expect(within(preview).getByText('All charges before tax, before')).toBeInTheDocument()
    expect(within(preview).getByText('All charges before tax, after')).toBeInTheDocument()
    expect(within(preview).getAllByText(/500\.00/).length).toBeGreaterThanOrEqual(2)

    expect(within(preview).queryByText(/^Subtotal before tax$/)).toBeNull()
    expect(within(preview).queryByText(/^Revised subtotal$/)).toBeNull()
  })

  it('reports both figures again when the hire is repriced', async () => {
    const user = userEvent.setup()
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: input.enabled
        ? {
            ...previewFixture('reprice-quote'),
            revised_base_hire_minor: 50_000,
            revised_total_minor: 71_000,
            revised_tax_minor: 19_000,
          }
        : undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }))
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'reprice')
    await user.type(screen.getByLabelText(/Revised daily hire rate/), '125')

    const preview = await screen.findByLabelText(/Early handover financial preview/i)

    // Repriced: base hire moves to 500.00 and the charge total before tax to
    // 520.00, so the two remain visibly distinct rather than collapsing.
    expect(within(preview).getByText('Base hire after')).toBeInTheDocument()
    expect(within(preview).getByText('All charges before tax, after')).toBeInTheDocument()
    expect(within(preview).getAllByText(/520\.00/).length).toBeGreaterThanOrEqual(1)
  })
})

describe('early handover timestamp validation', () => {
  beforeEach(() => {
    // Call history is module-level; without this a later "was never called"
    // assertion would be reading an earlier test's handover.
    vi.clearAllMocks()
    mutateAsync.mockResolvedValue(undefined)
    checkIn.mockReturnValue({ mutateAsync: () => Promise.resolve(), isPending: false })
    checkOut.mockReturnValue({ mutateAsync, isPending: false })
    distanceReconciliation.mockReturnValue({ data: undefined, isPending: false })
    earlyHandoverPreview.mockImplementation((input: EarlyPreviewInput) => ({
      data: input.enabled ? previewFixture('keep-quote') : undefined,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('accepts the current time, which is what an early handover normally is', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')

    expect(
      screen.queryByText(/records a vehicle that has already gone out/i),
    ).not.toBeInTheDocument()
    await waitFor(() =>
      expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true }),
      ),
    )
  })

  it('refuses a future-dated amendment on the field, without asking the server', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-16T09:00' },
    })

    expect(
      await screen.findByText(/records a vehicle that has already gone out/i),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: false }),
      ),
    )
    expect(screen.getByRole('button', { name: 'Hand over' })).toBeDisabled()
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('reads the chosen wall time in the agency zone, not the browser zone', async () => {
    const user = userEvent.setup()
    // Tokyo is UTC+9, so 18:00 local on the 16th is 09:00Z on the same day.
    renderDialog({ timeZone: 'Asia/Tokyo' })

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-16T18:00' },
    })

    await waitFor(() =>
      expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ at: '2099-12-16T09:00:00.000Z' }),
      ),
    )
  })

  it('lifts the refusal once the clock reaches the chosen time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2099-12-10T12:00:00.000Z'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderDialog()

    await user.type(screen.getByLabelText(/Odometer \(km\)/), '54,375')
    await user.selectOptions(screen.getByLabelText(/Agreed hire price/), 'keep')
    // Five minutes ahead: past the one-minute tolerance the input's precision needs.
    fireEvent.change(screen.getByLabelText(/Handed over at/), {
      target: { value: '2099-12-10T12:05' },
    })
    expect(
      await screen.findByText(/records a vehicle that has already gone out/i),
    ).toBeInTheDocument()

    await act(async () => {
      vi.setSystemTime(new Date('2099-12-10T12:06:00.000Z'))
      await vi.advanceTimersByTimeAsync(20_000)
    })

    await waitFor(() =>
      expect(
        screen.queryByText(/records a vehicle that has already gone out/i),
      ).not.toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(earlyHandoverPreview).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true, at: '2099-12-10T12:05:00.000Z' }),
      ),
    )
  })
})
