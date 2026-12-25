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
}

/**
 * The protection configuration `optional_product_list` now returns.
 *
 * Read structurally rather than by widening `OptionalProductRow`: the columns
 * arrived with 20270117100000 and the shared row type has not caught up, so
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
export function protectionPackagesFor(
  products: readonly OptionalProductRow[],
  currency: string,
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
    }))
}

/**
 * The protection charge for a package over a rental, for disclosure only.
 *
 * This is the same arithmetic the reservation screen already shows when a
 * product is ticked, and it is shown for the same reason: the desk has to be
 * able to say what the customer is agreeing to before they agree to it. It is
 * not what gets stored. The server freezes the charge, its billable days and
 * its tax components inside the transaction that records the decision, and
 * those frozen facts are what every document afterwards reads.
 */
export function protectionChargeMinor(dailyRateMinor: number, billableDays: number): number {
  if (!Number.isFinite(dailyRateMinor) || !Number.isFinite(billableDays)) return 0
  if (billableDays <= 0) return 0
  return dailyRateMinor * billableDays
}

/**
 * Whether a decision is complete enough to hand over against.
 *
 * Accepting cover without saying which cover is not a decision, so the package
 * is required for `accepted` and refused for the other two -- a declined
 * protection must not carry a package that nobody agreed to.
 */
export function protectionDecisionRefusal(
  decision: CheckoutProtectionDecision | null,
  packageId: string | null,
  availablePackages: number,
): string | null {
  if (decision === null) {
    return 'Record the customer’s protection decision before handing the vehicle over.'
  }
  if (decision === 'accepted') {
    if (availablePackages === 0) {
      return 'No protection package is configured for this rental, so protection cannot be accepted.'
    }
    if (packageId === null) return 'Choose the protection package the customer accepted.'
  }
  return null
}
