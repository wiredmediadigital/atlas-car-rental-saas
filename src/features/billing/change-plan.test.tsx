import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  WorkspaceContext,
  type WorkspaceContextValue,
} from '@/features/workspace/workspace-context'
import type { BillingOverviewRow, BillingPlanRow, OrgRole } from '@/types/database'

import { vehicleKeys } from '@/features/vehicles/queries'

import { changePlan } from './api'
import { PlanPicker } from './components/PlanPicker'
import { useBillingOverview, useBillingPlans } from './queries'

const backend = vi.hoisted(
  (): { overview: unknown; plans: unknown; invoke: ReturnType<typeof vi.fn> } => ({
    overview: undefined,
    plans: undefined,
    invoke: vi.fn(),
  }),
)

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    rpc: (name: string) =>
      Promise.resolve({
        data: name === 'billing_overview' ? [backend.overview] : backend.plans,
        error: null,
      }),
    functions: { invoke: backend.invoke },
  }),
}))

const SERVER_SENTENCE = 'You have 12 vehicles and the Starter plan covers 5. Archive 7 vehicles.'

function plan(
  key: string,
  name: string,
  isCurrent: boolean,
  amountMinor = 4900,
  interval: 'month' | 'year' = 'month',
): BillingPlanRow {
  return {
    plan_key: key,
    display_name: name,
    description: null,
    currency: 'usd',
    amount_minor: amountMinor,
    billing_interval: interval,
    interval_count: 1,
    entitlements: {},
    is_current: isCurrent,
  }
}

function plansWithCurrent(current: string): BillingPlanRow[] {
  return [
    plan('starter_monthly', 'Starter', current === 'starter_monthly'),
    plan('pro_monthly', 'Pro', current === 'pro_monthly'),
    plan('business_monthly', 'Business', current === 'business_monthly'),
  ]
}

/** The real catalogue shape: three tiers, each sold on both cycles. */
function bothCycles(current: string): BillingPlanRow[] {
  return [
    plan('starter_monthly', 'stater monthly', current === 'starter_monthly', 5900),
    plan('starter_yearly', 'Starter Yearly', current === 'starter_yearly', 59000, 'year'),
    plan('pro_monthly', 'pro monthly', current === 'pro_monthly', 11900),
    plan('pro_yearly', 'Pro Yearly', current === 'pro_yearly', 119000, 'year'),
    plan('business_monthly', 'Business monthly', current === 'business_monthly', 19900),
    plan('business_yearly', 'Business Yearly', current === 'business_yearly', 199000, 'year'),
  ]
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
    plan_name: 'Pro',
    currency: 'usd',
    amount_minor: 4900,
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
    active_members: 3,
    active_vehicles: 12,
    ...over,
  }
}

