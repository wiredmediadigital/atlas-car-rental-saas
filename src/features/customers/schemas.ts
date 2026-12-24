import { z } from 'zod'

import { isCountryCode, isSupportedLocale } from '@/lib/i18n/regions'
import { normalisePhoneE164 } from '@/lib/phone'

import { normaliseDocumentNumber } from './identity'

/**
 * Customer and document validation.
 *
 * Every rule here has a matching CHECK constraint or unique index in the schema.
 * This layer exists so a person sees the problem on the field they are typing
 * in, not so the database can be trusted less.
 */

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
}

const optionalEmail = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .refine(
    (value) => value === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
    'Enter a valid email address, or leave it blank.',
  )

/**
 * Legacy and import phone validation stays deliberately loose.
 *
 * Agencies serve visitors from anywhere and record numbers in whatever form the
 * customer gives. Enforcing one country's format would reject correct numbers;
 * matching happens on the digits-only form instead.
 */
function optionalPhone(label: string) {
  return z
    .string()
    .trim()
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .refine(
      (value) => value === null || (value.length >= 4 && value.length <= 32),
      `${label} must be between 4 and 32 characters, or left blank.`,
    )
    .refine(
      (value) => value === null || /[0-9]/.test(value),
      `${label} must contain at least one digit.`,
    )
}

const optionalCountry = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value.toUpperCase()))
  .nullable()
  .refine((value) => value === null || isCountryCode(value), 'Choose a country from the list.')

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

const optionalDate = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .refine((value) => value === null || isRealDate(value), 'Enter a valid date, or leave it blank.')

/**
 * Today in UTC, for the date-of-birth ceiling only.
 *
 * The expense and financing-payment rules take the agency's own date, because
 * those two are about something that happened *this morning* and being a day
 * out stops real work. A date of birth is not same-day sensitive: the customer
 * who would be misjudged by the zone is one born within hours of signing a
 * rental agreement, and the cost of being wrong about them is nil.
 *
 * `buildCustomerSchema` exists so the boundary can still be tested on a chosen
 * day rather than only through a sentinel year.
 */
const utcTodayIso = () => new Date().toISOString().slice(0, 10)

export const CUSTOMER_TYPE_OPTIONS = [
  { value: 'individual', label: 'Individual' },
  { value: 'company', label: 'Company' },
] as const

export function buildCustomerSchema(todayIso: () => string = utcTodayIso) {
  return z
    .object({
      customerType: z.enum(['individual', 'company']),
      firstName: optionalText(80),
      lastName: optionalText(80),
      companyName: optionalText(160),

      email: optionalEmail,
      phone: optionalPhone('Phone'),
      phoneCountryCode: optionalCountry,
      secondaryPhone: optionalPhone('Second phone'),

      dateOfBirth: optionalDate,
      nationalityCountryCode: optionalCountry,
      preferredLocale: z
        .string()
        .trim()
        .transform((value) => (value === '' ? null : value))
        .nullable()
        .refine(
          (value) => value === null || isSupportedLocale(value),
          'Choose a language from the list.',
        ),

      addressLine1: optionalText(160),
      addressLine2: optionalText(160),
      city: optionalText(96),
      // "Region" rather than "State": most of the world does not have states, and
      // a US-shaped address form is wrong nearly everywhere this product runs.
      region: optionalText(96),
      postalCode: optionalText(24),
      countryCode: optionalCountry,

      notes: optionalText(4000),
    })
    .superRefine((values, ctx) => {
      // Mirrors customers_name_present in the schema.
      if (values.customerType === 'company') {
        if (!values.companyName) {
          ctx.addIssue({
            code: 'custom',
            path: ['companyName'],
            message: 'Enter the company name.',
          })
        }
      } else if (!values.firstName && !values.lastName) {
        ctx.addIssue({
          code: 'custom',
          path: ['firstName'],
          message: 'Enter a first or last name.',
        })
      }

      if (values.dateOfBirth && values.dateOfBirth > todayIso()) {
        ctx.addIssue({
          code: 'custom',
          path: ['dateOfBirth'],
          message: 'A date of birth cannot be in the future.',
        })
      }

      if (values.dateOfBirth && values.dateOfBirth < '1900-01-01') {
        ctx.addIssue({
          code: 'custom',
          path: ['dateOfBirth'],
          message: 'Enter a date of birth after 1900.',
        })
      }
    })
}

