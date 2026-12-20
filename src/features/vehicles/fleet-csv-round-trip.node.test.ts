// @vitest-environment node
/**
 * A Fleet export, handed straight back to the Fleet importer.
 *
 * WHAT THIS FILE PROVES THAT THE OTHER TWO DO NOT. The specification suite
 * round-trips VALUES: it exports a vehicle, finds the header row inside the
 * file, slices it out with the row below it, and imports those two lines. That
 * is the right test for "does the Doors column survive", and it was never a
 * test of the FILE. Every export opens with a provenance banner, and until the
 * marker below existed `parseCsv` read the banner's first line as the header
 * row — so a fleet export could only be re-imported by somebody who first
 * deleted six lines in a spreadsheet. The cases here take the exported file
 * exactly as it is downloaded, with nothing stripped, and put it through the
 * dialog's own path: parse, match the headers, validate.
 *
 * WHY THE MARKER IS AN EXACT STRING. The importer recognises this product's own
 * documented banner and NOTHING ELSE. There is no "skip any leading line that
 * does not look like a header" rule here and there must never be one: a file
 * that is genuinely malformed has to fail with the same words it failed with
 * before, and a reader has to be able to answer "will this line be skipped?"
 * by looking, not by reasoning about heuristics.
 *
 * EVERY CASE BUILDS ITS OWN FIXTURE CONTEXT. `existingPlateKeys` is empty
 * unless the case is about collision, and plates are unique per case, so a
 * duplicate rejection can never be what makes a format assertion pass. The
 * duplicate cases opt into a fleet deliberately and say so, and each one is
 * paired with the same file imported into an empty fleet, so the refusal is
 * provably about the plate and not about the shape of the file.
 */
import { describe, expect, it } from 'vitest'

import type { ServiceOptions } from '@/lib/compliance/service'
import type { ExportContext } from '@/lib/export/csv-export'
import { PEVVY_EXPORT_MARKER, parseCsv } from '@/lib/import/csv'
import type { VehicleFleetEntry } from '@/types/database'

import {
  buildImportTemplate,
  EQUIPMENT_CSV_DELIMITER,
  guessColumnMapping,
  isImportable,
  validateImportRows,
  type VehicleImportRow,
} from './csv'
import { exportVehicles, resolveExportServiceDates, type VehicleExportRow } from './export'
import { plateComparisonKey } from './normalise'

const NOW = new Date('2026-11-26T12:00:00.000Z')

const OPTIONS: ServiceOptions = {
  timeZone: 'Africa/Casablanca',
  leadDays: 30,
  now: NOW,
}

const CONTEXT: ExportContext = {
  agencyName: 'Atlas Cars',
  filterLabel: 'Fleet excluding archived',
  generatedAt: '2026-11-04T12:00:00.000Z',
}

/**
 * How many lines stand above the header row of an export: the marker, the five
 * provenance lines, and the blank one that ends the banner. Written down
 * because the assertions about line numbers are only meaningful next to it.
 */
const BANNER_LINES = 7

/* Built from its code point rather than typed in: a bare U+FEFF in source is
   invisible, survives a copy-paste into the wrong place, and is exactly the
   character the linter refuses — for the same reason the export helpers spell
   their own byte order mark out. */
const BOM = String.fromCharCode(0xfeff)

