import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { parseBookingPage, type PublicVehicle } from './api'
import { FleetRefine } from './components/FleetRefine'
import { VehicleCard } from './components/VehicleCard'
import { availableBodyTypes, availableEquipment, refineVehicles } from './refine'

/**
 * What a stranger sees of a vehicle's specification, and what they do not.
 *
 * The boundary this sits behind is asserted in SQL
 * (`supabase/tests/fleet-vehicle-specifications.test.ts`): the projection
 * returns the four new columns and still no plate, VIN, odometer or
 * acquisition figure. What is checked HERE is the half the database cannot
 * enforce -- that the page shows a specification as a FACT ABOUT THE CAR and
 * never as something with a price on it, that an unrecorded specification is
 * simply absent rather than guessed or announced, and that narrowing the list
 * does not accidentally publish how big the fleet is.
 */

const VEHICLE: PublicVehicle = {
  id: 'vehicle-1',
  make: 'Renault',
  model: 'Clio',
  year: 2023,
  category: 'Economy',
  transmission: 'manual',
  fuelType: 'petrol',
  seats: 5,
  doors: 5,
  bodyType: 'hatchback',
  drivetrain: 'fwd',
  luggageCapacity: 2,
  equipment: ['air_conditioning', 'bluetooth'],
  imageUrl: null,
  currency: 'EUR',
  dailyRateMinor: 4500,
  billableDays: 3,
  quotedTotalMinor: 13_500,
  securityDepositMinor: null,
  pricingModel: 'daily',
  baseChargeMinor: 0,
  distanceRateMinor: 0,
  includedDistance: 0,
  distanceUnit: 'km',
  isAvailable: true,
}

const BARE: PublicVehicle = {
  ...VEHICLE,
  id: 'vehicle-2',
  make: 'Dacia',
  model: 'Sandero',
  bodyType: null,
  drivetrain: null,
  luggageCapacity: null,
  equipment: [],
}

describe('the card a visitor chooses from', () => {
  it('says what the car is, in words rather than identifiers', () => {
    render(<VehicleCard vehicle={VEHICLE} />)

    const card = screen.getByTestId('vehicle-card')
    expect(card).toHaveTextContent('Hatchback')
    expect(card).toHaveTextContent('Front-wheel drive')
    expect(card).toHaveTextContent('2 bags')
    expect(card).not.toHaveTextContent('fwd')
  })

  it('keeps the agency’s own category beside the body type', () => {
    // Different questions: "Economy" is what the agency calls this class on
    // its price list, "Hatchback" is the shape of the car.
    render(<VehicleCard vehicle={VEHICLE} />)

    const card = screen.getByTestId('vehicle-card')
    expect(card).toHaveTextContent('Economy')
    expect(card).toHaveTextContent('Hatchback')
  })

  it('names the equipment that is fitted', () => {
    render(<VehicleCard vehicle={VEHICLE} />)

    const equipment = screen.getByRole('list', { name: 'Equipment' })
    expect(within(equipment).getByText('Air conditioning')).toBeInTheDocument()
    expect(within(equipment).getByText('Bluetooth')).toBeInTheDocument()
  })

  it('never says what a car has not got', () => {
    /*
     * No wall of crosses on a public page either, and for a sharper version of
     * the same reason: a renter told a car has no reversing camera will repeat
     * it, and nobody checked.
     */
    render(<VehicleCard vehicle={VEHICLE} />)

    const card = screen.getByTestId('vehicle-card')
    expect(card).not.toHaveTextContent('Reversing camera')
    expect(card).not.toHaveTextContent('Sunroof')
  })

  it('attaches no price to any feature', () => {
    /*
     * THE COMMERCIAL BOUNDARY on the one screen a stranger reads. Equipment is
     * part of the car and is included in whatever the car costs. The things an
     * agency charges for are optional products and do not appear on this page
     * at all, so a per-feature price here would be an invention.
     */
    render(<VehicleCard vehicle={VEHICLE} />)

    const equipment = screen.getByRole('list', { name: 'Equipment' })
    expect(equipment.textContent ?? '').not.toMatch(/[$€£]/)
    expect(equipment.textContent ?? '').not.toMatch(/per day|\+ ?\d/)
  })

  it('shows nothing where nothing was recorded, and guesses nothing', () => {
    render(<VehicleCard vehicle={BARE} />)

    const card = screen.getByTestId('vehicle-card')
    // Not "not recorded" at a stranger -- that is the agency's housekeeping,
    // not the visitor's business. And a Sandero is not called a hatchback
    // because most of them are.
    expect(card).not.toHaveTextContent('Not recorded')
    expect(card).not.toHaveTextContent('Hatchback')
    expect(screen.queryByRole('list', { name: 'Equipment' })).toBeNull()
  })

  it('counts the rest rather than listing seventeen chips', () => {
    render(
      <VehicleCard
        vehicle={{
          ...VEHICLE,
          equipment: [
            'air_conditioning',
            'bluetooth',
            'sunroof',
            'cruise_control',
            'parking_sensors',
            'usb_charging',
          ],
        }}
      />,
    )

    expect(screen.getByText('+2 more')).toBeInTheDocument()
  })
})

