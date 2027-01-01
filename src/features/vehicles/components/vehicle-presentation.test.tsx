import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { VehicleFleetEntry } from '@/types/database'

import { VehicleIdentityCard } from './VehicleIdentityCard'
import {
  VEHICLE_TABS,
  VehicleTabPanel,
  VehicleTabs,
  isVehicleTab,
  vehicleTabId,
  vehicleTabPanelId,
} from './VehicleTabs'

/*
 * The vehicle header, measured rather than described.
 *
 * jsdom has no layout, so the two corrections this file covers — a strip that
 * raised a vertical scrollbar, and a header card that left most of its width
 * empty — are asserted against the structure that produces them. That is the
 * honest level for them: the geometry IS the class list and the nesting, and a
 * test that only re-read the visible words would have passed before the fix as
 * happily as after it.
 */

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', name: 'Agency', locale: 'en', time_zone: 'Europe/Paris' }),
  usePermission: () => true,
}))

function renderTabs(props: Partial<React.ComponentProps<typeof VehicleTabs>> = {}) {
  const onChange = vi.fn()
  render(<VehicleTabs tab="overview" onChange={onChange} {...props} />)
  return { onChange, strip: screen.getByRole('tablist', { name: 'Vehicle sections' }) }
}

describe('the vehicle tab strip does not scroll vertically', () => {
  it('keeps the bottom rule off the element that scrolls', () => {
    /*
     * THE DEFECT. `overflow-x-auto` leaves `overflow-y` computed as `auto`, so
     * a single pixel of vertical overflow raises a full scrollbar gutter down
     * the right-hand edge of a horizontal tab strip. The pixel came from
     * `-mb-px` on every tab, which pushed each tab's border box one pixel below
     * the scroller's padding box so its underline could meet the rule.
     */
    const { strip } = renderTabs()

    expect(strip.className).toContain('overflow-x-auto')
    expect(strip.className).not.toContain('border-b')
    expect(strip.parentElement!.className).toContain('border-b')
    expect(strip.parentElement!.className).not.toContain('overflow')
  })

  it('moves the overlapping pixel onto the scroller, where it costs no height', () => {
    const { strip } = renderTabs()

    // The scroller itself overlaps the wrapper's rule; no descendant hangs
    // below the scroller, which is what used to be scrollable.
    expect(strip.className).toContain('-mb-px')
    for (const tab of within(strip).getAllByRole('tab')) {
      expect(tab.className).not.toContain('-mb-px')
    }
  })

  it('does not hide the horizontal overflow it genuinely needs', () => {
    // A narrow phone and a 200% zoom both rely on the strip scrolling sideways.
    const { strip } = renderTabs()

    expect(strip.className).not.toContain('overflow-hidden')
    expect(strip.className).not.toContain('overflow-y-hidden')
    expect(strip.className).toContain('overflow-x-auto')
  })

  it('draws each focus ring inside its tab, where a scrolling strip cannot clip it', () => {
    const { strip } = renderTabs()

    for (const tab of within(strip).getAllByRole('tab')) {
      expect(tab.className).toContain('focus-visible:outline-2')
      expect(tab.className).toContain('focus-visible:-outline-offset-2')
    }
  })

  it('keeps the active tab’s underline visible on the rule', () => {
    const { strip } = renderTabs({ tab: 'financials' })

    const current = within(strip).getByRole('tab', { name: 'Financials' })
    expect(current.className).toContain('border-b-2')
    expect(current.className).toContain('border-brand-700')
    expect(current).toHaveAttribute('aria-selected', 'true')
  })
})

