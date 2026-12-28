import type { ProtectionClassification } from '@/types/database'

import type { OptionalProductRow } from './optional-products'

/**
 * The customer's protection decision, as a recorded fact.
 *
 * Protection used to be readable only as "is there a non-reversed
 * full_duration_protection line on this rental". That is a two-state answer to
 * a question with four answers, and it made the two states that matter most
 * indistinguishable: a customer who was offered cover and refused it looked
 * exactly like a rental where cover was never mentioned. The early-handover
 * preview printed "declined" for both -- a sentence the desk reads aloud to a
 * customer, about a conversation that never happened.
 *
 * `not_recorded` is the honest answer for every rental that predates this, and
 * for a preview that still carries only the old boolean. It is never written by
 * a new checkout: the desk answers, or the handover does not proceed.
 */
export const PROTECTION_DECISIONS = [
  'accepted',
  'declined',
  'not_applicable',
  'not_recorded',
] as const

export type ProtectionDecision = (typeof PROTECTION_DECISIONS)[number]

/**
 * What a member of staff may choose at the desk.
 *
 * `not_recorded` is deliberately absent. It describes the absence of a
 * decision, so offering it as one would be a way of not making one.
 */
export const CHECKOUT_PROTECTION_DECISIONS = ['declined', 'not_applicable'] as const

export type CheckoutProtectionDecision = (typeof CHECKOUT_PROTECTION_DECISIONS)[number]

export function isCheckoutProtectionDecision(value: string): value is CheckoutProtectionDecision {
  return (CHECKOUT_PROTECTION_DECISIONS as readonly string[]).includes(value)
}

/** The words on the control the desk uses. */
export const CHECKOUT_PROTECTION_DECISION_LABELS: Readonly<
  Record<CheckoutProtectionDecision, string>
> = {
  declined: 'Customer declines protection',
  not_applicable: 'Protection not offered or not applicable',
}

/**
 * How a recorded decision reads back, in a sentence about this rental.
 *
 * Each of the four says a different thing, and none of them says any of the
 * others. In particular nothing here implies the customer signed anything --
 * a decision is what the desk recorded, and a signature is a separate fact
 * held outside the document snapshot.
 */
export const PROTECTION_DECISION_SUMMARIES: Readonly<Record<ProtectionDecision, string>> = {
  accepted: 'accepted for the full rental duration',
  declined: 'offered and declined by the customer',
  not_applicable: 'not offered for this rental',
  not_recorded: 'not recorded',
}

export function describeProtectionDecision(decision: ProtectionDecision): string {
  return PROTECTION_DECISION_SUMMARIES[decision]
}

/** Short words for a badge or a list, where a sentence will not fit. */
export const PROTECTION_DECISION_LABELS: Readonly<Record<ProtectionDecision, string>> = {
  accepted: 'Accepted',
  declined: 'Declined',
  not_applicable: 'Not applicable',
  not_recorded: 'Not recorded',
}

/**
 * Read a decision from a payload that may carry the recorded field, the old
 * boolean, or neither.
 *
 * THE FALSE ARM IS THE WHOLE POINT. `protection_accepted: false` is not a
 * decline. It is the old derivation -- "no protection line exists" -- and it is
 * true of a decline, of an offer never made, and of a rental nobody asked
 * about. Reading it as `declined` is what printed a false sentence on the
 * early-handover quote. It reads as `not_recorded` here, which is what it
 * actually tells us.
 */
export function resolveProtectionDecision(source: {
  protection_decision?: ProtectionDecision | undefined
  protection_accepted?: boolean | undefined
}): ProtectionDecision {
  if (source.protection_decision !== undefined) return source.protection_decision
  return source.protection_accepted === true ? 'accepted' : 'not_recorded'
}

