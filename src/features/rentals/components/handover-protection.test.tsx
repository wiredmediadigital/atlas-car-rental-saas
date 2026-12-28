import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgreedProtection, ProtectionPackage } from '../protection-decision'

/**
 * Checkout, after the Release B amendment: it shows the protection that was
 * agreed, and it sells none.
 *
 * WHAT CHANGED AND WHY. Protection could be bought here AND under Optional
 * products on the rental. Two ways to buy the same thing meant two places for
 * the price, the tax, the excess and the vehicle eligibility to disagree, and
 * a desk that could not tell which the customer had actually agreed to. The
 * owner found it in Release A acceptance.
 *
 * There is one buying path now, and this screen does one of two things:
 *
 *   * **Protection was bought.** Read the agreed terms back -- from the
 *     RENTAL'S snapshot, not the catalogue -- and record that a member of
 *     staff went through them with the customer.
 *   * **Protection was not bought.** Record that the customer declined, or
 *     that it did not apply. Those are different facts and neither follows
 *     from silence.
 *
 * What has NOT changed is the part that was already right: an unread catalogue
 * is not an empty one, and a hand-over waits rather than permanently recording
 * "never offered" on a rental where it was.
 */

type Mutation = { mutateAsync: (input: CheckoutInput) => Promise<void>; isPending: boolean }
type CheckoutInput = {
  odometer: number
  fuelPercent: number | null
  notes: string | null
  at: string
  quoteId?: string
  protection?: {
    decision: string | null
    packageId: string | null
    acknowledge?: boolean
  }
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

/**
 * The owner's own staging figures: Premium at $40 a day, three days, 20% VAT.
 * $120 net, $24 tax, $144 total, against a $100 excess.
 */
const AGREED: AgreedProtection = {
  productId: 'premium-protection',
  productName: 'Premium Vehicle Protection',
  classification: 'damage_waiver',
  unitPriceMinor: 4_000,
  pricingBasis: 'per_day',
  billableDays: 3,
  serviceStartsAt: null,
  serviceEndsAt: null,
  currency: 'USD',
  chargeMinor: 12_000,
  taxes: [{ displayName: 'VAT', ratePpm: 200_000, taxMinor: 2_400 }],
  taxMinor: 2_400,
  totalMinor: 14_400,
  excessMinor: 10_000,
  conditions: 'Covers bodywork, glass and the interior.',
  exclusions: 'Does not cover the roof.',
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
const reviewBox = () => screen.getByRole('checkbox')
const handOver = () => screen.getByRole('button', { name: 'Hand over' })
const agreedTerms = () => screen.getByRole('group', { name: /agreed protection terms/i })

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
// Nothing is sold here any more
// -----------------------------------------------------------------------------

describe('checkout does not sell protection', () => {
  it('offers no way to choose a package when nothing was bought', () => {
    renderDialog()
    expect(screen.queryByLabelText(/protection package/i)).not.toBeInTheDocument()
  })

  it('offers no way to choose a package when one was bought either', () => {
    renderDialog({ agreedProtection: AGREED })
    expect(screen.queryByLabelText(/protection package/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/customer.s decision/i)).not.toBeInTheDocument()
  })

  it('offers only a decline and a not-applicable when nothing was bought', () => {
    renderDialog()
    const options = within(decisionBox()).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'Choose what the customer decided',
      'Customer declines protection',
      'Protection not offered or not applicable',
    ])
  })

  it('names where protection is bought instead, rather than leaving the desk stuck', () => {
    renderDialog()
    expect(screen.getByText(/add it under Optional products/i)).toBeInTheDocument()
  })
})

// -----------------------------------------------------------------------------
// A rental where protection was bought
// -----------------------------------------------------------------------------

describe('reading back what was agreed', () => {
  it('shows the package, the cover, the rate, the duration and the totals', () => {
    renderDialog({ agreedProtection: AGREED })
    const terms = agreedTerms()

    expect(within(terms).getByText('Premium Vehicle Protection')).toBeInTheDocument()
    expect(within(terms).getByText('Damage waiver')).toBeInTheDocument()
    expect(within(terms).getByText('$40.00')).toBeInTheDocument()
    expect(within(terms).getByText('3 days')).toBeInTheDocument()
    expect(within(terms).getByText('$120.00')).toBeInTheDocument()
    expect(within(terms).getByText('$24.00')).toBeInTheDocument()
    expect(within(terms).getByText('$144.00')).toBeInTheDocument()
    expect(within(terms).getByText('$100.00')).toBeInTheDocument()
  })

  /*
   * Pevvy underwrites nothing and must never say it does. Every protection
   * package carries `charge_kind = 'insurance'` because that is the financial
   * classification the ledger has always used. It is not what the thing is.
   */
  it('never calls a waiver insurance', () => {
    renderDialog({ agreedProtection: AGREED })
    expect(within(agreedTerms()).queryByText(/insurance/i)).not.toBeInTheDocument()
  })

  it('shows what it covers and what it does not, separately', () => {
    renderDialog({ agreedProtection: AGREED })
    expect(screen.getByText(/Covers bodywork, glass and the interior/)).toBeInTheDocument()
    expect(screen.getByText(/Does not cover the roof/)).toBeInTheDocument()
  })

  it('leaves a missing figure out rather than printing an empty label', () => {
    renderDialog({
      agreedProtection: {
        ...AGREED,
        excessMinor: null,
        conditions: null,
        exclusions: null,
        taxes: [],
        taxMinor: 0,
      },
    })
    const terms = agreedTerms()
    expect(within(terms).queryByText('Customer excess')).not.toBeInTheDocument()
    expect(within(terms).getByText('Not taxed')).toBeInTheDocument()
  })

  it('sends the desk back to Optional products to change the package', () => {
    renderDialog({ agreedProtection: AGREED })
    expect(screen.getByText(/amend the rental under Optional products/i)).toBeInTheDocument()
  })
})