describe('the vehicle tab strip keeps its semantics and its keyboard', () => {
  it('names every tab, the panel it controls and which one is current', () => {
    const { strip } = renderTabs()

    const tabs = within(strip).getAllByRole('tab')
    expect(tabs).toHaveLength(VEHICLE_TABS.length)
    expect(tabs[0]).toHaveAttribute('id', vehicleTabId('overview'))
    expect(tabs[0]).toHaveAttribute('aria-controls', vehicleTabPanelId('overview'))
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps one stop in the tab order and moves with the arrow keys', async () => {
    const user = userEvent.setup()
    const { strip, onChange } = renderTabs()

    const tabs = within(strip).getAllByRole('tab')
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')

    tabs[0]!.focus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('rentals')

    await user.keyboard('{ArrowLeft}')
    // Wraps to the last tab rather than stopping dead at the first.
    expect(onChange).toHaveBeenLastCalledWith('history')
  })

  it('reaches both ends with Home and End', async () => {
    const user = userEvent.setup()
    const { strip, onChange } = renderTabs({ tab: 'maintenance' })

    within(strip).getByRole('tab', { name: 'Maintenance' }).focus()
    await user.keyboard('{End}')
    expect(onChange).toHaveBeenLastCalledWith('history')

    await user.keyboard('{Home}')
    expect(onChange).toHaveBeenLastCalledWith('overview')
  })

  it('shows a count beside a tab only when there is one to show', () => {
    const { strip } = renderTabs({ counts: { rentals: 12, documents: 0 } })

    expect(within(strip).getByRole('tab', { name: /Rentals/ }).textContent).toBe('Rentals12')
    // A zero is an absence and reads as noise beside a tab.
    expect(within(strip).getByRole('tab', { name: /Documents & photos/ }).textContent).toBe(
      'Documents & photos',
    )
  })

  it('renders only the current tab’s panel, labelled by its tab', () => {
    render(
      <>
        <VehicleTabPanel tab="overview" current="overview">
          <p>Open</p>
        </VehicleTabPanel>
        <VehicleTabPanel tab="history" current="overview">
          <p>Closed</p>
        </VehicleTabPanel>
      </>,
    )

    const panels = screen.getAllByRole('tabpanel')
    expect(panels).toHaveLength(1)
    expect(panels[0]).toHaveAttribute('aria-labelledby', vehicleTabId('overview'))
    expect(screen.queryByText('Closed')).toBeNull()
  })
})

describe('the section that holds reference counts is called Record summary', () => {
  it('labels it for what it holds, not for an audit trail it has never had', () => {
    const { strip } = renderTabs()

    expect(within(strip).getByRole('tab', { name: 'Record summary' })).toBeInTheDocument()
    expect(within(strip).queryByRole('tab', { name: 'History' })).toBeNull()
  })

  it('keeps the ?tab= value, so every link already written to ?tab=history still opens it', () => {
    // The label changed; the URL contract did not.
    expect(isVehicleTab('history')).toBe(true)
    expect(VEHICLE_TABS.find(([value]) => value === 'history')?.[1]).toBe('Record summary')
  })
})

/* -------------------------------------------------------------------------- */
/* The identity header                                                        */
/* -------------------------------------------------------------------------- */

function makeVehicle(overrides: Partial<VehicleFleetEntry> = {}): VehicleFleetEntry {
  return {
    vehicle_id: 'vehicle-1',
    organization_id: 'org-1',
    make: 'Renault',
    model: 'Clio',
    model_year: 2023,
    registration_plate: '12-A-34567',
    vin: null,
    color: 'White',
    category: 'Economy',
    pricing_model: 'daily',
    base_charge_minor: 0,
    distance_rate_minor: 0,
    included_distance: 0,
    fuel_type: 'diesel',
    transmission: 'manual',
    seats: 5,
    doors: 5,
    body_type: null,
    drivetrain: null,
    luggage_capacity: null,
    vehicle_equipment: [],
    odometer: 42_150,
    daily_rate_minor: 35_000,
    currency: 'EUR',
    insurance_expires_on: null,
    inspection_expires_on: null,
    registration_expires_on: null,
    next_service_on: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
    archived_at: null,
    operational_status: 'available',
    public_booking_enabled: false,
    current_rental_id: null,
    current_rental_reference: null,
    current_customer_id: null,
    current_rental_ends_at: null,
    current_rental_returned_at: null,
    category_id: null,
    category_name: null,
    category_code: null,
    category_display_order: null,
    acriss_code: null,
    deposit_minor: null,
    next_rental_id: null,
    next_rental_reference: null,
    next_customer_id: null,
    next_rental_starts_at: null,
    effective_status: 'available',
    is_available_now: true,
    acquisition_method: null,
    acquired_on: null,
    acquisition_price_minor: null,
    acquisition_currency: null,
    acquisition_supplier: null,
    acquisition_notes: null,
    ...overrides,
  }
}