function refusal(category: string, message: string, detail?: Record<string, unknown>) {
  return {
    data: null,
    error: {
      context: new Response(JSON.stringify({ ok: false, error: { category, message, detail } }), {
        status: 409,
      }),
    },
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
let client: QueryClient

/*
 * What the page has been told about the fleet, which decides whether the
 * review can form a verdict at all.
 *
 * It is a variable rather than a literal because RD-UAT-008 made the
 * difference matter: where the review can see for itself that the fleet does
 * not fit, it now disables its own confirm button rather than offering a move
 * the server is certain to refuse. The server refusal path below is therefore
 * reached the way it is reached in life -- an agency whose ceiling was set for
 * it rather than by its plan, where the client has no verdict to form and the
 * server is the only authority. See `capacityOf`.
 */
const FLEET_FITS = { limit: 20, count: 12, tier: 'pro' }
/** An operator-set ceiling: not the plan's number, so the review defers. */
const CEILING_SET_FOR_THE_AGENCY = { limit: 7, count: 4, tier: 'pro' }
let vehicleLimit: { limit: number; count: number; tier: string } = FLEET_FITS

/** Mirrors how the Billing page feeds the picker: the real queries, the real picker. */
function Harness() {
  const overview = useBillingOverview()
  const plans = useBillingPlans()
  if (!overview.data || !plans.data) return <p>loading</p>
  return (
    <PlanPicker
      plans={plans.data}
      overview={overview.data}
      vehicleLimit={vehicleLimit}
      locale="en-US"
      checkoutBusyKey={null}
      onCheckout={onCheckout}
    />
  )
}

async function renderAs(role: OrgRole) {
  render(
    <QueryClientProvider client={client}>
      <WorkspaceContext.Provider value={workspace(role)}>
        <Harness />
      </WorkspaceContext.Provider>
    </QueryClientProvider>,
  )
  await screen.findByText('Business')
}

function card(name: string): HTMLElement {
  return screen.getByText(name).closest('li') as HTMLElement
}

/**
 * Choosing a plan is TWO steps now, and that is the point of the review: the
 * card offers the plan, the dialog states what it costs and what it allows,
 * and only the dialog's button starts anything. Every test here goes through
 * both, because a test that could reach `change_plan` without the review would
 * not be testing what the page does.
 */
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  tier: string,
  action: string | RegExp,
): Promise<void> {
  await user.click(within(card(tier)).getByRole('button', { name: action }))
  const dialog = await screen.findByRole('dialog')
  await user.click(
    within(dialog).getByRole('button', {
      name: /^(Change to|Switch to|Continue to payment)/,
    }),
  )
}

function bodyOf(call: unknown[]): Record<string, unknown> {
  return (call[1] as { body: Record<string, unknown> }).body
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  backend.overview = overviewOf()
  backend.plans = plansWithCurrent('pro_monthly')
  backend.invoke.mockReset()
  backend.invoke.mockResolvedValue({ data: { ok: true }, error: null })
  onCheckout.mockReset()
  vehicleLimit = FLEET_FITS
})

