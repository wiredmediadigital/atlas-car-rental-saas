import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ComplianceOptions } from '@/lib/compliance/expiry'
import type { CustomerEligibilityState } from '@/types/database'

import { CustomerStatusSummary, RentalEligibilityBadge } from './CustomerBadges'

const COMPLIANCE: ComplianceOptions = {
  timeZone: 'Europe/Lisbon',
  leadDays: 30,
  now: new Date('2026-06-15T12:00:00Z'),
}

const LICENSED = { has_driver_license: true, driver_license_expires_on: '2030-01-01' }
const NO_LICENCE = { has_driver_license: false, driver_license_expires_on: null }

function renderSummary(
  eligibilityState: CustomerEligibilityState | undefined,
  customer: typeof LICENSED | typeof NO_LICENCE = LICENSED,
) {
  return render(
    <CustomerStatusSummary
      customer={customer}
      compliance={COMPLIANCE}
      eligibilityState={eligibilityState}
    />,
  )
}

/** The badge under each caption, so the two answers cannot be swapped. */
function answerUnder(caption: RegExp): string {
  const label = screen.getByText(caption)
  const group = label.parentElement
  if (!group) throw new Error('The caption has no group around it.')
  return within(group).getAllByText(/./)[1]?.textContent ?? ''
}

/*
 * W2-F08. Driving qualification and commercial rental eligibility are
 * different questions with different answers, and the profile showed only the
 * first. A customer holding a valid licence and marked Do not rent read as
 * simply "Can drive", which is how one of them reaches the counter.
 *
 * Nothing here decides anything: both values come from fields the profile
 * already had, and the refusal stays with
 * app.guard_customer_eligibility_rental_commitment.
 */
describe('the two questions a desk asks about a person', () => {
  it('answers both, under captions that say which is which', () => {
    renderSummary('can_rent')
    expect(screen.getByText('Driving qualification')).toBeInTheDocument()
    expect(screen.getByText('Rental eligibility')).toBeInTheDocument()
    expect(answerUnder(/^Driving qualification$/)).toBe('Can drive')
    expect(answerUnder(/^Rental eligibility$/)).toBe('Can rent')
  })

  it('says a licensed driver may not take a new booking, when that is true', () => {
    renderSummary('do_not_rent')
    expect(answerUnder(/^Driving qualification$/)).toBe('Can drive')
    expect(answerUnder(/^Rental eligibility$/)).toBe('Do not rent')
  })

  it('says someone with no licence may still be eligible to rent', () => {
    renderSummary('can_rent', NO_LICENCE)
    expect(answerUnder(/^Driving qualification$/)).toBe('No licence on file')
    expect(answerUnder(/^Rental eligibility$/)).toBe('Can rent')
  })

  it('names each restricted state as the domain names it', () => {
    for (const [state, label] of [
      ['flagged', 'Flagged'],
      ['restricted', 'Restricted'],
      ['do_not_rent', 'Do not rent'],
    ] as const) {
      const { unmount } = renderSummary(state)
      expect(answerUnder(/^Rental eligibility$/)).toBe(label)
      unmount()
    }
  })

  it('reads a customer with nothing recorded as Can rent, which is the default', () => {
    renderSummary(undefined)
    expect(answerUnder(/^Rental eligibility$/)).toBe('Can rent')
  })

  /*
   * The management reasoning behind a decision lives on
   * customer_eligibility_events, manager-only at the database. This summary
   * must not acquire it: it is rendered for every role that can open a profile.
   */
  it('carries no reason, no actor and no history', () => {
    const { container } = renderSummary('restricted')
    expect(container.textContent).toBe('Driving qualificationCan driveRental eligibilityRestricted')
  })
})

describe('the same badge in a list, where it earns its place by being the exception', () => {
  it('shows nothing for a customer who may rent', () => {
    const { container } = render(<RentalEligibilityBadge state="can_rent" />)
    expect(container.textContent).toBe('')
  })

  it('still shows the exceptions', () => {
    render(<RentalEligibilityBadge state="flagged" />)
    expect(screen.getByText('Flagged')).toBeInTheDocument()
  })
})
