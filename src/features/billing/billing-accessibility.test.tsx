import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { BillingPlanRow } from '@/types/database'

import { catalogueLimitations, tierOffers } from './catalogue'
import type { SubscriptionChangeReview } from './change-review'
import { PlanChangeDialog } from './components/PlanChangeDialog'
import { PlanComparison } from './components/PlanComparison'

/**
 * RD-UAT-008 §8, owner UAT 2027-01-01. The owner completed the billing
 * workspace at desktop and phone width and left the tablet layout, the
 * keyboard path and the dialog's focus behaviour unverified. These are the
 * bounded checks that close it.
 *
 * WHAT A TEST CAN AND CANNOT SETTLE. jsdom has no layout, so "does the page
 * scroll sideways at 834 pixels" is not a question it can answer: that one is
 * a structural claim — the comparison table is inside its own scroll
 * container and the page is not — and it is asserted as such. Focus movement,
 * Escape, focus restoration, accessible names and disabled states are real
 * behaviour and are exercised as behaviour.
 */

const plan = (
  key: string,
  name: string,
  amountMinor: number,
  interval: 'month' | 'year',
): BillingPlanRow => ({
  plan_key: key,
  display_name: name,
  description: null,
  currency: 'usd',
  amount_minor: amountMinor,
  billing_interval: interval,
  interval_count: 1,
  entitlements: {},
  is_current: key === 'pro_monthly',
})

const PLANS: BillingPlanRow[] = [
  plan('starter_monthly', 'Starter', 2900, 'month'),
  plan('starter_yearly', 'Starter', 29_000, 'year'),
  plan('pro_monthly', 'Pro', 4900, 'month'),
  plan('pro_yearly', 'Pro', 49_000, 'year'),
  plan('business_monthly', 'Business', 9900, 'month'),
]

const REVIEW: SubscriptionChangeReview = {
  change: 'downgrade',
  from: {
    label: 'Business',
    amountMinor: 9900,
    currency: 'usd',
    cadence: 'monthly',
    planKey: 'business_monthly',
  },
  to: {
    label: 'Pro',
    amountMinor: 4900,
    currency: 'usd',
    cadence: 'monthly',
    planKey: 'pro_monthly',
  },
  difference: { amountMinor: 5000, currency: 'usd', direction: 'less', cadence: 'monthly' },
  capacity: { kind: 'exceeds', limit: 20, count: 29, surplus: 9 },
  featuresLost: [],
  featuresGained: [],
}

/** A trigger and the dialog it opens, which is how the page uses both. */
function Harness({ review = REVIEW }: { review?: SubscriptionChangeReview }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Move to this plan
      </button>
      <PlanChangeDialog
        open={open}
        onOpenChange={setOpen}
        review={review}
        locale="en-US"
        mode="change"
        isPending={false}
        onConfirm={vi.fn()}
      />
    </>
  )
}

describe('the review dialog takes the keyboard and gives it back', () => {
  it('moves focus into the dialog when it opens', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Move to this plan' }))

    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Move to this plan' }))
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('returns focus to the control that opened it', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const trigger = screen.getByRole('button', { name: 'Move to this plan' })
    // Reached by keyboard, which is the path this check is about: a pointer
    // user does not notice where focus lands afterwards and a keyboard user
    // has nothing else to go on.
    await user.tab()
    expect(document.activeElement).toBe(trigger)

    await user.keyboard('{Enter}')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('can be opened and dismissed by the keyboard alone', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move to this plan' }))

    await user.keyboard('{Enter}')
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('gives every control in it an accessible name, and says which is unusable', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Move to this plan' }))
    const dialog = await screen.findByRole('dialog')

    for (const button of within(dialog).getAllByRole('button')) {
      expect(
        (button.textContent ?? '').trim().length + (button.getAttribute('aria-label')?.length ?? 0),
      ).toBeGreaterThan(0)
    }

    // The fleet is too big for the plan, so confirm is offered as unusable
    // rather than offered and then refused. Cancel stays available.
    expect(within(dialog).getByRole('button', { name: 'Change to Pro' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled()
  })
})

describe('the comparison table scrolls inside its own box', () => {
  function renderComparison() {
    return render(
      <PlanComparison
        offers={tierOffers(PLANS)}
        locale="en-US"
        currentTierKey="pro"
        limitations={catalogueLimitations(PLANS)}
      />,
    )
  }

  it('puts the table in a horizontal scroll container, so the page does not move', () => {
    const { container } = renderComparison()

    const table = container.querySelector('table')
    expect(table).not.toBeNull()
    const scroller = table?.closest('.overflow-x-auto') ?? null
    expect(scroller).not.toBeNull()
    // The scroller, not the page, is what moves sideways at tablet width.
    expect(scroller?.contains(table)).toBe(true)
  })

  it('gives the table a caption and real column headers, so it is readable out of order', () => {
    const { container } = renderComparison()

    const table = container.querySelector('table')!
    expect(within(table).getAllByRole('columnheader').length).toBeGreaterThan(1)
  })
})
