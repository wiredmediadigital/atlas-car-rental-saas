import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui/toast/ToastProvider'
import type { VehicleReadings } from '@/features/vehicles/readings'
import type {
  VehicleDocument,
  VehicleFleetEntry,
  VehicleOperatingSummaryRow,
} from '@/types/database'

import { VehicleDetailPage } from './VehicleDetailPage'

/*
 * The page itself is the unit under test; everything it reads is a fixture.
 * The vehicles-owned cards (identity, metrics, specifications, compliance,
 * documents, photos, history) render for real, because the questions this file
 * answers are about what a person sees. The panels belonging to other features
 * read their own mocked queries, so their calculations run against fixed rows
 * and a changed figure here would be a changed calculation there.
 */

interface TestState {
  vehicle: VehicleFleetEntry
  documents: VehicleDocument[]
  operating: VehicleOperatingSummaryRow[]
  permissions: Set<string> | null
  /**
   * What the authoritative readings query answers.
   *
   * Null is the honest default: a vehicle these fixtures have given no reading
   * has not had one taken, and the tiles must say "Not recorded" rather than
   * reach for the fleet row's odometer and present it as a recorded reading.
   */
  readings: VehicleReadings | null
}

function makeVehicle(overrides: Partial<VehicleFleetEntry> = {}): VehicleFleetEntry {
  return {
    vehicle_id: 'vehicle-1',
    organization_id: 'org-1',
    make: 'Renault',
    model: 'Clio',
    model_year: 2023,
    registration_plate: '12-A-34567',
    vin: 'VF1RFA00123456789',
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
    odometer: 42150,
    daily_rate_minor: 35_000,
    currency: 'EUR',
    insurance_expires_on: '2027-04-30',
    inspection_expires_on: '2027-01-15',
    registration_expires_on: '2027-06-30',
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

const OPERATING: VehicleOperatingSummaryRow = {
  currency: 'EUR',
  rental_revenue_minor: 1_234_567,
  direct_expense_minor: 234_567,
  vehicle_expense_minor: 200_000,
  rental_expense_minor: 34_567,
  operating_contribution_minor: 1_000_000,
  rental_count: 12,
  expense_count: 4,
}

const state = vi.hoisted(
  () =>
    ({
      vehicle: null,
      documents: [],
      operating: [],
      permissions: null,
      readings: null,
    }) as unknown as TestState,
)

/*
 * Hoisted with the mock factories that use it: `vi.mock` is lifted above every
 * ordinary top-level declaration, so a plain const here is still uninitialised
 * when the factory runs.
 */
const noMutation = vi.hoisted(() => () => ({
  mutate: () => {},
  mutateAsync: () => Promise.resolve(),
  isPending: false,
}))

vi.mock('@/features/vehicles/queries', () => ({
  // RD-2. Undefined data means the form shows a generic hint, which is
  // what these tests have always exercised.
  useResolvedDeposit: () => ({ data: undefined, isPending: false, isError: false }),
  useVehicleDepositPolicy: () => ({ data: undefined, isPending: false, isError: false }),
  // The edit form offers a Category box built from the agency's own classes.
  // These tests are about everything else on the page, so the agency has
  // none and the box offers Uncategorized alone.
  useVehicleCategories: () => ({ data: [] }),
  vehicleKeys: {
    documents: (organizationId: string, vehicleId: string) => [
      'organization',
      organizationId,
      'vehicles',
      'documents',
      vehicleId,
    ],
  },
  useVehicle: () => ({ data: state.vehicle, isPending: false, isError: false, error: null }),
  useVehicleUsage: () => ({
    data: {
      rentals_count: 12,
      expenses_count: 4,
      financing_count: 1,
      documents_count: state.documents.length,
      images_count: 0,
      can_delete: false,
    },
  }),
  useVehicleImages: () => ({ data: [], isPending: false }),
  useVehiclePhotoUrls: () => new Map<string, string>(),
  useVehicleDocuments: () => ({ data: state.documents, isPending: false }),
  useVehicleReadings: () => ({ data: state.readings, isPending: false, isError: false }),
  useUpdateVehicle: noMutation,
  useUpdateOdometer: noMutation,
  useVehicleDisposals: () => ({ data: [], isPending: false }),
  useDisposeVehicle: noMutation,
  useReverseVehicleDisposal: noMutation,
  useDeleteVehicle: noMutation,
  useUploadVehiclePhoto: noMutation,
  useDeleteVehiclePhoto: noMutation,
  useSetPrimaryPhoto: noMutation,
  useTakeVehicleOffRoad: noMutation,
  useReturnVehicleToService: noMutation,
  useResolveLegacyMaintenance: noMutation,
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({
    id: 'org-1',
    name: 'Agency',
    locale: 'en',
    time_zone: 'Europe/Paris',
  }),
  usePermission: (permission: string) =>
    state.permissions === null ? true : state.permissions.has(permission),
}))

vi.mock('@/features/workspace/useOrganizationSettings', () => ({
  useComplianceOptions: () => ({ timeZone: 'Europe/Paris', leadDays: 30 }),
  useDistanceUnit: () => 'km',
}))

// `maintenance/api` builds its Supabase client at module scope, so importing it
// at all needs a configured environment. Nothing in this file calls it.
vi.mock('@/features/maintenance/api', () => ({
  fetchServicePlans: () => Promise.resolve([]),
  fetchMaintenanceForVehicle: () => Promise.resolve([]),
}))

vi.mock('@/features/maintenance/queries', () => ({
  useMaintenanceForVehicle: () => ({ data: [], isPending: false, isError: false }),
}))

vi.mock('@/features/gps/queries', () => ({
  useVehicleGps: () => ({ data: null, isPending: false }),
}))

vi.mock('@/features/expenses/queries', () => ({
  useVehicleOperatingSummary: () => ({ data: state.operating, isPending: false }),
  useExpenseList: () => ({ data: { rows: [], total: 0 }, isPending: false }),
}))

vi.mock('@/features/financing/queries', () => ({
  useVehicleAgreements: () => ({ data: [], isPending: false }),
  useVehicleFinancingSummary: () => ({ data: [], isPending: false }),
  useUpdateAcquisition: noMutation,
}))

function renderPage(entry = '/vehicles/vehicle-1') {
  // VehicleDocuments reaches for the real query client to invalidate its own
  // list after a write. Nothing here writes; it simply needs one to exist.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[entry]}>
          <VehicleDetailPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function tabStrip() {
  return screen.getByRole('tablist', { name: 'Vehicle sections' })
}

beforeEach(() => {
  state.vehicle = makeVehicle()
  state.documents = []
  state.operating = []
  state.permissions = null
  state.readings = null
})

/** §21.24 */
describe('tab navigation', () => {
  it('offers the six sections and opens on Overview', () => {
    renderPage()

    const tabs = within(tabStrip()).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Overview',
      'Rentals12',
      'Maintenance',
      'Financials',
      'Documents & photos',
      'Record summary',
    ])

    expect(within(tabStrip()).getByRole('tab', { name: /Overview/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'vehicle-tab-overview')
  })

  it('names the panel each tab controls, so a screen reader can follow', () => {
    renderPage()

    const overview = within(tabStrip()).getByRole('tab', { name: /Overview/ })
    expect(overview).toHaveAttribute('aria-controls', 'vehicle-panel-overview')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'vehicle-panel-overview')
  })

  it('switches sections on click, showing one panel at a time', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByText('Specifications')).toBeInTheDocument()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.queryByText('Specifications')).toBeNull()
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'vehicle-panel-documents')
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
  })

  it('keeps one stop in the tab order and moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    renderPage()

    const tabs = within(tabStrip()).getAllByRole('tab')
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')

    tabs[0]!.focus()
    await user.keyboard('{ArrowRight}')

    expect(within(tabStrip()).getByRole('tab', { name: /Rentals/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'vehicle-panel-rentals')

    await user.keyboard('{End}')
    expect(within(tabStrip()).getByRole('tab', { name: 'Record summary' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('does not promise a section it cannot fill: Record summary says there is no audit trail', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: 'Record summary' }))

    expect(screen.getByText(/no change-by-change audit trail/)).toBeInTheDocument()
    expect(screen.getByText('Contracts')).toBeInTheDocument()
    expect(screen.getByText('Financing plans')).toBeInTheDocument()
  })
})

