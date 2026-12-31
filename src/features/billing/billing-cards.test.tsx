import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type {
  BillingHistoryRow,
  BillingOverviewRow,
  BillingPlanRow,
  StripeSubscriptionStatus,
} from '@/types/database'

import { tierOffers } from './catalogue'
import { BillingActivityCard } from './components/BillingActivityCard'
import { BillingDocumentsCard } from './components/BillingDocumentsCard'
import { PlanComparison } from './components/PlanComparison'
import { SubscriptionCard } from './components/SubscriptionCard'
import { UsageCard } from './components/UsageCard'

/**
 * The reading half of the Billing workspace: what you have, what you are
 * using, how the plans compare, and what has happened.
 *
 * The assertions are about sentences somebody would act on. A renewal date
 * shown where a cancellation date belongs; "0 of 5 vehicles" drawn from an
 * allowance nobody read; "Not included" beside a feature on a plan whose
 * entitlements we do not hold. Each is a small untruth with a consequence.
 */

function overviewOf(over: Partial<BillingOverviewRow> = {}): BillingOverviewRow {
  return {
    access_state: 'normal',
    platform_configured: true,
    stripe_configured: true,
    catalog_configured: true,
    mode: 'test',
    has_customer: true,
    billing_email: 'owner@example.com',
    subscription_id: 'sub_1',
    status: 'active',
    plan_key: 'pro_monthly',
    plan_name: 'pro monthly',
    currency: 'usd',
    amount_minor: 11900,
    billing_interval: 'month',
    interval_count: 1,
    current_period_start: null,
    current_period_end: '2027-02-14T00:00:00.000Z',
    cancel_scheduled: false,
    cancel_effective_at: null,
    canceled_at: null,
    ended_at: null,
    trial_end: null,
    payment_failed_at: null,
    latest_invoice_status: null,
    synced_at: '2026-12-31T09:30:00.000Z',
    pending_checkout: false,
    pending_checkout_at: null,
    active_members: 4,
    active_vehicles: 12,
    ...over,
  }
}

function renderSubscription(over: Partial<BillingOverviewRow> = {}) {
  return render(<SubscriptionCard overview={overviewOf(over)} locale="en-US" timeZone="UTC" />)
}

// -----------------------------------------------------------------------------
describe('the subscription card', () => {
  it('names the plan from the ladder, not from the catalogue nickname', () => {
    renderSubscription({ plan_name: 'stater monthly', plan_key: 'starter_monthly' })

    expect(screen.getByText('Starter')).toBeTruthy()
    expect(screen.queryByText('stater monthly')).toBeNull()
  })

  it('shows the price, the cycle and the renewal date', () => {
    renderSubscription()

    expect(screen.getByText('$119.00')).toBeTruthy()
    expect(screen.getByText('per month')).toBeTruthy()
    expect(screen.getByText('Renews on')).toBeTruthy()
  })

  /*
   * "Renews on" and "cancels on" are different sentences about the same date,
   * and showing the wrong one is how somebody misses a cancellation they meant
   * to withdraw.
   */
  it('says cancels, not renews, when a cancellation is scheduled', () => {
    renderSubscription({
      cancel_scheduled: true,
      cancel_effective_at: '2027-02-14T00:00:00.000Z',
    })

    expect(screen.getByText('Cancels on')).toBeTruthy()
    expect(screen.queryByText('Renews on')).toBeNull()
    expect(screen.getByText('Cancels at period end')).toBeTruthy()
  })

  it('shows a trial as a trial', () => {
    renderSubscription({ status: 'trialing', trial_end: '2027-01-14T00:00:00.000Z' })

    expect(screen.getByText('Trial')).toBeTruthy()
    expect(screen.getByText('Trial ends')).toBeTruthy()
  })

  it('says a payment failed and will be retried, never that a card was declined', () => {
    renderSubscription({ status: 'past_due' as StripeSubscriptionStatus })

    expect(screen.getByText('Payment failed')).toBeTruthy()
    expect(screen.queryByText(/declined/i)).toBeNull()
  })

  it('carries the billing contact, and says when there is none', () => {
    renderSubscription()
    expect(screen.getByText('owner@example.com')).toBeTruthy()

    renderSubscription({ billing_email: null })
    expect(screen.getByText(/Not set\./)).toBeTruthy()
  })

  it('reads as a subscription, not a plan, when there is no subscription', () => {
    renderSubscription({ status: null, plan_key: null, plan_name: null })

    expect(screen.getByText('Subscription')).toBeTruthy()
    expect(screen.queryByText('Current plan')).toBeNull()
    expect(screen.getByText('No subscription')).toBeTruthy()
  })

  it('keeps the provider synchronisation as a footnote, not as a fact among facts', () => {
    const { container } = renderSubscription()
    const line = screen.getByText(/Last confirmed with our payment provider/)

    expect(line).toBeTruthy()
    expect(container.querySelectorAll('dt')).not.toContain(line)
  })
})

