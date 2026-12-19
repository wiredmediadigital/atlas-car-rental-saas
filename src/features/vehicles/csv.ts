import { buildCsv, normaliseImportedDate } from '@/lib/import/csv'
import type { ParsedCsv } from '@/lib/import/csv'
import type { ColumnMapping, ImportField } from '@/lib/import/mapping'
import { guessColumnMapping as guessMapping } from '@/lib/import/mapping'
import type {
  ImportAdapter,
  ImportRow,
  ImportRowIssue,
  ImportValidation,
} from '@/lib/import/validate'
import { issuesFromZod, validateImportRows as validateRows } from '@/lib/import/validate'

import type { VehicleEquipment } from '@/types/database'

import { EQUIPMENT_FEATURES } from './equipment'
import { plateComparisonKey } from './normalise'
import { buildVehicleSchema, type VehicleFormValues } from './schemas'
import { BODY_TYPE_OPTIONS, DRIVETRAIN_OPTIONS, type SpecificationOption } from './specifications'

/**
 * Vehicle CSV import: the field list and the entity-specific glue.
 *
 * Parsing, column matching, duplicate detection and the row/preview model live
 * in `src/lib/import` and are shared with Customers. Only what is genuinely
 * particular to a vehicle is here.
 */

export { normaliseImportedDate, parseCsv } from '@/lib/import/csv'
export type { ParsedCsv } from '@/lib/import/csv'
export type { ColumnMapping } from '@/lib/import/mapping'
export { isImportable } from '@/lib/import/validate'
export type { ImportRow, ImportRowIssue } from '@/lib/import/validate'

