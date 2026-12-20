// @vitest-environment node
/**
 * The fleet CSV, verified end to end — the parts the specification suite does
 * not already hold.
 *
 * WHAT THIS FILE IS NOT. It does not re-prove the export round trip for the
 * three distance shapes, the five specification columns or the equipment
 * delimiter: `fleet-csv-specifications.node.test.ts` owns those and they are
 * certified. This file covers what sits around them and had no test of its
 * own — header matching, the preview's own counts, duplicate protection, what
 * a blank cell means in every optional column, whitespace, and the words a
 * refusal uses.
 *
 * EVERY CASE BUILDS ITS OWN FIXTURE CONTEXT. `existingPlateKeys` is empty
 * unless the case is about collision, and plates are unique per case, so a
 * duplicate rejection can never be what makes a format assertion pass. The
 * duplicate cases below opt into a fleet deliberately and say so.
 */
import { describe, expect, it } from 'vitest'

import type { ServiceOptions } from '@/lib/compliance/service'
import type { ExportContext } from '@/lib/export/csv-export'
import type { VehicleFleetEntry } from '@/types/database'

import {
  buildImportTemplate,
  guessColumnMapping,
  IMPORT_FIELDS,
  isImportable,
  parseCsv,
  validateImportRows,
  type ImportFieldKey,
  type VehicleImportRow,
} from './csv'
import { exportVehicles, resolveExportServiceDates, type VehicleExportRow } from './export'
import { plateComparisonKey } from './normalise'

const NOW = new Date('2026-11-26T12:00:00.000Z')

/** Validate a whole file the way the dialog does: parse, match, check. */
function importFile(csv: string, existing: readonly string[] = []) {
  const parsed = parseCsv(csv)
  return validateImportRows(parsed, guessColumnMapping(parsed.headers), {
    currency: 'EUR',
    existingPlateKeys: new Set(existing.map(plateComparisonKey)),
    now: NOW,
  })
}

/** One row, as the importer would hand it to the write path. */
function importOne(csv: string): VehicleImportRow {
  const rows = importFile(csv).rows
  expect(rows).toHaveLength(1)
  return rows[0]!
}

function messageFor(row: VehicleImportRow, field: string): string | undefined {
  return row.issues.find((issue) => issue.field === field)?.message
}

/* -------------------------------------------------------------------------- */
/* The template                                                               */
/* -------------------------------------------------------------------------- */

