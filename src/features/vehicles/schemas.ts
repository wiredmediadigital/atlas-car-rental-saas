import { z } from 'zod'

import { isWithdrawnPricingModel, termsFromConfiguration } from '@/features/rentals/vehicle-pricing'
import { isValidCurrencyCode, parseMoneyToMinor } from '@/lib/money/money'

import { EQUIPMENT_VALUES, normaliseEquipment } from './equipment'
import { isPlausibleVin, modelYearRange, normalisePlate, normaliseVin } from './normalise'
import { BODY_TYPE_VALUES, DRIVETRAIN_VALUES } from './specifications'

import type { RentalPricingModel } from '@/types/database'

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

/**
 * An optional count: blank, or a whole number between 1 and `max`.
 *
 * BOTH ends are bounded, and the lower one is not decoration. The columns this
 * builds values for -- `vehicles.seats` and `vehicles.doors` -- are each
 * declared `check (... between 1 and n)`. Until this refinement existed the
 * helper checked only the ceiling, so `0` passed the form, reached Postgres,
 * and came back as a constraint-violation string nobody at a rental desk can
 * read -- on a field whose own message should have said so first. `/^\d+$/`
 * already refuses a sign, so nought is the only value this newly refuses,
 * which is the point: a vehicle with no seats, or no doors, is not a vehicle.
 *
 * THE FLOOR IS A PARAMETER because luggage capacity is the field where nought
 * IS a vehicle. A roadster with no boot carries no bags, the column's check is
 * `between 0 and 99`, and a helper that hard-coded 1 would have forced the one
 * honest answer to be entered as a blank meaning "nobody has said". Seats and
 * doors keep the floor of 1 they were given; nothing about them changes.
 */
const optionalWholeNumber = (max: number, label: string, min = 1) =>
  z
    .string()
    .trim()
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .refine((value) => value === null || /^\d+$/.test(value), `${label} must be a whole number.`)
    .refine(
      (value) => value === null || Number(value) >= min,
      min === 0 ? `${label} cannot be negative.` : `${label} must be at least ${min}.`,
    )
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

/*
 * Body type, drivetrain and the equipment catalogue are declared in
 * `./specifications` and `./equipment` -- one definition each, shared with the
 * vehicle page, the fleet filter and the public booking card -- and re-exported
 * here so a form keeps reading its options from one import, the way it already
 * does for fuel and transmission.
 */