export const IMPORT_FIELDS = [
  { key: 'make', label: 'Make', required: true, aliases: ['make', 'brand', 'manufacturer'] },
  { key: 'model', label: 'Model', required: true, aliases: ['model'] },
  {
    key: 'registrationPlate',
    label: 'Registration plate',
    required: true,
    aliases: [
      'registration plate',
      'plate',
      'registration',
      'licence plate',
      'license plate',
      'reg',
    ],
  },
  { key: 'modelYear', label: 'Model year', required: false, aliases: ['model year', 'year', 'yr'] },
  { key: 'vin', label: 'VIN', required: false, aliases: ['vin', 'chassis', 'chassis number'] },
  { key: 'color', label: 'Colour', required: false, aliases: ['colour', 'color'] },
  {
    key: 'category',
    label: 'Category',
    required: false,
    aliases: ['category', 'segment', 'class'],
  },
  {
    key: 'odometer',
    label: 'Odometer',
    required: false,
    aliases: ['odometer', 'mileage', 'km', 'kilometres', 'kilometers', 'miles'],
  },
  {
    key: 'dailyRate',
    label: 'Daily rate',
    required: false,
    aliases: ['daily rate', 'rate', 'price per day', 'daily price', 'price'],
  },
  /*
   * THE DISTANCE POLICY. Both optional: a file that says nothing about
   * distance imports its vehicles on unlimited distance, which is what a
   * daily rate alone has always meant.
   *
   * There is no Pricing model column any more. The model is derived from
   * these two cells exactly as it is on the vehicle form, so a spreadsheet
   * cannot assemble a combination the form cannot — which is the point of the
   * simplification and the reason UAT-001 cannot recur through this door.
   *
   * Starting charge is still RECOGNISED so that a file carrying one is
   * refused with a reason rather than imported with the figure silently
   * dropped.
   */
  {
    key: 'baseCharge',
    label: 'Starting charge',
    required: false,
    aliases: ['starting charge', 'base charge', 'base rate', 'start charge'],
  },
  {
    key: 'distanceRate',
    label: 'Distance rate',
    required: false,
    aliases: [
      'distance rate',
      'mileage rate',
      'rate per km',
      'rate per mile',
      'per km',
      'per mile',
      'excess rate',
      'excess distance rate',
    ],
  },
  {
    key: 'includedDistance',
    label: 'Included distance',
    required: false,
    aliases: [
      'included distance',
      'included mileage',
      'mileage allowance',
      'distance allowance',
      'included km',
      'included miles',
    ],
  },
  { key: 'fuelType', label: 'Fuel type', required: false, aliases: ['fuel type', 'fuel'] },
  {
    key: 'transmission',
    label: 'Transmission',
    required: false,
    aliases: ['transmission', 'gearbox'],
  },
  { key: 'seats', label: 'Seats', required: false, aliases: ['seats', 'passengers'] },
  /*
   * THE FIVE SPECIFICATION COLUMNS, offered only now that
   * `vehicles_import_batch` names them (20261228100000). Until that migration
   * a value read here would have been taken from the file, reported as
   * imported and silently dropped by the database, which is why these columns
   * were deliberately absent rather than accepted and discarded.
   *
   * Inserted here rather than appended to the end because a column is matched
   * BY ITS HEADER NAME and never by its position -- `guessColumnMapping` reads
   * the header row. A file written against any earlier template is therefore
   * completely unaffected by where these sit, and the generated template reads
   * in the order somebody would actually fill it in.
   */
  { key: 'doors', label: 'Doors', required: false, aliases: ['doors', 'door count'] },
  {
    key: 'bodyType',
    label: 'Body type',
    required: false,
    /*
     * DELIBERATELY NOT aliased to 'category', 'segment' or 'class'. Those
     * three belong to the Category column, which holds the agency's own
     * commercial class. A file with one Category column must not have it read
     * into two different fields, which is the whole reason these are separate
     * columns in the first place.
     */
    aliases: ['body type', 'body', 'body style', 'bodywork'],
  },
  {
    key: 'drivetrain',
    label: 'Drivetrain',
    required: false,
    aliases: ['drivetrain', 'drive train', 'drive', 'drive type', 'driven wheels'],
  },
  {
    key: 'luggageCapacity',
    label: 'Luggage capacity',
    required: false,
    aliases: ['luggage capacity', 'luggage', 'bags', 'suitcases', 'boot capacity'],
  },
  {
    key: 'equipment',
    label: 'Equipment',
    required: false,
    aliases: ['equipment', 'features', 'options', 'fitted equipment', 'equipment and features'],
  },
  {
    key: 'status',
    label: 'Status',
    required: false,
    aliases: ['status', 'state', 'operational status'],
  },
  {
    key: 'insuranceExpiresOn',
    label: 'Insurance expiry',
    required: false,
    aliases: ['insurance expiry', 'insurance', 'insurance expires', 'insurance expiry date'],
  },
  {
    key: 'inspectionExpiresOn',
    label: 'Inspection expiry',
    required: false,
    /*
     * 'inspection expires' is the EXPORT's header, and its absence here was a
     * silent data loss: insurance and registration both carry their exported
     * spelling, this one did not, so re-importing a fleet export dropped every
     * inspection date without a word. Aliases are matched exactly, and the one
     * the product itself writes has to be among them.
     */
    aliases: [
      'inspection expiry',
      'inspection expires',
      'inspection',
      'technical inspection',
      'mot',
      'roadworthiness',
    ],
  },
  {
    key: 'registrationExpiresOn',
    label: 'Registration expiry',
    required: false,
    aliases: ['registration expiry', 'road tax', 'tax expiry', 'registration expires'],
  },
  { key: 'notes', label: 'Notes', required: false, aliases: ['notes', 'comment', 'comments'] },
] as const satisfies readonly ImportField[]

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]['key']

const STATUS_SYNONYMS: Record<string, 'available' | 'maintenance' | 'unavailable'> = {
  available: 'available',
  active: 'available',
  'in service': 'available',
  ready: 'available',
  free: 'available',
  maintenance: 'maintenance',
  'in maintenance': 'maintenance',
  servicing: 'maintenance',
  repair: 'maintenance',
  unavailable: 'unavailable',
  'off the road': 'unavailable',
  inactive: 'unavailable',
  retired: 'unavailable',
  // Occupancy is derived from contracts, never imported. A file that says a
  // vehicle is rented describes something this column does not hold, so it is
  // read as in-service rather than rejected.
  rented: 'available',
  reserved: 'available',
  booked: 'available',
}

/**
 * The status words that claim a vehicle is not available for hire.
 *
 * Importing cannot act on them. A restriction comes from a maintenance record
 * or from the off-road action, and each carries a reason, an author and a date
 * that a spreadsheet cell does not. Dropping the cell quietly would be worse
 * than refusing it: a file saying a car is off the road would produce a car
 * anybody can book. So the row is held back and the operator is told why.
 */
const RESTRICTING_STATUSES: ReadonlySet<string> = new Set(['maintenance', 'unavailable'])

