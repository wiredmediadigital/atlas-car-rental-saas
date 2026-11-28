import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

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
    <DepositPanel currency="EUR" locale="en-IE" position={position()} releases={[]} {...props} />,
  )

describe('DepositPanel', () => {
  it('says plainly when no deposit is required', () => {
    panel()
    expect(screen.getByText(/no deposit is required/i)).toBeInTheDocument()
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
    expect(screen.getByText('Collected')).toBeInTheDocument()
    expect(screen.getByText('Applied to charges')).toBeInTheDocument()
    expect(screen.getByText('Refunded')).toBeInTheDocument()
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
    expect(grid?.className.split(" ")).not.toContain("grid-cols-2")
    expect(grid?.className.split(" ")).not.toContain("grid-cols-3")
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