describe('the template is a file somebody can actually fill in', () => {
  it('offers every column the importer accepts, and only the withdrawn one is missing', () => {
    const headers = parseCsv(buildImportTemplate()).headers
    const offered = IMPORT_FIELDS.map((field) => field.label).filter(
      (label) => label !== 'Starting charge',
    )

    expect(headers).toEqual(offered)
    // An example is an invitation, and nobody should be invited to fill in a
    // column whose only possible outcome is a refusal.
    expect(headers).not.toContain('Starting charge')
  })

  it('matches every one of its own headers back to a field', () => {
    const parsed = parseCsv(buildImportTemplate())
    const mapping = guessColumnMapping(parsed.headers)

    const unmatched = IMPORT_FIELDS.map((field) => field.key).filter(
      (key: ImportFieldKey) => key !== 'baseCharge' && mapping[key] == null,
    )
    expect(unmatched).toEqual([])
  })

  it('imports its own example row with no issue of any kind', () => {
    // Printed as the issue list, so a failure says what the importer objected
    // to rather than "expected false".
    const row = importOne(buildImportTemplate())

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
    expect(row.values!.make).toBe('Renault')
    expect(row.values!.registrationPlate).toBe('12-A-34567')
  })

  it('gives the example row a complete, importable pricing policy', () => {
    const row = importOne(buildImportTemplate())

    // A daily rate and nothing about distance: unlimited, which is what the
    // template's blank distance columns say.
    expect(row.values!.dailyRate).toBe(35_000)
    expect(row.values!.unlimitedDistance).toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* Header matching                                                            */
/* -------------------------------------------------------------------------- */

describe('headers are matched by name, never by position', () => {
  it('ignores case, underscores and hyphens in a header', () => {
    const row = importOne('MAKE,Model,registration_plate,daily-rate\nRenault,Clio,HDR-001,350\n')

    expect(row.issues).toEqual([])
    expect(row.values!.make).toBe('Renault')
    expect(row.values!.registrationPlate).toBe('HDR-001')
  })

  it('accepts the alternative names other fleet systems write', () => {
    const row = importOne(
      'Brand,Model,Licence plate,Price,Mileage,Gearbox,Passengers\n' +
        'Dacia,Logan,HDR-002,280,45000,Automatic,7\n',
    )

    expect(row.issues).toEqual([])
    expect(row.values!.make).toBe('Dacia')
    expect(row.values!.registrationPlate).toBe('HDR-002')
    expect(row.values!.dailyRate).toBe(28_000)
    expect(row.values!.odometer).toBe(45_000)
    expect(row.values!.transmission).toBe('automatic')
    expect(row.values!.seats).toBe(7)
  })

  it('does not let a looser field steal a precise header', () => {
    // `registration` is an alias of the plate and `registration expires` is
    // the road-tax date. A file carrying both must not have one read twice.
    const parsed = parseCsv(
      'Make,Model,Registration,Registration expires\nFiat,500,HDR-003,2027-06-30\n',
    )
    const mapping = guessColumnMapping(parsed.headers)

    expect(mapping.registrationPlate).toBe(2)
    expect(mapping.registrationExpiresOn).toBe(3)

    const row = importOne(
      'Make,Model,Registration,Registration expires\nFiat,500,HDR-003,2027-06-30\n',
    )
    expect(row.values!.registrationPlate).toBe('HDR-003')
    expect(row.values!.registrationExpiresOn).toBe('2027-06-30')
  })

  it('leaves a column it does not recognise entirely alone', () => {
    const row = importOne(
      'Make,Model,Registration plate,Internal asset tag\nKia,Picanto,HDR-004,ASSET-99\n',
    )

    expect(row.issues).toEqual([])
    expect(row.values!.make).toBe('Kia')
    // Nothing invented a home for it: the notes column stayed empty.
    expect(row.values!.notes).toBeNull()
  })

  it('refuses a row whose file has no column for a required field', () => {
    const row = importOne('Make,Model,Daily rate\nKia,Rio,350\n')

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'registrationPlate')).toBeDefined()
  })
})

/* -------------------------------------------------------------------------- */
/* The preview                                                                */
/* -------------------------------------------------------------------------- */

describe('the preview counts what the operator is about to do', () => {
  const FILE =
    'Make,Model,Registration plate,Daily rate\n' +
    'Renault,Clio,PRV-001,350\n' + // clean
    'Dacia,Logan,PRV-002,not a price\n' + // error
    'Fiat,500,prv 001,300\n' + // repeat of line 2
    'Seat,Ibiza,PRV-003,300\n' // collides with the fleet

  it('separates what will import, what failed and what collides', () => {
    const validation = importFile(FILE, ['PRV-003'])

    expect(validation.validCount).toBe(1)
    expect(validation.errorCount).toBe(1)
    expect(validation.duplicateCount).toBe(2)
  })

  it('numbers every row by its line in the file, counting the header', () => {
    const validation = importFile(FILE, ['PRV-003'])

    expect(validation.rows.map((row) => row.line)).toEqual([2, 3, 4, 5])
  })

  it('names each row by the plate the operator will recognise', () => {
    const validation = importFile(FILE, ['PRV-003'])

    expect(validation.rows[0]!.identifier).toBe('PRV-001')
    // A row the schema refused still has to be identifiable in the preview,
    // from the raw cell, or the operator cannot find it in the spreadsheet.
    expect(validation.rows[1]!.identifier).toBe('PRV-002')
  })
})

/* -------------------------------------------------------------------------- */
/* Duplicate registrations                                                    */
/* -------------------------------------------------------------------------- */

describe('a plate the fleet already has is held back, not imported', () => {
  it('refuses a plate already in the agency', () => {
    const row = importOne('Make,Model,Registration plate\nRenault,Clio,DUP-001\n')
    expect(isImportable(row)).toBe(true)

    const again = importFile('Make,Model,Registration plate\nRenault,Clio,DUP-001\n', ['DUP-001'])
      .rows[0]!

    expect(again.conflictsWithExisting).toBe(true)
    expect(isImportable(again)).toBe(false)
  })

  it('compares plates the way the database does, ignoring case and separators', () => {
    const row = importFile('Make,Model,Registration plate\nRenault,Clio,dup 002\n', ['DUP-002'])
      .rows[0]!

    expect(row.conflictsWithExisting).toBe(true)
    expect(isImportable(row)).toBe(false)
  })

  it('flags the second appearance inside one file and names the first line', () => {
    const rows = importFile(
      'Make,Model,Registration plate\nRenault,Clio,DUP-003\nFiat,500,dup.003\n',
    ).rows

    expect(rows[0]!.duplicateOfLine).toBeNull()
    expect(rows[1]!.duplicateOfLine).toBe(2)
  })

  it('keeps the first appearance importable, so a repeat costs one row and not two', () => {
    const rows = importFile(
      'Make,Model,Registration plate\nRenault,Clio,DUP-004\nFiat,500,DUP-004\n',
    ).rows

    expect(isImportable(rows[0]!)).toBe(true)
    expect(isImportable(rows[1]!)).toBe(false)
  })

  it('does not claim a collision for a row that has no readable plate at all', () => {
    const row = importFile('Make,Model,Registration plate\nRenault,Clio,\n', ['DUP-005']).rows[0]!

    expect(row.dedupeKey).toBeNull()
    expect(row.conflictsWithExisting).toBe(false)
    // It still fails, on the missing plate rather than on a phantom duplicate.
    expect(messageFor(row, 'registrationPlate')).toBeDefined()
  })
})

/* -------------------------------------------------------------------------- */
/* Blank optional values                                                      */
/* -------------------------------------------------------------------------- */

describe('a blank optional cell stays unrecorded and never becomes a value', () => {
  const HEADER =
    'Make,Model,Registration plate,Model year,VIN,Colour,Category,Odometer,Daily rate,' +
    'Fuel type,Transmission,Seats,Notes,Insurance expiry,Inspection expiry,Registration expiry'

  it('leaves every optional column unrecorded when the file leaves it blank', () => {
    const row = importOne(`${HEADER}\nRenault,Clio,BLK-001,,,,,,350,,,,,,,\n`)

    expect(row.issues).toEqual([])
    expect(row.values!.modelYear).toBeNull()
    expect(row.values!.vin).toBeNull()
    expect(row.values!.color).toBeNull()
    expect(row.values!.category).toBeNull()
    expect(row.values!.fuelType).toBeNull()
    expect(row.values!.transmission).toBeNull()
    expect(row.values!.seats).toBeNull()
    expect(row.values!.notes).toBeNull()
    expect(row.values!.insuranceExpiresOn).toBeNull()
    expect(row.values!.inspectionExpiresOn).toBeNull()
    expect(row.values!.registrationExpiresOn).toBeNull()
  })

  it('reads a blank odometer as nought recorded distance, not as a refusal', () => {
    // The column is the reading on the clock, and a file that omits it is
    // saying nothing rather than something wrong.
    const row = importOne(`${HEADER}\nRenault,Clio,BLK-002,,,,,,350,,,,,,,\n`)

    expect(row.values!.odometer).toBe(0)
  })

  it('reads a blank distance rate as unlimited distance rather than as a rate of nought', () => {
    const row = importOne(`${HEADER}\nRenault,Clio,BLK-003,,,,,,350,,,,,,,\n`)

    expect(row.values!.unlimitedDistance).toBe(true)
    expect(row.values!.excessRate).toBe(0)
  })

  it('accepts a file that carries the withdrawn Starting charge column but leaves it empty', () => {
    // The column is refused only when it holds a figure. A spreadsheet that
    // still has the heading from an older template is not a reason to stop.
    const row = importOne(
      'Make,Model,Registration plate,Daily rate,Starting charge\nRenault,Clio,BLK-004,350,\n',
    )

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
  })

  it('leaves an empty equipment list empty, which is not a claim that the car has none', () => {
    /*
     * The settled semantics: an empty list means the agency has not recorded
     * the equipment, and nothing downstream may present it as confirmed
     * absence. The importer's job here is only to not invent one.
     */
    const row = importOne('Make,Model,Registration plate,Equipment\nRenault,Clio,BLK-005,\n')

    expect(row.values!.equipment).toEqual([])
  })
})

/* -------------------------------------------------------------------------- */
/* Whitespace and file shape                                                  */
/* -------------------------------------------------------------------------- */

describe('whitespace and file shape do not change what a file means', () => {
  it('trims the headers as well as the cells', () => {
    const row = importOne(
      '  Make , Model ,  Registration plate ,Daily rate\n  Renault , Clio , WSP-001 , 350 \n',
    )

    expect(row.issues).toEqual([])
    expect(row.values!.make).toBe('Renault')
    expect(row.values!.registrationPlate).toBe('WSP-001')
    expect(row.values!.dailyRate).toBe(35_000)
  })

  it('reads a CRLF file, a byte order mark and a trailing blank line identically', () => {
    const plain = 'Make,Model,Registration plate,Daily rate\nRenault,Clio,WSP-002,350\n'
    /* Built from code points rather than typed in. A bare U+FEFF in source is
       invisible, survives a copy-paste into the wrong place, and is exactly the
       character a linter refuses — for the same reason the export helpers spell
       their own byte order mark out. */
    const bom = String.fromCharCode(0xfeff)
    const crlf = String.fromCharCode(13, 10)
    const awkward = `${bom}Make,Model,Registration plate,Daily rate${crlf}Renault,Clio,WSP-002,350${crlf}${crlf}`

    const a = importOne(plain)
    const b = importOne(awkward)

    expect(b.issues).toEqual([])
    expect(b.values).toEqual(a.values)
  })

  it('strips the spaces and thousands separators a spreadsheet puts in a number', () => {
    const spaced = importOne(
      'Make,Model,Registration plate,Odometer,Daily rate\nRenault,Clio,WSP-003,"42 150",350\n',
    )
    const commas = importOne(
      'Make,Model,Registration plate,Odometer,Daily rate\nRenault,Clio,WSP-004,"42,150",350\n',
    )

    expect(spaced.values!.odometer).toBe(42_150)
    expect(commas.values!.odometer).toBe(42_150)
  })

  it('keeps a plate exactly as it is printed while comparing it normalised', () => {
    const row = importOne('Make,Model,Registration plate\nRenault,Clio,  12-a-34567  \n')

    // Stored as the agency prints it, uppercased; compared without separators.
    expect(row.values!.registrationPlate).toBe('12-A-34567')
    expect(row.dedupeKey).toBe('12A34567')
  })
})

/* -------------------------------------------------------------------------- */
/* What a refusal says                                                        */
/* -------------------------------------------------------------------------- */

describe('a refusal names the cell and says what to do', () => {
  function withCells(plate: string, cells: string): string {
    return (
      'Make,Model,Registration plate,Daily rate,Fuel type,Transmission,Status,Insurance expiry\n' +
      `Renault,Clio,${plate},350,${cells}\n`
    )
  }

  it('names an unrecognised fuel type', () => {
    const row = importOne(withCells('MSG-001', 'kerosene,manual,,'))

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'fuelType')).toContain('kerosene')
  })

  it('names an unrecognised transmission', () => {
    const row = importOne(withCells('MSG-002', 'diesel,tiptronic,,'))

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'transmission')).toContain('tiptronic')
  })

  it('names an unrecognised status word', () => {
    const row = importOne(withCells('MSG-003', 'diesel,manual,scrapped,'))

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'status')).toContain('scrapped')
  })

  it('refuses a status that takes the vehicle off the road, and says where that is done', () => {
    /*
     * Importing cannot restrict a vehicle: a restriction carries a reason, an
     * author and a date that a spreadsheet cell does not. Dropping the cell
     * quietly would produce a car anybody can book.
     */
    const row = importOne(withCells('MSG-004', 'diesel,manual,maintenance,'))

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'status')).toContain('not available for hire')
  })

  it('reads an occupancy word as in-service rather than refusing it', () => {
    // Occupancy comes from contracts. A file saying a car is rented describes
    // something this column does not hold.
    const row = importOne(withCells('MSG-005', 'diesel,manual,rented,'))

    expect(row.issues).toEqual([])
    expect(isImportable(row)).toBe(true)
  })

  it('names a date it cannot read and says which formats it takes', () => {
    const row = importOne(withCells('MSG-006', 'diesel,manual,,April the thirtieth'))

    expect(isImportable(row)).toBe(false)
    expect(messageFor(row, 'insuranceExpiresOn')).toContain('YYYY-MM-DD')
  })

  it('accepts both an ISO date and the day-first one a spreadsheet exports', () => {
    const iso = importOne(withCells('MSG-007', 'diesel,manual,,2027-04-30'))
    const slashed = importOne(withCells('MSG-008', 'diesel,manual,,30/04/2027'))

    expect(iso.values!.insuranceExpiresOn).toBe('2027-04-30')
    expect(slashed.values!.insuranceExpiresOn).toBe('2027-04-30')
  })
})

