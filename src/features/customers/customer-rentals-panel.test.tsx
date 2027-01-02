import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CustomerRentalsPanel } from './components/CustomerRentalsPanel'

const useCustomerRentals = vi.hoisted(() => vi.fn())
vi.mock('./queries', () => ({ useCustomerRentals }))

const compliance = { timeZone: 'Europe/Dublin', dueSoonDays: 30 } as never

const rental = (over: Record<string, unknown> = {}) => ({
  id: 'r-1',
  reference: 'RNT-2026-00001',
  status: 'completed',
  payment_status: 'paid',
  starts_at: '2026-02-01T10:00:00Z',
  ends_at: '2026-02-05T10:00:00Z',
  returned_at: null,
  vehicle_make: 'Toyota',
  vehicle_model: 'Camry',
  vehicle_plate: '241-D-9001',
  currency: 'EUR',
  total_minor: 50_000,
  adjusted_obligation_minor: 50_000,
  balance_due_minor: 0,
  ...over,
})

function renderPanel(rentals: unknown[]) {
  useCustomerRentals.mockReturnValue({ data: rentals, isPending: false })
  render(
    <MemoryRouter>
      <CustomerRentalsPanel customerId="cus-1" compliance={compliance} locale="en-IE" />
    </MemoryRouter>,
  )
}

/*
 * Scoped to the contract list on purpose. The lifecycle filter beside it
 * offers the same words -- "Out", "Returned", "Cancelled", "Draft
 * quotations" -- because they are the same vocabulary, so an unscoped query
 * for a badge now finds the filter's option as well. Asking the list is the
 * question these tests actually mean.
 */
const inList = () => within(screen.getByRole('list'))

beforeEach(() => vi.clearAllMocks())

/*
 * RD-1, section 5.4: "Draft quotations must not be represented as confirmed
 * customer obligations." Every row used to be labelled "Current obligation",
 * a draft included, which states something about a customer that is not true.
 */
describe('a draft is a quotation, not an obligation', () => {
  it('calls a draft quoted', () => {
    renderPanel([rental({ status: 'draft', payment_status: 'unpaid' })])

    expect(inList().getByText(/quoted/i)).toBeInTheDocument()
    expect(inList().queryByText(/current obligation/i)).not.toBeInTheDocument()
  })

  it('calls a confirmed reservation an obligation', () => {
    renderPanel([rental({ status: 'reserved', payment_status: 'unpaid' })])

    expect(inList().getByText(/current obligation/i)).toBeInTheDocument()
    expect(inList().queryByText(/quoted/i)).not.toBeInTheDocument()
  })

  it('states no outstanding amount against a draft', () => {
    // Nobody owes anything on a quotation they have not agreed to.
    renderPanel([rental({ status: 'draft', balance_due_minor: 50_000 })])

    expect(inList().queryByText(/outstanding/i)).not.toBeInTheDocument()
  })

  it('states the outstanding amount on a confirmed contract that owes money', () => {
    renderPanel([rental({ status: 'active', balance_due_minor: 12_500 })])

    expect(screen.getByText(/outstanding/i)).toBeInTheDocument()
    expect(screen.getByText(/€125\.00/)).toBeInTheDocument()
  })

  it('states no outstanding line when nothing is owed', () => {
    renderPanel([rental({ status: 'completed', balance_due_minor: 0 })])

    expect(screen.queryByText(/outstanding/i)).not.toBeInTheDocument()
  })
})

describe('the lifecycle status and the payment status are different questions', () => {
  it('shows both on a confirmed contract', () => {
    renderPanel([rental({ status: 'active', payment_status: 'partially_paid' })])

    // "Where is the car" and "has it been paid for" are not one fact.
    // The lifecycle label for `active` is "Out".
    expect(inList().getByText(/^out$/i)).toBeInTheDocument()
    expect(inList().getByText(/part/i)).toBeInTheDocument()
  })

  it('shows no payment status on a draft', () => {
    renderPanel([rental({ status: 'draft', payment_status: 'unpaid' })])

    expect(inList().getByText(/draft/i)).toBeInTheDocument()
    expect(inList().queryByText(/unpaid/i)).not.toBeInTheDocument()
  })

  it('keeps every lifecycle state visible rather than filtering any out', () => {
    renderPanel([
      rental({ id: 'a', reference: 'RNT-A', status: 'draft' }),
      rental({ id: 'b', reference: 'RNT-B', status: 'reserved' }),
      rental({ id: 'c', reference: 'RNT-C', status: 'active' }),
      rental({ id: 'd', reference: 'RNT-D', status: 'completed' }),
      rental({ id: 'e', reference: 'RNT-E', status: 'cancelled' }),
    ])

    for (const reference of ['RNT-A', 'RNT-B', 'RNT-C', 'RNT-D', 'RNT-E']) {
      expect(screen.getByRole('link', { name: reference })).toBeInTheDocument()
    }
  })

  /*
   * Section 5.4 asks for Active and Returned to stay distinguishable. The
   * badge has known how to say "Returned" since W2-F09; this list was not
   * telling it, so a vehicle already back read as still being out.
   */
  it('says a hire is back once a return has been recorded', () => {
    renderPanel([rental({ status: 'active', returned_at: '2026-12-20T09:00:00Z' })])

    expect(inList().getByText(/^returned$/i)).toBeInTheDocument()
    expect(inList().queryByText(/^out$/i)).not.toBeInTheDocument()
  })
})

