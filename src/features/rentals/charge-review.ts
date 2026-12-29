import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { ProposedChargeSource, RentalChargeReviewRow } from '@/types/database'

/**
 * How the return review reads a row: the category, what was observed, what was
 * agreed, and how the two produce a number.
 *
 * ALL OF IT IS DERIVED FROM `basis`, which the engine wrote at the moment the
 * proposal was computed. Nothing here re-derives an amount: a screen that
 * recomputes a charge will one day disagree with the one that was posted, and
 * the desk will have no way to tell which is right. The arithmetic is shown
 * because the customer is about to be told a number and is entitled to ask
 * where it came from.
 */

export type ChargeReviewCategory = ProposedChargeSource | 'distance' | 'other'

export const CHARGE_REVIEW_CATEGORY_LABELS: Record<ChargeReviewCategory, string> = {
  fuel_shortfall: 'Fuel shortfall',
  fuel_service_fee: 'Refuelling service',
  late_return: 'Late return',
  damage_assessment: 'Damage',
  distance: 'Excess distance',
  other: 'Other charge',
}

/**
 * UAT P3. The label for one row, which for distance depends on WHICH distance
 * line it is.
 *
 * The `actual` line's quantity is `actual − allowance`: the excess, and the
 * only distance quantity that is mileage beyond the included allowance. The
 * `estimate` line carries the estimate and the `reconciliation` line carries
 * the difference against it, so calling either "Excess distance" would be a
 * second wrong label in place of the first. `distance_role` comes from the
 * review's own `basis` and says which is which.
 */
export function chargeReviewCategoryLabel(row: RentalChargeReviewRow): string {
  if (row.source !== 'distance') {
    return CHARGE_REVIEW_CATEGORY_LABELS[row.source as ChargeReviewCategory] ?? 'Charge'
  }
  const role = (row.basis as Record<string, unknown> | null)?.distance_role
  if (role === 'estimate') return 'Estimated distance'
  if (role === 'reconciliation') return 'Distance against the estimate'
  return CHARGE_REVIEW_CATEGORY_LABELS.distance
}

export type ChargeReviewTone = 'neutral' | 'caution' | 'positive' | 'muted'

export interface ChargeReviewStatus {
  readonly label: string
  readonly tone: ChargeReviewTone
  /** True while the desk still owes this row an answer. */
  readonly needsDecision: boolean
}

export function chargeReviewStatus(row: RentalChargeReviewRow): ChargeReviewStatus {
  if (row.entry_kind === 'posted') {
    return {
      label: row.is_automatic ? 'Posted automatically' : 'Already posted',
      tone: 'muted',
      needsDecision: false,
    }
  }
  if (row.status === 'proposed') {
    return { label: 'Needs a decision', tone: 'caution', needsDecision: true }
  }
  if (row.status === 'waived') {
    return { label: 'Waived', tone: 'neutral', needsDecision: false }
  }
  return {
    label: row.is_adjusted ? 'Confirmed, adjusted' : 'Confirmed',
    tone: 'positive',
    needsDecision: false,
  }
}

export interface ChargeReviewFact {
  readonly label: string
  readonly value: string
}

export interface ChargeReviewExplanation {
  /** What was measured or recorded. */
  readonly facts: readonly ChargeReviewFact[]
  /** The terms this rental was agreed under. */
  readonly policy: readonly ChargeReviewFact[]
  /** How the two produce the figure. */
  readonly calculation: readonly ChargeReviewFact[]
  /** One sentence where the figure needs more than a table to be fair. */
  readonly note: string | null
}

const EMPTY: ChargeReviewExplanation = { facts: [], policy: [], calculation: [], note: null }

const FUEL_RETURN_RULES: Record<string, string> = {
  full_to_full: 'Returned as full as it went out',
  same_as_pickup: 'Returned at the level it went out at',
}

const LATE_RETURN_METHODS: Record<string, string> = {
  hourly: 'Charged by the hour',
  daily: 'Charged by the day',
  hourly_then_daily: 'Whole days at the daily rate, the remainder by the hour',
}

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

