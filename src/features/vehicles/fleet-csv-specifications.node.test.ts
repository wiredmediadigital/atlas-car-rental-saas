// @vitest-environment node
/**
 * The fleet CSV carries the specifications and the equipment, both ways.
 *
 * WHAT THESE TESTS ARE GUARDING. Until 20261228100000 the importer deliberately
 * refused to offer these five columns, because `vehicles_import_batch` did not
 * name them and a value read from a file would have been reported as imported
 * and silently dropped. Now that both halves exist, the failure to fear is the
 * quiet one: a column that parses but produces nothing, a blank that becomes a
 * value, a zero that becomes a blank, or an export whose header no longer
 * matches the importer's field label so a round trip silently stops working.
 *
 * The database half -- that what is sent is actually persisted -- is in
 * `supabase/tests/vehicles-import-specifications.test.ts`, because only a real
 * database can prove it.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { ServiceOptions } from '@/lib/compliance/service'
import type { ExportContext } from '@/lib/export/csv-export'
import type { VehicleFleetEntry } from '@/types/database'

import {
  buildImportTemplate,
  EQUIPMENT_CSV_DELIMITER,
  guessColumnMapping,
  IMPORT_VALUE_REFERENCE,
  isImportable,
  parseCsv,
  validateImportRows,
  type VehicleImportRow,
} from './csv'
import { exportVehicles, resolveExportServiceDates, type VehicleExportRow } from './export'

const OPTIONS: ServiceOptions = {
  timeZone: 'Africa/Casablanca',
  leadDays: 30,
  now: new Date('2026-11-26T12:00:00.000Z'),
}

const CONTEXT: ExportContext = {
  agencyName: 'Atlas Cars',
  filterLabel: 'Fleet excluding archived',
  generatedAt: '2026-11-04T12:00:00.000Z',
}

/** Validate a whole file the way the dialog does: parse, match, check. */
function importFile(csv: string): VehicleImportRow[] {
  const parsed = parseCsv(csv)
  return validateImportRows(parsed, guessColumnMapping(parsed.headers), {
    currency: 'EUR',
    existingPlateKeys: new Set(),
    now: new Date('2026-11-26T12:00:00.000Z'),
  }).rows
}

/** One row, as the importer would hand it to the write path. */
function importOne(csv: string): VehicleImportRow {
  const rows = importFile(csv)
  expect(rows).toHaveLength(1)
  return rows[0]!
}

const HEADER =
  'Make,Model,Registration plate,Daily rate,Doors,Body type,Drivetrain,Luggage capacity,Equipment'

function fileWith(cells: string): string {
  return `${HEADER}\nRenault,Clio,AA-123-BB,350,${cells}\n`
}

/** The columns a file written before any of this existed carries. */
const LEGACY_FILE =
  'Make,Model,Registration plate,Model year,Colour,Category,Odometer,Daily rate,Fuel type,Transmission,Seats,Notes\n' +
  'Renault,Clio,AA-123-BB,2023,White,Economy,42150,350,Diesel,Manual,5,Winter tyres\n'

