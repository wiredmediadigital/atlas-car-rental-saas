import type { RentalDamageAssessmentSummary } from '@/types/database'

/**
 * What one damage assessment actually concluded.
 *
 * An assessment is an OPERATIONAL RECORD and a charge is one possible
 * consequence of it. RC-UAT-001 happened because the two were treated as one
 * thing: an assessment that produced no charge had nowhere to appear, so $350
 * of assessed damage against an agreed zero excess vanished from the screen
 * even though the database had recorded it correctly.
 *
 * These four outcomes are read from the figures the database already stores.
 * Nothing here recomputes liability: the split was decided under the
 * protection terms in force at the moment of assessment and copied into the
 * record, and a catalogue change next month must not restate it.
 */
export type DamageAssessmentOutcome =
  'covered_in_full' | 'no_charge' | 'capped_at_excess' | 'charged_in_full'

/** The figures an outcome is read from. A row from the list, or a test fixture. */
export type DamageAssessmentFigures = Pick<
  RentalDamageAssessmentSummary,
  'assessed_amount_minor' | 'customer_liable_minor' | 'covered_by_protection_minor'
> &
  Partial<Pick<RentalDamageAssessmentSummary, 'capped_at_excess'>>

export function damageAssessmentOutcome(
  assessment: DamageAssessmentFigures,
): DamageAssessmentOutcome {
  if (assessment.customer_liable_minor === 0) {
    /*
     * "Covered by agreed protection" is a claim about the commercial terms,
     * not a restatement of a zero. It is only said where protection actually
     * absorbed something — otherwise the screen says the narrower true thing.
     */
    return assessment.covered_by_protection_minor > 0 ? 'covered_in_full' : 'no_charge'
  }
  return assessment.capped_at_excess === true ? 'capped_at_excess' : 'charged_in_full'
}

/**
 * The sentence shown against the outcome.
 *
 * The owner acceptance guide quotes the zero-liability wording, so it is
 * written once, here, rather than in a component where a later edit could
 * drift from what the owner was told to look for.
 */
export function damageAssessmentOutcomeLabel(outcome: DamageAssessmentOutcome): string {
  switch (outcome) {
    case 'covered_in_full':
      return 'Covered by agreed protection — no customer charge.'
    case 'no_charge':
      return 'No customer charge.'
    case 'capped_at_excess':
      return 'Customer liability limited to the agreed excess.'
    case 'charged_in_full':
      return 'Charged to the customer in full.'
  }
}

/** A short tag for the same thing, for a badge beside the heading. */
export function damageAssessmentOutcomeTag(outcome: DamageAssessmentOutcome): string {
  switch (outcome) {
    case 'covered_in_full':
      return 'Covered in full'
    case 'no_charge':
      return 'No charge'
    case 'capped_at_excess':
      return 'Limited to the excess'
    case 'charged_in_full':
      return 'Charged in full'
  }
}

/**
 * What became of the charge an assessment raised.
 *
 * Null is not a gap. It means the assessment raised no charge, which is the
 * ordinary outcome of damage a customer bought cover against, and the screen
 * says so in words rather than leaving a blank where a status would go.
 */
export function damageChargeStatusLabel(status: string | null): string {
  switch (status) {
    case null:
      return 'No charge was raised.'
    case 'proposed':
      return 'A charge is proposed and still has to be confirmed.'
    case 'confirmed':
      return 'The charge was confirmed and is on the contract.'
    case 'waived':
      return 'The charge was waived.'
    default:
      // A status this build does not know is shown rather than hidden: an
      // unfamiliar word on screen is recoverable, a silently dropped charge
      // state is not.
      return `Charge status: ${status}.`
  }
}

/**
 * Whether the protection the assessment was decided under was an accepted
 * package, as recorded at the time.
 */
export function damageProtectionLabel(
  protectionDecision: string | null,
  excessMinor: number | null,
  money: (minor: number) => string,
): string {
  if (protectionDecision !== 'accepted') {
    return 'No protection package was accepted on this rental.'
  }
  if (excessMinor === null) {
    return 'An accepted protection package, with no excess recorded.'
  }
  return excessMinor === 0
    ? 'An accepted protection package, with a zero excess.'
    : `An accepted protection package, with an excess of ${money(excessMinor)}.`
}