/** "2 hours and 35 minutes", and never "0 hours". */
export function formatMinutes(total: number): string {
  if (total < 60) return `${total} ${total === 1 ? 'minute' : 'minutes'}`
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total - days * 1440) / 60)
  const minutes = total - days * 1440 - hours * 60
  const parts: string[] = []
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`)
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`)
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`)
  return parts.join(' and ')
}

export interface ExplainOptions {
  readonly currency: string
  readonly locale: string
  readonly timeZone: string
  /**
   * The rental's own odometer readings and distance unit, for the excess
   * distance explanation. These are MEASUREMENTS, not money: the charge, the
   * rate, the excess and the tax all still come from the posted row, and
   * nothing on this screen recomputes an amount. Absent — a rental with no
   * return reading yet — the distance row keeps its short explanation.
   */
  readonly distance?: {
    readonly pickupOdometer: number | null
    readonly returnOdometer: number | null
    readonly unit: string
  }
}

export function explainChargeReviewRow(
  row: RentalChargeReviewRow,
  options: ExplainOptions,
): ChargeReviewExplanation {
  const basis = (row.basis ?? {}) as Record<string, unknown>
  const money = (minor: number) => formatMoney(minor, options.currency, { locale: options.locale })
  const when = (value: unknown) => {
    const raw = text(value)
    if (!raw) return '—'
    const parsed = new Date(raw)
    return Number.isNaN(parsed.getTime())
      ? '—'
      : formatDateTime(parsed, { locale: options.locale, timeZone: options.timeZone })
  }

  if (row.source === 'fuel_shortfall') {
    const expected = number(basis.expected_percent)
    const returned = number(basis.return_percent)
    const pickup = number(basis.pickup_percent)
    const tolerance = number(basis.tolerance_percent) ?? 0
    const chargeable = number(basis.chargeable_percent)
    const rate = number(basis.per_percent_minor)
    return {
      facts: [
        { label: 'Fuel at collection', value: pickup === null ? '—' : `${pickup}%` },
        { label: 'Fuel on return', value: returned === null ? '—' : `${returned}%` },
      ],
      policy: [
        {
          label: 'Agreed return condition',
          value: FUEL_RETURN_RULES[text(basis.return_rule) ?? 'full_to_full'] ?? '—',
        },
        { label: 'Expected level', value: expected === null ? '—' : `${expected}%` },
        {
          label: 'Tolerance',
          value: `${tolerance} percentage ${tolerance === 1 ? 'point' : 'points'}`,
        },
        { label: 'Agreed rate', value: rate === null ? '—' : `${money(rate)} per point` },
      ],
      calculation: [
        {
          label: 'Chargeable shortfall',
          value:
            chargeable === null ? '—' : `${chargeable} ${chargeable === 1 ? 'point' : 'points'}`,
        },
        {
          label: 'Comes to',
          value:
            chargeable === null || rate === null
              ? money(row.amount_minor)
              : `${chargeable} × ${money(rate)} = ${money(chargeable * rate)}`,
        },
      ],
      note:
        'Priced per percentage point, because a percentage is all that was recorded. ' +
        'Pevvy does not assume a tank size or convert a gauge reading into litres.',
    }
  }

  if (row.source === 'fuel_service_fee') {
    const fee = number(basis.service_fee_minor)
    return {
      facts: [{ label: 'Vehicle refuelled by the agency', value: 'Yes' }],
      policy: [{ label: 'Agreed service fee', value: fee === null ? '—' : money(fee) }],
      calculation: [{ label: 'Comes to', value: money(row.amount_minor) }],
      note: 'Charged only where there is a shortfall to make up.',
    }
  }

  if (row.source === 'late_return') {
    const late = number(basis.late_minutes)
    const grace = number(basis.grace_minutes) ?? 0
    const chargeable = number(basis.chargeable_minutes)
    const extensions = number(basis.extension_count) ?? 0
    const cap = number(basis.cap_minor)
    const hourly = number(basis.hourly_minor) ?? 0
    const daily = number(basis.daily_minor) ?? 0
    const method = text(basis.method) ?? ''
    const policy: ChargeReviewFact[] = [
      { label: 'Charging method', value: LATE_RETURN_METHODS[method] ?? '—' },
      {
        label: 'Grace period',
        value: grace === 0 ? 'None' : formatMinutes(grace),
      },
    ]
    if (method !== 'daily' && hourly > 0)
      policy.push({ label: 'Hourly rate', value: money(hourly) })
    if (method !== 'hourly' && daily > 0) policy.push({ label: 'Daily rate', value: money(daily) })
    if (cap !== null) policy.push({ label: 'Capped at', value: money(cap) })

    return {
      facts: [
        { label: 'Agreed return', value: when(basis.agreed_return_at) },
        { label: 'Vehicle returned', value: when(basis.returned_at) },
        { label: 'Late by', value: late === null ? '—' : formatMinutes(late) },
      ],
      policy,
      calculation: [
        {
          label: 'Chargeable lateness',
          value: chargeable === null ? '—' : formatMinutes(chargeable),
        },
        { label: 'Comes to', value: money(row.amount_minor) },
      ],
      note:
        extensions > 0
          ? `Measured against the return time the customer last agreed to, after ${extensions} ` +
            `authorized ${extensions === 1 ? 'extension' : 'extensions'}. The hours already sold as an ` +
            'extension are not charged again as lateness.'
          : null,
    }
  }

  if (row.source === 'damage_assessment') {
    const assessed = number(basis.assessed_amount_minor)
    const excess = number(basis.excess_minor)
    const capped = basis.capped_at_excess === true
    const decision = text(basis.protection_decision)
    const policy: ChargeReviewFact[] = [
      {
        label: 'Protection on this rental',
        value:
          decision === 'accepted'
            ? 'Accepted'
            : decision === 'declined'
              ? 'Declined'
              : decision === 'not_applicable'
                ? 'Not applicable'
                : 'Not recorded',
      },
    ]
    if (excess !== null) {
      policy.push({ label: 'Agreed excess', value: money(excess) })
    }
    return {
      facts: [
        { label: 'Assessed at', value: assessed === null ? '—' : money(assessed) },
        { label: 'What the assessment found', value: text(basis.assessment_notes) ?? '—' },
      ],
      policy,
      calculation: [{ label: 'Comes to', value: money(row.amount_minor) }],
      note: capped
        ? 'The assessment exceeded the agreed excess, so the customer is charged the excess and no more.'
        : excess !== null
          ? 'Below the agreed excess, so the customer is charged what was assessed. The excess is a ceiling, never an amount owed.'
          : null,
    }
  }

  if (row.source === 'distance') {
    const role = text(basis.distance_role)
    const generic: ChargeReviewExplanation = {
      facts: [{ label: 'Posted', value: when(basis.posted_at) }],
      policy: [],
      calculation: [{ label: 'On the contract', value: money(row.amount_minor) }],
      note:
        'An odometer reading is objective, so distance is priced and posted at the return ' +
        'without waiting for a decision. It is shown here so the desk can see it, not to be charged again.',
    }

    /*
     * UAT P3 — show the arithmetic, which is the whole point of the
     * expansion. RNT-2026-00067: 34,600 out, 36,000 in, 1,400 driven against
     * 1,200 included, 200 km excess at $1.90, $380.00 net, $76.00 VAT,
     * $456.00 gross.
     *
     * Only the `actual` line has an allowance behind it. An `estimate` or a
     * `reconciliation` line is measured against the estimate, not against an
     * allowance, and keeps the generic explanation.
     */
    if (role !== null && role !== 'actual') return generic

    const out = number(options.distance?.pickupOdometer)
    const back = number(options.distance?.returnOdometer)
    const unit = options.distance?.unit ?? ''
    const excess = Number(row.quantity)
    if (out === null || back === null || !Number.isFinite(excess)) return generic

    /*
     * NOT ONE FIGURE HERE IS RECOMPUTED. The excess is the quantity that was
     * charged, the rate is the unit amount that was charged, and the three
     * money figures are the row's own. The allowance is derived as
     * `actual − excess` rather than from the allowance rule, precisely so
     * that this screen cannot one day disagree with the engine about what the
     * allowance was: it reports the allowance the posted charge implies.
     */
    const actual = back - out
    const allowance = actual - excess
    const distance = (value: number) =>
      `${value.toLocaleString(options.locale)}${unit === '' ? '' : ` ${unit}`}`

    return {
      facts: [
        { label: 'Odometer out', value: distance(out) },
        { label: 'Odometer in', value: distance(back) },
        { label: 'Distance driven', value: distance(actual) },
      ],
      policy: [
        { label: 'Included allowance', value: distance(allowance) },
        {
          label: 'Agreed rate',
          value: `${money(row.unit_amount_minor)}${unit === '' ? '' : ` per ${unit}`}`,
        },
      ],
      calculation: [
        { label: 'Excess distance', value: distance(excess) },
        {
          label: 'Comes to',
          value: `${excess.toLocaleString(options.locale)} × ${money(row.unit_amount_minor)} = ${money(row.amount_minor)}`,
        },
        ...(row.tax_minor > 0
          ? [
              { label: 'Tax', value: money(row.tax_minor) },
              { label: 'Total', value: money(row.total_minor) },
            ]
          : []),
      ],
      note:
        'An odometer reading is objective, so excess distance is priced and posted at the return ' +
        'without waiting for a decision. It is shown here so the desk can see it, not to be charged again.',
    }
  }

  if (row.source === 'other') {
    /*
     * A charge somebody posted by hand since the vehicle came back. There is
     * no policy behind it and no arithmetic to show — what there is, is when
     * it happened, which is the only thing that makes it part of this return
     * rather than part of the hire.
     */
    return {
      facts: [{ label: 'Posted', value: when(basis.posted_at) }],
      policy: [],
      calculation: [{ label: 'On the contract', value: money(row.amount_minor) }],
      note: 'Added by hand after the vehicle came back. It is already on the contract.',
    }
  }

  return EMPTY
}

export interface ChargeReviewSummary {
  readonly undecided: number
  /** Proposed but not decided — not yet money. */
  readonly proposedMinor: number
  readonly proposedTaxMinor: number
  /** Confirmed and posted through this review. */
  readonly confirmedMinor: number
  readonly waivedMinor: number
  /** Posted without a decision, or charged otherwise since the return. */
  readonly postedMinor: number
  /** Tax on everything already on the contract. */
  readonly postedTaxMinor: number
}

export function summariseChargeReview(rows: readonly RentalChargeReviewRow[]): ChargeReviewSummary {
  let undecided = 0
  let proposedMinor = 0
  let proposedTaxMinor = 0
  let confirmedMinor = 0
  let waivedMinor = 0
  let postedMinor = 0
  let postedTaxMinor = 0

  for (const row of rows) {
    if (row.entry_kind === 'posted') {
      postedMinor += row.amount_minor
      postedTaxMinor += row.tax_minor
      continue
    }
    if (row.status === 'proposed') {
      undecided += 1
      proposedMinor += row.amount_minor
      proposedTaxMinor += row.tax_minor
      continue
    }
    if (row.status === 'waived') {
      waivedMinor += row.amount_minor
      continue
    }
    confirmedMinor += row.amount_minor
    postedTaxMinor += row.tax_minor
  }

  return {
    undecided,
    proposedMinor,
    proposedTaxMinor,
    confirmedMinor,
    waivedMinor,
    postedMinor,
    postedTaxMinor,
  }
}

/**
 * Why the desk cannot complete this rental yet, in the words the database will
 * use if it tries. Null when nothing stands in the way.
 */
export function completionBlockedReason(summary: ChargeReviewSummary): string | null {
  if (summary.undecided === 0) return null
  return summary.undecided === 1
    ? 'One proposed charge still needs a decision before this rental can be completed.'
    : `${summary.undecided} proposed charges still need a decision before this rental can be completed.`
}