// -----------------------------------------------------------------------------
describe('the usage card', () => {
  it('measures the fleet against the ceiling the database would enforce', () => {
    render(
      <UsageCard overview={overviewOf()} vehicleLimit={{ limit: 20, count: 12, tier: 'pro' }} />,
    )

    const bar = screen.getByRole('progressbar', { name: 'Vehicles in service' })
    expect(bar.getAttribute('aria-valuenow')).toBe('12')
    expect(bar.getAttribute('aria-valuemax')).toBe('20')
    expect(bar.getAttribute('aria-valuetext')).toBe('12 vehicles of 20. 8 vehicles remaining.')
  })

  it('draws no bar for an allowance it has not read', () => {
    render(<UsageCard overview={overviewOf()} vehicleLimit={undefined} />)

    expect(screen.queryByRole('progressbar', { name: 'Vehicles in service' })).toBeNull()
    expect(screen.getByText(/We could not read your allowance/)).toBeTruthy()
  })

  it('says a fleet is over its allowance, and by how much', () => {
    render(
      <UsageCard overview={overviewOf()} vehicleLimit={{ limit: 5, count: 8, tier: 'starter' }} />,
    )

    expect(screen.getByText('8 vehicles of 5. That is 3 over your allowance.')).toBeTruthy()
  })

  it('states the team as a count with no ceiling, because nothing limits it', () => {
    render(
      <UsageCard overview={overviewOf()} vehicleLimit={{ limit: 20, count: 12, tier: 'pro' }} />,
    )

    expect(screen.getByText('4 members. Your plan does not limit this.')).toBeTruthy()
    expect(screen.queryByRole('progressbar', { name: 'Active team members' })).toBeNull()
  })

  it('says when a ceiling was set for the agency rather than by its plan', () => {
    render(
      <UsageCard
        overview={overviewOf({ plan_key: 'starter_monthly' })}
        vehicleLimit={{ limit: 12, count: 8, tier: 'starter' }}
      />,
    )

    expect(screen.getByText('Set for your agency. Starter allows 5 vehicles.')).toBeTruthy()
  })

  it('reports an entitlement it holds, and admits one it does not', () => {
    const { unmount } = render(
      <UsageCard
        overview={overviewOf({ plan_key: 'starter_monthly' })}
        vehicleLimit={{ limit: 5, count: 2, tier: 'starter' }}
      />,
    )
    expect(screen.getByText(/Not in this plan\./)).toBeTruthy()
    unmount()

    render(<UsageCard overview={overviewOf({ plan_key: null })} vehicleLimit={undefined} />)
    expect(screen.getByText('Not known without a plan.')).toBeTruthy()
  })
})