export { BODY_TYPE_OPTIONS, DRIVETRAIN_OPTIONS } from './specifications'
export { EQUIPMENT_GROUPS } from './equipment'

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

  /**
   * RD-2. An optional per-vehicle security deposit override.
   *
   * BLANK MEANS INHERIT AND IS NOT ZERO. A blank box resolves to `null`, which
   * sends the vehicle to its category and then to the agency default; a box
   * holding `0` resolves to `0`, which is this vehicle explicitly requiring no
   * deposit. Those are different commercial statements and the database stores
   * them differently, so this transform must never fold one into the other --
   * which is exactly what a `?? 0` here would do.
   */
  const depositOverride = z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      const trimmed = (value ?? '').trim()
      if (trimmed === '') return null
      const minor = parseMoneyToMinor(trimmed, currency)
      if (minor === null) {
        ctx.addIssue({
          code: 'custom',
          message: 'Enter a deposit amount, or leave it empty to inherit.',
        })
        return z.NEVER
      }
      if (minor < 0) {
        ctx.addIssue({ code: 'custom', message: 'A deposit cannot be negative.' })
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

  return (
    z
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
        /*
         * THE AUTHORITATIVE CATEGORY RELATIONSHIP, and what the form selects.
         *
         * `category` below is kept, and is still what the CSV import carries,
         * because an import has only ever had a name to go on. It is NOT what
         * the edit form sends: a save that stated a name and left
         * `category_id` untouched is exactly how owner UAT's reassignment of
         * DEMO-017 was swallowed by the mirror trigger and put straight back
         * on SUV. `toRow` sends the identifier where there is one and the name
         * only where there is not.
         *
         * Not `.uuid()`: the options are the agency's own categories, and an
         * identifier that is not one of them is refused by the tenant-scoped
         * foreign key on `vehicles (category_id, organization_id)` -- the
         * check that actually holds the boundary, rather than a shape test
         * that would also accept another agency's category.
         *
         * THE KEY IS OPTIONAL, and that is the contract rather than an
         * oversight: the CSV import has a category COLUMN and no identifier,
         * because an identifier is not something a person types into a
         * spreadsheet. A caller that has one sends it and it is
         * authoritative; a caller that has only a name sends the name below
         * and the database resolves it. An absent key is null, never a
         * cleared assignment — the form always sends the field, so clearing
         * is an empty string and means Uncategorized.
         */
        categoryId: z
          .string()
          .trim()
          .optional()
          .transform((value) => {
            const trimmed = (value ?? '').trim()
            return trimmed === '' ? null : trimmed
          }),
        category: optionalText(60),
        fuelType: z
          .enum(['petrol', 'diesel', 'hybrid', 'plug_in_hybrid', 'electric', 'lpg', 'cng', 'other'])
          .nullable(),
        transmission: z.enum(['manual', 'automatic']).nullable(),
        seats: optionalWholeNumber(99, 'Seats'),
        /*
         * `vehicles.doors` is `check (doors is null or doors between 1 and 9)`,
         * so 9 is the database's ceiling, not a guess. The public booking card
         * has printed this number since the column shipped; the staff form is
         * what was missing.
         */
        doors: optionalWholeNumber(9, 'Doors'),

        /*
         * THE THREE STRUCTURED SPECIFICATIONS, every one of them optional.
         *
         * An agency with four hundred vehicles already recorded is not going
         * to be told it may not correct a typo in a plate until it has gone
         * back and classified every body shape in the fleet. Null means
         * unrecorded and stays unrecorded; nothing is defaulted, and nothing is
         * inferred from the make, the model or the category.
         *
         * `bodyType` is NOT `category`. Category is free text above, is the
         * agency's own commercial class, and keeps its column, its length
         * limit and its place on the public page exactly as they were.
         */
        bodyType: z.enum(BODY_TYPE_VALUES).nullable().default(null),
        drivetrain: z.enum(DRIVETRAIN_VALUES).nullable().default(null),
        /*
         * A count of bags, floored at 0 rather than 1: the column's check is
         * `between 0 and 99`, and a two-seater that carries nothing is a real
         * answer somebody should be able to record rather than having to leave
         * blank and mean "I did not look".
         */
        luggageCapacity: optionalWholeNumber(99, 'Luggage capacity', 0),

        /*
         * WHAT IS FITTED TO THE CAR. Never a price, never a charge, never a
         * line on an invoice: equipment travels with the vehicle because it
         * cannot be separated from it. The chargeable things an agency hands
         * over -- a satnav, a child seat -- are optional products and are not
         * configured here.
         *
         * Defaulted to empty so a CSV import that carries no column for it
         * still validates, and normalised on the way out so the stored order
         * is the catalogue's rather than the order somebody ticked boxes in.
         */
        equipment: z
          .array(z.enum(EQUIPMENT_VALUES))
          .default([])
          .transform((values) => normaliseEquipment(values)),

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
        depositOverride,
        currency: z.string().refine(isValidCurrencyCode, 'Choose a currency.'),

        /*
         * THE DISTANCE POLICY, which is all an agency now configures.
         *
         * WP5A shipped a five-model selector, and the owner withdrew it: a
         * vehicle is hired per day, and what varies is distance. Three answers
         * cover every arrangement this product supports —
         *
         *   unlimited              no distance charge, whatever is driven
         *   an allowance of nought every unit driven is charged
         *   an allowance of n      n a day, accumulated over the billable days,
         *                          and only the excess is charged
         *
         * The stored `pricing_model` is DERIVED from these answers rather than
         * chosen (see `pricingModelFor`). Nobody has to learn five model names
         * to let a van carry 200 km a day, and a shape the database would refuse
         * can no longer be assembled by hand, which is the defect behind
         * UAT-001.
         */
        unlimitedDistance: z.boolean().default(true),
        includedPerDay: distanceField('The included distance'),
        excessRate: amountField('a distance rate', { blankIsZero: true }),

        /*
         * Historical compatibility, carried and never rewritten.
         *
         * The two starting-charge models are withdrawn from new configuration.
         * A vehicle already on one keeps its agreed terms: these two fields
         * carry them through the form untouched so that opening such a vehicle,
         * correcting its colour and saving cannot convert its pricing behind the
         * agency's back. Both are empty for every vehicle configured since.
         *
         * The form offers to convert one deliberately; nothing converts it
         * silently. That is the whole difference between a withdrawal and a
         * migration, and the owner asked for a withdrawal.
         */
        legacyPricingModel: z
          .enum(['daily', 'base_distance', 'daily_distance', 'daily_included', 'base_included'])
          .nullable()
          .default(null),
        legacyBaseCharge: amountField('a starting charge', { blankIsZero: true }),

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
         * A vehicle carried on its original starting-charge terms is read-only
         * here. The form shows those terms and offers to convert them; until
         * somebody does, nothing about the distance policy is editable, so there
         * is nothing to check.
         */
        if (isWithdrawnModel(values.legacyPricingModel)) return

        /*
         * THE DISTANCE POLICY HAS TO BE COMPLETE.
         *
         * UAT-002 is why each of these names a path. A vehicle configured to
         * charge for distance with no rate against it looks, on every screen,
         * exactly like one that bills for mileage — and bills nothing, every
         * time, until somebody reconciles a month's takings and finds them
         * short. The database refuses it; this says so on the box.
         */
        if (!values.unlimitedDistance && values.excessRate === 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['excessRate'],
            message:
              values.includedPerDay > 0
                ? 'Enter what each unit beyond the allowance costs, or make distance unlimited.'
                : 'Enter what each unit of distance costs, or make distance unlimited.',
          })
        }

        /*
         * A published vehicle must have a price. The booking page quotes from
         * the daily rate, and a stranger shown a hire at nothing is worse than a
         * vehicle that is simply not listed.
         *
         * A rate of zero is allowed OTHERWISE: a car being prepared, or one kept
         * for the agency's own use, is a real thing to record. It is refused at
         * the point it would become a price — here, and at the booking desk by
         * `incompletePricingSource`.
         */
        if (values.publicBookingEnabled && values.dailyRate === 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['dailyRate'],
            message:
              'A vehicle on the public booking page needs a daily rate. Give it one, or take it off the page.',
          })
        }
      })
      /*
       * THE STORED COLUMNS, DERIVED.
       *
       * The five pricing columns are what the database holds and what every
       * consumer reads; they are no longer what anybody types. Deriving them
       * here — through the same `termsFromConfiguration` the rental wizard and
       * the public booking page use — is what makes a shape the constraint
       * refuses unreachable from this form rather than merely discouraged.
       */
      .transform((values) => {
        const terms = isWithdrawnModel(values.legacyPricingModel)
          ? {
              pricingModel: values.legacyPricingModel,
              dailyRateMinor: values.dailyRate,
              baseChargeMinor: values.legacyBaseCharge,
              distanceRateMinor: values.excessRate,
              includedDistance: values.includedPerDay,
            }
          : termsFromConfiguration({
              dailyRateMinor: values.dailyRate,
              unlimitedDistance: values.unlimitedDistance,
              includedPerDay: values.includedPerDay,
              excessRateMinor: values.excessRate,
            })

        return {
          ...values,
          pricingModel: terms.pricingModel,
          dailyRate: terms.dailyRateMinor,
          baseCharge: terms.baseChargeMinor,
          distanceRate: terms.distanceRateMinor,
          includedDistance: terms.includedDistance,
        }
      })
  )
}

/** A vehicle still carried on one of the two withdrawn starting-charge models. */
function isWithdrawnModel(
  model: RentalPricingModel | null,
): model is 'base_distance' | 'base_included' {
  return model !== null && isWithdrawnPricingModel(model)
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
    categoryId: '',
    category: '',
    fuelType: null,
    transmission: null,
    seats: '',
    doors: '',
    bodyType: null,
    drivetrain: null,
    luggageCapacity: '',
    equipment: [],
    odometer: '0',
    dailyRate: '',
    depositOverride: '',
    /*
     * Unlimited distance is the starting point, because it is the simplest
     * true thing a new vehicle can say and the one most fleets want. An
     * agency that charges for distance says so deliberately; nobody is given a
     * distance charge they did not set.
     */
    unlimitedDistance: true,
    includedPerDay: '',
    excessRate: '',
    legacyPricingModel: null,
    legacyBaseCharge: '',
    currency,
    publicBookingEnabled: false,
    insuranceExpiresOn: '',
    inspectionExpiresOn: '',
    registrationExpiresOn: '',
    notes: '',
  }
}
