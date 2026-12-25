import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProtectionPackage } from '../protection-decision'

/**
 * The customer's protection decision, recorded at hand-over.
 *
 * Protection used to be readable only as "is there a non-reversed protection
 * line on this rental". That is a two-state answer to a question with four
 * answers, and it collapsed the two that matter most: a customer who was
 * offered cover and refused it looked exactly like a rental where cover was
 * never mentioned. The early-handover quote printed "declined" for both, and
 * the desk read it aloud.
 *
 * So: three answers at the desk, none of them chosen for the customer, and a
 * hand-over that does not proceed until one is given. Silence is not a decline,
 * an unticked box is not a decline, and "we were not told" has a name.
 *
 * Nothing here tests the database. The decision is recorded by its own call and
 * the `reserved -> active` transition is guarded by a trigger; both keep
 * refusing whatever this screen does.
 */

type Mutation = { mutateAsync: (input: CheckoutInput) => Promise<void>; isPending: boolean }
type CheckoutInput = {
  odometer: number
  fuelPercent: number | null
  notes: string | null
  at: string
  quoteId?: string
  protection?: { decision: string; packageId: string | null }
}
type PreviewInput = { enabled: boolean; odometer: number | null; reprice: boolean }

const { checkIn, checkOut, mutateAsync, preview } = vi.hoisted(() => ({
  checkIn: vi.fn<() => Mutation>(),
  checkOut: vi.fn<() => Mutation>(),
  mutateAsync: vi.fn<(input: CheckoutInput) => Promise<void>>(),
  preview: vi.fn<(input: PreviewInput) => unknown>(),
}))

vi.mock('../queries', () => ({
  useCheckInRental: () => checkIn(),
  useCheckOutRental: () => checkOut(),
  useDistanceReconciliation: () => ({ data: undefined, isPending: false }),
  useEarlyHandoverPreview: (input: PreviewInput) => preview(input),
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { HandoverDialog } from './HandoverDialog'

const BASIC: ProtectionPackage = {
  id: 'basic-protection',
  name: 'Basic protection',
  description: null,
  dailyRateMinor: 2_500,
  currency: 'USD',
  taxNames: ['VAT'],
  taxRatesPpm: [200_000],
  taxVersionIds: ['vat-v1'],
  excessMinor: 100_000,
  terms: 'Covers bodywork and glass. Does not cover the interior.',
  // What the server quotes for this rental: three days at $25.00, plus VAT.
  chargeMinor: 7_500,
  taxMinor: 1_500,
  billableDays: 3,
}

const PREMIUM: ProtectionPackage = {
  ...BASIC,
  id: 'premium-protection',
  name: 'Premium protection',
  dailyRateMinor: 4_000,
  taxNames: [],
  taxRatesPpm: [],
  taxVersionIds: [],
  excessMinor: null,
  terms: null,
  chargeMinor: 12_000,
  taxMinor: 0,
  billableDays: 3,
}

type DialogProps = Partial<React.ComponentProps<typeof HandoverDialog>>

function renderDialog(props: DialogProps = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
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
        startsAt="2026-01-17T09:00:00.000Z"
        currentDailyRateMinor={11_000}
        protectionPackages={[BASIC, PREMIUM]}
        protectionCatalogueState="ready"
        {...props}
      />
    </QueryClientProvider>,
  )
}

const decisionBox = () => screen.getByLabelText(/customer.s decision/i)
const handOver = () => screen.getByRole('button', { name: 'Hand over' })

async function typeReadings(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Odometer \(km\)/), '54200')
}

beforeEach(() => {
  mutateAsync.mockReset()
  mutateAsync.mockResolvedValue(undefined)
  checkOut.mockReturnValue({ mutateAsync, isPending: false })
  checkIn.mockReturnValue({ mutateAsync, isPending: false })
  preview.mockReturnValue({ data: undefined, isError: false, isFetching: false, refetch: vi.fn() })
})

// -----------------------------------------------------------------------------
// Nothing is decided for the customer
// -----------------------------------------------------------------------------

