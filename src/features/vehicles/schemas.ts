import { z } from 'zod'

import { isValidCurrencyCode, parseMoneyToMinor } from '@/lib/money/money'

import { isPlausibleVin, modelYearRange, normalisePlate, normaliseVin } from './normalise'

/**
 * Vehicle validation.
 *
 * Every rule here has a matching CHECK constraint or unique index in the
 * schema — this layer exists so a person sees the problem on the field they are
 * typing in, not so the database can be trusted less.
 */

/** Empty text means "not recorded", never an empty string in a nullable column. */
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
}

/** An optional `date` column: '' becomes null, anything present must be a real date. */
const optionalDate = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .refine((value) => {
    if (value === null) return true
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const parsed = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && value === parsed.toISOString().slice(0, 10)
  }, 'Enter a valid date, or leave it blank.')

const optionalWholeNumber = (max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .refine((value) => value === null || /^\d+$/.test(value), `${label} must be a whole number.`)
    .refine((value) => value === null || Number(value) <= max, `${label} looks too large.`)
    .transform((value) => (value === null ? null : Number(value)))

/**
 * Labels for an operational status, for reading only.
 *
 * Nobody edits this field any more: a maintenance restriction comes from a
 * maintenance record, and an independent one from the off-road action. These
 * labels are what the fleet table, badges and the CSV export print.
 */
export const VEHICLE_STATUS_OPTIONS = [
  { value: 'available', label: 'In service' },
  { value: 'maintenance', label: 'In maintenance' },
  { value: 'unavailable', label: 'Off the road' },
] as const

export const FUEL_TYPE_OPTIONS = [
  { value: 'petrol', label: 'Petrol' },
  { value: 'diesel', label: 'Diesel' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'plug_in_hybrid', label: 'Plug-in hybrid' },
  { value: 'electric', label: 'Electric' },
  { value: 'lpg', label: 'LPG' },
  { value: 'cng', label: 'CNG' },
  { value: 'other', label: 'Other' },
] as const

export const TRANSMISSION_OPTIONS = [
  { value: 'manual', label: 'Manual' },
  { value: 'automatic', label: 'Automatic' },
] as const

/**
 * Builds the schema for one agency.
 *
 * The currency is needed to parse the daily rate into the right number of minor
 * units — 45.5 is 4550 in EUR and 45 in JPY — so the schema is a function of the
 * agency rather than a module-level constant.
 */
export function buildVehicleSchema(currency: string, now: Date = new Date()) {
  const years = modelYearRange(now)

  /**
   * An amount field, in the agency's currency.
   *
   * The daily rate had this inline; the pricing models added three more
   * amounts, and three slightly different versions of the same validation is
   * how one of them ends up accepting a negative.
   *
   * Blank reads as zero for the pricing fields. A model that does not use a
   * field leaves it empty, and an empty box that means "not applicable" must
   * not be an error the operator has to clear.
   */
  const amountField = (label: string, options: { blankIsZero?: boolean } = {}) =>
    z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === '') {
          if (options.blankIsZero) return 0
          ctx.addIssue({ code: 'custom', message: `Enter ${label}, or 0.` })
          return z.NEVER
        }
        const minor = parseMoneyToMinor(value, currency)
        if (minor === null) {
          ctx.addIssue({ code: 'custom', message: 'Enter an amount, for example 450 or 450.00.' })
          return z.NEVER
        }
        if (minor < 0) {
          ctx.addIssue({ code: 'custom', message: `${label} cannot be negative.` })
          return z.NEVER
        }
        return minor
      })

  const dailyRate = z
    .string()
    .trim()
    .min(1, 'Enter a daily rate, or 0 if it is not for hire.')
    .transform((value, ctx) => {
      const minor = parseMoneyToMinor(value, currency)
      if (minor === null) {
        ctx.addIssue({ code: 'custom', message: 'Enter an amount, for example 450 or 450.00.' })
        return z.NEVER
      }
      if (minor < 0) {
        ctx.addIssue({ code: 'custom', message: 'A daily rate cannot be negative.' })
        return z.NEVER
      }
      return minor
    })

  /** A whole number of distance units. Blank means none. */
  const distanceField = (label: string) =>
    z
      .string()
      .trim()
      .transform((value, ctx) => {
        if (value === '') return 0
        if (!/^\d+$/.test(value)) {
          ctx.addIssue({ code: 'custom', message: `${label} must be a whole number.` })
          return z.NEVER
        }
        if (Number(value) > 9_999_999) {
          ctx.addIssue({ code: 'custom', message: `${label} looks too large.` })
          return z.NEVER
        }
        return Number(value)
      })

  return z
    .object({
      make: z.string().trim().min(1, 'Enter the make.').max(60, 'That make is too long.'),
      model: z.string().trim().min(1, 'Enter the model.').max(60, 'That model is too long.'),
      modelYear: z
        .string()
        .trim()
        .transform((value) => (value === '' ? null : value))
        .nullable()
        .refine((value) => value === null || /^\d{4}$/.test(value), 'Enter a four-digit year.')
        .refine((value) => {
          if (value === null) return true
          const year = Number(value)
          return year >= years.min && year <= years.max
        }, `Enter a year between ${years.min} and ${years.max}.`)
        .transform((value) => (value === null ? null : Number(value))),

      registrationPlate: z
        .string()
        .trim()
        .min(1, 'Enter the registration plate.')
        .max(24, 'That plate is too long.')
        .transform(normalisePlate),

      vin: z
        .string()
        .trim()
        .transform((value) => (value === '' ? null : normaliseVin(value)))
        .nullable()
        .refine(
          (value) => value === null || isPlausibleVin(value),
          'A VIN uses letters and digits only, and never the letters I, O or Q.',
        ),

      color: optionalText(40),
      category: optionalText(60),
      fuelType: z
        .enum(['petrol', 'diesel', 'hybrid', 'plug_in_hybrid', 'electric', 'lpg', 'cng', 'other'])
        .nullable(),
      transmission: z.enum(['manual', 'automatic']).nullable(),
      seats: optionalWholeNumber(99, 'Seats'),

      odometer: z
        .string()
        .trim()
        .min(1, 'Enter the current odometer reading.')
        .refine(
          (value) => /^\d+$/.test(value),
          'The odometer must be a whole number, with no sign.',
        )
        .refine((value) => Number(value) <= 9_999_999, 'That odometer reading looks too large.')
        .transform(Number),

      dailyRate,
      currency: z.string().refine(isValidCurrencyCode, 'Choose a currency.'),

      /*
       * How this vehicle is hired. Per vehicle, deliberately: a fleet may run
       * passenger cars on a daily rate and vans on distance at the same time,
       * and an agency-wide setting would make that impossible.
       *
       * Defaulted so an import without the column, and every vehicle that
       * already exists, keeps the behaviour Pevvy has always had.
       */
      pricingModel: z
        .enum(['daily', 'base_distance', 'daily_distance', 'daily_included', 'base_included'])
        .default('daily'),
      baseCharge: amountField('a starting charge', { blankIsZero: true }),
      distanceRate: amountField('a distance rate', { blankIsZero: true }),
      includedDistance: distanceField('The included distance'),

      /*
       * Whether this car may be requested from the agency's public booking
       * page. Off for every new vehicle: an agency that switches the page on
       * chooses what appears on it, one car at a time, and nothing is
       * published by a default somebody did not set.
       */
      /*
       * Defaulted rather than required so a CSV import does not have to carry
       * a column for it -- and the default is off, so importing a fleet never
       * publishes one of its cars.
       */
      publicBookingEnabled: z.boolean().default(false),

      insuranceExpiresOn: optionalDate,
      inspectionExpiresOn: optionalDate,
      registrationExpiresOn: optionalDate,

      notes: optionalText(4000),
    })
    .superRefine((values, ctx) => {
      // Mirrors the vehicles_acquisition_currency_required spirit: a plate must
      // stay distinguishable once normalised.
      if (values.registrationPlate.replace(/[^A-Z0-9]/g, '').length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['registrationPlate'],
          message: 'A plate must contain at least one letter or digit.',
        })
      }

      /*
       * The same rule as the vehicles_pricing_model_shape constraint, said
       * here so the operator gets it on the field rather than as a database
       * refusal. The constraint is the trust boundary; this is the manners.
       *
       * A model that charges for distance needs a rate: without one the
       * vehicle would look like it bills for mileage and silently never would,
       * which is the sort of thing nobody notices until the month's takings
       * are short.
       */
      const uses = {
        dailyRate:
          values.pricingModel === 'daily' ||
          values.pricingModel === 'daily_distance' ||
          values.pricingModel === 'daily_included',
        baseCharge:
          values.pricingModel === 'base_distance' || values.pricingModel === 'base_included',
        distanceRate: values.pricingModel !== 'daily',
        includedDistance:
          values.pricingModel === 'daily_included' || values.pricingModel === 'base_included',
      }

      if (!uses.dailyRate && values.dailyRate > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['dailyRate'],
          message: 'This pricing model charges a starting amount, not a daily rate.',
        })
      }
      if (!uses.baseCharge && values.baseCharge > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['baseCharge'],
          message: 'This pricing model does not use a starting charge.',
        })
      }
      if (!uses.distanceRate && values.distanceRate > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['distanceRate'],
          message: 'This pricing model includes unlimited distance.',
        })
      }
      if (!uses.includedDistance && values.includedDistance > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['includedDistance'],
          message: 'This pricing model has no included distance allowance.',
        })
      }
      if (uses.distanceRate && values.distanceRate === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['distanceRate'],
          message: 'Enter the rate charged for each unit of distance.',
        })
      }
      /*
       * The booking page can only quote a daily rate, so publishing a vehicle
       * hired by distance would advertise a price that is not its price. The
       * database refuses it outright; this says so on the field instead of
       * letting somebody submit and read a constraint violation.
       */
      if (values.publicBookingEnabled && values.pricingModel !== 'daily') {
        ctx.addIssue({
          code: 'custom',
          path: ['publicBookingEnabled'],
          message:
            'The public booking page can only quote a daily rate. Take this vehicle off the page, or price it per day.',
        })
      }

      if (uses.baseCharge && values.baseCharge === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['baseCharge'],
          message: 'Enter the starting charge, or choose a daily pricing model.',
        })
      }
    })
}

export type VehicleFormInput = z.input<ReturnType<typeof buildVehicleSchema>>
export type VehicleFormValues = z.output<ReturnType<typeof buildVehicleSchema>>

/** Blank form state for a new vehicle, seeded from the agency defaults. */
export function emptyVehicleForm(currency: string): VehicleFormInput {
  return {
    make: '',
    model: '',
    modelYear: '',
    registrationPlate: '',
    vin: '',
    color: '',
    category: '',
    fuelType: null,
    transmission: null,
    seats: '',
    odometer: '0',
    dailyRate: '',
    pricingModel: 'daily',
    baseCharge: '',
    distanceRate: '',
    includedDistance: '',
    currency,
    publicBookingEnabled: false,
    insuranceExpiresOn: '',
    inspectionExpiresOn: '',
    registrationExpiresOn: '',
    notes: '',
  }
}
