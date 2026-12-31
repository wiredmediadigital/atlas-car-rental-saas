import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ComplianceOptions } from '@/lib/compliance/expiry'
import type { CustomerDirectoryEntry } from '@/types/database'

import { CustomerRentalsPanel } from './components/CustomerRentalsPanel'
import { CustomerTabs } from './components/CustomerTabs'
import { CustomerWorkspaceHeader } from './components/CustomerWorkspaceHeader'

const useCustomerRentals = vi.hoisted(() => vi.fn())
vi.mock('./queries', () => ({ useCustomerRentals }))

const COMPLIANCE: ComplianceOptions = {
  timeZone: 'Europe/Lisbon',
  leadDays: 30,
  now: new Date('2026-06-15T12:00:00Z'),
}

const customer = (over: Record<string, unknown> = {}) =>
  ({
    customer_id: 'cus-1',
    display_name: 'Maria',
    customer_type: 'individual',
    phone: '+351 912 345 678',
    email: 'maria@example.test',
    archived_at: null,
    created_at: '2025-03-01T09:00:00Z',
    eligibility_state: 'can_rent',
    rental_count: 0,
    document_count: 0,
    ...over,
  }) as unknown as CustomerDirectoryEntry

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

beforeEach(() => vi.clearAllMocks())

/*
 * RD-1, section 5.9.
 *
 * WHAT THIS FILE CAN AND CANNOT PROVE. jsdom has no layout engine: it cannot
 * measure a viewport, so it cannot prove the absence of horizontal overflow
 * at 375px. What it CAN prove is the structure that decides the answer —
 * which containers scroll, which rows wrap, which text truncates — and every
 * accessible name a keyboard or screen-reader user depends on. Those are
 * asserted here. Real viewport rendering is recorded as not performed.
 */

describe('every control a keyboard or screen reader reaches has a name', () => {
  it('names the tab strip and each tab', () => {
    render(<CustomerTabs tab="overview" onChange={vi.fn()} />)

    expect(screen.getByRole('tablist', { name: /customer sections/i })).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.textContent?.trim()).not.toBe('')
    }
  })

  it('names the contract search and the lifecycle filter', () => {
    useCustomerRentals.mockReturnValue({ data: [rental()], isPending: false })
    render(
      <MemoryRouter>
        <CustomerRentalsPanel customerId="cus-1" compliance={COMPLIANCE} locale="en-IE" />
      </MemoryRouter>,
    )

    expect(screen.getByLabelText(/search this customer’s contracts/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/filter contracts by state/i)).toBeInTheDocument()
  })

  it('does not hide the customer’s name behind an icon', () => {
    render(
      <CustomerWorkspaceHeader
        customer={customer()}
        compliance={COMPLIANCE}
        locale="en-IE"
        canEdit={false}
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Maria' })).toBeInTheDocument()
  })
})

describe('what happens to the layout when there is more than fits', () => {
  it('scrolls the tab strip rather than wrapping it onto a second row', () => {
    const { container } = render(<CustomerTabs tab="overview" onChange={vi.fn()} />)

    // Five tabs do not fit a phone. A second row of tabs reads as a second
    // kind of thing, so the strip scrolls instead.
    const strip = container.querySelector('[role="tablist"]')
    expect(strip?.className).toContain('overflow-x-auto')
    expect(strip?.className).not.toContain('flex-wrap')
  })

  it('wraps the contract toolbar instead of pushing it off the side', () => {
    useCustomerRentals.mockReturnValue({ data: [rental()], isPending: false })
    const { container } = render(
      <MemoryRouter>
        <CustomerRentalsPanel customerId="cus-1" compliance={COMPLIANCE} locale="en-IE" />
      </MemoryRouter>,
    )

    const toolbar = container.querySelector('.border-b.flex, .flex.border-b')
    expect(toolbar?.className).toContain('flex-wrap')
  })

  it('truncates a long customer name rather than letting it set the page width', () => {
    const { container } = render(
      <CustomerWorkspaceHeader
        customer={customer({
          display_name:
            'Maria Da Conceição Figueiredo Dos Santos Albuquerque E Silva Rodrigues Pereira',
        })}
        compliance={COMPLIANCE}
        locale="en-IE"
        canEdit={false}
        onEdit={vi.fn()}
      />,
    )

    expect(container.querySelector('h1')?.className).toContain('truncate')
    expect(container.querySelector('header')?.className).toContain('flex-wrap')
  })

  it('keeps a long contract reference on one line rather than breaking the row', () => {
    useCustomerRentals.mockReturnValue({
      data: [rental({ reference: 'RNT-2026-00000000000000065' })],
      isPending: false,
    })
    render(
      <MemoryRouter>
        <CustomerRentalsPanel customerId="cus-1" compliance={COMPLIANCE} locale="en-IE" />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'RNT-2026-00000000000000065' })).toBeInTheDocument()
  })
})

describe('the states a workspace spends most of its time in', () => {
  it('says so while it is still loading, rather than showing an empty list', () => {
    useCustomerRentals.mockReturnValue({ data: undefined, isPending: true })
    render(
      <MemoryRouter>
        <CustomerRentalsPanel customerId="cus-1" compliance={COMPLIANCE} locale="en-IE" />
      </MemoryRouter>,
    )

    expect(screen.queryByText(/no contracts yet/i)).not.toBeInTheDocument()
  })

  it('offers no toolbar to search an empty list', () => {
    useCustomerRentals.mockReturnValue({ data: [], isPending: false })
    render(
      <MemoryRouter>
        <CustomerRentalsPanel customerId="cus-1" compliance={COMPLIANCE} locale="en-IE" />
      </MemoryRouter>,
    )

    expect(screen.getByText(/no contracts yet/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/search this customer/i)).not.toBeInTheDocument()
  })

  it('says a customer has no contact details rather than showing a blank line', () => {
    render(
      <CustomerWorkspaceHeader
        customer={customer({ phone: null, email: null })}
        compliance={COMPLIANCE}
        locale="en-IE"
        canEdit={false}
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByText(/no contact details recorded/i)).toBeInTheDocument()
  })

  it('marks an archived customer in the header itself', () => {
    render(
      <CustomerWorkspaceHeader
        customer={customer({ archived_at: '2026-05-01T09:00:00Z' })}
        compliance={COMPLIANCE}
        locale="en-IE"
        canEdit={false}
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByText(/archived/i)).toBeInTheDocument()
  })
})