/** A protection package the desk can offer, as the catalogue describes it. */
export interface ProtectionPackage {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly dailyRateMinor: number
  readonly currency: string
  readonly taxNames: readonly string[]
  readonly taxRatesPpm: readonly number[]
  /**
   * The exact tax versions the catalogue is offering on, for the optimistic
   * check `rental_add_optional_product` makes. Selling against a version that
   * has moved since the desk read the price is refused rather than quietly
   * charging the new one.
   */
  readonly taxVersionIds: readonly string[]
  /** The customer's liability, when the catalogue records one. */
  readonly excessMinor: number | null
  /** The cover's own terms, when the catalogue records them. */
  readonly terms: string | null
  /**
   * What this package actually costs on THIS rental, as the server works it
   * out, or null while that is unknown.
   *
   * THE BROWSER DOES NOT CALCULATE THIS. It used to: daily rate times the
   * rental's stored `billable_days`. That is not the sum the server posts.
   * `rental_add_optional_product` derives the service period itself and bills
   * `rental_billable_days(starts_at, ends_at)`, which is not obliged to equal
   * the `billable_days` recorded on the rental -- that one is supplied when the
   * rental is created and can be a negotiated figure. The number in this field
   * comes from `rental_optional_product_preview`, so the amount read aloud to
   * the customer is the amount they will be charged.
   *
   * Null is not zero. It means the figure has not been confirmed, and the desk
   * is not allowed to accept against it.
   */
  readonly chargeMinor: number | null
  readonly taxMinor: number | null
  readonly billableDays: number | null
}

function readExcessMinor(row: OptionalProductRow): number | null {
  const value = row.customer_excess_minor
  return typeof value === 'number' ? value : null
}

/**
 * The cover's terms, as one paragraph.
 *
 * Conditions and exclusions are configured separately and are shown together,
 * in that order, because a customer deciding at a desk is being told one thing:
 * what this covers and what it does not. Either may be absent.
 */
function readTerms(row: OptionalProductRow): string | null {
  const { coverage_conditions: conditions, coverage_exclusions: exclusions } = row
  const parts = [conditions, exclusions].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  )
  return parts.length === 0 ? null : parts.join(' ')
}

/**
 * The protection packages on offer for a rental in this currency.
 *
 * Archived products are already filtered upstream. A package priced in another
 * currency is left out rather than shown as unavailable: this list exists to be
 * chosen from at a desk with a customer waiting, and an option that cannot be
 * taken is noise.
 */
export interface ProtectionPricing {
  readonly chargeMinor: number
  readonly taxMinor: number
  readonly billableDays: number
}

export function protectionPackagesFor(
  products: readonly OptionalProductRow[],
  currency: string,
  /**
   * What the server says each package costs on this rental, keyed by product
   * id. A package missing from this map has no confirmed figure and cannot be
   * accepted against -- see `chargeMinor`.
   */
  pricing: ReadonlyMap<string, ProtectionPricing> = new Map(),
): ProtectionPackage[] {
  return products
    .filter(
      (row) =>
        row.lifecycle_class === 'full_duration_protection' &&
        row.currency === currency &&
        /*
         * An agency can take a package out of the checkout offer without
         * archiving it, so an existing rental keeps working while the package
         * stops being sold. Only an explicit false withholds it: a row from a
         * list that predates the column is still offered.
         */
        row.offered_at_checkout !== false,
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      dailyRateMinor: row.unit_price_minor,
      currency: row.currency,
      taxNames: row.tax_names,
      taxRatesPpm: row.tax_rates_ppm,
      taxVersionIds: row.tax_version_ids,
      excessMinor: readExcessMinor(row),
      terms: readTerms(row),
      chargeMinor: pricing.get(row.id)?.chargeMinor ?? null,
      taxMinor: pricing.get(row.id)?.taxMinor ?? null,
      billableDays: pricing.get(row.id)?.billableDays ?? null,
    }))
}

/** Whether the agency's protection catalogue has actually been read. */
export type ProtectionCatalogueState = 'loading' | 'error' | 'ready'

/* -------------------------------------------------------------------------- */
/* The protection a rental has already agreed, as checkout reads it            */
/* -------------------------------------------------------------------------- */

/** The classifications a package may carry, as the catalogue records them. */
export type ProtectionClassificationValue = string

export interface AgreedProtectionTax {
  readonly displayName: string
  readonly ratePpm: number
  readonly taxMinor: number
}