describe('the operational header', () => {
  it('keeps every contextual action it had', () => {
    renderPage()

    expect(screen.getByRole('button', { name: 'Maintenance' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take off the road' })).toBeInTheDocument()
  })

  it('offers Return to service instead once the vehicle is off the road', () => {
    state.vehicle = makeVehicle({
      operational_status: 'unavailable',
      effective_status: 'unavailable',
      is_available_now: false,
      off_road_reason: 'Cracked windscreen',
    })
    renderPage()

    expect(screen.getByRole('button', { name: 'Return to service' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take off the road' })).toBeNull()
  })

  it('states availability in words as well as in a badge', () => {
    renderPage()

    // Colour and a dot are not enough on their own.
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.getByText('Bookable now')).toBeInTheDocument()
    expect(screen.getByText('12-A-34567')).toBeInTheDocument()
  })
})

/** §21.21 */
describe('compliance and maintenance', () => {
  it('keeps the three renewal rows and their states on Overview', () => {
    renderPage()

    expect(screen.getByText('Compliance')).toBeInTheDocument()
    expect(screen.getByText('Insurance')).toBeInTheDocument()
    expect(screen.getByText('Technical inspection')).toBeInTheDocument()
    expect(screen.getByText('Registration and road tax')).toBeInTheDocument()
    expect(screen.getByText(/Warnings 30 days before renewal/)).toBeInTheDocument()
  })

  it('keeps the service plan facts and the scheduling action', () => {
    renderPage()

    expect(screen.getByText('Service and maintenance')).toBeInTheDocument()
    expect(screen.getByText('Current odometer')).toBeInTheDocument()
    expect(screen.getByText('Service status')).toBeInTheDocument()
    expect(screen.getByText('Next service date')).toBeInTheDocument()
    expect(screen.getByText('Next service mileage')).toBeInTheDocument()
    expect(screen.getByText('Repeats every (days)')).toBeInTheDocument()
    expect(screen.getByText('Repeats every (km)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Schedule maintenance/ })).toHaveAttribute(
      'href',
      '/maintenance/new?vehicle=vehicle-1',
    )
  })

  it('reaches the maintenance history from the Maintenance section', async () => {
    const user = userEvent.setup()
    state.vehicle = makeVehicle({
      maintenance_id: 'maintenance-7',
      maintenance_reference: 'M-0007',
      maintenance_title: 'Brake pads',
      effective_status: 'maintenance',
      is_available_now: false,
    })
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: 'Maintenance' }))

    expect(screen.getByRole('link', { name: /Open maintenance history/ })).toHaveAttribute(
      'href',
      '/maintenance?vehicle=vehicle-1',
    )
    expect(screen.getByText('In maintenance · M-0007')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View maintenance details' })).toHaveAttribute(
      'href',
      '/maintenance/maintenance-7',
    )
  })
})

/** §21.22 */
describe('financials', () => {
  it('reports the authoritative figures unchanged, and never calls the contribution a profit', async () => {
    const user = userEvent.setup()
    state.operating = [OPERATING]
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: 'Financials' }))

    expect(screen.getByText('Running costs')).toBeInTheDocument()
    expect(screen.getByText('€12,345.67')).toBeInTheDocument()
    expect(screen.getByText('€2,345.67')).toBeInTheDocument()
    expect(screen.getByText('€10,000.00')).toBeInTheDocument()

    expect(screen.getByText('After direct costs')).toBeInTheDocument()
    expect(screen.getByText(/does not measure profit/)).toBeInTheDocument()
    expect(screen.queryByText(/^Profit$/)).toBeNull()

    expect(screen.getByText('12 contracts with activity')).toBeInTheDocument()
    expect(screen.getByText('4 costs recorded')).toBeInTheDocument()
    expect(screen.getByLabelText('Period')).toBeInTheDocument()
  })

  it('shows tax-inclusive settlements with internal transfers without calling them revenue', async () => {
    const user = userEvent.setup()
    state.operating = [
      {
        ...OPERATING,
        currency: 'USD',
        rental_revenue_minor: 21_095 + 4_000,
        direct_expense_minor: 0,
        vehicle_expense_minor: 0,
        rental_expense_minor: 0,
        operating_contribution_minor: 25_095,
        rental_count: 1,
        expense_count: 0,
      },
    ]
    renderPage()
    await user.click(within(tabStrip()).getByRole('tab', { name: 'Financials' }))
    expect(screen.getByText('Rental settlements')).toBeInTheDocument()
    expect(screen.getAllByText(/250[.,]95/)).toHaveLength(2)
    expect(screen.getByText(/1 contract with activity/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /sales tax where charged, deposits applied to charges and customer account transfers/,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^(Rental revenue|Operating contribution)$/)).toBeNull()
  })

  it('offers the acquisition and financing functionality in the same section', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: 'Financials' }))

    expect(screen.getByText('Financing')).toBeInTheDocument()
  })
})