function renderIdentity(
  vehicle: VehicleFleetEntry = makeVehicle(),
  options: { imageUrl?: string; isArchived?: boolean; canManage?: boolean } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <VehicleIdentityCard
            vehicle={vehicle}
            imageUrl={options.imageUrl}
            isArchived={options.isArchived ?? false}
            canManageRestrictions={options.canManage ?? true}
            locale="en"
            timeZone="Europe/Paris"
          />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('the vehicle identity header spends its width', () => {
  it('puts the identity facts and the state badges on one row', () => {
    /*
     * They used to be two stacked rows, each a few words long, which left the
     * right-hand half of a wide card empty and spent a line of height saying
     * so. One row reaches the card's edge; it still wraps on a phone.
     */
    renderIdentity()

    const facts = screen.getByText('12-A-34567').parentElement!
    const row = facts.parentElement!

    expect(row.className).toContain('justify-between')
    expect(row).toHaveTextContent('12-A-34567')
    expect(row).toHaveTextContent('Available')
    expect(row).toHaveTextContent('Bookable now')
    expect(row.className).toContain('flex-wrap')
  })

  it('keeps the photograph one size at every width', () => {
    // It grew to 144px on a desktop and took the card's minimum height with
    // it, for a picture most fleets have not uploaded yet.
    const { container } = renderIdentity()

    const frame = container.querySelector('.aspect-\\[4\\/3\\]')!
    expect(frame.className).toContain('w-28')
    expect(frame.className).not.toContain('sm:w-36')
  })

  it('keeps every identity fact, the status and the bookability in words', () => {
    renderIdentity()

    expect(screen.getByText('12-A-34567')).toBeInTheDocument()
    expect(screen.getByText('2023')).toBeInTheDocument()
    expect(screen.getByText('White')).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.getByText('Bookable now')).toBeInTheDocument()
    expect(screen.getByText('On the lot and ready to hire out.')).toBeInTheDocument()
  })

  it('says a vehicle is not bookable rather than leaving the badge off', () => {
    renderIdentity(
      makeVehicle({
        effective_status: 'maintenance',
        is_available_now: false,
      }),
    )

    expect(screen.getByText('In maintenance')).toBeInTheDocument()
    expect(screen.getByText('Not bookable')).toBeInTheDocument()
  })

  it('shows the photograph when there is one and the placeholder when there is not', () => {
    const { unmount } = renderIdentity(makeVehicle(), { imageUrl: 'https://example.test/car.jpg' })
    expect(screen.getByRole('img', { name: 'Renault Clio' })).toBeInTheDocument()
    unmount()

    renderIdentity()
    // The placeholder is a mark, not a stock photograph, and carries no alt.
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('keeps the operational actions in the header', () => {
    renderIdentity()

    expect(screen.getByRole('button', { name: 'Take off the road' })).toBeInTheDocument()
  })

  it('keeps the off-road reason and the way back on the road', () => {
    renderIdentity(
      makeVehicle({
        operational_status: 'unavailable',
        effective_status: 'unavailable',
        is_available_now: false,
        off_road_reason: 'Cracked windscreen',
      }),
    )

    expect(screen.getByText('Cracked windscreen')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Return to service' })).toBeInTheDocument()
  })
})
