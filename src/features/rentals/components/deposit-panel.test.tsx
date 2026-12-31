import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { DepositRelease } from '@/types/database'

import { EMPTY_DEPOSIT_POSITION, type DepositPosition } from '../deposits'

import { DepositPanel } from './DepositPanel'

const position = (over: Partial<DepositPosition> = {}): DepositPosition => ({
  ...EMPTY_DEPOSIT_POSITION,
  ...over,
})

function release(over: Partial<DepositRelease> = {}): DepositRelease {
  return {
    id: 'release-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    amount_minor: 12_000,
    currency: 'EUR',
    reason: 'Agreed at return',
    authorized_at: '2026-11-28T10:00:00Z',
    authorized_by: 'user-1',
    settled_payment_id: null,
    settled_at: null,
    settled_minor: 0,
    cancelled_at: null,
    cancelled_by: null,
    cancel_reason: null,
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
    ...over,
  }
}

const panel = (props: Partial<React.ComponentProps<typeof DepositPanel>> = {}) =>
  render(
    <DepositPanel
      currency="EUR"
      locale="en-IE"
      timeZone="Europe/Dublin"
      position={position()}
      releases={[]}
      {...props}
    />,
  )

describe('DepositPanel', () => {
  /*
   * W2-F01. This used to read "No deposit is required on this rental, and none
   * has been taken", which was also what a rental whose requirement a manager
   * had deliberately waived said. The panel distinguishes the two now, so the
   * assertion has to say which one it means.
   */
  it('says plainly when a deposit was never required, and that none has been taken', () => {
    panel()
    expect(screen.getByText(/no deposit required/i)).toBeInTheDocument()
    expect(screen.getByText(/has never required a deposit/i)).toBeInTheDocument()
    expect(screen.getByText(/no deposit money has been taken/i)).toBeInTheDocument()
  })

  it('shows requirement adjustment only when the parent grants the manager action', () => {
    const onAdjustRequirement = vi.fn()
    panel({ onAdjustRequirement })
    expect(screen.getByRole('button', { name: /set requirement/i })).toBeInTheDocument()
  })

  it('shows the five kinds of money separately', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 12_000,
        refunded_minor: 3_000,
        held_minor: 5_000,
        available_minor: 5_000,
        settlement: 'partially_settled',
      }),
    })

    expect(screen.getByText('Required')).toBeInTheDocument()
    // RC-UAT-009: the cumulative totals say so, because the badge above them
    // now reports the current position and the two must not be confused.
    expect(screen.getByText('Collected in total')).toBeInTheDocument()
    expect(screen.getByText('Applied to charges')).toBeInTheDocument()
    expect(screen.getByText('Refunded in total')).toBeInTheDocument()
    expect(screen.getByText('Held')).toBeInTheDocument()
  })

  it('does not call an applied deposit a refund', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 12_000,
        held_minor: 8_000,
        available_minor: 8_000,
        settlement: 'partially_applied',
      }),
    })

    // The money went to charges, not back to the customer, and the panel says so.
    expect(screen.getByText(/was used to settle charges/i)).toBeInTheDocument()
    expect(screen.getByText(/that is not a refund/i)).toBeInTheDocument()
  })

  it('shows what is still to collect, and only when there is some', () => {
    const { unmount } = panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 8_000,
        held_minor: 8_000,
        outstanding_minor: 12_000,
        available_minor: 8_000,
        settlement: 'partially_collected',
      }),
    })
    expect(screen.getByText('Still to collect')).toBeInTheDocument()
    unmount()

    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 20_000,
        available_minor: 20_000,
        settlement: 'held',
      }),
    })
    expect(screen.queryByText('Still to collect')).not.toBeInTheDocument()
  })

  it('does not ask for the deposit again after it was refunded on purpose', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 20_000,
        held_minor: 0,
        outstanding_minor: 0,
        settlement: 'fully_refunded',
      }),
    })
    // The old interface measured against held, so it would have shown 20,000
    // still to collect here.
    expect(screen.queryByText('Still to collect')).not.toBeInTheDocument()
    expect(screen.getByText(/refunded in full/i)).toBeInTheDocument()
  })

  it('separates authorized-but-unpaid from money already returned', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 20_000,
        release_pending_minor: 12_000,
        available_minor: 8_000,
        settlement: 'release_pending',
      }),
      releases: [release()],
    })

    expect(screen.getByText('Authorized to return')).toBeInTheDocument()
    expect(screen.getByText(/has not been paid yet/i)).toBeInTheDocument()
    expect(screen.getByText(/awaiting payment/i)).toBeInTheDocument()
    // Still held, and the panel says what is actually usable.
    expect(screen.getByText(/is available to use/i)).toBeInTheDocument()
  })

  it('does not list a release that has already been paid', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 12_000,
        held_minor: 8_000,
        available_minor: 8_000,
        settlement: 'partially_refunded',
      }),
      releases: [release({ settled_at: '2026-11-28T12:00:00Z', settled_payment_id: 'payment-9' })],
    })
    expect(screen.queryByText(/awaiting payment/i)).not.toBeInTheDocument()
  })

  it('does not list a cancelled authorization', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 20_000,
        available_minor: 20_000,
        settlement: 'held',
      }),
      releases: [release({ cancelled_at: '2026-11-28T12:00:00Z' })],
    })
    expect(screen.queryByText(/awaiting payment/i)).not.toBeInTheDocument()
  })

  it('shows the settlement as words, not a database label', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 20_000,
        settlement: 'fully_applied',
      }),
    })
    expect(screen.getByText('Applied in full')).toBeInTheDocument()
    expect(screen.queryByText(/fully_applied/)).not.toBeInTheDocument()
  })
})