const FUEL_SYNONYMS: Record<string, string> = {
  petrol: 'petrol',
  gasoline: 'petrol',
  gas: 'petrol',
  essence: 'petrol',
  diesel: 'diesel',
  gasoil: 'diesel',
  hybrid: 'hybrid',
  'plug-in hybrid': 'plug_in_hybrid',
  'plug in hybrid': 'plug_in_hybrid',
  phev: 'plug_in_hybrid',
  electric: 'electric',
  ev: 'electric',
  lpg: 'lpg',
  cng: 'cng',
}

const TRANSMISSION_SYNONYMS: Record<string, string> = {
  manual: 'manual',
  stick: 'manual',
  mt: 'manual',
  automatic: 'automatic',
  auto: 'automatic',
  at: 'automatic',
}

/**
 * How several pieces of equipment share one cell.
 *
 * A semicolon, because the field separator is a comma and a comma-separated
 * list inside a cell forces every such cell to be quoted -- which spreadsheets
 * do correctly and humans editing a file by hand frequently do not. A
 * semicolon needs no quoting, survives a round trip through Excel, Numbers and
 * Sheets untouched, and cannot be confused with the delimiter.
 *
 * Quoted cells still work: the parser is RFC 4180, so
 * `"bluetooth;sunroof"` and `bluetooth;sunroof` are the same list, and a cell
 * containing a real comma is handled by quoting exactly as it always was.
 */
export const EQUIPMENT_CSV_DELIMITER = ';'