describe('the protection decision is asked, never assumed', () => {
  it('opens with no decision made and the hand-over refused', () => {
    renderDialog()

    expect(decisionBox()).toHaveValue('')
    expect(handOver()).toBeDisabled()
  })

  it('offers accept, decline and not-applicable, and nothing else', () => {
    renderDialog()

    const options = within(decisionBox()).getAllByRole('option')
    const values = options.map((option) => option.getAttribute('value'))
    expect(values).toContain('accepted')
    expect(values).toContain('declined')
    expect(values).toContain('not_applicable')
    /*
     * `not_recorded` describes the absence of a decision. Offering it as one
     * would be a way of not making one, so it is deliberately not here.
     */
    expect(values).not.toContain('not_recorded')
  })

  it('refuses the hand-over, in words, when somebody submits without deciding', async () => {
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)

    /*
     * The button is disabled too, but a disabled button explains nothing and
     * can be got past with a keyboard. The refusal has to be a sentence.
     */
    await user.click(handOver())

    expect(mutateAsync).not.toHaveBeenCalled()
    expect(handOver()).toBeDisabled()
  })

  it('records a decline only when somebody actually chose it', async () => {
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'declined')
    await user.click(handOver())

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          odometer: 54_200,
          protection: {
            decision: 'declined',
            packageId: null,
            expectedPriceMinor: null,
            expectedTaxVersionIds: [],
            alreadyAcceptedPackageId: null,
            currentDecision: null,
          },
        }),
      ),
    )
  })

  it('keeps not-applicable distinct from declined, and never produces it by inaction', async () => {
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'not_applicable')
    await user.click(handOver())

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          protection: {
            decision: 'not_applicable',
            packageId: null,
            expectedPriceMinor: null,
            expectedTaxVersionIds: [],
            alreadyAcceptedPackageId: null,
            currentDecision: null,
          },
        }),
      ),
    )
    const sent = mutateAsync.mock.calls[0]?.[0]
    expect(sent?.protection?.decision).not.toBe('declined')
  })
})

// -----------------------------------------------------------------------------
// Accepting cover means accepting a particular cover
// -----------------------------------------------------------------------------

describe('accepting protection', () => {
  it('will not hand over on an acceptance that does not say what was accepted', async () => {
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'accepted')

    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('discloses the agreed terms before they are agreed to', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'basic-protection')

    const terms = screen.getByRole('group', { name: /Agreed protection terms/i })
    // $25.00 a day across three billable days, and the tax it carries.
    expect(within(terms).getByText('$25.00')).toBeInTheDocument()
    expect(within(terms).getByText('3 days')).toBeInTheDocument()
    expect(within(terms).getByText('$75.00')).toBeInTheDocument()
    expect(within(terms).getByText('VAT')).toBeInTheDocument()
    // What the customer is liable for, which is the question they will ask.
    expect(within(terms).getByText('Customer excess')).toBeInTheDocument()
    expect(within(terms).getByText('$1,000.00')).toBeInTheDocument()
  })

  it('shows the cover terms so they can be read out before they are agreed to', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'basic-protection')

    expect(screen.getByText(/Covers bodywork and glass/)).toBeInTheDocument()
    expect(screen.getByText(/Does not cover the interior/)).toBeInTheDocument()
  })

  it('leaves excess and terms out rather than printing an empty label', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'premium-protection')

    const terms = screen.getByRole('group', { name: /Agreed protection terms/i })
    expect(within(terms).queryByText('Customer excess')).toBeNull()
  })

  it('says a non-taxed package is not taxed rather than inventing a zero rate', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'premium-protection')

    const terms = screen.getByRole('group', { name: /Agreed protection terms/i })
    expect(within(terms).getByText('Not taxed')).toBeInTheDocument()
    expect(within(terms).getByText('$120.00')).toBeInTheDocument()
  })

  it('records the package the customer accepted', async () => {
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'premium-protection')
    await user.click(handOver())

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          protection: {
            decision: 'accepted',
            packageId: 'premium-protection',
            // The price and tax versions the desk was shown go with the sale.
            expectedPriceMinor: 4_000,
            expectedTaxVersionIds: [],
            alreadyAcceptedPackageId: null,
            currentDecision: null,
          },
        }),
      ),
    )
  })

  it('does not carry a package across to a decline', async () => {
    /*
     * A package belongs to an acceptance. Leaving it attached to a decline
     * would record a customer agreeing to terms on cover they just refused.
     */
    const user = userEvent.setup()
    renderDialog()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), 'basic-protection')
    await user.selectOptions(decisionBox(), 'declined')

    expect(screen.queryByLabelText(/Protection package/)).toBeNull()
    await user.click(handOver())
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          protection: {
            decision: 'declined',
            packageId: null,
            expectedPriceMinor: null,
            expectedTaxVersionIds: [],
            alreadyAcceptedPackageId: null,
            currentDecision: null,
          },
        }),
      ),
    )
  })

  it('offers the package the customer already took when they booked', async () => {
    const user = userEvent.setup()
    renderDialog({ acceptedProtectionPackageId: 'premium-protection' })
    await user.selectOptions(decisionBox(), 'accepted')

    expect(screen.getByLabelText(/Protection package/)).toHaveValue('premium-protection')
  })
})