describe('finding one contract among a customer’s contracts', () => {
  const many = () => [
    rental({
      id: 'a',
      reference: 'RNT-A',
      status: 'draft',
      vehicle_make: 'Ford',
      vehicle_model: 'Focus',
    }),
    rental({
      id: 'b',
      reference: 'RNT-B',
      status: 'reserved',
      vehicle_make: 'Seat',
      vehicle_model: 'Leon',
    }),
    rental({
      id: 'c',
      reference: 'RNT-C',
      status: 'active',
      returned_at: null,
      vehicle_make: 'Ford',
      vehicle_model: 'Kuga',
    }),
  ]

  it('narrows the list to what was typed', async () => {
    renderPanel(many())

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'leon')

    expect(screen.getByRole('link', { name: 'RNT-B' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-A' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-C' })).not.toBeInTheDocument()
  })

  it('narrows the list to one lifecycle situation', async () => {
    renderPanel(many())

    await userEvent.selectOptions(screen.getByLabelText(/filter contracts by state/i), 'out')

    expect(screen.getByRole('link', { name: 'RNT-C' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-B' })).not.toBeInTheDocument()
  })

  it('says how many of how many are showing, and clears back to everything', async () => {
    renderPanel(many())

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'ford')
    expect(screen.getByText('2 of 3')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^clear$/i }))
    expect(screen.getByRole('link', { name: 'RNT-B' })).toBeInTheDocument()
  })

  /*
   * RD-UAT-002, owner UAT 2027-01-01. The owner reset the list by hand and it
   * behaved; the directive asks for that to be held by a test rather than by a
   * memory of an afternoon.
   */
  it('clears a search and a lifecycle filter together, not one of the two', async () => {
    renderPanel(many())

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'ford')
    await userEvent.selectOptions(screen.getByLabelText(/filter contracts by state/i), 'completed')
    expect(screen.getByText('0 of 3')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^clear$/i }))

    expect(screen.getByRole('link', { name: 'RNT-A' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'RNT-B' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'RNT-C' })).toBeInTheDocument()
    expect(screen.getByLabelText(/search this customer/i)).toHaveValue('')
    expect(screen.getByLabelText(/filter contracts by state/i)).toHaveValue('all')
    expect(screen.queryByText(/ of 3$/)).not.toBeInTheDocument()
  })

  it('offers a way back from a search that matched nothing, and it works', async () => {
    renderPanel(many())

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'lamborghini')
    expect(screen.getByText(/no contract matches/i)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /clear search and filters/i }))

    expect(screen.getByRole('link', { name: 'RNT-A' })).toBeInTheDocument()
    expect(screen.getByLabelText(/search this customer/i)).toHaveValue('')
  })

  /*
   * RD-UAT-002. A registration search for DEMO-001 returned two vehicles on
   * staging. Both records are real and their plates differ -- DEMO-001 and
   * EV-DEMO-001 -- and a substring search is meant to find both. The search is
   * NOT changed because staging holds similar plates; this records why two
   * rows is the right answer.
   */
  it('matches a plate as a substring, so a longer plate containing it is found too', async () => {
    renderPanel([
      rental({ id: 'x', reference: 'RNT-X', vehicle_plate: 'DEMO-001', vehicle_make: 'Toyota' }),
      rental({ id: 'y', reference: 'RNT-Y', vehicle_plate: 'EV-DEMO-001', vehicle_make: 'Tesla' }),
      rental({ id: 'z', reference: 'RNT-Z', vehicle_plate: 'DEMO-003', vehicle_make: 'Hyundai' }),
    ])

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'demo-001')

    expect(screen.getByRole('link', { name: 'RNT-X' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'RNT-Y' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'RNT-Z' })).not.toBeInTheDocument()
  })

  /*
   * "Nothing matched" and "this customer has never hired" are different
   * facts about a person and must not share a message.
   */
  it('distinguishes nothing matched from no contracts at all', async () => {
    renderPanel(many())

    await userEvent.type(screen.getByLabelText(/search this customer/i), 'lamborghini')

    expect(screen.getByText(/no contract matches/i)).toBeInTheDocument()
    expect(screen.queryByText(/no contracts yet/i)).not.toBeInTheDocument()
  })

  it('offers no search box at all when there is nothing to search', () => {
    renderPanel([])

    expect(screen.getByText(/no contracts yet/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/search this customer/i)).not.toBeInTheDocument()
  })
})
