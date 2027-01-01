import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import type { ReadingSource, VehicleReadings } from '@/features/vehicles/readings'
import type { FuelType, VehicleFleetEntry } from '@/types/database'

import { VehicleRentalActivity } from './VehicleRentalActivity'
import { VehicleSpecifications } from './VehicleSpecifications'
import { VehicleSummaryMetrics } from './VehicleSummaryMetrics'

/** The flat pair a display test cares about, before it is wrapped. */
interface FlatReadings {
  odometer: number | null
  energyPercent: number | null
  recordedAt?: string | null
  source?: ReadingSource | null
}

/**
 * The authoritative readings shape, built from that flat pair.
 *
 * Each reading carries its own timestamp and provenance, because the odometer
 * and the percentage come from different sources at different moments. A test
 * about what the tile prints should not have to spell that out six times, so
 * the wrapping happens here and the cases below stay readable.
 *
 * A null value takes a null timestamp and a null source with it: an absent
 * reading was never taken anywhere, and saying otherwise would be the exact
 * fabrication these tests exist to refuse.
 */
function readingsOf(flat: FlatReadings): VehicleReadings {
  const wrap = (value: number | null) => ({
    value,
    recordedAt: value === null ? null : (flat.recordedAt ?? null),
    source: value === null ? null : (flat.source ?? null),
  })
  return {
    vehicleId: 'vehicle-1',
    organizationId: 'org-1',
    odometer: wrap(flat.odometer),
    energyPercent: wrap(flat.energyPercent),
  }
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
    updated_at: '2026-01-01T00:00:00Z',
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

interface RentalContext {
  current_rental_id: string | null
  current_rental_reference: string | null
  current_rental_ends_at: string | null
  next_rental_id: string | null
  next_rental_reference: string | null
  next_rental_starts_at: string | null
}

const NO_RENTAL: RentalContext = {
  current_rental_id: null,
  current_rental_reference: null,
  current_rental_ends_at: null,
  next_rental_id: null,
  next_rental_reference: null,
  next_rental_starts_at: null,
}

function renderMetrics({
  readings,
  fuelType = 'diesel',
  rental = NO_RENTAL,
}: {
  readings: FlatReadings | null
  fuelType?: FuelType | null
  rental?: RentalContext
}) {
  return render(
    <MemoryRouter>
      <VehicleSummaryMetrics
        readings={readings === null ? null : readingsOf(readings)}
        fuelType={fuelType}
        distanceUnit="km"
        dailyRateMinor={35_000}
        currency="EUR"
        rental={rental}
        locale="en"
        timeZone="Europe/Paris"
      />
    </MemoryRouter>,
  )
}

function renderSpecifications(overrides: Partial<VehicleFleetEntry> = {}) {
  return render(
    <MemoryRouter>
      <VehicleSpecifications
        vehicle={makeVehicle(overrides)}
        distanceUnit="km"
        locale="en"
        timeZone="Europe/Paris"
      />
    </MemoryRouter>,
  )
}

/** §21.1 — the display half: a recorded door count reaches the screen. */
describe('vehicle specifications', () => {
  it('shows the recorded number of doors', () => {
    renderSpecifications({ doors: 3 })

    const doors = screen.getByText('Doors').closest('div')
    expect(doors).not.toBeNull()
    expect(doors!).toHaveTextContent('3')
  })

  it('says a missing door count is not recorded rather than showing a dash or a zero', () => {
    renderSpecifications({ doors: null })

    const doors = screen.getByText('Doors').closest('div')
    expect(doors!).toHaveTextContent('Not recorded')
    expect(doors!).not.toHaveTextContent('0')
  })

  it('keeps fuel type a fuel type and never a percentage', () => {
    // The owner's warning: "Diesel" is what the car drinks and has nothing to
    // do with how full the tank is. A percentage anywhere in this card would
    // mean the two had been confused.
    renderSpecifications({ fuel_type: 'diesel' })

    const fuelType = screen.getByText('Fuel type').closest('div')
    expect(fuelType!).toHaveTextContent('Diesel')
    expect(screen.queryByText(/%/)).toBeNull()
  })

  it('does not invent a specification the record does not carry', () => {
    renderSpecifications({ category: null, transmission: null, seats: null, color: null })

    // Four chips with nothing recorded, plus the VIN row if that were blank too.
    expect(screen.getAllByText('Not recorded').length).toBeGreaterThanOrEqual(4)
    expect(screen.queryByText(/Hatchback|Front-wheel|Automatic/)).toBeNull()
  })

  it('keeps the identifiers, the added date and the pricing terms', () => {
    renderSpecifications()

    expect(screen.getByText('VF1RFA00123456789')).toBeInTheDocument()
    expect(screen.getByText('VIN / chassis')).toBeInTheDocument()
    expect(screen.getByText('Added')).toBeInTheDocument()
    // The registration lives in the identity header, which never leaves the
    // screen, and is deliberately not repeated one card below it.
    expect(screen.queryByText('12-A-34567')).toBeNull()
    expect(screen.getByText('Daily rate, unlimited distance')).toBeInTheDocument()
    expect(screen.getByText(/€350\.00\/day/)).toBeInTheDocument()
  })

  it('keeps an included-distance allowance visible', () => {
    renderSpecifications({
      pricing_model: 'daily_included',
      included_distance: 200,
      distance_rate_minor: 25,
    })

    expect(screen.getByText(/200 km\/day included/)).toBeInTheDocument()
  })
})

describe('the operational summary metrics', () => {
  /** §21.7 */
  it('shows the last recorded odometer in the configured distance unit', () => {
    renderMetrics({
      readings: { odometer: 42150, energyPercent: null, recordedAt: null, source: null },
    })

    expect(screen.getByText('42,150 km')).toBeInTheDocument()
  })

  /** §21.8 */
  it('shows a recorded percentage, and calls it Fuel on a combustion vehicle', () => {
    renderMetrics({
      fuelType: 'petrol',
      readings: { odometer: 10, energyPercent: 42, recordedAt: null, source: null },
    })

    expect(screen.getByText('Last recorded fuel')).toBeInTheDocument()
    expect(screen.getByText('42%')).toBeInTheDocument()
  })

  it.each([
    ['electric', 'Last recorded battery'],
    ['plug_in_hybrid', 'Last recorded battery'],
    ['hybrid', 'Last recorded fuel'],
    ['petrol', 'Last recorded fuel'],
    ['diesel', 'Last recorded fuel'],
  ] as [FuelType, string][])('labels a %s vehicle "%s"', (fuelType, label) => {
    // The word comes from the shared energy helper, so this screen and the
    // handover screens cannot disagree about what the percentage is OF.
    renderMetrics({
      fuelType,
      readings: { odometer: null, energyPercent: 55, recordedAt: null, source: null },
    })

    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('says Fuel, not Battery, when no fuel type was recorded', () => {
    renderMetrics({
      fuelType: null,
      readings: { odometer: null, energyPercent: 55, recordedAt: null, source: null },
    })

    expect(screen.getByText('Last recorded fuel')).toBeInTheDocument()
  })

  /** §21.9 */
  it('does not fabricate a reading when none exists', () => {
    renderMetrics({ readings: null })

    expect(screen.getAllByText('Not recorded')).toHaveLength(2)
    expect(screen.queryByText(/km$/)).toBeNull()
    expect(screen.queryByText(/%/)).toBeNull()
  })

  it('does not fabricate a timestamp for a reading that has none', () => {
    renderMetrics({
      readings: { odometer: 42150, energyPercent: null, recordedAt: null, source: null },
    })

    expect(screen.getByText('Recorded by your team, not by a tracker')).toBeInTheDocument()
    expect(screen.queryByText(/^Recorded \d/)).toBeNull()
  })

  /** §21.10 — the classic falsy bug. Zero is a reading. */
  it('shows a recorded zero percent as 0%, never as "Not recorded"', () => {
    renderMetrics({
      readings: { odometer: 0, energyPercent: 0, recordedAt: null, source: null },
    })

    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText('0 km')).toBeInTheDocument()
    // Both readings exist, so neither tile may claim an absence.
    expect(screen.queryByText('Not recorded')).toBeNull()
  })

  it('shows the base daily rate in the agency currency', () => {
    renderMetrics({ readings: null })

    expect(screen.getByText('€350.00')).toBeInTheDocument()
  })

  it('names the contract the vehicle is out on, and links to it', () => {
    renderMetrics({
      readings: null,
      rental: {
        ...NO_RENTAL,
        current_rental_id: 'rental-9',
        current_rental_reference: 'R-0001',
        current_rental_ends_at: '2026-07-02T09:00:00Z',
      },
    })

    expect(screen.getByText('Out on contract')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'R-0001' })).toHaveAttribute(
      'href',
      '/rentals/rental-9',
    )
  })

  it('falls back to the next reservation, and says so plainly when there is none', () => {
    const { unmount } = renderMetrics({
      readings: null,
      rental: {
        ...NO_RENTAL,
        next_rental_id: 'rental-10',
        next_rental_reference: 'R-0002',
        next_rental_starts_at: '2026-07-10T09:00:00Z',
      },
    })
    expect(screen.getByText('Next reservation')).toBeInTheDocument()
    unmount()

    renderMetrics({ readings: null })
    expect(screen.getByText('None booked')).toBeInTheDocument()
  })
})

describe('rental activity', () => {
  it('says the vehicle is free and points at the history, not at Contracts', () => {
    render(
      <MemoryRouter>
        <VehicleRentalActivity vehicle={NO_RENTAL} locale="en" timeZone="Europe/Paris" />
      </MemoryRouter>,
    )

    // The old copy read "No contracts booked" above a sentence saying that N
    // contracts referenced the vehicle and the list lived elsewhere. Both
    // halves were true; together they said the record did not exist here.
    expect(screen.getByText('Not out and nothing reserved')).toBeInTheDocument()
    expect(screen.queryByText(/full list is in Contracts/)).not.toBeInTheDocument()
    expect(screen.getByText(/history below/)).toBeInTheDocument()
  })

  it('opens the contract it is out on from its own number', () => {
    render(
      <MemoryRouter>
        <VehicleRentalActivity
          vehicle={{
            ...NO_RENTAL,
            current_rental_id: 'rental-9',
            current_rental_reference: 'R-0009',
            current_rental_ends_at: '2026-07-01T09:00:00Z',
          }}
          locale="en"
          timeZone="Europe/Paris"
        />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Open contract R-0009' })
    expect(link).toHaveAttribute('href', '/rentals/rental-9')
  })
})