/** The schema the form and the CSV import use. */
export const customerSchema = buildCustomerSchema()

/** New manual records require a country-qualified phone; edits and imports keep legacy compatibility. */
export const newCustomerSchema = customerSchema.superRefine((values, ctx) => {
  if (!values.phone || !values.phoneCountryCode) {
    ctx.addIssue({
      code: 'custom',
      path: ['phone'],
      message: 'Enter a phone number and choose its country.',
    })
    return
  }
  if (!normalisePhoneE164(values.phone, values.phoneCountryCode)) {
    ctx.addIssue({
      code: 'custom',
      path: ['phone'],
      message: 'Enter a valid phone number for the selected country.',
    })
  }
})

/**
 * What an EDIT may be asked for, which is not what a new record is asked for.
 *
 * The country-qualified phone contract exists to stop a new identity being
 * minted from an ambiguous number. It is not a reason to hold an agency's
 * existing records hostage: most of them predate it, several legitimately
 * share a landline, and a member of staff correcting an address or a licence
 * expiry on one of them is doing ordinary work.
 *
 * So this demands a country only where one is genuinely being established or
 * changed, which is exactly where the server demands it too -- the
 * customer-phone-identity function preserves an existing pair when the raw
 * number is untouched, and refuses only a CHANGED number behind an established
 * identity:
 *
 *   phone untouched, no country chosen    -> nothing is asked, pair or no pair
 *   phone emptied on a LEGACY record      -> nothing is asked
 *   phone emptied on a record WITH a pair -> refused; the server never drops an
 *                                            established identity, so the form
 *                                            says so rather than letting the
 *                                            save fail at the boundary
 *   a country is chosen, with a number    -> the two have to agree, whether or
 *                                            not the number itself changed
 *   number changed on a record that
 *     already has an identity pair        -> the country has to be chosen, and
 *                                            the result has to be a DIFFERENT
 *                                            number; re-spacing one that is
 *                                            already validated is refused by
 *                                            the server as a re-label
 *   number changed on a LEGACY record
 *     with no pair                        -> nothing is asked; a legacy number
 *                                            stays a legacy number
 *
 * NOTHING HERE INFERS A COUNTRY. Not from nationality, not from the address,
 * not from the preferred language, not from where the agency is. A guessed
 * country produces a confidently wrong E.164 identity, which is worse than an
 * absent one, so an unchosen country stays unchosen.
 */
export interface PhoneIdentityContext {
  /** The telephone number on the record when the form was opened. */
  readonly originalPhone: string
  /** The record already carries a validated country-qualified identity pair. */
  readonly hasPhoneIdentity: boolean
  /**
   * The country that identity was declared under, when there is one.
   *
   * Only ever read from the stored record. It is never derived from the
   * nationality, the address, the locale or the agency, for the reason given
   * above: a guessed country produces a confidently wrong identity.
   */
  readonly originalPhoneCountryCode?: string
}

