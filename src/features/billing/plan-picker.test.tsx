import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  WorkspaceContext,
  type WorkspaceContextValue,
} from '@/features/workspace/workspace-context'
import type { BillingOverviewRow, BillingPlanRow, OrgRole } from '@/types/database'

import { PlanPicker } from './components/PlanPicker'
import type { VehicleLimitReading } from './usage'

/**
 * The plan cards as an owner meets them.
 *
 * WHAT THIS IS ABOUT. The page used to render one card per catalogue row: six
 * cards for three plans, because each is sold monthly and yearly, with no way
 * to tell from the screen that "stater monthly" and "Starter Yearly" were the
 * same plan. These tests hold the replacement to three cards, one cycle switch,
 * and prices that are the catalogue's own.
 */

const backend = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    rpc: () => Promise.resolve({ data: null, error: null }),
    functions: { invoke: backend.invoke },
  }),
}))

function plan(
  key: string,
  displayName: string,
  amountMinor: number,
  interval: 'month' | 'year',
  isCurrent = false,
): BillingPlanRow {
  return {
    plan_key: key,
    display_name: displayName,
    description: null,
    currency: 'usd',
    amount_minor: amountMinor,
    billing_interval: interval,
    interval_count: 1,
    entitlements: {},
    is_current: isCurrent,
  }
}

/** The catalogue as observed: the operator's typing included. */
function catalogue(currentKey: string | null = null): BillingPlanRow[] {
  const rows: [string, string, number, 'month' | 'year'][] = [
    ['starter_monthly', 'stater monthly', 5900, 'month'],
    ['starter_yearly', 'Starter Yearly', 59000, 'year'],
    ['pro_monthly', 'pro monthly', 11900, 'month'],
    ['pro_yearly', 'Pro Yearly', 119000, 'year'],
    ['business_monthly', 'Business monthly', 19900, 'month'],
    ['business_yearly', 'business yearly', 199000, 'year'],
  ]
  return rows.map(([key, name, amount, interval]) =>
    plan(key, name, amount, interval, key === currentKey),
  )
}

function overviewOf(over: Partial<BillingOverviewRow> = {}): BillingOverviewRow {
  return {
    access_state: 'normal',
    platform_configured: true,
    stripe_configured: true,
    catalog_configured: true,
    mode: 'test',
    has_customer: true,
    billing_email: null,
    subscription_id: 'sub_1',
    status: 'active',
    plan_key: 'pro_monthly',
    plan_name: 'pro monthly',
    currency: 'usd',
    amount_minor: 11900,
    billing_interval: 'month',
    interval_count: 1,
    current_period_start: null,
    current_period_end: null,
    cancel_scheduled: false,
    cancel_effective_at: null,
    canceled_at: null,
    ended_at: null,
    trial_end: null,
    payment_failed_at: null,
    latest_invoice_status: null,
    synced_at: null,
    pending_checkout: false,
    pending_checkout_at: null,
    active_members: 4,
    active_vehicles: 12,
    ...over,
  }
}

function workspace(role: OrgRole): WorkspaceContextValue {
  return {
    status: 'ready',
    memberships: [],
    organization: { id: 'org-1', locale: 'en-US', name: 'Agency' } as never,
    membership: null,
    role,
    billingAccessState: 'normal',
    error: null,
    switchOrganization: () => undefined,
    refresh: () => Promise.resolve(),
  }
}

const onCheckout = vi.fn()

interface Options {
  role?: OrgRole
  plans?: BillingPlanRow[]
  overview?: BillingOverviewRow
  fleet?: VehicleLimitReading | undefined
}

function renderPicker({
  role = 'owner',
  plans = catalogue('pro_monthly'),
  overview = overviewOf(),
  fleet = { limit: 20, count: 12, tier: 'pro' },
}: Options = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <WorkspaceContext.Provider value={workspace(role)}>
        <PlanPicker
          plans={plans}
          overview={overview}
          vehicleLimit={fleet}
          locale="en-US"
          checkoutBusyKey={null}
          onCheckout={onCheckout}
        />
      </WorkspaceContext.Provider>
    </QueryClientProvider>,
  )
}

function cards(): HTMLElement[] {
  return screen.getAllByRole('listitem')
}

beforeEach(() => {
  backend.invoke.mockReset()
  backend.invoke.mockResolvedValue({ data: { ok: true }, error: null })
  onCheckout.mockReset()
})