describe('reading the server’s answer', () => {
  it('accepts a payload carrying the new specifications', () => {
    const page = parseBookingPage({
      agency: {
        name: 'Agency',
        phone: null,
        logoUrl: null,
        timeZone: 'Europe/Paris',
        currency: 'EUR',
        acceptsRequests: true,
      },
      window: { from: '2027-03-01T09:00:00Z', to: '2027-03-04T09:00:00Z' },
      vehicles: [VEHICLE],
    })

    expect(page!.vehicles[0]!.bodyType).toBe('hatchback')
    expect(page!.vehicles[0]!.equipment).toEqual(['air_conditioning', 'bluetooth'])
  })

  it('refuses a vehicle whose equipment is not a list of identifiers', () => {
    /*
     * The parser accepts a payload whole or not at all, like the pricing one
     * and for the same reason: a half-read vehicle could be shown at another
     * car's price. A malformed equipment field is a payload this build cannot
     * read, not one it renders with holes in.
     */
    const page = parseBookingPage({
      agency: {
        name: 'Agency',
        phone: null,
        logoUrl: null,
        timeZone: 'Europe/Paris',
        currency: 'EUR',
        acceptsRequests: true,
      },
      window: { from: '2027-03-01T09:00:00Z', to: '2027-03-04T09:00:00Z' },
      vehicles: [{ ...VEHICLE, equipment: 'bluetooth' }],
    })

    expect(page).toBeNull()
  })
})