function entry(over: Partial<VehicleFleetEntry> = {}): VehicleFleetEntry {
  return {
    vehicle_id: 'v1',
    organization_id: 'org1',
    make: 'Peugeot',
    model: '208',
    model_year: 2024,
    registration_plate: 'RTR-000',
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
    daily_rate_minor: 35_000,
    currency: 'EUR',
    insurance_expires_on: '2027-03-01',
    inspection_expires_on: '2027-01-15',
    registration_expires_on: '2028-05-20',
    next_service_on: null,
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

/** The file the Export button produces, byte for byte. Nothing is stripped. */
function exportedFile(...rows: readonly VehicleFleetEntry[]): string {
  const resolved: VehicleExportRow[] = resolveExportServiceDates([...rows], [], OPTIONS)
  return exportVehicles(CONTEXT, resolved).contents
}

/** Validate a whole file the way the dialog does: parse, match, check. */
function importFile(csv: string, existing: readonly string[] = []) {
  const parsed = parseCsv(csv)
  return validateImportRows(parsed, guessColumnMapping(parsed.headers), {
    currency: 'EUR',
    existingPlateKeys: new Set(existing.map(plateComparisonKey)),
    now: NOW,
  })
}

/**
 * One row, as the importer would hand it to the write path.
 *
 * `existing` is the agency's own fleet, and it is empty unless a case is
 * deliberately about a collision — so no format assertion in this file can be
 * passed, or failed, by a duplicate plate.
 */
function importOne(csv: string, existing: readonly string[] = []): VehicleImportRow {
  const rows = importFile(csv, existing).rows
  expect(rows).toHaveLength(1)
  return rows[0]!
}

/** A whole export of one vehicle, straight back in. No editing of any kind. */
function roundTrip(over: Partial<VehicleFleetEntry> = {}): VehicleImportRow {
  return importOne(exportedFile(entry(over)))
}

function messageFor(row: VehicleImportRow, field: string): string | undefined {
  return row.issues.find((issue) => issue.field === field)?.message
}

/* -------------------------------------------------------------------------- */
/* The marker                                                                 */
/* -------------------------------------------------------------------------- */

describe('the export marker is a contract, not a guess', () => {
  it('opens every export with the marker, alone on the first line', () => {
    const csv = exportedFile(entry())
    const lines = (csv.startsWith(BOM) ? csv.slice(1) : csv).split('\n')

    // The cell, exactly; the rest of the line is the padding every provenance
    // line carries, so the file is not ragged.
    expect(lines[0]!.split(',')[0]).toBe(PEVVY_EXPORT_MARKER)
    expect(lines[0]!.replace(/,+$/, '')).toBe(PEVVY_EXPORT_MARKER)
  })

  it('keeps the byte order mark in front of the marker', () => {
    // Excel on Windows guesses the code page without it, and the marker must
    // not have pushed it out of the file.
    expect(exportedFile(entry()).startsWith(BOM)).toBe(true)
  })

  it('still says who produced the file, what it is and how many rows', () => {
    // The marker is an addition to the banner, not a replacement for it. The
    // banner exists for the person who opens the file a year later.
    const csv = exportedFile(entry())

    expect(csv).toContain('Agency,Atlas Cars')
    expect(csv).toContain('Export,Fleet')
    expect(csv).toContain('Showing,Fleet excluding archived')
    expect(csv).toContain('Rows,1')
    expect(csv).toContain('Generated,2026-11-04T12:00:00.000Z')
  })

  it('reads the real header row of a file carrying the marker', () => {
    const parsed = parseCsv(exportedFile(entry()))

    expect(parsed.headers[0]).toBe('Plate')
    expect(parsed.headerLine).toBe(BANNER_LINES + 1)
    expect(parsed.rows).toHaveLength(1)
  })

  it('matches the exported headers to the fields the importer reads', () => {
    const mapping = guessColumnMapping(parseCsv(exportedFile(entry())).headers)

    expect(mapping.registrationPlate).not.toBeNull()
    expect(mapping.make).not.toBeNull()
    expect(mapping.model).not.toBeNull()
  })

  it('leaves a file without the marker parsed exactly as it always was', () => {
    const parsed = parseCsv('Make,Model,Registration plate\nRenault,Clio,MRK-001\n')

    expect(parsed.headers).toEqual(['Make', 'Model', 'Registration plate'])
    expect(parsed.headerLine).toBe(1)
    expect(parsed.rows).toHaveLength(1)
  })

  it('reads a file written before the marker existed exactly as it did then', () => {
    /*
     * An export taken from an older build has the banner and no marker, and
     * still needs its banner removed by hand. That is the honest outcome and it
     * is recorded here: the fix changes what NEW exports are, it does not
     * retroactively teach the importer to guess at old ones.
     */
    const old =
      'Agency,Atlas Cars,\nExport,Fleet,\nRows,1,\n,,\n' +
      'Plate,Make,Model\nOLD-001,Renault,Clio\n'
    const parsed = parseCsv(old)

    expect(parsed.headers[0]).toBe('Agency')
    expect(parsed.headerLine).toBe(1)
    expect(guessColumnMapping(parsed.headers).registrationPlate).toBeNull()
  })

  it('does not accept the marker anywhere but the first cell of the first line', () => {
    const secondLine = `Make,Model\n${PEVVY_EXPORT_MARKER},x\n,\nPlate,Make\nMRK-002,Renault\n`
    const secondCell = `Agency,${PEVVY_EXPORT_MARKER}\n,\nPlate,Make\nMRK-003,Renault\n`

    expect(parseCsv(secondLine).headers).toEqual(['Make', 'Model'])
    expect(parseCsv(secondCell).headers).toEqual(['Agency', PEVVY_EXPORT_MARKER])
  })

  it('does not skip a banner that has lost the blank line below it', () => {
    /*
     * The one case where tolerance would be indistinguishable from guessing. A
     * file whose banner has been half-edited is a file we cannot read, and it
     * has to fail the way it failed before rather than be read from some line
     * we picked.
     */
    const mangled = `${PEVVY_EXPORT_MARKER},\nAgency,Atlas Cars\nPlate,Make\nMRK-004,Renault\n`
    const parsed = parseCsv(mangled)

    expect(parsed.headers).toEqual([PEVVY_EXPORT_MARKER, ''])
    expect(parsed.headerLine).toBe(1)
    expect(guessColumnMapping(parsed.headers).registrationPlate).toBeNull()
  })

  it('skips nothing when the banner is the whole file', () => {
    // A banner and no table is not a table. It must not become headers that
    // are blank and rows that are missing; it stays the file it is.
    const bannerOnly = `${PEVVY_EXPORT_MARKER},\nAgency,Atlas Cars\n,\n`
    const parsed = parseCsv(bannerOnly)

    expect(parsed.headers).toEqual([PEVVY_EXPORT_MARKER, ''])
    expect(parsed.headerLine).toBe(1)
  })
})

/* -------------------------------------------------------------------------- */
/* The complete file, re-imported                                             */
/* -------------------------------------------------------------------------- */

describe('a native Fleet export imports again with nothing removed by hand', () => {
  it('imports the downloaded file as it stands, with no issue of any kind', () => {
    /*
     * THE REQUIREMENT ITSELF: "a Fleet CSV exported by Pevvy must be directly
     * usable by the Pevvy importer without manually removing metadata lines."
     * Asserted as the issue list, so a failure prints what the importer
     * objected to rather than "expected false".
     */
    const row = roundTrip()

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
  })

  it('brings the vehicle back by the same identity it went out with', () => {
    const row = roundTrip()

    expect(row.values!.registrationPlate).toBe('RTR-000')
    expect(row.values!.make).toBe('Peugeot')
    expect(row.values!.model).toBe('208')
    expect(row.values!.modelYear).toBe(2024)
    expect(row.values!.vin).toBe('VF7XXXXXXXXXXXXXX')
    expect(row.values!.color).toBe('White')
    expect(row.values!.category).toBe('Economy')
    expect(row.values!.odometer).toBe(42_000)
    expect(row.values!.fuelType).toBe('electric')
    expect(row.values!.transmission).toBe('automatic')
    expect(row.values!.seats).toBe(5)
  })

  it('brings back the insurance, inspection and registration expiry dates', () => {
    const row = roundTrip()

    expect(row.values!.insuranceExpiresOn).toBe('2027-03-01')
    expect(row.values!.inspectionExpiresOn).toBe('2027-01-15')
    expect(row.values!.registrationExpiresOn).toBe('2028-05-20')
  })

  it('still carries the Inspection expires alias, from the whole file', () => {
    /*
     * THE EARLIER DEFECT, now asserted against the complete file rather than
     * against two lines cut out of it. The export publishes the column as
     * `Inspection expires`; the importer's alias list once held only
     * `inspection expiry`, and because an alias is matched EXACTLY the column
     * went unmapped and every inspection date was dropped in silence — the one
     * renewal date of three that did not survive a round trip.
     *
     * A banner that is skipped is a new way for that column to go missing, so
     * the alias is re-proved here at the only level that now matters: the file
     * somebody actually downloads.
     */
    const headers = parseCsv(exportedFile(entry())).headers

    expect(headers).toContain('Inspection expires')
    expect(guessColumnMapping(headers).inspectionExpiresOn).not.toBeNull()
    expect(roundTrip().values!.inspectionExpiresOn).toBe('2027-01-15')
  })

  it('brings back the daily rate and the currency it was priced in', () => {
    const row = roundTrip()

    // Minor units, as the schema stores money everywhere else.
    expect(row.values!.dailyRate).toBe(35_000)
    expect(row.values!.currency).toBe('EUR')
  })

  it('brings back an unlimited-distance vehicle as unlimited', () => {
    const row = roundTrip({ distance_rate_minor: 0, included_distance: 0 })

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(true)
    expect(row.values!.excessRate).toBe(0)
  })

  it('brings back an included daily distance and the rate beyond it', () => {
    const row = roundTrip({ distance_rate_minor: 150, included_distance: 200 })

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(false)
    expect(row.values!.includedPerDay).toBe(200)
    expect(row.values!.excessRate).toBe(150)
  })

  it('brings back a vehicle charged from the first kilometre', () => {
    const row = roundTrip({ distance_rate_minor: 190, included_distance: 0 })

    expect(row.issues).toEqual([])
    expect(row.values!.unlimitedDistance).toBe(false)
    expect(row.values!.includedPerDay).toBe(0)
    expect(row.values!.excessRate).toBe(190)
  })

  it('brings back all five specifications and the equipment list', () => {
    const row = roundTrip()

    expect(row.values!.doors).toBe(5)
    expect(row.values!.bodyType).toBe('hatchback')
    expect(row.values!.drivetrain).toBe('fwd')
    expect(row.values!.luggageCapacity).toBe(3)
    expect(row.values!.equipment).toEqual(['air_conditioning', 'bluetooth', 'reversing_camera'])
  })

  it('writes the equipment list the importer reads, separated the documented way', () => {
    const csv = exportedFile(entry())

    expect(csv).toContain(`air_conditioning${EQUIPMENT_CSV_DELIMITER}bluetooth`)
  })

  it('brings back zero luggage capacity as zero, not as unrecorded', () => {
    /*
     * The one value the export must not blank. Zero bags is a fact about the
     * car; an empty cell is the absence of one, and nobody would ever notice
     * the difference being lost in a file.
     */
    const zero = roundTrip({ luggage_capacity: 0 })
    const blank = roundTrip({ luggage_capacity: null })

    expect(zero.values!.luggageCapacity).toBe(0)
    expect(blank.values!.luggageCapacity).toBeNull()
  })

  it('brings back every blank optional value as unrecorded', () => {
    const row = roundTrip({
      model_year: null,
      vin: null,
      color: null,
      category: null,
      fuel_type: null,
      transmission: null,
      seats: null,
      doors: null,
      body_type: null,
      drivetrain: null,
      luggage_capacity: null,
      vehicle_equipment: [],
      insurance_expires_on: null,
      inspection_expires_on: null,
      registration_expires_on: null,
      notes: null,
    })

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
    expect(row.values!.modelYear).toBeNull()
    expect(row.values!.vin).toBeNull()
    expect(row.values!.color).toBeNull()
    expect(row.values!.category).toBeNull()
    expect(row.values!.fuelType).toBeNull()
    expect(row.values!.transmission).toBeNull()
    expect(row.values!.seats).toBeNull()
    expect(row.values!.doors).toBeNull()
    expect(row.values!.bodyType).toBeNull()
    expect(row.values!.drivetrain).toBeNull()
    expect(row.values!.luggageCapacity).toBeNull()
    expect(row.values!.equipment).toEqual([])
    expect(row.values!.insuranceExpiresOn).toBeNull()
    expect(row.values!.inspectionExpiresOn).toBeNull()
    expect(row.values!.registrationExpiresOn).toBeNull()
    expect(row.values!.notes).toBeNull()
  })

  it('brings back a note containing a comma and a doubled quote', () => {
    // RFC 4180 quoting, written by the exporter and read by the importer,
    // across a banner the parser had to skip first.
    const row = roundTrip({ notes: 'Red, with a "racing" stripe' })

    expect(row.issues).toEqual([])
    expect(row.values!.notes).toBe('Red, with a "racing" stripe')
  })

  it('brings back a note that spans two lines inside one cell', () => {
    /*
     * A quoted newline is the case where "skip some lines at the top" and
     * "parse the file" are genuinely different operations. The banner is
     * skipped by ROW, after parsing, so a cell containing a line break cannot
     * shift where the header is found.
     */
    const row = roundTrip({ notes: 'Winter tyres fitted\nSecond key in the office' })

    expect(row.issues).toEqual([])
    expect(row.values!.notes).toBe('Winter tyres fitted\nSecond key in the office')
  })

  it('brings back a whole fleet, and numbers each row by its line in the file', () => {
    const csv = exportedFile(
      entry({ vehicle_id: 'v1', registration_plate: 'RTR-101' }),
      entry({ vehicle_id: 'v2', registration_plate: 'RTR-102', make: 'Renault', model: 'Clio' }),
      entry({ vehicle_id: 'v3', registration_plate: 'RTR-103', make: 'Dacia', model: 'Logan' }),
    )
    const validation = importFile(csv)

    expect(validation.validCount).toBe(3)
    expect(validation.errorCount).toBe(0)
    expect(validation.rows.map((row) => row.values!.registrationPlate)).toEqual([
      'RTR-101',
      'RTR-102',
      'RTR-103',
    ])
    /*
     * The line numbers are the operator's only way back to the cell they have
     * to fix. Counting from 2 and ignoring the banner would send them to the
     * middle of the provenance block.
     */
    expect(validation.rows.map((row) => row.line)).toEqual([
      BANNER_LINES + 2,
      BANNER_LINES + 3,
      BANNER_LINES + 4,
    ])
  })
})

/* -------------------------------------------------------------------------- */
/* Templates and files written before any of this                             */
/* -------------------------------------------------------------------------- */

describe('the template and older files are untouched by the marker', () => {
  it('leaves the downloadable template without a marker, read from its first line', () => {
    const parsed = parseCsv(buildImportTemplate())

    expect(parsed.headers[0]).toBe('Make')
    expect(parsed.headerLine).toBe(1)
    expect(parsed.headers).not.toContain(PEVVY_EXPORT_MARKER)
  })

  it('imports the template as a complete file, example row and all', () => {
    const row = importOne(buildImportTemplate())

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
    expect(row.line).toBe(2)
  })

  it('imports a legacy file whose columns predate specifications and distance', () => {
    const legacy =
      'Make,Model,Registration plate,Model year,Colour,Category,Odometer,Daily rate,' +
      'Fuel type,Transmission,Seats,Notes\n' +
      'Renault,Clio,LEG-001,2023,White,Economy,42150,350,Diesel,Manual,5,Winter tyres\n'
    const row = importOne(legacy)

    expect(row.issues).toEqual([])
    expect(row.line).toBe(2)
    expect(row.values!.dailyRate).toBe(35_000)
    expect(row.values!.unlimitedDistance).toBe(true)
    expect(row.values!.doors).toBeNull()
    expect(row.values!.equipment).toEqual([])
  })
})

/* -------------------------------------------------------------------------- */
/* Validation is not weakened                                                 */
/* -------------------------------------------------------------------------- */

describe('recognising our own file does not loosen anything', () => {
  it('still refuses a vehicle carrying the withdrawn starting charge', () => {
    /*
     * The round trip must not become a way to smuggle the withdrawn pricing
     * model back in. A real starting charge is still published and still
     * refused on the way in; dropping the figure silently would understate
     * what the hire costs.
     */
    const row = roundTrip({ base_charge_minor: 5_000 })

    expect(isImportable(row)).toBe(false)
    expect(row.issues.map((issue) => issue.field)).toContain('baseCharge')
  })

  it('still refuses a restricting status, which importing cannot act on', () => {
    // A restriction carries a reason, an author and a date that a cell does
    // not. The export publishes the word; the importer refuses it and says
    // where the vehicle is actually taken off the road.
    const row = roundTrip({ effective_status: 'maintenance', operational_status: 'maintenance' })

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'status')).toContain('not available for hire')
  })

  it('reports an unreadable cell in a marked file with the same words as in any other', () => {
    const header = `${PEVVY_EXPORT_MARKER},,,\nAgency,Atlas Cars,,\n,,,\nPlate,Make,Model,Insurance expires\n`
    const marked = importOne(`${header}BAD-001,Renault,Clio,April the thirtieth\n`)
    const plain = importOne(
      'Plate,Make,Model,Insurance expires\nBAD-002,Renault,Clio,April the thirtieth\n',
    )

    expect(messageFor(marked, 'insuranceExpiresOn')).toBe(messageFor(plain, 'insuranceExpiresOn'))
    expect(isImportable(marked)).toBe(false)
    // And the line points at the real line of the real file, not at line 2.
    expect(marked.line).toBe(5)
    expect(plain.line).toBe(2)
  })

  it('still refuses a marked file whose table has no plate column', () => {
    const row = importOne(
      `${PEVVY_EXPORT_MARKER},,\nAgency,Atlas Cars,\n,,\nMake,Model,Daily rate\nKia,Rio,350\n`,
    )

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'registrationPlate')).toBeDefined()
  })
})