describe('the staff acknowledgement', () => {
  it('refuses the hand-over until somebody confirms the review', async () => {
    const user = userEvent.setup()
    renderDialog({ agreedProtection: AGREED })
    await typeReadings(user)

    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('hands over once it is confirmed, and says it was', async () => {
    const user = userEvent.setup()
    renderDialog({ agreedProtection: AGREED })
    await typeReadings(user)
    await user.click(reviewBox())
    await user.click(handOver())

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    const input = mutateAsync.mock.calls[0]![0]
    expect(input.protection?.acknowledge).toBe(true)
    // Nothing was decided here: the purchase was the decision.
    expect(input.protection?.decision).toBeNull()
  })

  /*
   * The legal distinction, said on screen rather than left to be assumed. A
   * signature binds the customer and is captured on the agreement. This is a
   * member of staff recording that they went through the cover.
   */
  it('says plainly that it is not a customer signature', () => {
    renderDialog({ agreedProtection: AGREED })
    const notes = screen.getAllByRole('status')
    expect(notes.some((note) => /not a customer signature/i.test(note.textContent ?? ''))).toBe(
      true,
    )
    expect(notes.some((note) => /staff confirmation/i.test(note.textContent ?? ''))).toBe(true)
  })

  it('asks about the excess specifically, because that is what the customer carries', () => {
    renderDialog({ agreedProtection: AGREED })
    expect(screen.getByText(/excess they remain responsible for/i)).toBeInTheDocument()
  })

  /*
   * An agreed rental has already bought. The catalogue says what is for sale,
   * which this rental does not need to read, so a slow list must not hold up a
   * hand-over.
   */
  it('is not held up by a catalogue it does not need', async () => {
    const user = userEvent.setup()
    renderDialog({ agreedProtection: AGREED, protectionCatalogueState: 'loading' })
    await typeReadings(user)
    await user.click(reviewBox())
    await user.click(handOver())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  })
})

// -----------------------------------------------------------------------------
// A rental where nothing was bought
// -----------------------------------------------------------------------------

describe('the decision is asked, never assumed', () => {
  it('opens with no decision made and the hand-over refused', async () => {
    const user = userEvent.setup()
    renderDialog()
    expect(decisionBox()).toHaveValue('')
    await typeReadings(user)
    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('records a decline only when somebody actually chose it', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [BASIC] })
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'declined')
    await user.click(handOver())

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    const input = mutateAsync.mock.calls[0]![0]
    expect(input.protection?.decision).toBe('declined')
    // One package on the shelf, so what was declined is known.
    expect(input.protection?.packageId).toBe('basic-protection')
    expect(input.protection?.acknowledge).toBe(false)
  })

  it('does not name which package was declined when several were on offer', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [BASIC, PREMIUM] })
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'declined')
    await user.click(handOver())

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    expect(mutateAsync.mock.calls[0]![0].protection?.packageId).toBeNull()
  })

  it('keeps not-applicable distinct from declined, and never produces it by inaction', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [] })
    await typeReadings(user)
    // An empty catalogue still does not answer for anybody.
    expect(handOver()).toBeDisabled()

    await user.selectOptions(decisionBox(), 'not_applicable')
    await user.click(handOver())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    expect(mutateAsync.mock.calls[0]![0].protection?.decision).toBe('not_applicable')
  })

  it('says whose decision it is and does not imply a customer signature', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(decisionBox(), 'declined')
    const notes = screen.getAllByRole('status')
    expect(notes.some((note) => /not a customer signature/i.test(note.textContent ?? ''))).toBe(
      true,
    )
  })
})

// -----------------------------------------------------------------------------
// An unread catalogue is not an empty one
// -----------------------------------------------------------------------------

describe('a catalogue nobody has read', () => {
  it('will not let the hand-over proceed as not-offered while it is still loading', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'loading' })
    expect(screen.getByText(/Still reading the protection packages/i)).toBeInTheDocument()
    expect(decisionBox()).toBeDisabled()

    await typeReadings(user)
    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('says so, and still refuses, when the packages could not be read', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'error' })
    expect(screen.getByText(/could not be read/i)).toBeInTheDocument()
    await typeReadings(user)
    expect(handOver()).toBeDisabled()
    await user.click(handOver())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('lets a genuinely empty catalogue through, once it is known to be empty', async () => {
    const user = userEvent.setup()
    renderDialog({ protectionPackages: [], protectionCatalogueState: 'ready' })
    expect(screen.getByText(/No protection package is configured/i)).toBeInTheDocument()
    await typeReadings(user)
    await user.selectOptions(decisionBox(), 'not_applicable')
    await user.click(handOver())
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  })
})

describe('a vehicle coming back', () => {
  /*
   * A return records what came back. It does not sell cover, and a second
   * place to answer the same question is a second place to answer it
   * differently.
   */
  it('is not asked about protection at all', () => {
    renderDialog({ phase: 'return', currentOdometer: 54_000, agreedProtection: AGREED })
    expect(screen.queryByLabelText(/customer.s decision/i)).toBeNull()
    expect(screen.queryByRole('group', { name: /agreed protection terms/i })).toBeNull()
    expect(screen.getByRole('button', { name: 'Record return' })).toBeEnabled()
  })
})