/**
 * What the customer actually agreed, read from the rental's own snapshot.
 *
 * NOT FROM THE CATALOGUE, and that is why this type exists. The catalogue is
 * what the agency sells today; `rentals.protection_terms` is what this
 * customer agreed to, frozen when they bought it. An agency that raises its
 * excess from 500 to 1,000 on Tuesday must not have Monday's contract read
 * back with Tuesday's number on it.
 */
export interface AgreedProtection {
  readonly productId: string | null
  readonly productName: string
  /** What it actually is. Never "insurance" because of the ledger's charge kind. */
  readonly classification: ProtectionClassificationValue | null
  readonly unitPriceMinor: number | null
  readonly pricingBasis: string | null
  readonly billableDays: number | null
  readonly serviceStartsAt: string | null
  readonly serviceEndsAt: string | null
  readonly currency: string | null
  /** The protection subtotal before tax, as posted. */
  readonly chargeMinor: number | null
  readonly taxes: readonly AgreedProtectionTax[]
  readonly taxMinor: number
  /** Subtotal plus tax, or null when the subtotal was never recorded. */
  readonly totalMinor: number | null
  readonly excessMinor: number | null
  readonly conditions: string | null
  readonly exclusions: string | null
}

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const asText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null

/**
 * Read the agreed protection off a rental, or null when there is none.
 *
 * Returns null for a rental whose decision is not `accepted`, and null for an
 * accepted rental whose terms could not be attributed -- the legacy
 * multi-protection shape, where the snapshot is deliberately left empty rather
 * than naming an arbitrary one of several packages. Both mean "there is
 * nothing here that can honestly be read aloud", which is a different thing
 * from "there is no protection", and the caller says so differently.
 */
export function readAgreedProtection(rental: {
  protection_decision?: string | null
  protection_terms?: unknown
}): AgreedProtection | null {
  if (rental.protection_decision !== 'accepted') return null
  const terms = rental.protection_terms
  if (terms === null || typeof terms !== 'object' || Array.isArray(terms)) return null
  const row = terms as Record<string, unknown>

  const components = Array.isArray(row.tax_components) ? row.tax_components : []
  const taxes: AgreedProtectionTax[] = components.flatMap((entry) => {
    if (entry === null || typeof entry !== 'object') return []
    const component = entry as Record<string, unknown>
    const taxMinor = asNumber(component.tax_minor)
    if (taxMinor === null) return []
    return [
      {
        displayName: asText(component.display_name) ?? 'Tax',
        ratePpm: asNumber(component.rate_ppm) ?? 0,
        taxMinor,
      },
    ]
  })
  const taxMinor = taxes.reduce((total, tax) => total + tax.taxMinor, 0)
  const chargeMinor = asNumber(row.charge_minor)

  return {
    productId: asText(row.product_id),
    productName: asText(row.product_name) ?? 'Protection',
    classification: asText(row.protection_classification),
    unitPriceMinor: asNumber(row.unit_price_minor),
    pricingBasis: asText(row.pricing_basis),
    billableDays: asNumber(row.billable_days),
    serviceStartsAt: asText(row.service_starts_at),
    serviceEndsAt: asText(row.service_ends_at),
    currency: asText(row.currency),
    chargeMinor,
    taxes,
    taxMinor,
    totalMinor: chargeMinor === null ? null : chargeMinor + taxMinor,
    excessMinor: asNumber(row.customer_excess_minor),
    conditions: asText(row.coverage_conditions),
    exclusions: asText(row.coverage_exclusions),
  }
}

/**
 * What an agency may say a protection package is — the one list.
 *
 * THESE SIX ARE THE ONES THE DATABASE ACCEPTS. `optional_products` carries a
 * check constraint naming exactly them, and
 * `optional_product_set_protection_configuration` refuses anything else. An
 * earlier version of the label map in this file named three values the
 * database cannot store (`excess_reduction`, `third_party_liability`,
 * `insurance_product`) and omitted three it can, so a package an agency
 * classified as liability cover or personal accident read as the generic
 * word "Protection" everywhere a customer saw it — which is the opposite of
 * what the amendment asks for. Settings and the rental screen now share this
 * list, so the two cannot drift again.
 *
 * The labels describe the ARRANGEMENT, not the cover. A damage waiver is the
 * agency agreeing not to pursue the renter for certain damage; insurance is a
 * regulated product sold by somebody licensed to sell it. Those are different
 * things in law, and Pevvy is neither.
 */