// -----------------------------------------------------------------------------
describe('six catalogue rows, three cards', () => {
  it('shows one card per plan, not one per price', () => {
    renderPicker()

    expect(cards()).toHaveLength(3)
  })

  it('names the three plans, and never the nickname an operator mistyped', () => {
    renderPicker()

    expect(screen.getByText('Starter')).toBeTruthy()
    expect(screen.getByText('Pro')).toBeTruthy()
    expect(screen.getByText('Business')).toBeTruthy()
    expect(screen.queryByText(/stater/i)).toBeNull()
    expect(screen.queryByText('pro monthly')).toBeNull()
    expect(screen.queryByText('business yearly')).toBeNull()
  })

  it('states the allowance each plan carries', () => {
    renderPicker()

    expect(screen.getByText('Up to 5 vehicles')).toBeTruthy()
    expect(screen.getByText('Up to 20 vehicles')).toBeTruthy()
    expect(screen.getByText('Up to 50 vehicles')).toBeTruthy()
  })

  it('says which plans include a public booking page, from the authored entitlement', () => {
    renderPicker()

    expect(screen.getByText('No public booking page.')).toBeTruthy()
    expect(screen.getAllByText('Includes a public booking page.')).toHaveLength(2)
  })
})

// -----------------------------------------------------------------------------
describe('the billing cycle', () => {
  it('opens on the cycle the agency is already billed on', () => {
    renderPicker({ overview: overviewOf({ plan_key: 'pro_yearly', billing_interval: 'year' }) })

    const yearly = screen.getByRole('button', { name: /Yearly/ })
    expect(yearly.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('$1,190.00')).toBeTruthy()
  })

  it('switches every card to the other cycle at once', async () => {
    const user = userEvent.setup()
    renderPicker()

    expect(screen.getByText('$59.00')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Yearly/ }))

    expect(screen.getByText('$590.00')).toBeTruthy()
    expect(screen.getByText('$1,190.00')).toBeTruthy()
    expect(screen.getByText('$1,990.00')).toBeTruthy()
    expect(screen.queryByText('$59.00')).toBeNull()
  })

  it('states the saving once, on the control it belongs to', () => {
    renderPicker()
    // $708 paid monthly against $590 yearly, the smallest of the three tiers.
    const yearly = screen.getByRole('button', { name: /Yearly/ })
    expect(within(yearly).getByText('Save 16%')).toBeTruthy()
    expect(screen.getAllByText(/Save \d+%/)).toHaveLength(1)
  })

  it('shows no cycle switch when only one cycle is sold', () => {
    renderPicker({ plans: catalogue().filter((row) => row.billing_interval === 'month') })

    expect(screen.queryByRole('group', { name: 'Billing cycle' })).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('the money said both ways', () => {
  it('reads a monthly price as a year at that rate', () => {
    renderPicker()
    expect(screen.getByText(/\$708\.00/)).toBeTruthy()
  })

  it('reads a yearly price as an approximate month, and says what it saves', async () => {
    const user = userEvent.setup()
    renderPicker()
    await user.click(screen.getByRole('button', { name: /Yearly/ }))

    // $590 / 12 is $49.1666…, so the figure is approximate and says so.
    const starter = cards()[0]!
    expect(within(starter).getByText(/About/)).toBeTruthy()
    expect(within(starter).getByText('$49.17')).toBeTruthy()
    expect(within(starter).getByText('$118.00')).toBeTruthy()
  })

  /*
   * A tier sold on one cycle only must not vanish from the other: a card that
   * disappears reads as a plan that was withdrawn.
   */
  it('keeps a card that is not sold on the chosen cycle, and says so', async () => {
    const user = userEvent.setup()
    renderPicker({ plans: catalogue().filter((row) => row.plan_key !== 'starter_yearly') })
    await user.click(screen.getByRole('button', { name: /Yearly/ }))

    expect(cards()).toHaveLength(3)
    expect(within(cards()[0]!).getByText('Not sold yearly.')).toBeTruthy()
    expect(within(cards()[0]!).queryByRole('button')).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('what the button offers', () => {
  it('tells an upgrade, a downgrade and a change of cycle apart', async () => {
    const user = userEvent.setup()
    renderPicker()

    expect(within(cards()[0]!).getByRole('button', { name: 'Move to this plan' })).toBeTruthy()
    expect(within(cards()[1]!).getByRole('button', { name: 'Current plan' })).toBeTruthy()
    expect(within(cards()[2]!).getByRole('button', { name: 'Upgrade to this plan' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: /Yearly/ }))
    // The same tier, billed differently: neither an upgrade nor a downgrade.
    expect(within(cards()[1]!).getByRole('button', { name: 'Switch billing cycle' })).toBeTruthy()
  })

  it('offers no control to a member who may not manage billing', () => {
    renderPicker({ role: 'admin' })

    expect(screen.queryByRole('button', { name: /plan|cycle/i })).toBeNull()
    // The plans are still shown: only the action is withheld.
    expect(screen.getByText('Business')).toBeTruthy()
  })
})

// -----------------------------------------------------------------------------
describe('the review before anything is started', () => {
  async function openReview(options: Options = {}, action = 'Upgrade to this plan') {
    const user = userEvent.setup()
    renderPicker(options)
    await user.click(screen.getByRole('button', { name: action }))
    return { user, dialog: await screen.findByRole('dialog') }
  }

  it('starts nothing on the card click', async () => {
    await openReview()
    expect(backend.invoke).not.toHaveBeenCalled()
  })

  it('shows both plans and both prices', async () => {
    const { dialog } = await openReview()

    expect(within(dialog).getByText('Now — Pro')).toBeTruthy()
    expect(within(dialog).getByText('Proposed — Business')).toBeTruthy()
    expect(within(dialog).getByText('$119.00 per month')).toBeTruthy()
    expect(within(dialog).getByText('$199.00 per month')).toBeTruthy()
  })

  it('states the difference as a difference of list prices', async () => {
    const { dialog } = await openReview()

    expect(within(dialog).getByText('List price goes up by')).toBeTruthy()
    expect(within(dialog).getByText('$80.00 per month')).toBeTruthy()
  })

  /*
   * The provider prorates against the part of the period already paid for. An
   * estimate shown beside two exact figures reads as a third exact figure.
   */
  it('does not estimate what the provider will charge', async () => {
    const { dialog } = await openReview()

    expect(within(dialog).getByText(/works out what you are charged or credited/)).toBeTruthy()
    expect(dialog.textContent ?? '').not.toMatch(/you will be charged \$|today you pay/i)
  })

  it('confirms the fleet fits before an upgrade', async () => {
    const { dialog } = await openReview()
    expect(within(dialog).getByText(/Your 12 vehicles fit/)).toBeTruthy()
  })

  it('warns, and still allows the attempt, when the fleet is too large', async () => {
    const { dialog } = await openReview({}, 'Move to this plan')

    expect(within(dialog).getByText(/Your fleet is larger than this plan allows/)).toBeTruthy()
    expect(within(dialog).getByText(/Retire 7 to move down/)).toBeTruthy()
    expect(within(dialog).getByText(/Nothing is archived by looking at this screen/)).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Change to Starter' })).toBeTruthy()
  })

  it('names what a downgrade would take away', async () => {
    const { dialog } = await openReview({}, 'Move to this plan')
    expect(within(dialog).getByText(/Public booking page/)).toBeTruthy()
  })

  it('says a change of cycle changes nothing else', async () => {
    const user = userEvent.setup()
    renderPicker()
    await user.click(screen.getByRole('button', { name: /Yearly/ }))
    await user.click(screen.getByRole('button', { name: 'Switch billing cycle' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(/The plan, and everything it allows, stays the same/),
    ).toBeTruthy()
  })

  it('cannot judge the fleet when the agency has a ceiling of its own', async () => {
    const { dialog } = await openReview({ fleet: { limit: 3, count: 2, tier: 'pro' } })

    expect(within(dialog).getByText(/We cannot check your fleet against this plan/)).toBeTruthy()
    expect(within(dialog).getByText(/still checked when you confirm it/)).toBeTruthy()
  })

  it('goes to the provider, not to a plan change, for a first subscription', async () => {
    const user = userEvent.setup()
    renderPicker({
      plans: catalogue(),
      overview: overviewOf({
        status: null,
        plan_key: null,
        plan_name: null,
        subscription_id: null,
        amount_minor: null,
        currency: null,
        billing_interval: null,
      }),
    })

    await user.click(within(cards()[2]!).getByRole('button', { name: 'Choose plan' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/taken to our payment provider/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Continue to payment' }))

    expect(onCheckout).toHaveBeenCalledWith('business_monthly')
    expect(backend.invoke).not.toHaveBeenCalled()
  })

  it('leaves everything as it was when the review is cancelled', async () => {
    const { user, dialog } = await openReview()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(backend.invoke).not.toHaveBeenCalled()
    expect(onCheckout).not.toHaveBeenCalled()
  })
})
