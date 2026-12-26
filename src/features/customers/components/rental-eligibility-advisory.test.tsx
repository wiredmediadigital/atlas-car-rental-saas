import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  states: new Map<string, string>(),
  isPending: false,
  isError: false,
}))

vi.mock('../queries', () => ({
  useCustomerEligibilityStates: () => ({
    data: state.states,
    isPending: state.isPending,
    isError: state.isError,
  }),
}))

import { RentalEligibilityAdvisory, type EligibilityPerson } from './RentalEligibilityAdvisory'

const RENTER: EligibilityPerson = { id: 'c1', name: 'Isabella Costa', role: 'renter' }
const DRIVER: EligibilityPerson = { id: 'c2', name: 'Marco Ferreira', role: 'driver' }

function renderAdvisory(
  people: EligibilityPerson[] = [RENTER],
  stage: 'selection' | 'review' = 'selection',
) {
  return render(<RentalEligibilityAdvisory people={people} stage={stage} />)
}

beforeEach(() => {
  state.states = new Map()
  state.isPending = false
  state.isError = false
})

/*
 * W2-F05. A Flagged customer could be selected and booked with no advisory
 * anywhere in the creation wizard. Flagged people rent: management wanted it
 * noticed, not gated, so the advisory must not acquire an approval step it
 * does not have in the domain.
 */
describe('a Flagged customer', () => {
  beforeEach(() => {
    state.states = new Map([['c1', 'flagged']])
  })

  it('is advised, by name and by role', () => {
    renderAdvisory()
    expect(screen.getByText(/flagged customer/i)).toBeInTheDocument()
    expect(screen.getByText(/Isabella Costa \(renter\)/)).toBeInTheDocument()
  })

  it('is not gated and is not asked to be approved', () => {
    const { container } = renderAdvisory()
    expect(
      screen.getByText(/does not block the booking and needs no approval/i),
    ).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/cannot be confirmed/i)
  })
})

/*
 * W2-F06. The restriction used to be communicated only when confirmation was
 * attempted, after the operator had chosen a vehicle, priced the hire and
 * reviewed it.
 */
describe('a Restricted customer', () => {
  beforeEach(() => {
    state.states = new Map([['c1', 'restricted']])
  })

  it('says a manager must approve this specific commitment', () => {
    renderAdvisory()
    expect(screen.getByText(/manager approval will be required/i)).toBeInTheDocument()
    expect(screen.getByText(/covers this rental only/i)).toBeInTheDocument()
  })

  it('preserves the draft rather than blocking the booking', () => {
    renderAdvisory()
    expect(screen.getByText(/can be saved as a draft/i)).toBeInTheDocument()
  })

  it('names where the approval is recorded', () => {
    renderAdvisory()
    expect(screen.getByText(/under Customer eligibility/i)).toBeInTheDocument()
  })
})

describe('a Do-not-rent customer', () => {
  beforeEach(() => {
    state.states = new Map([['c1', 'do_not_rent']])
  })

  it('says the commitment is prohibited and names the only way back', () => {
    renderAdvisory()
    expect(screen.getByText(/this reservation cannot be confirmed/i)).toBeInTheDocument()
    expect(screen.getByText(/reinstate/i)).toBeInTheDocument()
  })

  it('offers no one-off override, because the domain has none', () => {
    renderAdvisory()
    expect(screen.getByText(/no one-off approval for this/i)).toBeInTheDocument()
  })

  it('says what will happen on the last screen before the commitment', () => {
    renderAdvisory([RENTER], 'review')
    expect(screen.getByText(/the confirmation will be refused/i)).toBeInTheDocument()
  })
})

describe('the set of people it speaks for', () => {
  it('covers drivers as well as the renter, because the server does', () => {
    state.states = new Map([
      ['c1', 'can_rent'],
      ['c2', 'do_not_rent'],
    ])
    renderAdvisory([RENTER, DRIVER])
    expect(screen.getByText(/Marco Ferreira \(driver\)/)).toBeInTheDocument()
  })

  it('says nothing at all when everyone may rent', () => {
    state.states = new Map([['c1', 'can_rent']])
    const { container } = renderAdvisory()
    expect(container.textContent).toBe('')
  })

  it('says nothing before anybody has been chosen', () => {
    const { container } = renderAdvisory([])
    expect(container.textContent).toBe('')
  })
})

describe('when the check itself cannot be made', () => {
  it('does not block the booking, and says the server will check again', () => {
    state.isError = true
    renderAdvisory()
    expect(screen.getByText(/could not check customer eligibility/i)).toBeInTheDocument()
    expect(
      screen.getByText(/checks eligibility again when the reservation is confirmed/i),
    ).toBeInTheDocument()
  })

  it('shows nothing while it is still loading, rather than a wrong reassurance', () => {
    state.isPending = true
    const { container } = renderAdvisory()
    expect(container.textContent).toBe('')
  })
})