export const PROTECTION_CLASSIFICATIONS: ReadonlyArray<{
  readonly value: ProtectionClassification
  readonly label: string
  readonly hint: string
}> = [
  {
    value: 'damage_waiver',
    label: 'Damage waiver',
    hint: 'A contractual agreement limiting what the renter owes for damage. Not insurance.',
  },
  {
    value: 'theft_waiver',
    label: 'Theft waiver',
    hint: 'A contractual agreement limiting what the renter owes if the vehicle is stolen. Not insurance.',
  },
  {
    value: 'liability_cover',
    label: 'Liability cover',
    hint: 'Cover for what the renter may owe a third party. Usually a regulated insurance product.',
  },
  {
    value: 'roadside_assistance',
    label: 'Roadside assistance',
    hint: 'A service arrangement for breakdowns and recovery.',
  },
  {
    value: 'personal_accident',
    label: 'Personal accident',
    hint: 'Cover for injury to the people in the vehicle. Usually a regulated insurance product.',
  },
  {
    value: 'other',
    label: 'Other',
    hint: 'Anything the categories above do not describe.',
  },
]

/** How a classification reads to a person. Never "insurance". */
export const PROTECTION_CLASSIFICATION_LABELS: Readonly<Record<string, string>> =
  Object.fromEntries(PROTECTION_CLASSIFICATIONS.map((entry) => [entry.value, entry.label]))

/**
 * What to call a package in front of a customer.
 *
 * The ledger's charge kind is `insurance` for every protection package,
 * because that is the financial classification the tax engine and every
 * existing line already use. It is NOT what the thing is. A damage waiver is a
 * contractual promise by the agency, not a policy underwritten by anybody, and
 * calling it insurance in front of a customer is both wrong and a claim Pevvy
 * must never make on an agency's behalf.
 */
export function describeProtectionClassification(classification: string | null): string {
  if (classification === null) return 'Protection'
  return PROTECTION_CLASSIFICATION_LABELS[classification] ?? 'Protection'
}

/**
 * Whether checkout may proceed.
 *
 * Two different situations, and conflating them is what produced the duplicate
 * workflow this replaces.
 *
 *   * **Protection was bought.** There is nothing to decide: the decision was
 *     made when it was sold. What checkout needs is a member of staff
 *     confirming they went through the agreed terms with the customer.
 *
 *   * **Protection was not bought.** The decision is still open, and the only
 *     answers are that the customer declined or that it did not apply.
 *     Accepting is not on this screen at all -- accepting means buying, and
 *     buying happens under Optional products, where the price, the tax and the
 *     excess are decided once.
 *
 * The unread-catalogue arm stays exactly as it was, and for the same reason:
 * an unread catalogue looks like an empty one, the answer that remains is "not
 * offered", and a decision cannot be revised once the vehicle is out.
 */
export function checkoutProtectionRefusal(input: {
  agreed: AgreedProtection | null
  acknowledged: boolean
  decision: CheckoutProtectionDecision | null
  catalogueState: ProtectionCatalogueState
}): string | null {
  if (input.agreed !== null) {
    return input.acknowledged
      ? null
      : 'Confirm you have been through the agreed protection with the customer before handing the vehicle over.'
  }
  if (input.catalogueState === 'loading') {
    return 'Wait for the protection packages to load before handing the vehicle over. Until they are read, this rental cannot be recorded as one where protection was not offered.'
  }
  if (input.catalogueState === 'error') {
    return 'The protection packages could not be read, so the decision cannot be recorded. Refresh and try again before handing the vehicle over.'
  }
  if (input.decision === null) {
    return 'Record the protection decision before handing the vehicle over.'
  }
  return null
}