/*
 * The layout contract, asserted structurally.
 *
 * This is NOT visual verification and is not offered as such: jsdom has no
 * layout engine, so nothing here proves how the panel looks. What it does
 * prove is that the classes which keep long money strings and long reasons
 * from overflowing a narrow screen are present, and that they stay present.
 */
describe('DepositPanel layout contract', () => {
  const full = position({
    required_minor: 2_000_000,
    collected_minor: 2_000_000,
    applied_minor: 1_250_000,
    refunded_minor: 300_000,
    held_minor: 450_000,
    outstanding_minor: 0,
    release_pending_minor: 200_000,
    available_minor: 250_000,
    settlement: 'partially_settled',
  })

  it('stacks on a phone and widens on larger screens', () => {
    const { container } = panel({ position: full })
    const grid = container.querySelector('dl')
    // One column by default; two from sm; three from lg.
    expect(grid?.className).toContain('sm:grid-cols-2')
    expect(grid?.className).toContain('lg:grid-cols-3')
    // Unprefixed, i.e. applying at every width. sm:grid-cols-2 is fine.
    expect(grid?.className.split(' ')).not.toContain('grid-cols-2')
    expect(grid?.className.split(' ')).not.toContain('grid-cols-3')
  })

  it('lets long money strings truncate rather than push the layout wide', () => {
    const { container } = panel({ position: full })
    const values = container.querySelectorAll('dd')
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(value.className).toContain('truncate')
      expect(value.parentElement?.className).toContain('min-w-0')
    }
  })

  it('wraps a long release reason instead of overflowing', () => {
    const { container } = panel({
      position: full,
      releases: [
        release({
          reason:
            'Agreed at return after inspection of the nearside panel and the replacement of the wing mirror glass',
        }),
      ],
    })
    const item = container.querySelector('li')
    expect(item?.className).toContain('flex-wrap')
  })

  it('carries no fixed pixel width anywhere', () => {
    const { container } = panel({ position: full })
    expect(container.innerHTML).not.toMatch(/\bw-\[\d+px\]/)
    expect(container.innerHTML).not.toMatch(/style="[^"]*width:\s*\d+px/)
  })
})

/*
 * Owner acceptance scenario 2.
 *
 * A $200 deposit, $100 collected, $100 still to collect — and no route to the
 * second $100. The old "Take deposit" lived in the Money section behind an
 * either/or that replaced it with "Return deposit" the moment anything was
 * held, so a deposit taken in two parts stranded itself.
 *
 * These drive the real panel.
 */