/** Lower-cased, whitespace-collapsed: how every cell below is compared. */
function normaliseCell(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Canonical identifier first, then the label somebody sees on screen, then the
 * few extra words real fleet spreadsheets use.
 *
 * Built from the shared definition rather than written out, so that adding a
 * body type, a drivetrain or a feature to the catalogue teaches the importer
 * about it in the same commit instead of leaving a column that silently
 * rejects the new value.
 */
function buildValueLookup<T extends string>(
  options: readonly SpecificationOption<T>[],
  extra: Readonly<Record<string, T>>,
): ReadonlyMap<string, T> {
  const lookup = new Map<string, T>()
  for (const option of options) {
    lookup.set(option.value, option.value)
    lookup.set(normaliseCell(option.label), option.value)
  }
  for (const [word, value] of Object.entries(extra)) lookup.set(word, value)
  return lookup
}

const BODY_TYPE_LOOKUP = buildValueLookup(BODY_TYPE_OPTIONS, {
  // 'coupé' carries an accent in the label; nobody types it into a spreadsheet.
  coupe: 'coupe',
  sedan: 'saloon',
  berline: 'saloon',
  wagon: 'estate',
  'station wagon': 'estate',
  touring: 'estate',
  '4x4': 'suv',
  crossover: 'suv',
  minivan: 'mpv',
  'people carrier': 'mpv',
  'panel van': 'van',
  truck: 'pickup',
  'pick up': 'pickup',
  'pick-up': 'pickup',
  cabriolet: 'convertible',
})

const DRIVETRAIN_LOOKUP = buildValueLookup(DRIVETRAIN_OPTIONS, {
  'front wheel drive': 'fwd',
  'rear wheel drive': 'rwd',
  'all wheel drive': 'awd',
  'four wheel drive': '4wd',
  '4x4': '4wd',
  '2wd': 'fwd',
})

const EQUIPMENT_LOOKUP: ReadonlyMap<string, VehicleEquipment> = (() => {
  const lookup = new Map<string, VehicleEquipment>()
  for (const feature of EQUIPMENT_FEATURES) {
    lookup.set(feature.value, feature.value)
    lookup.set(normaliseCell(feature.label), feature.value)
  }
  const extra: Readonly<Record<string, VehicleEquipment>> = {
    'air con': 'air_conditioning',
    aircon: 'air_conditioning',
    ac: 'air_conditioning',
    'a/c': 'air_conditioning',
    'dual zone climate': 'climate_control',
    'seat heating': 'heated_seats',
    keyless: 'keyless_entry',
    'start stop button': 'push_button_start',
    'engine start button': 'push_button_start',
    'panoramic roof': 'sunroof',
    'glass roof': 'sunroof',
    carplay: 'apple_carplay',
    'android auto.': 'android_auto',
    usb: 'usb_charging',
    'usb port': 'usb_charging',
    'sat nav': 'built_in_navigation',
    satnav: 'built_in_navigation',
    navigation: 'built_in_navigation',
    gps: 'built_in_navigation',
    cruise: 'cruise_control',
    acc: 'adaptive_cruise_control',
    'reverse camera': 'reversing_camera',
    'rear camera': 'reversing_camera',
    'backup camera': 'reversing_camera',
    'parking sensor': 'parking_sensors',
    'park sensors': 'parking_sensors',
    'blind spot': 'blind_spot_monitoring',
    'blind spot monitor': 'blind_spot_monitoring',
    'lane assist': 'lane_departure_warning',
    'lane keeping': 'lane_departure_warning',
  }
  for (const [word, value] of Object.entries(extra)) lookup.set(word, value)
  return lookup
})()

/**
 * Read one Equipment cell.
 *
 * Every token is reported on rather than the first failure, because somebody
 * fixing a spreadsheet wants the whole list of what is wrong with a row, and
 * because a row that fails is a row nobody imports -- there is no cost to
 * saying everything.
 *
 * A duplicate is an ISSUE, not something to quietly collapse: a cell reading
 * `bluetooth;bluetooth` means somebody's export or merge went wrong, and
 * silently accepting it hides that. Unrecognised identifiers are refused for
 * the obvious reason -- the alternative is dropping a feature the agency
 * believes it recorded.
 */
function readEquipmentCell(cell: string): {
  readonly values: VehicleEquipment[]
  readonly issues: readonly string[]
} {
  const trimmed = cell.trim()
  if (trimmed === '') return { values: [], issues: [] }

  const issues: string[] = []
  const chosen: VehicleEquipment[] = []
  const seen = new Set<VehicleEquipment>()

  for (const raw of trimmed.split(EQUIPMENT_CSV_DELIMITER)) {
    const token = normaliseCell(raw)
    // A trailing delimiter, or `a;;b`. Not worth an error on its own.
    if (token === '') continue

    const value = EQUIPMENT_LOOKUP.get(token)
    if (value === undefined) {
      issues.push(`"${raw.trim()}" is not a piece of equipment we recognise.`)
      continue
    }
    if (seen.has(value)) {
      issues.push(`"${raw.trim()}" is listed more than once.`)
      continue
    }
    seen.add(value)
    chosen.push(value)
  }

  return { values: chosen, issues }
}

export function guessColumnMapping(headers: readonly string[]): ColumnMapping<ImportFieldKey> {
  return guessMapping(IMPORT_FIELDS, headers)
}

export interface ValidateImportOptions {
  readonly currency: string
  /** Comparison keys of plates already in the agency's fleet. */
  readonly existingPlateKeys: ReadonlySet<string>
  readonly now?: Date
}

function buildAdapter(
  currency: string,
  now?: Date,
): ImportAdapter<ImportFieldKey, VehicleFormValues> {
  const schema = buildVehicleSchema(currency, now)

  return {
    fields: IMPORT_FIELDS,

    buildCandidate(read) {
      const issues: ImportRowIssue[] = []

      const statusCell = read('status').toLowerCase()
      const fuelCell = read('fuelType').toLowerCase()
      const transmissionCell = read('transmission').toLowerCase()

      /*
       * The column is still read, so a file written for an older import is not
       * silently misunderstood -- but it no longer assigns anything. An
       * imported vehicle starts on the database's own safe default and is
       * restricted afterwards by somebody who meant to. A word this import
       * cannot honour stops the row instead of passing quietly.
       */
      if (statusCell !== '') {
        const claimed = STATUS_SYNONYMS[statusCell]
        if (claimed === undefined) {
          issues.push({ field: 'status', message: `"${statusCell}" is not a status we recognise.` })
        } else if (RESTRICTING_STATUSES.has(claimed)) {
          issues.push({
            field: 'status',
            message:
              `"${statusCell}" says this vehicle is not available for hire, and importing ` +
              `cannot take a vehicle off the road. Clear the Status cell to import it, then ` +
              `schedule its maintenance or take it off the road in Pevvy.`,
          })
        }
      }
      if (fuelCell !== '' && !(fuelCell in FUEL_SYNONYMS)) {
        issues.push({
          field: 'fuelType',
          message: `"${fuelCell}" is not a fuel type we recognise.`,
        })
      }
      if (transmissionCell !== '' && !(transmissionCell in TRANSMISSION_SYNONYMS)) {
        issues.push({
          field: 'transmission',
          message: `"${transmissionCell}" is not a transmission we recognise.`,
        })
      }

      /*
       * THE SPECIFICATIONS. A blank cell is not an error and never becomes a
       * value: it means the agency has not recorded this, and the column is
       * nullable precisely so that it can say so. Nothing is guessed from the
       * make, the model or the category.
       */
      const bodyTypeCell = normaliseCell(read('bodyType'))
      const drivetrainCell = normaliseCell(read('drivetrain'))

      const bodyType = bodyTypeCell === '' ? null : (BODY_TYPE_LOOKUP.get(bodyTypeCell) ?? null)
      if (bodyTypeCell !== '' && bodyType === null) {
        issues.push({
          field: 'bodyType',
          message: `"${read('bodyType').trim()}" is not a body type we recognise.`,
        })
      }

      const drivetrain =
        drivetrainCell === '' ? null : (DRIVETRAIN_LOOKUP.get(drivetrainCell) ?? null)
      if (drivetrainCell !== '' && drivetrain === null) {
        issues.push({
          field: 'drivetrain',
          message: `"${read('drivetrain').trim()}" is not a drivetrain we recognise.`,
        })
      }

      const equipment = readEquipmentCell(read('equipment'))
      for (const message of equipment.issues) issues.push({ field: 'equipment', message })

      for (const key of [
        'insuranceExpiresOn',
        'inspectionExpiresOn',
        'registrationExpiresOn',
      ] as const) {
        const cell = read(key)
        if (cell !== '' && normaliseImportedDate(cell) === null) {
          issues.push({
            field: key,
            message: `"${cell}" is not a date we can read. Use YYYY-MM-DD or DD/MM/YYYY.`,
          })
        }
      }

      const odometerCell = read('odometer').replace(/[\s,]/g, '')
      const distanceRateCell = read('distanceRate').trim()

      /*
       * Starting-charge pricing is withdrawn, and a file that carries one is
       * refused rather than quietly imported without it. The figure is the
       * price of the hire; dropping it on the way in would create a fleet of
       * vehicles costing less than their owner believes.
       */
      if (read('baseCharge').trim() !== '') {
        issues.push({
          field: 'baseCharge',
          message:
            'Starting-charge pricing has been withdrawn. Remove the Starting charge column and ' +
            'give each vehicle a daily rate, with distance either unlimited or charged per unit.',
        })
      }

      return {
        issues,
        candidate: {
          make: read('make'),
          model: read('model'),
          modelYear: read('modelYear'),
          registrationPlate: read('registrationPlate'),
          vin: read('vin'),
          color: read('color'),
          category: read('category'),
          fuelType: FUEL_SYNONYMS[fuelCell] ?? null,
          transmission: TRANSMISSION_SYNONYMS[transmissionCell] ?? null,
          seats: read('seats'),
          /*
           * All five now travel, because 20261228100000 taught
           * `vehicles_import_batch` to name them. The migration carries an
           * assertion that it still does, so the column list and this
           * candidate cannot drift apart again without the migration refusing
           * to apply.
           *
           * Doors and luggage capacity are handed over as the strings the file
           * gave, less whitespace and thousands separators: the FORM's schema
           * validates them, so `4.5`, `-1`, `ten` and `99999` are refused with
           * the same words and the same bounds whether somebody typed them
           * into the form or into a spreadsheet. A blank one stays blank and
           * means unrecorded.
           *
           * ZERO LUGGAGE IS NOT BLANK. `0` is a real answer -- a two-seater
           * with no boot -- and the schema's floor for this field is 0 rather
           * than 1 for exactly that reason. It must survive the round trip as
           * 0 and never be collapsed into "nobody said".
           */
          doors: read('doors').replace(/[\s,]/g, ''),
          bodyType,
          drivetrain,
          luggageCapacity: read('luggageCapacity').replace(/[\s,]/g, ''),
          equipment: equipment.values,
          odometer: odometerCell === '' ? '0' : odometerCell,
          dailyRate: read('dailyRate') || '0',
          /*
           * Unlimited unless the file gives a distance rate. A blank cell is
           * an answer here — "nothing is charged for distance" — and it is the
           * answer every file written before distance pricing existed gives.
           */
          unlimitedDistance: distanceRateCell === '',
          includedPerDay: read('includedDistance').replace(/[\s,]/g, ''),
          excessRate: distanceRateCell,
          legacyPricingModel: null,
          legacyBaseCharge: '',
          currency,
          insuranceExpiresOn: normaliseImportedDate(read('insuranceExpiresOn')) ?? '',
          inspectionExpiresOn: normaliseImportedDate(read('inspectionExpiresOn')) ?? '',
          registrationExpiresOn: normaliseImportedDate(read('registrationExpiresOn')) ?? '',
          notes: read('notes'),
        },
      }
    },

    parse(candidate) {
      const result = schema.safeParse(candidate)
      return result.success
        ? { ok: true, values: result.data }
        : { ok: false, issues: issuesFromZod(result.error) }
    },

    dedupeKey(values, read) {
      const key = plateComparisonKey(values?.registrationPlate ?? read('registrationPlate'))
      return key === '' ? null : key
    },

    identifier(values, read) {
      return values?.registrationPlate ?? read('registrationPlate')
    },
  }
}

export function validateImportRows(
  parsed: ParsedCsv,
  mapping: ColumnMapping<ImportFieldKey>,
  options: ValidateImportOptions,
): ImportValidation<VehicleFormValues> {
  return validateRows(parsed, mapping, buildAdapter(options.currency, options.now), {
    existingKeys: options.existingPlateKeys,
  })
}

/** The template offered for download, with one illustrative row. */
/**
 * Columns the importer still RECOGNISES but will not accept a value in.
 *
 * Starting-charge pricing is withdrawn. The column stays matched so that a
 * file carrying one is refused with a reason instead of imported with the
 * figure silently dropped — and stays out of the template, because an example
 * is an invitation and nobody should be invited to fill it in.
 */
const WITHDRAWN_IMPORT_FIELDS: ReadonlySet<ImportFieldKey> = new Set(['baseCharge'])

export function buildImportTemplate(): string {
  return buildCsv(
    IMPORT_FIELDS.filter((field) => !WITHDRAWN_IMPORT_FIELDS.has(field.key)).map(
      (field) => field.label,
    ),
    [
      [
        'Renault',
        'Clio',
        '12-A-34567',
        '2023',
        'VF15RJL0X12345678',
        'White',
        'Economy',
        '42150',
        '350',
        '',
        '',
        'Diesel',
        'Manual',
        '5',
        /*
         * The five specification columns, filled in so the template shows what
         * a real value looks like -- CANONICAL IDENTIFIERS, which is what the
         * export writes and therefore what a round trip produces. The labels
         * are accepted too, but an example is an instruction and the identifier
         * is the form that cannot be ambiguous.
         *
         * Every one of them is optional. A file that deletes these five columns
         * outright, or leaves them blank, imports exactly as it did before they
         * existed, with each specification left unrecorded.
         */
        '5',
        'hatchback',
        'fwd',
        '2',
        'air_conditioning;bluetooth;reversing_camera',
        'Available',
        '2027-04-30',
        '2027-01-15',
        '2027-06-30',
        'Winter tyres fitted',
      ],
    ],
  )
}

/** One accepted value, as the file should spell it and as a person reads it. */
export interface ImportValueReferenceEntry {
  readonly identifier: string
  readonly label: string
}

export interface ImportValueReferenceGroup {
  readonly column: string
  readonly hint: string
  readonly values: readonly ImportValueReferenceEntry[]
}

/**
 * What may go in the three columns that accept a fixed vocabulary.
 *
 * Shown in the import dialog rather than left to the template, because a
 * template is a file somebody opens in a spreadsheet and a list of seventeen
 * accepted words does not belong in a data row. Derived from the same
 * definitions the form and the database use, so it cannot drift from what is
 * actually accepted.
 *
 * The identifier is given first because that is what the export writes and
 * what a round trip reproduces; the label is accepted as well, and is shown so
 * that somebody scanning the list recognises the feature.
 */
export const IMPORT_VALUE_REFERENCE: readonly ImportValueReferenceGroup[] = [
  {
    column: 'Body type',
    hint: 'One value. Leave blank if you have not recorded it.',
    values: BODY_TYPE_OPTIONS.map((option) => ({
      identifier: option.value,
      label: option.label,
    })),
  },
  {
    column: 'Drivetrain',
    hint: 'One value. Leave blank if you have not recorded it.',
    values: DRIVETRAIN_OPTIONS.map((option) => ({
      identifier: option.value,
      label: option.label,
    })),
  },
  {
    column: 'Equipment',
    hint: `Several values in one cell, separated by a semicolon (${EQUIPMENT_CSV_DELIMITER}). Leave blank for a vehicle whose equipment you have not recorded.`,
    values: EQUIPMENT_FEATURES.map((feature) => ({
      identifier: feature.value,
      label: feature.label,
    })),
  },
]

export type VehicleImportRow = ImportRow<VehicleFormValues>
