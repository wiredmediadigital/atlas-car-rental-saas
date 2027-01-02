import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { SubscriptionChangeReview } from './change-review'
import { PlanChangeDialog } from './components/PlanChangeDialog'

/**
 * The review an owner reads before a subscription change is started.
 *
 * RD-UAT-008, owner UAT 2027-01-01. Two findings, both about what the dialog
 * says and offers rather than about what the server does.
 *
 *   11.1 An agency with 29 vehicles opened the review for Pro, which covers
 *        20. The warning was right and the confirm button was still enabled.
 *        The Edge Function would have refused it — and still would — but a
 *        control that is offered and then refuses teaches people that the
 *        interface is unreliable.
 *
 *   11.2 Switching Business monthly to Business yearly was announced as
 *        "Moving from Business to Business" and confirmed with "Change to
 *        Business": two sentences naming the same plan twice and never
 *        naming the thing that was changing.
 *
 * NOTHING HERE IS THE AUTHORITY. `capacity.kind === 'unknown'` still leaves
 * the button enabled, because a verdict that could not be reached is not a
 * refusal, and the server checks every change it is asked for.
 */

const review = (over: Partial<SubscriptionChangeReview> = {}): SubscriptionChangeReview => ({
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
  capacity: { kind: 'fits', limit: 20, count: 4 },
  featuresLost: [],
  featuresGained: [],
  ...over,
})

function open(value: SubscriptionChangeReview, onConfirm = vi.fn()) {
  render(
    <PlanChangeDialog
      open
      onOpenChange={vi.fn()}
      review={value}
      locale="en-US"
      mode="change"
      isPending={false}
      onConfirm={onConfirm}
    />,
  )
  return onConfirm
}

const confirmButton = () =>
  screen
    .getAllByRole('button')
    .find((button) => /^(Change to|Switch to|Continue to)/.test(button.textContent ?? ''))!

describe('a downgrade the fleet does not fit cannot be confirmed here', () => {
  const tooBig = review({
    capacity: { kind: 'exceeds', limit: 20, count: 29, surplus: 9 },
  })

  it('disables the confirm button', () => {
    open(tooBig)
    expect(confirmButton()).toBeDisabled()
  })

  it('does not call the server even if the button is pressed', async () => {
    const onConfirm = open(tooBig)
    await userEvent.click(confirmButton())
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('still says plainly why, with the agency own numbers', () => {
    open(tooBig)
    expect(screen.getByText(/Your fleet is larger than this plan allows/)).toBeInTheDocument()
    expect(screen.getByText(/you have 29/)).toBeInTheDocument()
    expect(screen.getByText(/Retire 9 to move down/)).toBeInTheDocument()
  })

  it('leaves a change the fleet does fit exactly as it was', () => {
    open(review())
    expect(confirmButton()).toBeEnabled()
  })

  /*
   * An operator-set ceiling, or a plan whose allowance this page does not
   * hold. A verdict we could not reach is not a refusal, and the server fails
   * closed when it cannot read a limit.
   */
  it('does not block a change it could not form a verdict on', () => {
    open(
      review({
        capacity: { kind: 'unknown', reason: 'Your agency has a vehicle ceiling set for it.' },
      }),
    )
    expect(confirmButton()).toBeEnabled()
  })
})

describe('changing the billing cycle is announced as a billing cycle change', () => {
  const cycle = review({
    change: 'interval',
    from: {
      label: 'Business',
      amountMinor: 9900,
      currency: 'usd',
      cadence: 'monthly',
      planKey: 'business_monthly',
    },
    to: {
      label: 'Business',
      amountMinor: 99_000,
      currency: 'usd',
      cadence: 'yearly',
      planKey: 'business_yearly',
    },
    difference: null,
    capacity: { kind: 'fits', limit: 50, count: 4 },
  })

  it('does not say it is moving from a plan to the same plan', () => {
    open(cycle)
    expect(screen.queryByText(/Moving from Business to Business/)).not.toBeInTheDocument()
  })

  it('names the two cycles and says the plan does not change', () => {
    open(cycle)
    expect(screen.getByText(/Business stays exactly as it is/)).toBeInTheDocument()
    expect(screen.getByText(/from monthly to yearly/)).toBeInTheDocument()
  })

  it('confirms with the cycle, not with the plan name', () => {
    open(cycle)
    expect(confirmButton().textContent).toBe('Switch to yearly billing')
  })

  it('still names the plan on a real plan change', () => {
    open(review())
    expect(confirmButton().textContent).toBe('Change to Pro')
    expect(screen.getByText(/Moving from Business to Pro/)).toBeInTheDocument()
  })
})