describe('collecting the rest of a deposit — acceptance scenario 2', () => {
  const partiallyCollected = position({
    required_minor: 20_000,
    collected_minor: 10_000,
    held_minor: 10_000,
    outstanding_minor: 10_000,
    available_minor: 10_000,
    settlement: 'partially_collected',
  })

  it('offers a collect action after a partial collection', () => {
    const onCollect = vi.fn()
    panel({ position: partiallyCollected, onCollect })
    expect(screen.getByRole('button', { name: /collect/i })).toBeInTheDocument()
  })

  it('names the amount still to collect on the button', () => {
    panel({ position: partiallyCollected, onCollect: vi.fn() })
    // The authoritative outstanding figure, not the held balance.
    expect(screen.getByRole('button', { name: /collect\s*€?100\.00/i })).toBeInTheDocument()
  })

  it('calls back so the page can open the payment dialog with the deposit intent', async () => {
    const onCollect = vi.fn()
    panel({ position: partiallyCollected, onCollect })
    await userEvent.click(screen.getByRole('button', { name: /collect/i }))
    expect(onCollect).toHaveBeenCalledTimes(1)
  })

  it('still offers collection to a user who may not apply or refund', () => {
    // Collection is open to staff; the rest asks for manager.
    panel({ position: partiallyCollected, onCollect: vi.fn(), canManageDeposits: false })
    expect(screen.getByRole('button', { name: /collect/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /apply to a charge/i })).not.toBeInTheDocument()
  })

  it('offers collection on a rental with no agreed deposit, which is legitimate', () => {
    panel({ position: position(), onCollect: vi.fn() })
    expect(screen.getByRole('button', { name: /collect deposit/i })).toBeInTheDocument()
  })

  it('does not suggest recollection once the deposit was refunded on purpose', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 20_000,
        outstanding_minor: 0,
        settlement: 'fully_refunded',
      }),
      onCollect: vi.fn(),
    })
    // The button stays available -- a further collection can be legitimate --
    // but it must not name an amount, because nothing is outstanding.
    expect(screen.getByRole('button', { name: /^collect deposit$/i })).toBeInTheDocument()
    expect(screen.queryByText('Still to collect')).not.toBeInTheDocument()
  })

  it('does not suggest recollection once the deposit was applied to charges', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 20_000,
        outstanding_minor: 0,
        settlement: 'fully_applied',
      }),
      onCollect: vi.fn(),
    })
    expect(screen.getByRole('button', { name: /^collect deposit$/i })).toBeInTheDocument()
    expect(screen.queryByText('Still to collect')).not.toBeInTheDocument()
  })
})

describe('the other deposit actions are reachable', () => {
  const held = position({
    required_minor: 20_000,
    collected_minor: 20_000,
    held_minor: 20_000,
    available_minor: 20_000,
    settlement: 'held',
  })

  it('offers apply, authorize and refund to a manager with funds and a charge', () => {
    panel({
      position: held,
      canManageDeposits: true,
      hasOutstandingCharges: true,
      onApply: vi.fn(),
      onAuthorizeRelease: vi.fn(),
      onRecordRefund: vi.fn(),
    })
    expect(screen.getByRole('button', { name: /apply to a charge/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /authorize return/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /record refund/i })).toBeInTheDocument()
  })

  it('hides apply when there is no charge to settle', () => {
    panel({
      position: held,
      canManageDeposits: true,
      hasOutstandingCharges: false,
      onApply: vi.fn(),
    })
    expect(screen.queryByRole('button', { name: /apply to a charge/i })).not.toBeInTheDocument()
  })

  it('hides every manager action from a non-manager', () => {
    panel({
      position: held,
      canManageDeposits: false,
      hasOutstandingCharges: true,
      onApply: vi.fn(),
      onAuthorizeRelease: vi.fn(),
      onRecordRefund: vi.fn(),
    })
    expect(screen.queryByRole('button', { name: /apply to a charge/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /authorize return/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /record refund/i })).not.toBeInTheDocument()
  })

  it('lets a manager cancel a pending authorization from its own row', async () => {
    const onCancelRelease = vi.fn()
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        held_minor: 20_000,
        release_pending_minor: 12_000,
        available_minor: 8_000,
        settlement: 'release_pending',
      }),
      releases: [release()],
      canManageDeposits: true,
      onCancelRelease,
    })
    await userEvent.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(onCancelRelease).toHaveBeenCalledWith('release-1')
  })
})

/*
 * Owner acceptance scenario 6, and the scenario 5 observation with it.
 *
 * The panel listed only OPEN authorizations, so a cancelled or paid one
 * vanished from the history — leaving it unable to explain where the money
 * went.
 */