/* -------------------------------------------------------------------------- */
/* The exported file, read back as a file                                     */
/* -------------------------------------------------------------------------- */

describe('the headers an export publishes are headers the importer knows', () => {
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

  function entry(over: Partial<VehicleFleetEntry> = {}): VehicleFleetEntry {
    return {
      vehicle_id: 'v1',
      organization_id: 'org1',
      make: 'Peugeot',
      model: '208',
      model_year: 2024,
      registration_plate: 'EXP-001',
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
      vehicle_equipment: ['air_conditioning', 'bluetooth'],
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

  function exportedHeaders(): string[] {
    const resolved: VehicleExportRow[] = resolveExportServiceDates([entry()], [], OPTIONS)
    const csv = exportVehicles(CONTEXT, resolved).contents
    const line = csv.split('\n').find((row) => row.startsWith('Plate,'))!
    return parseCsv(`${line}\n`).headers
  }

  it('publishes a header for every identifying and specification column the importer reads', () => {
    const mapping = guessColumnMapping(exportedHeaders())

    for (const key of [
      'make',
      'model',
      'registrationPlate',
      'modelYear',
      'vin',
      'color',
      'category',
      'odometer',
      'dailyRate',
      'fuelType',
      'transmission',
      'seats',
      'doors',
      'bodyType',
      'drivetrain',
      'luggageCapacity',
      'equipment',
      'notes',
    ] as const) {
      expect({ key, matched: mapping[key] != null }).toEqual({ key, matched: true })
    }
  })

  it('round-trips the insurance and registration renewal dates', () => {
    const resolved = resolveExportServiceDates([entry()], [], OPTIONS)
    const csv = exportVehicles(CONTEXT, resolved).contents
    const lines = csv.split('\n')
    const head = lines.findIndex((line) => line.startsWith('Plate,'))
    const row = importOne(`${lines[head]}\n${lines[head + 1]}\n`)

    expect(row.values!.insuranceExpiresOn).toBe('2027-03-01')
    expect(row.values!.registrationExpiresOn).toBe('2028-05-20')
  })

  it('round-trips the inspection renewal date, which it used not to', () => {
    /*
     * THE DEFECT THIS CASE WAS WRITTEN FOR, now fixed.
     *
     * The export publishes the column as `Inspection expires`. The importer's
     * alias list held `inspection expiry`, `inspection`, `technical
     * inspection`, `mot` and `roadworthiness` — and `guessColumnMapping`
     * matches an alias EXACTLY, so the exported spelling matched nothing. The
     * column went unmapped and an exported inspection date was dropped in
     * silence: the one renewal date of the three that did not survive a round
     * trip, while insurance and registration both did.
     *
     * `'inspection expires'` is now in that list. The assertion is kept
     * pointed at the exported header specifically, because the failure was
     * never about the date parsing — it was about the product not recognising
     * a header the product itself writes.
     */
    const headers = exportedHeaders()
    expect(headers).toContain('Inspection expires')
    expect(guessColumnMapping(headers).inspectionExpiresOn).not.toBeNull()

    const resolved = resolveExportServiceDates([entry()], [], OPTIONS)
    const csv = exportVehicles(CONTEXT, resolved).contents
    const lines = csv.split('\n')
    const head = lines.findIndex((line) => line.startsWith('Plate,'))
    const row = importOne(`${lines[head]}\n${lines[head + 1]}\n`)

    expect(row.values!.inspectionExpiresOn).toBe('2027-01-15')
  })

  it('parses as a table without its provenance banner being removed first', () => {
    /*
     * THE SECOND DEFECT THIS FILE WAS WRITTEN FOR, now fixed. This case used to
     * record the opposite and say so: every export opens with a byte order mark
     * and five provenance lines — who, what, which rows, how many, when —
     * followed by a blank line and only then the header row, and `parseCsv`
     * took the FIRST row as the header row. A file handed straight to the
     * import dialog matched nothing at all, so "an exported fleet re-imports"
     * held only once somebody had deleted six lines in a spreadsheet.
     *
     * The exporter now opens the file with an exact marker, and the parser
     * skips the banner of a file carrying that marker — that documented shape
     * and no other. The complete-file round trip, and the refusals that prove
     * nothing was loosened to get it, are in
     * `fleet-csv-round-trip.node.test.ts`. What stays here is the narrow fact
     * this case always asserted, now the right way round: the header row the
     * product writes is the header row the product reads.
     */
    const resolved = resolveExportServiceDates([entry()], [], OPTIONS)
    const csv = exportVehicles(CONTEXT, resolved).contents

    expect(parseCsv(csv).headers[0]).toBe('Plate')
    expect(guessColumnMapping(parseCsv(csv).headers).registrationPlate).not.toBeNull()
  })
})