describe('changing tier from the Billing page', () => {
  /*
   * The Vehicles page caches its counter under the fleet keys with a 30s
   * staleTime. Invalidating only the billing subtree left an owner who had just
   * upgraded looking at "5 of 5", the at-limit notice and no Add button for half
   * a minute -- on a plan that now covers 50.
   */
  it('refreshes the fleet limit as well as billing', async () => {
    const user = userEvent.setup()
    client.setQueryData(vehicleKeys.limit('org-1'), { limit: 5, count: 5, tier: 'starter' })
    await renderAs('owner')

    await choose(user, 'Business', 'Upgrade to this plan')

    await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(client.getQueryState(vehicleKeys.limit('org-1'))?.isInvalidated).toBe(true),
    )
  })

  it('offers a higher tier to an owner, and changes the plan in place', async () => {
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Business', 'Upgrade to this plan')

    await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(1))
    expect(bodyOf(backend.invoke.mock.calls[0]!)).toMatchObject({
      action: 'change_plan',
      organizationId: 'org-1',
      planKey: 'business_monthly',
    })
    // A subscribed agency is never sent to Checkout.
    expect(onCheckout).not.toHaveBeenCalled()
  })

  /*
   * The catalogue sells each tier twice, monthly and yearly, and the page shows
   * three cards and a cycle switch rather than six cards. A change of cycle is
   * still a plan change at the server: the same call, a different plan key.
   */
  it('changes to the same tier on the other cycle, and calls it a cycle change', async () => {
    backend.plans = bothCycles('pro_monthly')
    const user = userEvent.setup()
    await renderAs('owner')

    await user.click(screen.getByRole('button', { name: /Yearly/ }))

    // RD-UAT-008: the review used to announce this as "Moving from Pro to Pro"
    // and confirm it with "Change to Pro", naming the same plan twice and never
    // naming the thing that was changing.
    await user.click(within(card('Pro')).getByRole('button', { name: 'Switch billing cycle' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Pro stays exactly as it is/)).toBeTruthy()
    expect(within(dialog).queryByText(/Moving from Pro to Pro/)).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Switch to yearly billing' }))

    await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(1))
    expect(bodyOf(backend.invoke.mock.calls[0]!)).toMatchObject({
      action: 'change_plan',
      planKey: 'pro_yearly',
    })
  })

  it('does not offer any tier change to a staff member', async () => {
    await renderAs('staff')
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('does not offer any tier change to an admin, because billing.manage is owner-only', async () => {
    await renderAs('admin')
    expect(screen.queryAllByRole('button')).toEqual([])
    // The plans are still shown: only the control is withheld.
    expect(screen.getByText('Business')).toBeTruthy()
  })

  it('does not offer any tier change to a manager', async () => {
    await renderAs('manager')
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('shows the current tier as current, not as an option', async () => {
    await renderAs('owner')

    const current = card('Pro')
    expect(within(current).getByText('Current')).toBeTruthy()
    const button = within(current).getByRole('button', { name: 'Current plan' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(within(current).queryByRole('button', { name: /to this plan/ })).toBeNull()
    expect(screen.getAllByText('Current')).toHaveLength(1)
  })

  it('goes to Checkout, not to a plan change, when there is no live subscription', async () => {
    backend.overview = overviewOf({ status: null, plan_key: null, subscription_id: null })
    backend.plans = plansWithCurrent('none')
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Business', 'Choose plan')

    expect(onCheckout).toHaveBeenCalledWith('business_monthly')
    expect(backend.invoke).not.toHaveBeenCalled()
  })
})

describe('when the server refuses', () => {
  /*
   * RD-UAT-008. These tests are about what the page SAYS when the server
   * refuses, and they must keep being about that. They used to reach the
   * server by asking for a downgrade the client could see would not fit --
   * which the review now stops before it is sent, so that route no longer
   * reaches the server at all.
   *
   * The route that does, and that matters most, is an agency whose vehicle
   * ceiling was set for it rather than by its plan: the review says it cannot
   * form a verdict, leaves the button enabled, and the server decides. The
   * race is the other one -- a fleet that grew between the read and the
   * confirm -- and the last test in this block is exactly that.
   *
   * NOTHING IS WEAKENED. Every assertion below is the one that was there.
   */
  beforeEach(() => {
    vehicleLimit = CEILING_SET_FOR_THE_AGENCY
  })

  it('shows the gap when a downgrade is refused, in the client wording', async () => {
    backend.invoke.mockResolvedValue(
      refusal('over_target_limit', SERVER_SENTENCE, { limit: 5, count: 12, tier: 'starter' }),
    )
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Starter', 'Move to this plan')

    expect(
      await screen.findByText('Starter covers 5 vehicles. You have 12. Retire 7 to move down.'),
    ).toBeTruthy()
    // One source for the sentence: the server's own wording is not displayed.
    expect(screen.queryByText(SERVER_SENTENCE)).toBeNull()
  })

  it("states the server's numbers when a per-agency override is what refused", async () => {
    // Starter authors 5 and the page was told 12 vehicles, but the server compared
    // 4 against an override of 3. Computing from the authored tier would say
    // "covers 5 ... You have 12 ... Retire 7", or worse a negative number.
    backend.invoke.mockResolvedValue(
      refusal('over_target_limit', SERVER_SENTENCE, { limit: 3, count: 4, tier: 'starter' }),
    )
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Starter', 'Move to this plan')

    expect(
      await screen.findByText('Starter covers 3 vehicles. You have 4. Retire 1 to move down.'),
    ).toBeTruthy()
    expect(screen.queryByText(/covers 5/)).toBeNull()
    expect(screen.queryByText(/Retire 7/)).toBeNull()
    expect(screen.queryByText(/Retire -/)).toBeNull()
  })

  it('falls back to the server message, computing nothing, when the numbers are absent', async () => {
    backend.invoke.mockResolvedValue(refusal('over_target_limit', SERVER_SENTENCE))
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Starter', 'Move to this plan')

    expect(await screen.findByText(SERVER_SENTENCE)).toBeTruthy()
    expect(screen.queryByText(/Retire 7/)).toBeNull()
  })

  it('retires a refusal when the overview changes underneath it', async () => {
    backend.invoke.mockResolvedValue(
      refusal('over_target_limit', SERVER_SENTENCE, { limit: 5, count: 12, tier: 'starter' }),
    )
    const user = userEvent.setup()
    await renderAs('owner')
    await choose(user, 'Starter', 'Move to this plan')
    await screen.findByText(/Retire 7 to move down/)

    // The fleet shrinks; the next read differs.
    backend.overview = overviewOf({ active_vehicles: 5 })
    await client.invalidateQueries()

    await waitFor(() => expect(screen.queryByText(/Retire 7 to move down/)).toBeNull())
  })

  it('still shows a refusal that arrives after the overview changed underneath the request', async () => {
    let refuse: (value: unknown) => void = () => undefined
    backend.invoke.mockReturnValue(
      new Promise((resolve) => {
        refuse = resolve
      }),
    )
    const user = userEvent.setup()
    await renderAs('owner')
    await choose(user, 'Starter', 'Move to this plan')
    await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(1))

    // The page refetches (a refocus, say) while the request is in flight, and the
    // fleet has changed.
    backend.overview = overviewOf({ active_vehicles: 13 })
    await client.invalidateQueries()
    await waitFor(() =>
      expect(
        (client.getQueriesData<BillingOverviewRow>({ queryKey: ['organization'] }) ?? [])
          .map(([, data]) => data)
          .some((data) => data?.active_vehicles === 13),
      ).toBe(true),
    )

    refuse(refusal('over_target_limit', SERVER_SENTENCE, { limit: 5, count: 13, tier: 'starter' }))

    expect(
      await screen.findByText('Starter covers 5 vehicles. You have 13. Retire 8 to move down.'),
    ).toBeTruthy()
  })

  it('treats an unchangeable subscription as a support matter, not the agency fault', async () => {
    backend.invoke.mockResolvedValue(
      refusal('plan_change_unavailable', 'This plan cannot be changed here right now.'),
    )
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Business', 'Upgrade to this plan')

    const message = await screen.findByText(/can't change this plan automatically/)
    expect(message.textContent).toContain('help@pevvy.io')
    expect(screen.queryByText(/Retire/)).toBeNull()
  })

  it('says so when there is no subscription left to change', async () => {
    backend.invoke.mockResolvedValue(refusal('no_subscription', 'x'))
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Business', 'Upgrade to this plan')

    expect(await screen.findByText(/no active subscription to change/i)).toBeTruthy()
  })
})

describe('after a change is accepted', () => {
  it('says the change is being applied, not that it failed, until the row catches up', async () => {
    const user = userEvent.setup()
    await renderAs('owner')

    await choose(user, 'Business', 'Upgrade to this plan')

    expect(await screen.findByText(/being applied/i)).toBeTruthy()
    // The escape if the webhook never lands.
    expect(screen.getByText(/Refresh billing status/)).toBeTruthy()
    // The pre-change tier is not presented as the current one, and nothing reads as failure.
    expect(screen.queryByText('Current')).toBeNull()
    expect(within(card('Business')).getByText('Applying')).toBeTruthy()
    expect(screen.queryByText(/could not be changed/i)).toBeNull()

    // The webhook lands: the next read names the new tier.
    backend.overview = overviewOf({ plan_key: 'business_monthly' })
    backend.plans = plansWithCurrent('business_monthly')
    await client.invalidateQueries()

    await waitFor(() => expect(screen.queryByText(/being applied/i)).toBeNull())
    expect(within(card('Business')).getByText('Current')).toBeTruthy()
  })
})

describe('the attempt token', () => {
  it('is fresh on every call, so a change back to an earlier tier is not swallowed', async () => {
    backend.invoke.mockResolvedValue({ data: { ok: true }, error: null })

    await changePlan('org-1', 'starter_monthly')
    await changePlan('org-1', 'pro_monthly')
    await changePlan('org-1', 'starter_monthly')

    const attempts = backend.invoke.mock.calls.map((call) => bodyOf(call)['attempt'])
    for (const attempt of attempts) {
      expect(typeof attempt).toBe('string')
      expect((attempt as string).length).toBeGreaterThan(0)
    }
    expect(new Set(attempts).size).toBe(3)
  })
})