describe('authorization history — every authorization, not only the open ones', () => {
  const held = position({
    required_minor: 20_000,
    collected_minor: 20_000,
    held_minor: 15_000,
    refunded_minor: 5_000,
    available_minor: 15_000,
    settlement: 'partially_refunded',
  })

  it('shows a paid authorization, marked paid', () => {
    panel({
      position: held,
      releases: [
        release({
          id: 'paid-1',
          amount_minor: 5_000,
          settled_at: '2026-11-28T12:00:00Z',
          settled_payment_id: 'payment-9',
        }),
      ],
    })
    expect(screen.getByText('Authorized returns')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
  })

  it('shows a cancelled authorization, marked cancelled, with its reason', () => {
    panel({
      position: held,
      releases: [
        release({
          id: 'cancelled-1',
          amount_minor: 3_000,
          cancelled_at: '2026-11-28T12:00:00Z',
          cancel_reason: 'Customer changed their mind',
        }),
      ],
    })
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText(/customer changed their mind/i)).toBeInTheDocument()
  })

  it('offers Cancel only on an authorization still awaiting payment', () => {
    panel({
      position: held,
      canManageDeposits: true,
      onCancelRelease: vi.fn(),
      releases: [
        release({ id: 'open-1', amount_minor: 5_000 }),
        release({ id: 'paid-1', amount_minor: 2_000, settled_at: '2026-11-28T12:00:00Z' }),
        release({ id: 'cancelled-1', amount_minor: 1_000, cancelled_at: '2026-11-28T12:00:00Z' }),
      ],
    })
    // Three listed, one cancellable.
    expect(screen.getByText('Awaiting payment')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^cancel$/i })).toHaveLength(1)
  })

  /*
   * RC-UAT-010. The owner authorized $200, refunded $80, and the history
   * accused the authorization of being unpayable while every other figure on
   * the panel read $120 correctly.
   */
  it('shows a partly drawn authorization as partially paid, with its remainder', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 8_000,
        held_minor: 12_000,
        release_pending_minor: 12_000,
        available_minor: 0,
        settlement: 'release_pending',
      }),
      canManageDeposits: true,
      releases: [release({ amount_minor: 20_000, settled_minor: 8_000 })],
    })

    expect(screen.getByText('Partially paid')).toBeInTheDocument()
    expect(screen.getByText(/originally authorized/i)).toBeInTheDocument()
    expect(screen.getByText(/refunded against this authorization/i)).toBeInTheDocument()
    expect(screen.getByText(/remaining authorized/i)).toBeInTheDocument()
  })

  it('does not warn that a fully funded remainder cannot be paid', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 8_000,
        held_minor: 12_000,
        release_pending_minor: 12_000,
        available_minor: 0,
        settlement: 'release_pending',
      }),
      canManageDeposits: true,
      releases: [release({ amount_minor: 20_000, settled_minor: 8_000 })],
    })

    expect(screen.queryByText(/cannot be paid/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/no longer holds this money/i)).not.toBeInTheDocument()
  })

  it('still warns when the remainder genuinely exceeds what is held', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        refunded_minor: 8_000,
        applied_minor: 10_000,
        held_minor: 2_000,
        release_pending_minor: 12_000,
        available_minor: 0,
        settlement: 'release_pending',
      }),
      canManageDeposits: true,
      releases: [release({ amount_minor: 20_000, settled_minor: 8_000 })],
    })

    expect(screen.getByText(/cannot be paid in full/i)).toBeInTheDocument()
  })

  it('still offers Record refund while an authorization awaits payment', () => {
    /*
     * This is the route that must reach the settlement path rather than the
     * ordinary refund. The panel's job is to keep offering it; the page
     * decides which dialog opens.
     */
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 15_000,
        held_minor: 5_000,
        release_pending_minor: 5_000,
        available_minor: 0,
        settlement: 'release_pending',
      }),
      canManageDeposits: true,
      onRecordRefund: vi.fn(),
      releases: [release({ amount_minor: 5_000 })],
    })
    expect(screen.getByRole('button', { name: /record refund/i })).toBeInTheDocument()
  })

  it('disables Record refund when there is nothing left to return', () => {
    panel({
      position: position({
        required_minor: 20_000,
        collected_minor: 20_000,
        applied_minor: 20_000,
        held_minor: 0,
        available_minor: 0,
        settlement: 'fully_applied',
      }),
      canManageDeposits: true,
      onRecordRefund: vi.fn(),
    })
    const button = screen.getByRole('button', { name: /record refund/i })
    expect(button).toBeDisabled()
    expect(
      screen.getByText('There is no deposit money left to return on this rental.'),
    ).toBeInTheDocument()
  })

  it('disables Record refund and names the prerequisite when nothing is authorized', () => {
    /*
     * RC-UAT-008 as the owner met it: $500 held, no authorization, and a
     * working Record refund. The control stays visible and says what has to
     * happen first, because a button that simply vanishes teaches nobody the
     * sequence.
     */
    panel({
      position: position({
        required_minor: 50_000,
        collected_minor: 50_000,
        held_minor: 50_000,
        available_minor: 50_000,
        settlement: 'held',
      }),
      canManageDeposits: true,
      onRecordRefund: vi.fn(),
    })
    const button = screen.getByRole('button', { name: /record refund/i })
    expect(button).toBeDisabled()
    expect(screen.getByText(/authorize the return of these funds first/i)).toBeInTheDocument()
  })
})