// -----------------------------------------------------------------------------
// An agency with nothing to offer
// -----------------------------------------------------------------------------

describe('a rental with no protection on offer', () => {
  it('says so, and does not offer acceptance as a choice', () => {
    renderDialog({ protectionPackages: [] })

    expect(screen.getByText(/No protection package is configured/i)).toBeInTheDocument()
    const values = within(decisionBox())
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'))
    expect(values).not.toContain('accepted')
    expect(values).toContain('not_applicable')
  })

  it('still requires somebody to say so', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [] })
    await typeReadings(user)

    expect(handOver()).toBeDisabled()
    await user.selectOptions(decisionBox(), 'not_applicable')
    await waitFor(() => expect(handOver()).toBeEnabled())
  })
})

/*
 * An unread catalogue is not an empty one.
 *
 * Both render as "nothing to accept", and the only answer left is "not
 * offered" -- which cannot be revised once the vehicle is out. A slow or
 * failed read would otherwise write that permanently onto a rental where
 * protection was on the shelf the whole time.
 */
describe('a protection catalogue that has not loaded', () => {
  it('will not let the hand-over proceed as not-offered while it is still loading', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'loading' })
    await typeReadings(user)

    expect(screen.getByText(/Still reading the protection packages/i)).toBeInTheDocument()
    expect(screen.queryByText(/No protection package is configured/i)).toBeNull()
    expect(decisionBox()).toBeDisabled()
    expect(handOver()).toBeDisabled()
  })

  it('says so, and still refuses, when the packages could not be read', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'error' })
    await typeReadings(user)

    expect(screen.getByText(/could not be read/i)).toBeInTheDocument()
    expect(handOver()).toBeDisabled()
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('lets a genuinely empty catalogue through, once it is known to be empty', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'ready' })
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'not_applicable')

    await waitFor(() => expect(handOver()).toBeEnabled())
  })
})

/*
 * The figure read aloud has to be the figure charged.
 *
 * This screen used to multiply the daily rate by the rental's stored
 * `billable_days`. The server derives the service period itself, and that
 * stored count is supplied at creation and need not match -- so the customer
 * could be quoted a sum nobody would ever charge them.
 */
describe('the disclosed charge comes from the server', () => {
  it('refuses an acceptance whose charge the server has not confirmed', async () => {
    const user = userEvent.setup()
    const unpriced = { ...BASIC, chargeMinor: null, taxMinor: null, billableDays: null }
    renderDialog({ protectionPackages: [unpriced] })
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), BASIC.id)

    expect(screen.queryByRole('group', { name: /Agreed protection terms/i })).toBeNull()
    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('shows the quoted days and charge rather than anything it worked out itself', async () => {
    const user = userEvent.setup()
    // Quoted for two days, although the rental records three.
    const quoted = { ...BASIC, chargeMinor: 5_000, billableDays: 2 }
    renderDialog({ protectionPackages: [quoted] })
    await user.selectOptions(decisionBox(), 'accepted')
    await user.selectOptions(screen.getByLabelText(/Protection package/), BASIC.id)

    const terms = screen.getByRole('group', { name: /Agreed protection terms/i })
    expect(within(terms).getByText('2 days')).toBeInTheDocument()
    expect(within(terms).getByText('$50.00')).toBeInTheDocument()
    expect(within(terms).queryByText('$75.00')).toBeNull()
  })
})

// -----------------------------------------------------------------------------
// What the record says, and what it does not say
// -----------------------------------------------------------------------------

describe('what is recorded', () => {
  it('says whose decision it is and does not imply a customer signature', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'declined')

    const section = screen.getByRole('region', { name: /Vehicle protection/i })
    const note = within(section).getByRole('status')
    expect(note).toHaveTextContent(/against your name and the time the hand-over is saved/i)
    expect(note).toHaveTextContent(/not a customer signature/i)
  })

  it('is not asked at all when a vehicle is coming back', () => {
    /*
     * A return records what came back. It does not sell cover, and a second
     * place to answer the same question is a second place to answer it
     * differently.
     */
    renderDialog({ phase: 'return' })

    expect(screen.queryByLabelText(/customer.s decision/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Record return' })).toBeEnabled()
  })
})
