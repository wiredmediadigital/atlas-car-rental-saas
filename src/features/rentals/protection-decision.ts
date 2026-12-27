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
export const CHECKOUT_PROTECTION_DECISIONS = ['accepted', 'declined', 'not_applicable'] as const

export type CheckoutProtectionDecision = (typeof CHECKOUT_PROTECTION_DECISIONS)[number]

export function isCheckoutProtectionDecision(value: string): value is CheckoutProtectionDecision {
  return (CHECKOUT_PROTECTION_DECISIONS as readonly string[]).includes(value)
}

/** The words on the control the desk uses. */
export const CHECKOUT_PROTECTION_DECISION_LABELS: Readonly<
  Record<CheckoutProtectionDecision, string>
> = {
  accepted: 'Customer accepts protection',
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

/**
 * The protection configuration `optional_product_list` now returns.
 *
 * Read structurally rather than by widening `OptionalProductRow`: the columns
 * arrived with 20270123100000 and the shared row type has not caught up, so
 * reading them here keeps this feature working without two tracks editing the
 * same interface. Every field is optional, so a row from an older list -- or a
 * test fixture that predates the columns -- still reads cleanly as "nothing
 * recorded" instead of throwing.
 */
interface ProtectionConfiguration {
  readonly customer_excess_minor?: number | null
  readonly coverage_conditions?: string | null
  readonly coverage_exclusions?: string | null
  readonly offered_at_checkout?: boolean | null
  readonly display_order?: number | null
}

function configuration(row: OptionalProductRow): ProtectionConfiguration {
  return row as OptionalProductRow & ProtectionConfiguration
}

function readExcessMinor(row: OptionalProductRow): number | null {
  const value = configuration(row).customer_excess_minor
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
  const { coverage_conditions: conditions, coverage_exclusions: exclusions } = configuration(row)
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
        configuration(row).offered_at_checkout !== false,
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

/**
 * Whether a decision is complete enough to hand over against.
 *
 * THIS FAILS CLOSED ON A CATALOGUE NOBODY HAS READ, and that is the important
 * arm. An unread catalogue looks exactly like an empty one -- no packages, so
 * nothing to accept -- and the only answer left on the control is "not
 * offered". A decision cannot be revised once the vehicle is out, so a slow
 * network would have written "no protection was offered" permanently onto a
 * rental where it was. Not knowing is not the same as knowing there is
 * nothing, so until the catalogue is read the hand-over waits.
 *
 * Accepting without a confirmed charge is refused for the same reason: the
 * figure read aloud to a customer has to be the figure they are charged.
 */
export function protectionDecisionRefusal(input: {
  decision: CheckoutProtectionDecision | null
  packageId: string | null
  availablePackages: number
  catalogueState: ProtectionCatalogueState
  chosenPackageChargeKnown: boolean
}): string | null {
  if (input.catalogueState === 'loading') {
    return 'Wait for the protection packages to load before handing the vehicle over. Until they are read, this rental cannot be recorded as one where protection was not offered.'
  }
  if (input.catalogueState === 'error') {
    return 'The protection packages could not be read, so the customer’s decision cannot be recorded. Refresh and try again before handing the vehicle over.'
  }
  if (input.decision === null) {
    return 'Record the customer’s protection decision before handing the vehicle over.'
  }
  if (input.decision === 'accepted') {
    if (input.availablePackages === 0) {
      return 'No protection package is configured for this rental, so protection cannot be accepted.'
    }
    if (input.packageId === null) return 'Choose the protection package the customer accepted.'
    if (!input.chosenPackageChargeKnown) {
      return 'The charge for this package could not be confirmed. Refresh before accepting it, so the customer is quoted what they will be charged.'
    }
  }
  return null
}