/*
 * The authorization history, after owner acceptance scenario 6.
 *
 * The panel used to list only OPEN authorizations, so a cancelled or a paid
 * one simply vanished -- and what happened to a customer's money is exactly
 * what a history is for.
 */
describe('the authorization history', () => {
  const settled = release({
    id: 'release-paid',
    amount_minor: 5_000,
    reason: 'Agreed at return',
    settled_at: '2026-11-28T16:30:00Z',
    settled_payment_id: 'payment-9',
  })

  const cancelled = release({
    id: 'release-cancelled',
    amount_minor: 3_000,
    cancelled_at: '2026-11-28T17:00:00Z',
    cancelled_by: 'user-2',
    cancel_reason: 'Customer changed their mind',
  })

  it('shows a paid authorization rather than hiding it', () => {
    panel({ position: position({ collected_minor: 20_000 }), releases: [settled] })
    expect(screen.getByText('Paid')).toBeInTheDocument()
  })

  it('shows a cancelled authorization, with the reason it was cancelled', () => {
    panel({ position: position({ collected_minor: 20_000 }), releases: [cancelled] })
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText(/changed their mind/i)).toBeInTheDocument()
  })

  it('names who authorized it, when the name is known', () => {
    panel({
      position: position({ collected_minor: 20_000, held_minor: 12_000 }),
      releases: [release()],
      actorNames: new Map([['user-1', 'Aoife Byrne']]),
    })
    expect(screen.getByText(/authorized .* by Aoife Byrne/i)).toBeInTheDocument()
  })

  it('leaves the id out rather than printing it when no name is known', () => {
    panel({
      position: position({ collected_minor: 20_000, held_minor: 12_000 }),
      releases: [release()],
    })
    expect(screen.queryByText(/user-1/)).not.toBeInTheDocument()
  })

  it('names who cancelled it too', () => {
    panel({
      position: position({ collected_minor: 20_000 }),
      releases: [cancelled],
      actorNames: new Map([
        ['user-1', 'Aoife Byrne'],
        ['user-2', 'Diarmuid Walsh'],
      ]),
    })
    expect(screen.getByText(/cancelled .* by Diarmuid Walsh/i)).toBeInTheDocument()
  })

  it('offers Cancel only on an authorization that is still open', () => {
    panel({
      position: position({ collected_minor: 20_000, held_minor: 12_000 }),
      releases: [settled, cancelled],
      canManageDeposits: true,
      onCancelRelease: vi.fn(),
    })
    expect(screen.queryByRole('button', { name: /^cancel$/i })).not.toBeInTheDocument()
  })
})

/*
 * The other end of the scenario 6 defect. The refund went out while an
 * authorization stood, so the authorization outlived the money it promised.
 * The deposit is empty and the promise cannot be kept from it.
 */