// -----------------------------------------------------------------------------
describe('the comparison', () => {
  function plan(key: string, amountMinor: number, interval: 'month' | 'year'): BillingPlanRow {
    return {
      plan_key: key,
      display_name: key,
      description: null,
      currency: 'usd',
      amount_minor: amountMinor,
      billing_interval: interval,
      interval_count: 1,
      entitlements: {},
      is_current: false,
    }
  }

  const CATALOGUE = [
    plan('starter_monthly', 5900, 'month'),
    plan('starter_yearly', 59000, 'year'),
    plan('pro_monthly', 11900, 'month'),
    plan('pro_yearly', 119000, 'year'),
    plan('business_monthly', 19900, 'month'),
    plan('business_yearly', 199000, 'year'),
  ]

  it('puts the authored allowances and both prices beside each other', () => {
    render(
      <PlanComparison
        offers={tierOffers(CATALOGUE)}
        locale="en-US"
        currentTierKey="pro"
        limitations={[]}
      />,
    )

    const monthly = screen.getByRole('row', { name: /Billed monthly/ })
    expect(within(monthly).getByText('$59.00')).toBeTruthy()
    expect(within(monthly).getByText('$199.00')).toBeTruthy()

    const booking = screen.getByRole('row', { name: /Public booking page/ })
    expect(within(booking).getAllByText('Included')).toHaveLength(2)
    expect(within(booking).getByText('Not included')).toBeTruthy()
  })

  it('marks the plan the agency is on', () => {
    render(
      <PlanComparison
        offers={tierOffers(CATALOGUE)}
        locale="en-US"
        currentTierKey="pro"
        limitations={[]}
      />,
    )

    expect(screen.getAllByText('Current')).toHaveLength(1)
  })

  it('shows a gap as a gap, never as the other cycle price', () => {
    const offers = tierOffers(CATALOGUE.filter((row) => row.plan_key !== 'starter_yearly'))
    render(
      <PlanComparison
        offers={offers}
        locale="en-US"
        currentTierKey={null}
        limitations={[{ kind: 'cadence_gap', cadence: 'yearly', tiers: ['Starter'] }]}
      />,
    )

    const yearly = screen.getByRole('row', { name: /Billed yearly/ })
    expect(within(yearly).getByText('Not sold')).toBeTruthy()
    expect(screen.getByText('Starter is not sold yearly.')).toBeTruthy()
  })

  it('says once that the rest of the product is in every plan', () => {
    render(
      <PlanComparison
        offers={tierOffers(CATALOGUE)}
        locale="en-US"
        currentTierKey={null}
        limitations={[]}
      />,
    )

    expect(screen.getByText(/Team members are not limited by any plan/)).toBeTruthy()
  })
})

// -----------------------------------------------------------------------------
describe('the invoices card', () => {
  /*
   * It opens the same portal as the page's own Manage billing button, and must
   * not share its name: two controls with one accessible name is a list of two
   * identical entries to anyone reading the page with a screen reader.
   */
  it('opens the provider portal under a name of its own', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<BillingDocumentsCard isPending={false} onOpen={onOpen} />)

    expect(screen.queryByRole('button', { name: 'Manage billing' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Open billing portal' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('says the documents are the provider’s, not a copy kept here', () => {
    render(<BillingDocumentsCard isPending={false} onOpen={() => undefined} />)
    expect(screen.getByText(/holds your billing documents/)).toBeTruthy()
  })
})

// -----------------------------------------------------------------------------
describe('the activity timeline', () => {
  const event = (over: Partial<BillingHistoryRow> = {}): BillingHistoryRow => ({
    kind: 'plan_changed',
    occurred_at: '2026-12-30T10:00:00.000Z',
    summary: 'Moved from Starter to Pro.',
    plan_key: 'pro_monthly',
    actor_label: 'Owner',
    ...over,
  })

  it('reads each event as a sentence with a time', () => {
    render(<BillingActivityCard events={[event()]} locale="en-US" timeZone="UTC" />)

    expect(screen.getByText('Plan changed')).toBeTruthy()
    expect(screen.getByText('Moved from Starter to Pro.')).toBeTruthy()
    expect(screen.getByRole('listitem').querySelector('time')?.getAttribute('dateTime')).toBe(
      '2026-12-30T10:00:00.000Z',
    )
  })

  it('says nothing has happened rather than showing an empty list', () => {
    render(<BillingActivityCard events={[]} locale="en-US" timeZone="UTC" />)

    expect(screen.getByText('Nothing has happened yet')).toBeTruthy()
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  /*
   * Re-reading the provider is the escape hatch for a webhook that did not
   * arrive. It is kept, and it is quiet: it is not one of the page's offers.
   */
  it('keeps the manual refresh as a secondary action in the header', async () => {
    const onRefresh = vi.fn()
    const user = userEvent.setup()
    render(
      <BillingActivityCard
        events={[event()]}
        locale="en-US"
        timeZone="UTC"
        onRefresh={onRefresh}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Refresh billing status' }))
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('offers no refresh where there is no provider to re-read', () => {
    render(<BillingActivityCard events={[event()]} locale="en-US" timeZone="UTC" />)
    expect(screen.queryByRole('button', { name: 'Refresh billing status' })).toBeNull()
  })
})
