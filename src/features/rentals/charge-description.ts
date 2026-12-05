import { formatMoney } from '@/lib/money/money'
import type { CurrencyCode } from '@/lib/money/money'

/**
 * MP-023 — the distance charge that read "300 km at 190 per km".
 *
 * WHERE 190 CAME FROM. `app.post_rental_distance_charge` and
 * `app.post_rental_estimated_distance_charge` build the line's description in
 * SQL, by concatenating `distance_rate_minor` into a sentence. That column
 * holds **minor units** — 190 is $1.90 — so the agency was shown the storage
 * representation of a rate where the rate belonged.
 *
 * WHY IT IS FIXED HERE AND NOT THERE. Formatting money needs the currency's
 * exponent, and `public.currency_code` is an open ISO-4217 domain: any code an
 * agency enters is valid. `src/lib/money/money.ts` derives the exponent from
 * `Intl` precisely so nobody has to maintain a table of which currencies have
 * two decimals, which have none and which have three. The database has no
 * `Intl`, and giving it a hand-written table would be a second place for that
 * knowledge to be wrong. So the database stops putting money into prose, and
 * the layer that can format money composes the sentence.
 *
 * THE OWNER'S EXISTING RECORD IS COVERED. This reads the line's structured
 * columns — `quantity`, `unit_amount_minor`, `currency` — and uses the stored
 * description only for the words around them. A charge posted before the
 * migration therefore displays correctly without being reversed, recreated or
 * edited, which is what the directive required.
 */

/**
 * The shape every rendering site has, whether it came from a rental or an
 * invoice snapshot.
 *
 * A snapshot is JSON written by whichever version of this application issued
 * the invoice, so its fields are optional as well as nullable: an older
 * document may simply not carry one. The type says so, and the handling of a
 * missing field lives in one place — the place that decides what to do about
 * it — rather than in an assertion at each call site.
 *
 * `quantity` is deliberately absent. The distance is already in the stored
 * sentence, which is what gets rebuilt; an invoice snapshot serialises a
 * `numeric` quantity as a string, and asking for a field this does not read
 * would force every caller to convert one for nothing.
 */
export interface ChargeLineForDisplay {
  readonly kind: string
  readonly description?: string | null
  readonly unit_amount_minor?: number | null
}

/**
 * Both shapes of stored distance description, legacy and current.
 *
 * Legacy (up to `20261205110100`), with the rate concatenated in:
 *   `300 km at 190 per km`
 *   `Estimated distance: 900 km at 190 per km (reconciled at return)`
 *
 * Current, with no money in it at all:
 *   `Distance: 300 km`
 *   `Estimated distance: 900 km (reconciled at return)`
 *
 * One expression reads both: a prefix, the quantity, the unit, an optional
 * legacy rate clause, and a suffix.
 */
const DISTANCE_SENTENCE =
  /^(?<prefix>.*?)(?<quantity>\d+)\s+(?<unit>[A-Za-z]+)(?:\s+at\s+(?<rate>\d+)\s+per\s+[A-Za-z]+)?(?<suffix>.*)$/

/**
 * What a distance charge should read as, with the rate written as money.
 *
 * Returns the stored description untouched when the line is not a distance
 * charge, when it carries no rate, or when the sentence is not one this knows
 * how to rebuild — a description somebody typed by hand is theirs, not ours.
 */
export function describeChargeLine(
  line: ChargeLineForDisplay,
  currency: CurrencyCode,
): string | null | undefined {
  const stored = line.description
  if (line.kind !== 'distance') return stored
  if (stored === null || stored === undefined || stored === '') return stored

  const rate = line.unit_amount_minor
  if (rate === null || rate === undefined || rate <= 0) return stored

  const match = DISTANCE_SENTENCE.exec(stored)
  if (match?.groups === undefined) return stored

  const { prefix, quantity, unit, rate: legacyRate, suffix } = match.groups

  /*
   * A legacy sentence is rebuilt only when the integer in it is EXACTLY the
   * rate on the line. That is the invariant the two posting functions have
   * always held, and asserting it here rather than assuming it means a
   * description that happens to contain a number cannot be silently rewritten
   * into a different claim about money.
   */
  if (legacyRate !== undefined && legacyRate !== String(rate)) return stored

  const amount = formatMoney(rate, currency)
  return `${prefix}${quantity} ${unit} at ${amount} per ${unit}${suffix}`
}

/** The same thing, for a caller that has the pieces rather than a row. */
export function describeDistanceCharge(options: {
  readonly quantity: number
  readonly unit: string
  readonly rateMinor: number
  readonly currency: CurrencyCode
  readonly prefix?: string
  readonly suffix?: string
}): string {
  const { quantity, unit, rateMinor, currency, prefix = '', suffix = '' } = options
  return `${prefix}${quantity} ${unit} at ${formatMoney(rateMinor, currency)} per ${unit}${suffix}`
}