describe('narrowing an agency’s page', () => {
  const FLEET: PublicVehicle[] = [
    VEHICLE,
    BARE,
    {
      ...VEHICLE,
      id: 'vehicle-3',
      make: 'Peugeot',
      model: 'Rifter',
      bodyType: 'mpv',
      equipment: ['air_conditioning', 'reversing_camera'],
    },
  ]

  it('offers only the kinds of car this agency actually has', () => {
    // Nine body types over a fleet of two shapes is seven ways to empty the
    // page, which is worse than no filter.
    expect(availableBodyTypes(FLEET).map((option) => option.value)).toEqual(['hatchback', 'mpv'])
  })

  it('offers only equipment somebody on this page actually has', () => {
    expect(availableEquipment(FLEET).map((feature) => feature.value)).toEqual([
      'air_conditioning',
      'bluetooth',
      'reversing_camera',
    ])
  })

  it('narrows to one kind of car', () => {
    const shown = refineVehicles(FLEET, { bodyType: 'mpv', equipment: [] })
    expect(shown.map((vehicle) => vehicle.id)).toEqual(['vehicle-3'])
  })

  it('excludes a car whose body type nobody recorded', () => {
    // Honest rather than harsh: showing it to somebody who asked for an estate
    // would be presenting a car nobody has said is one.
    const shown = refineVehicles(FLEET, { bodyType: 'hatchback', equipment: [] })
    expect(shown.map((vehicle) => vehicle.id)).not.toContain('vehicle-2')
  })

  it('requires every feature asked for, not any of them', () => {
    const shown = refineVehicles(FLEET, {
      bodyType: null,
      equipment: ['air_conditioning', 'reversing_camera'],
    })
    expect(shown.map((vehicle) => vehicle.id)).toEqual(['vehicle-3'])
  })

  it('shows the whole fleet when nothing is asked for', () => {
    expect(refineVehicles(FLEET, { bodyType: null, equipment: [] })).toHaveLength(3)
  })

  it('lets a visitor tick and untick a feature', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <FleetRefine
        vehicles={FLEET}
        value={{ bodyType: null, equipment: [] }}
        onChange={onChange}
      />,
    )

    await user.click(screen.getByRole('checkbox', { name: /Bluetooth/ }))
    expect(onChange).toHaveBeenCalledWith({ bodyType: null, equipment: ['bluetooth'] })

    onChange.mockClear()
    render(
      <FleetRefine
        vehicles={FLEET}
        value={{ bodyType: null, equipment: ['bluetooth'] }}
        onChange={onChange}
      />,
    )
    await user.click(screen.getAllByRole('checkbox', { name: /Bluetooth/ })[1]!)
    expect(onChange).toHaveBeenCalledWith({ bodyType: null, equipment: [] })
  })

  it('publishes no count of the fleet, matching or otherwise', () => {
    /*
     * How busy an agency is and how much it has is commercially theirs. The
     * server refuses to publish a utilisation figure; a filter row saying
     * "3 of 9 match" would reconstruct one from the page.
     */
    const { container } = render(
      <FleetRefine vehicles={FLEET} value={{ bodyType: null, equipment: [] }} onChange={vi.fn()} />,
    )

    expect(container.textContent ?? '').not.toMatch(/\d+\s*(of|cars|vehicles|match)/i)
  })

  it('renders nothing at all for an agency that has recorded nothing', () => {
    const { container } = render(
      <FleetRefine
        vehicles={[BARE]}
        value={{ bodyType: null, equipment: [] }}
        onChange={vi.fn()}
      />,
    )

    // No empty box with a heading over it on a page that cannot use it.
    expect(container.firstChild).toBeNull()
  })
})

/*
 * RD-2, section 6.7. A deposit is refundable and a rental charge is not, so a
 * visitor must never read them as one figure.
 */
describe('the security deposit on a public card', () => {
  it('states it separately from the rental price', () => {
    render(<VehicleCard vehicle={{ ...VEHICLE, securityDepositMinor: 50_000 }} />)

    expect(screen.getByText(/refundable security deposit/i)).toBeInTheDocument()
    expect(screen.getByText(/held separately from the rental charge/i)).toBeInTheDocument()
  })

  it('says so plainly when no deposit is required', () => {
    render(<VehicleCard vehicle={{ ...VEHICLE, securityDepositMinor: 0 }} />)

    expect(screen.getByText(/no security deposit required/i)).toBeInTheDocument()
  })

  it('says nothing at all when it could not be resolved', () => {
    // Not "0", which would promise a stranger something untrue.
    render(<VehicleCard vehicle={{ ...VEHICLE, securityDepositMinor: null }} />)

    expect(screen.queryByText(/security deposit/i)).not.toBeInTheDocument()
  })

  it('keeps the deposit out of the quoted total', () => {
    render(<VehicleCard vehicle={{ ...VEHICLE, securityDepositMinor: 50_000 }} />)

    // The price line is whatever it was; the deposit is an extra sentence.
    expect(screen.getByText(/refundable security deposit/i)).not.toHaveTextContent(/per day|total/i)
  })
})