export function editCustomerSchema(context: PhoneIdentityContext) {
  return customerSchema.superRefine((values, ctx) => {
    const phone = (values.phone ?? '').trim()
    const original = context.originalPhone.trim()
    const country = values.phoneCountryCode ?? ''
    const originalCountry = context.originalPhoneCountryCode ?? ''

    if (phone === '') {
      // Clearing the box used to pass here and fail at the server, which
      // refuses to drop an established identity -- so the person was told to
      // check a phone country on a form whose phone box they had just emptied.
      if (context.hasPhoneIdentity) {
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message:
            'This customer has a validated phone identity, which cannot be removed. Replace the number instead.',
        })
      }
      return
    }

    // A country chosen against a number that did not change is still a
    // declaration, and the server will still revalidate it. Check it here so
    // a mismatch is marked on the box rather than returned as a refusal.
    if (phone === original) {
      if (country !== '' && !normalisePhoneE164(phone, country)) {
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message: 'Enter a valid phone number for the selected country.',
        })
      }
      return
    }

    if (country === '') {
      if (context.hasPhoneIdentity) {
        ctx.addIssue({
          code: 'custom',
          path: ['phoneCountryCode'],
          message: 'Choose the country for the new number.',
        })
      }
      return
    }

    const next = normalisePhoneE164(phone, country)
    if (!next) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'Enter a valid phone number for the selected country.',
      })
      return
    }

    // Re-spacing a number that is already validated reaches the server as a
    // changed number behind an unchanged pair, which it refuses as a re-label
    // because it cannot tell the two apart. Say so on the box.
    if (
      context.hasPhoneIdentity &&
      originalCountry !== '' &&
      next.e164 === normalisePhoneE164(original, originalCountry)?.e164
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message:
          'This is the same number that is already validated. Leave it as it is, or enter a different number.',
      })
    }
  })
}

export type CustomerFormInput = z.input<typeof customerSchema>
export type CustomerFormValues = z.output<typeof customerSchema>
export type NewCustomerFormValues = z.output<typeof newCustomerSchema>

export function emptyCustomerForm(): CustomerFormInput {
  return {
    customerType: 'individual',
    firstName: '',
    lastName: '',
    companyName: '',
    email: '',
    phone: '',
    phoneCountryCode: '',
    secondaryPhone: '',
    dateOfBirth: '',
    nationalityCountryCode: '',
    preferredLocale: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    region: '',
    postalCode: '',
    countryCode: '',
    notes: '',
  }
}

// -----------------------------------------------------------------------------
// Documents
// -----------------------------------------------------------------------------

export const customerDocumentSchema = z
  .object({
    documentType: z.enum([
      'national_id',
      'passport',
      'residence_permit',
      'driver_license',
      'other',
    ]),
    documentNumber: z
      .string()
      .trim()
      .min(2, 'Enter the document number.')
      .max(64, 'That document number is too long.')
      .transform(normaliseDocumentNumber),
    issuingCountry: optionalCountry,
    issuedOn: optionalDate,
    expiresOn: optionalDate,
    /** Comma-separated on entry; stored as an array. */
    licenseClasses: z
      .string()
      .trim()
      .transform((value) =>
        value === ''
          ? null
          : value
              .split(',')
              .map((entry) => entry.trim().toUpperCase())
              .filter((entry) => entry.length > 0)
              .slice(0, 20),
      )
      .nullable(),
    notes: optionalText(2000),
  })
  .superRefine((values, ctx) => {
    if (values.issuedOn && values.expiresOn && values.expiresOn < values.issuedOn) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiresOn'],
        message: 'The expiry date must be on or after the issue date.',
      })
    }

    if (values.licenseClasses && values.documentType !== 'driver_license') {
      ctx.addIssue({
        code: 'custom',
        path: ['licenseClasses'],
        message: 'Vehicle classes apply to a driving licence only.',
      })
    }

    if (values.documentNumber.replace(/[^A-Za-z0-9]/g, '').length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['documentNumber'],
        message: 'A document number must contain letters or digits.',
      })
    }
  })

export type CustomerDocumentFormInput = z.input<typeof customerDocumentSchema>
export type CustomerDocumentFormValues = z.output<typeof customerDocumentSchema>

export function emptyDocumentForm(
  documentType: CustomerDocumentFormInput['documentType'] = 'passport',
): CustomerDocumentFormInput {
  return {
    documentType,
    documentNumber: '',
    issuingCountry: '',
    issuedOn: '',
    expiresOn: '',
    licenseClasses: '',
    notes: '',
  }
}