/* -------------------------------------------------------------------------- */
/* Duplicate registrations, in their own fixture contexts                     */
/* -------------------------------------------------------------------------- */

describe('duplicate protection survives the round trip', () => {
  it('holds back an exported vehicle re-imported into the fleet it came from', () => {
    // Deliberately opting into a fleet that already holds this plate.
    const row = importOne(exportedFile(entry({ registration_plate: 'DUP-900' })), ['DUP-900'])

    expect(row.conflictsWithExisting).toBe(true)
    expect(isImportable(row)).toBe(false)
  })

  it('imports that same file cleanly into an empty fleet', () => {
    /*
     * The pair that keeps the case above honest. The refusal there is about
     * the plate and nothing else: the identical bytes, offered to an agency
     * that does not hold the plate, import with no issue at all. A format
     * failure could never produce this result.
     */
    const row = importOne(exportedFile(entry({ registration_plate: 'DUP-900' })))

    expect(row.issues).toEqual([])
    expect(row.conflictsWithExisting).toBe(false)
    expect(isImportable(row)).toBe(true)
  })

  it('flags the second appearance inside one exported file, by its real line', () => {
    const csv = exportedFile(
      entry({ vehicle_id: 'v1', registration_plate: 'DUP-901' }),
      entry({ vehicle_id: 'v2', registration_plate: 'dup 901' }),
    )
    const rows = importFile(csv).rows

    expect(rows[0]!.duplicateOfLine).toBeNull()
    expect(isImportable(rows[0]!)).toBe(true)
    // Named by the line the first one is actually on, banner included.
    expect(rows[1]!.duplicateOfLine).toBe(BANNER_LINES + 2)
    expect(isImportable(rows[1]!)).toBe(false)
  })
})