/** §21.23 */
describe('documents and photos', () => {
  it('keeps both sections, with one add action each and no duplicate in the empty state', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.getByText('Documents')).toBeInTheDocument()
    expect(screen.getByText('Photos')).toBeInTheDocument()

    // The duplicate contextual action the owner flagged: the header button is
    // the only way in, and the empty state points at it rather than repeating it.
    expect(screen.getAllByRole('button', { name: 'Add document' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add photos' })).toHaveLength(1)
    expect(screen.getByText('No supporting documents recorded')).toBeInTheDocument()
    expect(screen.getByText('No photos yet')).toBeInTheDocument()
  })

  it('shows a recorded document with its renewal date and its attachment action', async () => {
    const user = userEvent.setup()
    state.documents = [
      {
        id: 'doc-1',
        organization_id: 'org-1',
        vehicle_id: 'vehicle-1',
        document_type: 'insurance',
        document_number: 'POL-99',
        issuer: 'Allianz',
        issued_on: '2026-01-01',
        expires_on: '2027-04-30',
        notes: null,
        file_path: null,
        created_by: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.getByText('POL-99')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Attach/ })).toBeInTheDocument()
    expect(screen.queryByText('No supporting documents recorded')).toBeNull()
  })

  it('hides the add actions from a reader who cannot edit', async () => {
    const user = userEvent.setup()
    state.permissions = new Set(['maintenance.view', 'expenses.view', 'financing.view'])
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.queryByRole('button', { name: 'Add document' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add photos' })).toBeNull()
  })
})

describe('the recorded readings', () => {
  it('shows the recorded odometer and does not invent a fuel level to fill the tile', () => {
    /*
     * The odometer is answered; the percentage is not. That is the real shape
     * of this vehicle's data — `vehicles.odometer` is maintained on every
     * handover, while a percentage exists only once a rental has been returned
     * — and the tile must show the one and refuse to guess the other.
     */
    state.readings = {
      vehicleId: 'vehicle-1',
      organizationId: 'org-1',
      odometer: { value: 42_150, recordedAt: null, source: 'vehicle_record' },
      energyPercent: { value: null, recordedAt: null, source: null },
    }
    renderPage()

    // Scoped: the service card quotes the same reading, which is the point —
    // one recorded number, shown wherever it is needed, never two.
    expect(screen.getByText('Last recorded odometer').closest('div')).toHaveTextContent('42,150 km')
    expect(screen.getByText('Last recorded fuel').closest('div')).toHaveTextContent('Not recorded')
  })

  it('says "Not recorded" when no reading has been taken, rather than quoting the fleet row', () => {
    /*
     * The regression this guards: the tile once read `vehicles.odometer`
     * directly. A vehicle whose readings query answers nothing must say so —
     * the fleet row carrying a number is not the same fact as somebody having
     * recorded a reading.
     */
    state.readings = null
    renderPage()

    expect(screen.getByText('Last recorded odometer').closest('div')).toHaveTextContent(
      'Not recorded',
    )
  })

  it('does not infer a physical location from availability', () => {
    // The vehicle is available and has no tracker. Tracking says the position
    // is unknown and says out loud that this is not the same as being on the
    // lot — the exact inference the owner asked never to be made.
    renderPage()

    expect(screen.getByText(/different from it being at the depot/)).toBeInTheDocument()
  })
})

describe('the current-or-next contract tile', () => {
  it('does not claim a vehicle with twelve contracts behind it is referenced by none', () => {
    /*
     * THE DEFECT. The tile reads two columns of the fleet view — the ACTIVE
     * contract and the next RESERVED one — and both empty the moment a hire is
     * returned. It captioned that "No contract references this vehicle", which
     * is a claim about the whole record and false for every car that has ever
     * been hired out. This fixture's usage query answers twelve contracts.
     */
    renderPage()

    const tile = screen.getByText('Current or next contract').closest('div')!
    expect(tile).toHaveTextContent('None booked')
    expect(tile).toHaveTextContent('No active or upcoming contracts.')
    expect(screen.queryByText(/No contract references this vehicle/)).toBeNull()
  })

  it('still names the contract a vehicle is out on', () => {
    state.vehicle = makeVehicle({
      current_rental_id: 'rental-9',
      current_rental_reference: 'R-0001',
      current_rental_ends_at: '2026-07-02T09:00:00Z',
      effective_status: 'rented',
      is_available_now: false,
    })
    renderPage()

    expect(screen.getByText('Out on contract')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'R-0001' })).toBeInTheDocument()
  })

  it('leaves the count of everything that references the vehicle where it belongs', async () => {
    /*
     * On Rentals, which reads it from the usage query. The tile has no access
     * to that number and must not imply one.
     *
     * This case originally asserted the footer sentence "N contracts reference
     * this vehicle. The full list is in Contracts…". That sentence is gone,
     * and rightly so: it sent the reader to another screen for a list that now
     * sits on this one. What still has to be true is the part that was never
     * about the wording -- the tile makes no claim about the whole record, and
     * nothing points elsewhere for the contracts.
     */
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByText(/No active or upcoming contracts\./)).toBeInTheDocument()
    expect(screen.queryByText(/contracts reference/)).not.toBeInTheDocument()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Rentals/ }))

    expect(screen.queryByText(/full list is in Contracts/)).not.toBeInTheDocument()
  })
})