describe('the five specification columns are read', () => {
  it('reads canonical identifiers into the values the write path sends', () => {
    const row = importOne(fileWith('5,suv,awd,4,air_conditioning;bluetooth;reversing_camera'))

    expect(isImportable(row)).toBe(true)
    expect(row.values).not.toBeNull()
    expect(row.values!.doors).toBe(5)
    expect(row.values!.bodyType).toBe('suv')
    expect(row.values!.drivetrain).toBe('awd')
    expect(row.values!.luggageCapacity).toBe(4)
    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('accepts the labels a person reads on screen as well as the identifiers', () => {
    const row = importOne(fileWith('5,SUV,All-wheel drive,4,Air conditioning;Bluetooth'))

    expect(isImportable(row)).toBe(true)
    expect(row.values!.bodyType).toBe('suv')
    expect(row.values!.drivetrain).toBe('awd')
    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth'])
  })

  it('ignores surrounding whitespace and casing in every one of them', () => {
    const row = importOne(fileWith('  5 , SUV ,  AWD ,  4 ,"  bluetooth ;  SUNROOF  "'))

    expect(isImportable(row)).toBe(true)
    expect(row.values!.doors).toBe(5)
    expect(row.values!.bodyType).toBe('suv')
    expect(row.values!.drivetrain).toBe('awd')
    expect(row.values!.luggageCapacity).toBe(4)
    expect(row.values!.equipment).toEqual(['sunroof', 'bluetooth'])
  })

  it('stores equipment in the catalogue order, not the order the file listed it', () => {
    // The order is the shared catalogue's, so two files listing the same
    // features in different orders produce the same vehicle.
    const row = importOne(fileWith('5,suv,awd,4,reversing_camera;bluetooth;air_conditioning'))

    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('reads a quoted equipment cell and a semicolon list identically', () => {
    const quoted = importOne(fileWith('5,suv,awd,4,"bluetooth;sunroof"'))
    const bare = importOne(fileWith('5,suv,awd,4,bluetooth;sunroof'))

    expect(quoted.values!.equipment).toEqual(bare.values!.equipment)
    expect(bare.values!.equipment).toEqual(['sunroof', 'bluetooth'])
  })
})

describe('a blank is never filled in', () => {
  it('leaves every specification unrecorded when the cells are blank', () => {
    const row = importOne(fileWith(',,,,'))

    expect(isImportable(row)).toBe(true)
    expect(row.values!.doors).toBeNull()
    expect(row.values!.bodyType).toBeNull()
    expect(row.values!.drivetrain).toBeNull()
    expect(row.values!.luggageCapacity).toBeNull()
    expect(row.values!.equipment).toEqual([])
  })

  it('infers nothing about the body from the make, the model or the category', () => {
    /*
     * A Clio is a hatchback and this importer must not say so. The agency
     * records what it knows; a plausible guess is the thing that later gets
     * quoted to a customer as a fact.
     */
    const row = importOne(fileWith(',,,,'))

    expect(row.values!.bodyType).toBeNull()
  })

  it('keeps zero luggage capacity as zero, which is not the same as blank', () => {
    const zero = importOne(fileWith('2,coupe,rwd,0,'))
    const blank = importOne(fileWith('2,coupe,rwd,,'))

    expect(zero.values!.luggageCapacity).toBe(0)
    expect(blank.values!.luggageCapacity).toBeNull()
    expect(zero.values!.luggageCapacity).not.toBe(blank.values!.luggageCapacity)
  })
})

describe('what the file gets wrong is reported, not dropped', () => {
  function issueFor(row: VehicleImportRow, field: string): string | undefined {
    return row.issues.find((issue) => issue.field === field)?.message
  }

  it('names an unrecognised body type and refuses the row', () => {
    const row = importOne(fileWith('5,spaceship,awd,4,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'bodyType')).toContain('spaceship')
  })

  it('names an unrecognised drivetrain and refuses the row', () => {
    const row = importOne(fileWith('5,suv,hovercraft,4,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'drivetrain')).toContain('hovercraft')
  })

  it('names an unrecognised piece of equipment rather than quietly skipping it', () => {
    /*
     * The important half of this assertion is the second one: the row must NOT
     * import with the recognised features and the unknown one dropped, because
     * that is a vehicle the agency believes has something it does not.
     */
    const row = importOne(fileWith('5,suv,awd,4,bluetooth;ejector_seat'))

    expect(issueFor(row, 'equipment')).toContain('ejector_seat')
    expect(isImportable(row)).toBe(false)
  })

  it('reports every unrecognised feature in the cell, not only the first', () => {
    const row = importOne(fileWith('5,suv,awd,4,ejector_seat;flux_capacitor'))
    const messages = row.issues.filter((issue) => issue.field === 'equipment')

    expect(messages).toHaveLength(2)
  })

  it('reports a duplicated feature instead of silently collapsing it', () => {
    // A cell reading the same feature twice means an export or a merge went
    // wrong, and accepting it quietly hides that from whoever has to fix it.
    const row = importOne(fileWith('5,suv,awd,4,bluetooth;bluetooth'))

    expect(issueFor(row, 'equipment')).toContain('more than once')
    expect(isImportable(row)).toBe(false)
  })

  it('refuses a doors value outside what the column allows', () => {
    const row = importOne(fileWith('12,suv,awd,4,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'doors')).toBeDefined()
  })

  it('refuses doors that are not a whole number', () => {
    const row = importOne(fileWith('four,suv,awd,4,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'doors')).toBeDefined()
  })

  it('refuses a negative luggage capacity', () => {
    const row = importOne(fileWith('5,suv,awd,-1,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'luggageCapacity')).toBeDefined()
  })

  it('refuses a luggage capacity beyond the column bound', () => {
    const row = importOne(fileWith('5,suv,awd,500,'))

    expect(isImportable(row)).toBe(false)
    expect(issueFor(row, 'luggageCapacity')).toBeDefined()
  })
})

describe('files written before any of this still import', () => {
  it('imports a legacy file unchanged, with every specification unrecorded', () => {
    const row = importOne(LEGACY_FILE)

    expect(isImportable(row)).toBe(true)
    expect(row.values!.make).toBe('Renault')
    expect(row.values!.seats).toBe(5)
    expect(row.values!.doors).toBeNull()
    expect(row.values!.bodyType).toBeNull()
    expect(row.values!.drivetrain).toBeNull()
    expect(row.values!.luggageCapacity).toBeNull()
    expect(row.values!.equipment).toEqual([])
  })

  it('leaves the pricing a legacy file carries exactly as it was', () => {
    /*
     * The specification columns must not have disturbed the distance policy:
     * a file with a daily rate and nothing about distance still means
     * unlimited, which is what every pre-distance file says.
     */
    const row = importOne(LEGACY_FILE)

    // Minor units, as the schema stores money everywhere else.
    expect(row.values!.dailyRate).toBe(35_000)
    expect(row.values!.unlimitedDistance).toBe(true)
  })

  it('does not read a legacy Category column into the new Body type field', () => {
    // 'category', 'segment' and 'class' belong to Category. A file with one
    // Category column must not have it understood as two different fields.
    const row = importOne(LEGACY_FILE)

    expect(row.values!.category).toBe('Economy')
    expect(row.values!.bodyType).toBeNull()
  })
})

describe('the template', () => {
  it('offers all five columns', () => {
    const headers = parseCsv(buildImportTemplate()).headers

    expect(headers).toContain('Doors')
    expect(headers).toContain('Body type')
    expect(headers).toContain('Drivetrain')
    expect(headers).toContain('Luggage capacity')
    expect(headers).toContain('Equipment')
  })

  it('imports cleanly as its own example row', () => {
    // A template whose own example does not import is worse than no template.
    const row = importOne(buildImportTemplate())

    expect(isImportable(row)).toBe(true)
    expect(row.values!.bodyType).toBe('hatchback')
    expect(row.values!.drivetrain).toBe('fwd')
    expect(row.values!.doors).toBe(5)
    expect(row.values!.luggageCapacity).toBe(2)
    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('publishes every accepted value for the three vocabulary columns', () => {
    const groups = Object.fromEntries(
      IMPORT_VALUE_REFERENCE.map((group) => [group.column, group.values]),
    )

    expect(groups['Body type']).toHaveLength(9)
    expect(groups['Drivetrain']).toHaveLength(4)
    expect(groups['Equipment']).toHaveLength(17)
  })

  it('tells people which character separates several features', () => {
    const equipment = IMPORT_VALUE_REFERENCE.find((group) => group.column === 'Equipment')

    expect(equipment!.hint).toContain(EQUIPMENT_CSV_DELIMITER)
  })
})

describe('the ten-vehicle electric sample', () => {
  /*
   * The sample shipped at docs/samples/fleet-electric-sample.csv is a
   * deliverable somebody will actually import, so it is tested rather than
   * asserted to be good. If a column is renamed, a feature identifier changes
   * or the template order moves, this fails here instead of in front of them.
   */
  const sample = readFileSync(
    resolve(__dirname, '../../../docs/samples/fleet-electric-sample.csv'),
    'utf8',
  )

  it('imports all ten rows cleanly', () => {
    const rows = importFile(sample)

    expect(rows).toHaveLength(10)
    for (const row of rows) {
      expect({ line: row.line, issues: row.issues }).toEqual({ line: row.line, issues: [] })
      expect(isImportable(row)).toBe(true)
    }
  })

  it('is every one of them electric, with a unique synthetic plate', () => {
    const rows = importFile(sample)
    const plates = rows.map((row) => row.values!.registrationPlate)

    expect(rows.every((row) => row.values!.fuelType === 'electric')).toBe(true)
    expect(new Set(plates).size).toBe(10)
    expect(plates.every((plate) => plate.startsWith('EV-DEMO-'))).toBe(true)
  })

  it('fabricates no VIN', () => {
    // A VIN identifies a real car. Inventing ten would put ten plausible,
    // checkable, wrong identifiers into somebody's fleet record.
    const rows = importFile(sample)

    // The schema reads a blank VIN cell as null, which is the absence of one.
    expect(rows.every((row) => row.values!.vin === null)).toBe(true)
  })

  it('covers every body type and every drivetrain', () => {
    const rows = importFile(sample)

    expect(new Set(rows.map((row) => row.values!.bodyType)).size).toBe(9)
    expect(new Set(rows.map((row) => row.values!.drivetrain)).size).toBe(4)
  })

  it('shows both a recorded zero and an unrecorded blank', () => {
    const rows = importFile(sample)

    // The convertible carries nothing, and says so.
    expect(rows.some((row) => row.values!.luggageCapacity === 0)).toBe(true)
    // The van's equipment has not been recorded, which is not the same as none.
    expect(rows.some((row) => row.values!.equipment.length === 0)).toBe(true)
  })
})

describe('export and import are the same file', () => {
  function entry(over: Partial<VehicleFleetEntry> = {}): VehicleFleetEntry {
    return {
      vehicle_id: 'v1',
      organization_id: 'org1',
      make: 'Peugeot',
      model: '208',
      model_year: 2024,
      registration_plate: 'AB-123-CD',
      vin: 'VF7XXXXXXXXXXXXXX',
      color: 'White',
      category: 'Economy',
      fuel_type: 'electric',
      transmission: 'automatic',
      seats: 5,
      doors: 5,
      body_type: 'hatchback',
      drivetrain: 'fwd',
      luggage_capacity: 3,
      vehicle_equipment: ['air_conditioning', 'bluetooth', 'reversing_camera'],
      odometer: 42_000,
      daily_rate_minor: 35000,
      currency: 'EUR',
      insurance_expires_on: '2027-03-01',
      inspection_expires_on: '2027-01-15',
      registration_expires_on: '2028-05-20',
      next_service_on: '2026-12-01',
      notes: null,
      created_at: '2026-01-04T10:00:00.000Z',
      updated_at: '2026-01-04T10:00:00.000Z',
      archived_at: null,
      operational_status: 'available',
      current_rental_id: null,
      current_rental_reference: null,
      current_customer_id: null,
      current_rental_ends_at: null,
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
      pricing_model: 'daily',
      base_charge_minor: 0,
      distance_rate_minor: 0,
      included_distance: 0,
      ...over,
    } as VehicleFleetEntry
  }

  function exported(row: VehicleFleetEntry): string {
    const resolved: VehicleExportRow[] = resolveExportServiceDates([row], [], OPTIONS)
    return exportVehicles(CONTEXT, resolved).contents
  }

  /** The export carries a banner above the header row; find the real one. */
  function dataOf(csv: string): string {
    const lines = csv.split('\n')
    const headerIndex = lines.findIndex((line) => line.startsWith('Plate,'))
    return `${lines[headerIndex]}\n${lines[headerIndex + 1]}\n`
  }

  /**
   * An exported row, straight back into the importer.
   *
   * No column is stripped on the way. That used not to be possible: the
   * exporter published `Starting charge` and `Distance rate` as `0.00`, which
   * the importer refuses -- the first because that pricing model is withdrawn,
   * the second because nought is not a rate -- so every exported daily-priced
   * vehicle came back with two errors that had nothing to do with the vehicle.
   * The exporter now writes blank where it means nothing, and these tests hold
   * it to a genuine round trip.
   */
  function reimportable(row: VehicleFleetEntry): string {
    return dataOf(exported(row))
  }

  it('reads back every specification it wrote', () => {
    const row = importOne(reimportable(entry()))

    // Asserted as the issue list rather than the boolean, so a failure here
    // prints what the importer objected to instead of "expected false".
    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
    expect(row.values!.doors).toBe(5)
    expect(row.values!.bodyType).toBe('hatchback')
    expect(row.values!.drivetrain).toBe('fwd')
    expect(row.values!.luggageCapacity).toBe(3)
    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('round-trips a vehicle with no equipment as a vehicle with no equipment', () => {
    const row = importOne(reimportable(entry({ vehicle_equipment: [] })))

    expect(isImportable(row)).toBe(true)
    expect(row.values!.equipment).toEqual([])
  })

  it('round-trips an unrecorded specification as unrecorded, not as a value', () => {
    const row = importOne(
      reimportable(
        entry({ doors: null, body_type: null, drivetrain: null, luggage_capacity: null }),
      ),
    )

    expect(isImportable(row)).toBe(true)
    expect(row.values!.doors).toBeNull()
    expect(row.values!.bodyType).toBeNull()
    expect(row.values!.drivetrain).toBeNull()
    expect(row.values!.luggageCapacity).toBeNull()
  })

  it('round-trips zero luggage capacity as zero rather than as unrecorded', () => {
    /*
     * The one value the export must not blank. `luggage_capacity` 0 is a fact
     * about the car; writing it as an empty cell would turn it into "nobody
     * has said" on the way back in, and nobody would ever notice.
     */
    const row = importOne(reimportable(entry({ luggage_capacity: 0 })))

    expect(row.values!.luggageCapacity).toBe(0)
  })

  it('imports straight back as exported, with nothing stripped', () => {
    /*
     * THE CORRECTION ITSELF. Until the exporter stopped publishing `0.00`,
     * this file came back with two errors about pricing columns the operator
     * never filled in. Nothing about the importer changed to make this pass:
     * the exporter now writes blank where it means nothing.
     */
    const row = importOne(dataOf(exported(entry())))

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
  })

  it('round-trips an unlimited-distance vehicle as unlimited', () => {
    const row = importOne(reimportable(entry({ distance_rate_minor: 0, included_distance: 0 })))

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(true)
    expect(row.values!.dailyRate).toBe(35_000)
  })

  it('round-trips a vehicle with an included daily distance', () => {
    const row = importOne(reimportable(entry({ distance_rate_minor: 150, included_distance: 200 })))

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(false)
    expect(row.values!.includedPerDay).toBe(200)
    expect(row.values!.excessRate).toBe(150)
  })

  it('round-trips a vehicle charged for every kilometre', () => {
    // No allowance at all: every unit is billed from the first one.
    const row = importOne(reimportable(entry({ distance_rate_minor: 190, included_distance: 0 })))

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(false)
    expect(row.values!.excessRate).toBe(190)
    expect(row.values!.includedPerDay).toBe(0)
  })

  it('still refuses a vehicle that genuinely carries a withdrawn starting charge', () => {
    /*
     * The correction must not become a way to smuggle the withdrawn pricing
     * model back in. A real starting charge is still published, and still
     * refused on the way in -- dropping the figure silently would understate
     * what the hire costs.
     */
    const row = importOne(reimportable(entry({ base_charge_minor: 5_000 })))

    expect(isImportable(row)).toBe(false)
    expect(row.issues.map((issue) => issue.field)).toContain('baseCharge')
  })

  it('keeps the currency it exported', () => {
    const row = importOne(reimportable(entry()))

    expect(row.values!.currency).toBe('EUR')
  })

  it('writes identifiers the importer accepts, not translated labels', () => {
    const csv = dataOf(exported(entry()))

    expect(csv).toContain('hatchback')
    expect(csv).toContain('fwd')
    expect(csv).toContain(`air_conditioning${EQUIPMENT_CSV_DELIMITER}bluetooth`)
  })
})
