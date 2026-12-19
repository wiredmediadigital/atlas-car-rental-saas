import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { EQUIPMENT_FEATURES } from '../equipment'

import { VehicleEquipmentCard } from './VehicleEquipmentCard'

/**
 * The Equipment & features section of a vehicle's page.
 *
 * ONE RULE IS LOAD-BEARING HERE and the rest follows from it: what is not
 * recorded is not shown. There is no row of seventeen features with crosses
 * against the fourteen a car has not got, because an unticked box means
 * "nobody ticked it" -- which covers both "the car has not got it" and "nobody
 * has been round the car yet" -- and the column cannot tell those apart. A
 * cross would turn missing information into a claim, and the person reading it
 * would be at a counter telling a customer the car has no reversing camera.
 *
 * The wording of the empty state carries the same distinction: "No equipment
 * recorded" is a statement about the record and is true; "this vehicle has no
 * equipment" is a statement about the car and nobody has checked it.
 */

describe('a vehicle with equipment recorded', () => {
  it('names what is fitted, under the heading it belongs to', () => {
    render(<VehicleEquipmentCard equipment={['bluetooth', 'parking_sensors']} />)

    expect(screen.getByText('Bluetooth')).toBeInTheDocument()
    expect(screen.getByText('Parking sensors')).toBeInTheDocument()
    expect(screen.getByText('Connectivity and entertainment')).toBeInTheDocument()
    expect(screen.getByText('Driving assistance')).toBeInTheDocument()
  })

  it('shows no heading for a group with nothing in it', () => {
    /*
     * This is what keeps a car with one feature recorded to one line rather
     * than three headings' worth of whitespace over two empty boxes.
     */
    render(<VehicleEquipmentCard equipment={['bluetooth']} />)

    expect(screen.getByText('Connectivity and entertainment')).toBeInTheDocument()
    expect(screen.queryByText('Comfort and convenience')).not.toBeInTheDocument()
    expect(screen.queryByText('Driving assistance')).not.toBeInTheDocument()
  })

  it('shows nothing at all about the features it has not got', () => {
    render(<VehicleEquipmentCard equipment={['bluetooth']} />)

    const absent = EQUIPMENT_FEATURES.filter((feature) => feature.value !== 'bluetooth')
    for (const feature of absent) {
      expect(screen.queryByText(feature.label)).not.toBeInTheDocument()
    }
  })

  it('lists features in catalogue order, not the order they were stored', () => {
    render(
      <VehicleEquipmentCard equipment={['reversing_camera', 'air_conditioning', 'heated_seats']} />,
    )

    const items = screen.getAllByRole('listitem').map((item) => item.textContent)
    // Two vehicles with the same equipment read the same way round.
    expect(items).toEqual(['Air conditioning', 'Heated seats', 'Reversing camera'])
  })

  it('ignores a stored feature this build has never heard of', () => {
    // A later migration can add an eighteenth value. An older build shows what
    // it can name and nothing else -- never `heated_steering_wheel` raw.
    render(<VehicleEquipmentCard equipment={['bluetooth', 'heated_steering_wheel']} />)

    expect(screen.getByText('Bluetooth')).toBeInTheDocument()
    expect(screen.queryByText(/heated_steering_wheel/)).not.toBeInTheDocument()
  })

  it('carries no price beside any feature', () => {
    /*
     * Equipment is part of the car and is never charged for. The chargeable
     * things an agency hands over are optional products with their own module;
     * a currency symbol in this card would be the first step to billing for a
     * sunroof.
     */
    const { container } = render(
      <VehicleEquipmentCard equipment={['bluetooth', 'built_in_navigation']} />,
    )

    expect(container.textContent ?? '').not.toMatch(/[$€£]/)
    expect(container.textContent ?? '').not.toMatch(/per day|price|extra/i)
  })
})

describe('a vehicle with no equipment recorded', () => {
  it('says the record is empty, not that the car is bare', () => {
    render(<VehicleEquipmentCard equipment={[]} />)

    // THE DISTINCTION. One of these sentences is true and the other is a
    // claim nobody has checked.
    expect(screen.getByText(/No equipment recorded/)).toBeInTheDocument()
    expect(screen.queryByText(/has no equipment/i)).not.toBeInTheDocument()
  })

  it('reads the same for a row that carries nothing at all', () => {
    // `'{}'` and a missing column are the same answer on screen, which is the
    // honest consequence of a column that cannot tell them apart.
    render(<VehicleEquipmentCard equipment={null} />)
    expect(screen.getByText(/No equipment recorded/)).toBeInTheDocument()
  })

  it('shows no feature names at all', () => {
    render(<VehicleEquipmentCard equipment={[]} />)

    for (const feature of EQUIPMENT_FEATURES) {
      expect(screen.queryByText(feature.label)).not.toBeInTheDocument()
    }
  })
})

describe('fitting on a telephone', () => {
  /*
   * jsdom has no layout engine: it cannot measure a box or tell you that
   * something overflowed. These assert the LAYOUT CONTRACT instead -- that the
   * things that have to wrap are told to wrap, and that nothing is given a
   * fixed width it could overflow a 320px screen with. It is a weaker check
   * than a real viewport and is written down as one; the rendering itself is
   * verified by eye.
   */
  it('wraps its chips rather than running them off the side', () => {
    render(
      <VehicleEquipmentCard
        equipment={['air_conditioning', 'climate_control', 'heated_seats', 'keyless_entry']}
      />,
    )

    const list = screen.getAllByRole('list')[0]!
    expect(list.className).toContain('flex-wrap')
  })

  it('lets a long feature name break instead of widening the card', () => {
    render(<VehicleEquipmentCard equipment={['adaptive_cruise_control']} />)

    const label = screen.getByText('Adaptive cruise control')
    expect(label.className).toContain('break-words')
    // min-w-0 on the flex child is what actually permits the break; without
    // it a flex item refuses to shrink below its content.
    expect(label.closest('li')!.className).toContain('min-w-0')
  })
})