describe('a renewal date and a document are different records', () => {
  it('shows three renewal dates on Overview and no supporting documents on Documents', async () => {
    /*
     * THE DEFECT, exactly as reported: Overview carries insurance, inspection
     * and registration renewal dates from the vehicle's own row, while the
     * Documents tab said "No documents recorded" — which read as a
     * contradiction of the panel one tab away. The renewal dates are not
     * documents, and the empty state now says which of the three things is
     * missing.
     */
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByText('Compliance')).toBeInTheDocument()
    expect(screen.getByText('Insurance')).toBeInTheDocument()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.getByText('No supporting documents recorded')).toBeInTheDocument()
    expect(
      screen.getByText(/renewal dates under Compliance are kept on the vehicle record/),
    ).toBeInTheDocument()
  })

  it('says in the card header that the renewal dates are not documents', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(
      screen.getByText(/held on the vehicle record itself and are not documents/),
    ).toBeInTheDocument()
  })

  it('creates no document record from a renewal date', async () => {
    // The vehicle fixture carries all three renewal dates. If any of them were
    // ever turned into a row here, the list would replace the empty state and
    // the agency would have two sources of truth for one certificate.
    const user = userEvent.setup()
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    expect(screen.getByText('No supporting documents recorded')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('distinguishes a recorded document from an uploaded certificate', async () => {
    const user = userEvent.setup()
    state.documents = [
      {
        id: 'doc-1',
        organization_id: 'org-1',
        vehicle_id: 'vehicle-1',
        document_type: 'insurance',
        document_number: 'POL-99',
        issuer: 'Allianz',
        issued_on: '2026-01-01',
        expires_on: '2027-04-30',
        notes: null,
        file_path: null,
        created_by: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]
    renderPage()

    await user.click(within(tabStrip()).getByRole('tab', { name: /Documents & photos/ }))

    // The record exists; the certificate behind it does not, and a reader who
    // cannot attach one could previously not tell.
    expect(screen.getByText('POL-99')).toBeInTheDocument()
    expect(screen.getByText(/No file attached/)).toBeInTheDocument()
  })
})

describe('the Record summary section', () => {
  it('opens from a link already written to ?tab=history', () => {
    // The label changed. Every deep link that exists did not.
    renderPage('/vehicles/vehicle-1?tab=history')

    expect(within(tabStrip()).getByRole('tab', { name: 'Record summary' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'vehicle-panel-history')
  })

  it('keeps the counts, the timestamps and the explanation of what it is not', () => {
    renderPage('/vehicles/vehicle-1?tab=history')

    // Scoped to the panel: the strip above carries the same two words.
    const panel = within(screen.getByRole('tabpanel'))
    expect(panel.getByText('Record summary')).toBeInTheDocument()
    expect(screen.getByText('Contracts')).toBeInTheDocument()
    expect(screen.getByText('Expenses')).toBeInTheDocument()
    expect(screen.getByText('Financing plans')).toBeInTheDocument()
    expect(screen.getByText('Documents')).toBeInTheDocument()
    expect(screen.getByText('Photos')).toBeInTheDocument()
    expect(screen.getByText('Added')).toBeInTheDocument()
    expect(screen.getByText('Last changed')).toBeInTheDocument()
    expect(screen.getByText(/no change-by-change audit trail/)).toBeInTheDocument()
  })
})
