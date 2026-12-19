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

import { plateComparisonKey } from './normalise'
import { buildVehicleSchema, type VehicleFormValues } from './schemas'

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
    aliases: ['inspection expiry', 'inspection', 'technical inspection', 'mot', 'roadworthiness'],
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
           * Blank, always, and there is no Doors import column to read.
           * `vehicles_import_batch` does not name `doors` in its column list,
           * so a value accepted here would be taken from the file, reported as
           * imported and silently dropped by the database -- worse than not
           * offering it. The candidate still carries the key because the
           * schema is the form's and would otherwise reject every row for a
           * missing field. Offering the column is the follow-up that goes with
           * teaching the RPC about it.
           */
          doors: '',
          /*
           * Body type, drivetrain, luggage and equipment are blank for exactly
           * the same reason as `doors`, one paragraph up: `vehicles_import_batch`
           * does not name any of the four in its `jsonb_to_recordset` column
           * list, so a value read out of a file would be reported as imported
           * and silently dropped by the database. There are no import columns
           * for them either, and there will not be until the RPC is taught the
           * columns -- which is a migration and a separate decision.
           *
           * The keys are carried anyway because the schema is the form's and
           * would reject every row for a missing field.
           */
          bodyType: null,
          drivetrain: null,
          luggageCapacity: '',
          equipment: [],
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
        'Available',
        '2027-04-30',
        '2027-01-15',
        '2027-06-30',
        'Winter tyres fitted',
      ],
    ],
  )
}

export type VehicleImportRow = ImportRow<VehicleFormValues>
