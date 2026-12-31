import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CustomerTabs, CUSTOMER_TABS, isCustomerTab } from './components/CustomerTabs'
import { CustomerWorkspaceHeader } from './components/CustomerWorkspaceHeader'
import type { CustomerDirectoryEntry } from '@/types/database'

const compliance = { timeZone: 'Europe/Dublin', dueSoonDays: 30 } as never

const CUSTOMER = {
  customer_id: 'cus-1',
  organization_id: 'org-1',
  customer_type: 'individual',
  display_name: 'Noah Patel',
  first_name: 'Noah',
  last_name: 'Patel',
  company_name: null,
  email: 'noah@example.test',
  phone: '+353 1 555 0100',
  secondary_phone: null,
  date_of_birth: null,
  nationality_country_code: null,
  country_code: null,
  city: null,
  region: null,
  postal_code: null,
  address_line1: null,
  address_line2: null,
  preferred_locale: null,
  notes: null,
  eligibility_state: 'can_rent',
  created_at: '2026-03-04T10:00:00Z',
  updated_at: '2026-03-04T10:00:00Z',
  archived_at: null,
  identity_document_count: 1,
  document_count: 2,
  identity_expires_on: null,
  driver_license_id: 'L1',
  driver_license_country: 'IE',
  driver_license_issued_on: '2020-01-01',
  driver_license_expires_on: '2031-01-01',
  driver_license_classes: ['B'],
  has_driver_license: true,
  rental_count: 4,
} as unknown as CustomerDirectoryEntry

describe('the customer tab strip', () => {
  it('offers the five sections the workspace is made of', () => {
    render(<CustomerTabs tab="overview" onChange={vi.fn()} />)

    for (const [, label] of CUSTOMER_TABS) {
      expect(screen.getByRole('tab', { name: new RegExp(label, 'i') })).toBeInTheDocument()
    }
    expect(CUSTOMER_TABS).toHaveLength(5)
  })

  it('marks only the current section selected', () => {
    render(<CustomerTabs tab="financials" onChange={vi.fn()} />)

    expect(screen.getByRole('tab', { name: /financials/i })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: /overview/i })).toHaveAttribute('aria-selected', 'false')
  })

  it('reports the chosen section', async () => {
    const onChange = vi.fn()
    render(<CustomerTabs tab="overview" onChange={onChange} />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('tab', { name: /documents/i }))

    expect(onChange).toHaveBeenCalledWith('documents')
  })

  it('shows a count where one is given and nothing where it is zero', () => {
    render(<CustomerTabs tab="overview" onChange={vi.fn()} counts={{ rentals: 4, documents: 0 }} />)

    // The count is a separate span, so the accessible name joins them.
    expect(screen.getByRole('tab', { name: /rentals/i })).toHaveTextContent('4')
    expect(screen.getByRole('tab', { name: /documents/i })).not.toHaveTextContent('0')
  })

  it('recognises only the five real sections', () => {
    expect(isCustomerTab('overview')).toBe(true)
    expect(isCustomerTab('activity')).toBe(true)
    // A tampered or stale URL falls back rather than rendering nothing.
    expect(isCustomerTab('financial')).toBe(false)
    expect(isCustomerTab(null)).toBe(false)
  })
})

describe('the persistent customer header', () => {
  const header = (over: Partial<React.ComponentProps<typeof CustomerWorkspaceHeader>> = {}) =>
    render(
      <CustomerWorkspaceHeader
        customer={CUSTOMER}
        compliance={compliance}
        locale="en-IE"
        canEdit
        onEdit={vi.fn()}
        {...over}
      />,
    )

  it('names the customer and their primary contact', () => {
    header()

    expect(screen.getByRole('heading', { name: 'Noah Patel' })).toBeInTheDocument()
    expect(screen.getByText(/\+353 1 555 0100/)).toBeInTheDocument()
  })

  /*
   * Section 5.1 is explicit that these stay separate. A customer can hold a
   * perfect licence and be barred, or be in good standing with an expired
   * one; one merged "status" would destroy what the desk needs to know.
   */
  it('keeps the driving qualification and the rental eligibility apart', () => {
    header()

    // Two distinct badges, from two distinct sources.
    expect(screen.getByText(/can drive|licence|license/i)).toBeInTheDocument()
    expect(screen.getByText(/can rent/i)).toBeInTheDocument()
  })

  it('says when the customer joined', () => {
    header()

    expect(screen.getByText(/customer since/i)).toBeInTheDocument()
  })

  it('invents no customer reference, because customers have none', () => {
    header()

    // Minting one would create a second way to refer to a person.
    expect(screen.queryByText(/\bref\b/i)).not.toBeInTheDocument()
  })

  it('offers Edit customer to someone who may edit', async () => {
    const onEdit = vi.fn()
    header({ onEdit })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /edit customer/i }))

    expect(onEdit).toHaveBeenCalled()
  })

  it('offers no edit action to someone who may not', () => {
    header({ canEdit: false })

    expect(screen.queryByRole('button', { name: /edit customer/i })).not.toBeInTheDocument()
  })

  it('marks an archived customer as archived', () => {
    header({ customer: { ...CUSTOMER, archived_at: '2026-10-01T09:00:00Z' } })

    expect(screen.getByText(/archived/i)).toBeInTheDocument()
  })

  it('says so plainly when there is no way to contact them', () => {
    header({ customer: { ...CUSTOMER, phone: null, email: null } })

    expect(screen.getByText(/no contact details recorded/i)).toBeInTheDocument()
  })

  it('shows current activity when the page supplies it', () => {
    header({ currentActivity: 'On hire until 12 March' })

    expect(screen.getByText(/on hire until 12 march/i)).toBeInTheDocument()
  })
})