describe('an authorization the deposit can no longer pay', () => {
  const stranded = position({
    required_minor: 20_000,
    collected_minor: 20_000,
    applied_minor: 15_000,
    refunded_minor: 5_000,
    held_minor: 0,
    release_pending_minor: 5_000,
    available_minor: 0,
    settlement: 'release_pending',
  })

  const open = release({ amount_minor: 5_000 })

  it('does not report the deposit as settled', () => {
    panel({ position: stranded, releases: [open] })
    expect(screen.getByText('Return authorized')).toBeInTheDocument()
    expect(screen.queryByText('Settled')).not.toBeInTheDocument()
  })

  it('offers no working refund, because the only outcome would be a refusal', () => {
    panel({
      position: stranded,
      releases: [open],
      canManageDeposits: true,
      onRecordRefund: vi.fn(),
    })
    const button = screen.getByRole('button', { name: /record refund/i })
    expect(button).toBeDisabled()
    expect(screen.getByText(/more than the deposit still holds/i)).toBeInTheDocument()
  })

  it('says why, and what can be done instead', () => {
    /*
     * RC-UAT-010 changed this sentence, not this behaviour. A genuinely
     * underfunded authorization still warns; it now names both figures so the
     * reader can see WHY, instead of asserting that nothing is held at all.
     */
    panel({ position: stranded, releases: [open] })
    expect(screen.getByText(/cannot be paid in full/i)).toBeInTheDocument()
    expect(screen.getByText(/still authorized/i)).toBeInTheDocument()
    expect(screen.getByText(/collect the deposit again first/i)).toBeInTheDocument()
  })

  it('still offers to cancel it', () => {
    panel({
      position: stranded,
      releases: [open],
      canManageDeposits: true,
      onCancelRelease: vi.fn(),
    })
    expect(screen.getByRole('button', { name: /^cancel$/i })).toBeInTheDocument()
  })

  it('offers the refund again once the money is there to pay it', () => {
    panel({
      position: position({
        collected_minor: 20_000,
        held_minor: 5_000,
        release_pending_minor: 5_000,
        available_minor: 0,
        settlement: 'release_pending',
      }),
      releases: [open],
      canManageDeposits: true,
      onRecordRefund: vi.fn(),
    })
    expect(screen.getByRole('button', { name: /record refund/i })).toBeInTheDocument()
  })
})

/*
 * RC-UAT-009. The owner waived a $500 requirement while $500 of the customer's
 * money was still held, and nothing on the panel joined those two facts: the
 * requirement read $0.00, the held balance read $500.00, and the screen was
 * silent about what that meant or what to do next.
 */
describe('a requirement waived while funds are still held', () => {
  const waived = position({
    required_minor: 0,
    collected_minor: 100_000,
    refunded_minor: 50_000,
    held_minor: 50_000,
    available_minor: 50_000,
    settlement: 'partially_refunded',
  })

  const waiverHistory = [
    {
      id: 'change-1',
      previousMinor: 50_000,
      requiredMinor: 0,
      kind: 'waive' as const,
      reason: 'managers approval - premium client',
      actorId: 'user-1',
      createdAt: '2026-12-29T10:00:00Z',
    },
  ]

  it('says the money is still held, with the real balance', () => {
    panel({ position: waived, requirementHistory: waiverHistory })

    expect(
      screen.getByText(
        /Deposit requirement waived\. You are still holding €500\.00 of the customer's money\./i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Authorize the return of these funds when appropriate/i),
    ).toBeInTheDocument()
  })

  it('offers the existing Authorize return action from the notice', () => {
    const onAuthorizeRelease = vi.fn()
    panel({
      position: waived,
      requirementHistory: waiverHistory,
      canManageDeposits: true,
      onAuthorizeRelease,
    })

    // Two now: the header action and the one beside the explanation.
    expect(screen.getAllByRole('button', { name: /authorize return/i }).length).toBeGreaterThan(1)
  })

  it('does not call it waived on a rental where nobody waived anything', () => {
    panel({ position: waived, requirementHistory: [] })
    expect(screen.queryByText(/Deposit requirement waived/i)).not.toBeInTheDocument()
  })

  it('still reports the deposit as held rather than partly refunded', () => {
    panel({ position: waived, requirementHistory: waiverHistory })
    expect(screen.getByText('Held, not required')).toBeInTheDocument()
    expect(screen.queryByText('Partly refunded')).not.toBeInTheDocument()
  })
})

describe('the current funding position, stated separately from the history', () => {
  it('calls a met requirement fully funded however much was refunded before it', () => {
    panel({
      position: position({
        required_minor: 50_000,
        collected_minor: 100_000,
        refunded_minor: 50_000,
        held_minor: 50_000,
        available_minor: 50_000,
        settlement: 'partially_refunded',
      }),
    })

    expect(screen.getByText(/fully funded/i)).toBeInTheDocument()
    // The badge, not the figure label beneath it, which is also "Held".
    expect(screen.getAllByText('Held').length).toBeGreaterThan(0)
    expect(screen.queryByText('Partly refunded')).not.toBeInTheDocument()
  })

  it('names the shortfall when the requirement is genuinely not met', () => {
    panel({
      position: position({
        required_minor: 50_000,
        collected_minor: 20_000,
        held_minor: 20_000,
        outstanding_minor: 30_000,
        available_minor: 20_000,
        settlement: 'partially_collected',
      }),
    })

    expect(screen.getByText(/short by/i)).toBeInTheDocument()
  })
})
