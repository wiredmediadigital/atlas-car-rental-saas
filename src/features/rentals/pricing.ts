import { assertSafeMinor, parseMoneyToMinor } from '@/lib/money/money'
import type { TaxDocumentFacts } from '@/features/taxes/types'
import type { RentalChargeKind, RentalLineItem } from '@/types/database'

/**
 * Rental pricing.
 *
 * Everything here mirrors what the database does, so the desk sees the same
 * numbers before saving that the contract will carry afterwards. The database
 * remains the authority: `app.recalculate_rental_totals()` recomputes on every
 * line-item change, and these functions exist so the quote on screen is not a
 * guess.
 */

// -----------------------------------------------------------------------------
// Days
// -----------------------------------------------------------------------------

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * Chargeable days for a period.
 *
 * Counted from elapsed time rather than calendar dates. A hire from Friday 18:00
 * to Sunday 10:00 is two days in every country; subtracting local dates would
 * make it two in one time zone and three in another, and would gain or lose a
 * day whenever the clocks changed mid-hire. Any started day is chargeable, which
 * is how rental desks price, and the minimum is one.
 *
 * This is the TypeScript twin of public.rental_billable_days(); the two are
 * asserted against each other in the test suite.
 */
export function billableDays(startsAt: Date, endsAt: Date): number {
  const elapsed = endsAt.getTime() - startsAt.getTime()
  if (!Number.isFinite(elapsed)) return 1
  return Math.max(1, Math.ceil(elapsed / MS_PER_DAY))
}

/** How the day count was reached, for the sentence shown under the quote. */
export function describeDayRounding(startsAt: Date, endsAt: Date): string {
  const hours = (endsAt.getTime() - startsAt.getTime()) / (60 * 60 * 1000)
  const days = billableDays(startsAt, endsAt)
  const rounded = Math.round(hours * 10) / 10
  const plural = days === 1 ? 'day' : 'days'
  return `${rounded} hours counts as ${days} ${plural}. A started day is charged in full.`
}

// -----------------------------------------------------------------------------
// Line items
// -----------------------------------------------------------------------------

export const CHARGE_KIND_LABELS: Readonly<Record<RentalChargeKind, string>> = {
  base_rental: 'Rental',
  additional_driver: 'Additional driver',
  delivery: 'Delivery',
  collection: 'Collection',
  child_seat: 'Child seat',
  insurance: 'Insurance',
  cleaning: 'Cleaning',
  late_return: 'Late return',
  fuel: 'Fuel',
  damage: 'Damage',
  adjustment: 'Adjustment',
  discount: 'Discount',
  cancellation_fee: 'Cancellation fee',
  distance: 'Distance',
  toll: 'Toll',
  traffic_violation: 'Traffic fine',
  administrative_fee: 'Administrative fee',
  other: 'Other',
}

/**
 * An example description for each kind, shown as the field's placeholder.
 *
 * The description is required and prints on the contract, so the hint is the
 * only guidance the desk gets about what to write. One hint for every kind
 * used to read "Child seat" — which, having chosen Cleaning, reads like the
 * field has been filled in with the wrong thing rather than like an example.
 *
 * These are examples, not defaults: nothing here is ever submitted. They say
 * what sort of detail is worth recording, which is why none of them simply
 * repeats the name of the kind.
 */
export const CHARGE_KIND_PLACEHOLDERS: Readonly<Record<RentalChargeKind, string>> = {
  base_rental: 'Hire charge',
  additional_driver: 'Second driver',
  delivery: 'Delivered to the airport',
  collection: 'Collected from the hotel',
  child_seat: 'Child seat, rear-facing',
  insurance: 'Excess reduction',
  cleaning: 'Interior valet',
  late_return: 'Two hours over',
  fuel: 'Tank refilled on return',
  damage: 'Scratched wing mirror',
  adjustment: 'Agreed reduction',
  discount: 'Returning customer',
  cancellation_fee: 'Kept when the booking was called off',
  // Never typed by anybody: the posting trigger writes this line's description
  // from the odometer. Present because the record must be total.
  distance: 'Worked out from the odometer',
  toll: 'Motorway toll, 14 March',
  traffic_violation: 'Speeding, 14 March, notice 88213',
  administrative_fee: 'Handling the fine notice',
  other: 'Anything the list above does not cover',
}

/**
 * Reads what somebody typed into a "what are you keeping" box.
 *
 * Empty means nothing is kept, which is what most cancellations are. Text that
 * is not an amount at all comes back as null for the caller to refuse rather
 * than being read as nothing, because a field about money quietly becoming a
 * free cancellation is the one outcome nobody would notice.
 *
 * What counts as readable is parseMoneyToMinor's business, deliberately: this
 * box behaves like every other amount field in the product, down to how it
 * treats a trailing separator.
 */
export function parseKeptAmount(input: string, currency: string): number | null {
  if (input.trim() === '') return 0
  const minor = parseMoneyToMinor(input, currency)
  if (minor === null || minor < 0) return null
  return minor
}

/**
 * Kinds a person can add by hand. `base_rental` comes from the period and rate.
 *
 * `insurance` IS DELIBERATELY NOT HERE. Protection is not an amount somebody
 * types into a charge box: it is a decision the customer makes, against a
 * configured package, at a recorded daily rate, for the whole rental, and it is
 * captured at hand-over. Offering it here offered a second way to the same
 * thing that could never work -- this form posts `quantity: 1`, while
 * `app.capture_optional_product_line` requires an insurance charge to cover
 * every billable day at the recorded daily price, so any rental longer than one
 * day was refused. That refusal is correct and stays exactly as it is; what is
 * removed is the route that could only ever reach it.
 *
 * This list is about what may be typed by hand. What an agency may CONFIGURE as
 * an Optional Product is a different question, answered by
 * OPTIONAL_PRODUCT_CHARGE_KINDS, which still includes `insurance`.
 */
export const ADDABLE_CHARGE_KINDS: readonly RentalChargeKind[] = [
  'additional_driver',
  'delivery',
  'collection',
  'child_seat',
  'cleaning',
  'late_return',
  'fuel',
  'damage',
  'adjustment',
  // WP9: a toll, a fine and the agency's fee for handling one. These used to
  // be 'other', which is why the old placeholder for 'other' was "Toll
  // charges" — the product knew the gap was there.
  'toll',
  'traffic_violation',
  'administrative_fee',
  'other',
]

export interface QuoteLine {
  readonly kind: RentalChargeKind
  readonly description: string
  readonly quantity: number
  readonly unitAmountMinor: number
  /** Signed: a discount is negative, exactly as the column stores it. */
  readonly amountMinor: number
  readonly isTaxable: boolean
  /** Server-resolved agency tax identities selected for this line. */
  readonly taxIds?: readonly string[]
  /**
   * True when this line reverses an earlier charge rather than discounting the
   * hire. Both are negative; they are not the same thing and must not be
   * summed together. Absent means "not a reversal", so every existing caller
   * keeps its meaning.
   */
  readonly isReversal?: boolean
}

export interface Quote {
  readonly currency: string
  readonly lines: readonly QuoteLine[]
  readonly subtotalMinor: number
  readonly extrasMinor: number
  readonly discountMinor: number
  /**
   * Corrections to charges already recorded, kept apart from discounts. Both
   * reduce the total by the same arithmetic; only one of them is a commercial
   * decision, and calling a correction a discount misreports what the agency
   * agreed with the customer.
   */
  readonly reversalMinor: number
  readonly taxableMinor: number
  readonly taxMinor: number
  readonly taxRateBps: number
  readonly taxBreakdown?: readonly {
    taxId: string
    displayName: string
    ratePpm: number | null
    amountMinor: number
  }[]
  readonly totalMinor: number
}

export interface TaxQuoteDefinition {
  readonly taxId: string
  readonly displayName: string
  readonly ratePpm: number
}

/** Matches PostgreSQL round(numeric), including negative half values. */
export function roundHalfAwayFromZero(value: number): number {
  return value < 0 ? Math.ceil(value - 0.5) : Math.floor(value + 0.5)
}

export function taxMinorForComponents(
  baseMinor: number,
  taxes: readonly TaxQuoteDefinition[],
): number {
  return taxes.reduce(
    (total, tax) => total + roundHalfAwayFromZero((baseMinor * tax.ratePpm) / 1_000_000),
    0,
  )
}

export function quoteFromLinesWithTaxes(
  lines: readonly QuoteLine[],
  currency: string,
  taxes: readonly TaxQuoteDefinition[],
): Quote {
  const quote = quoteFromLines(lines, currency, 0)
  const taxMinor = lines.reduce((total, line) => {
    const selected = line.taxIds ? taxes.filter((tax) => line.taxIds?.includes(tax.taxId)) : taxes
    return total + (line.isTaxable ? taxMinorForComponents(line.amountMinor, selected) : 0)
  }, 0)
  const taxBreakdown = taxes
    .map((tax) => ({
      ...tax,
      amountMinor: lines.reduce((total, line) => {
        const selected = line.taxIds ? line.taxIds.includes(tax.taxId) : true
        return (
          total + (line.isTaxable && selected ? taxMinorForComponents(line.amountMinor, [tax]) : 0)
        )
      }, 0),
    }))
    .filter((tax) => tax.amountMinor !== 0)
  return {
    ...quote,
    taxMinor,
    taxBreakdown,
    taxRateBps: 0,
    totalMinor:
      quote.subtotalMinor +
      quote.extrasMinor -
      quote.discountMinor -
      quote.reversalMinor +
      taxMinor,
  }
}

/**
 * Totals for a set of lines.
 *
 * Deliberately the same arithmetic as app.recalculate_rental_totals(): base and
 * extras are separated, negative lines are summed as a positive figure, and tax
 * applies to the taxable lines net of any taxable negative. Rounding is
 * half-up on the minor unit, matching Postgres `round()` on the same integers.
 *
 * The one thing that is NOT the database's arithmetic is the split between a
 * discount and a reversal. The database has no reason to care -- both reduce
 * the total identically, and `totalMinor` below is unchanged by the split.
 * A reader does care: "Discount $50" on a contract where nobody agreed a
 * discount describes a commercial decision that was never made. So the two are
 * summed apart and reported apart, and the total is the same number either way.
 */
export function quoteFromLines(
  lines: readonly QuoteLine[],
  currency: string,
  taxRateBps: number,
): Quote {
  let base = 0
  let extras = 0
  let discount = 0
  let reversal = 0
  let taxable = 0

  for (const line of lines) {
    assertSafeMinor(line.amountMinor)
    if (line.amountMinor < 0) {
      if (line.isReversal) reversal -= line.amountMinor
      else discount -= line.amountMinor
    } else if (line.kind === 'base_rental') {
      base += line.amountMinor
    } else {
      extras += line.amountMinor
    }
    if (line.isTaxable) taxable += line.amountMinor
  }

  const taxMinor = Math.round((Math.max(taxable, 0) * taxRateBps) / 10000)

  return {
    currency,
    lines,
    subtotalMinor: base,
    extrasMinor: extras,
    discountMinor: discount,
    reversalMinor: reversal,
    taxableMinor: Math.max(taxable, 0),
    taxMinor,
    taxRateBps,
    // Identical to what it was before the split: the two negatives together
    // are the same figure the single `discount` used to be.
    totalMinor: base + extras - discount - reversal + taxMinor,
  }
}

/** The opening line of a quote: so many days at the vehicle's rate. */
export function baseRentalLine(days: number, dailyRateMinor: number, isTaxable = true): QuoteLine {
  const plural = days === 1 ? 'day' : 'days'
  return {
    kind: 'base_rental',
    description: `${days} ${plural} of hire`,
    quantity: days,
    unitAmountMinor: dailyRateMinor,
    amountMinor: days * dailyRateMinor,
    isTaxable,
  }
}

export function quoteFromRows(
  rows: readonly RentalLineItem[],
  currency: string,
  taxRateBps: number,
  taxFacts?:
    | (Pick<TaxDocumentFacts, 'total_tax_minor'> &
        Partial<Pick<TaxDocumentFacts, 'legacy' | 'components'>>)
    | null,
): Quote {
  const quote = quoteFromLines(
    rows.map((row) => ({
      kind: row.kind,
      description: row.description,
      quantity: Number(row.quantity),
      unitAmountMinor: row.unit_amount_minor,
      amountMinor: row.amount_minor,
      isTaxable: row.is_taxable,
      taxIds: [],
      /*
       * The column the database already keeps: a line that reverses another
       * names it. Nothing here guesses from the sign.
       *
       * A distance line settled BELOW what was already billed is counted with
       * the reversals too, and for the reason the column documents: it is a
       * correction to a charge already recorded, not a discount somebody
       * agreed. Both roles that can do that — `reconciliation` against an
       * upfront estimate, and `correction` to a return reading put right
       * afterwards — belong here, because `app.recalculate_rental_totals`
       * excludes exactly those two from its discount figure. The total is
       * identical either way; what the agency is told about its own pricing
       * is not.
       *
       * The rows reaching this function come from
       * `public.rental_line_item_deposits`, which until 20270120110000 was a
       * frozen `select *` and did not return `distance_role` at all. Every
       * below-estimate reconciliation therefore read as a discount on screen
       * while the books called it something else. `fetchRentalLineItems` is
       * the only caller; if a second projection is ever introduced it owes
       * this field too.
       */
      isReversal:
        row.reverses_line_item_id !== null ||
        ((row.distance_role === 'reconciliation' || row.distance_role === 'correction') &&
          row.amount_minor < 0),
    })),
    currency,
    taxRateBps,
  )

  if (!taxFacts) return quote

  // Preserve recorded rates and rounded amounts, including the unallocated
  // historical portion. A partial breakdown must never name the whole tax.
  const components = [...(taxFacts.legacy ? [taxFacts.legacy] : []), ...(taxFacts.components ?? [])]
  const breakdown = components.flatMap((row, index) =>
    row.tax_minor === null || !Number.isSafeInteger(row.tax_minor)
      ? []
      : [
          {
            taxId: `${row.tax_version_id ?? row.tax_id ?? 'legacy'}-${index}`,
            displayName: row.display_name || row.tax_code || 'Tax',
            ratePpm: row.rate_ppm,
            amountMinor: row.tax_minor,
          },
        ],
  )
  const reconciles =
    breakdown.length === components.length &&
    breakdown.reduce((sum, row) => sum + row.amountMinor, 0) === taxFacts.total_tax_minor
  return {
    ...quote,
    taxBreakdown: reconciles ? breakdown : [],
    taxRateBps: 0,
    taxMinor: taxFacts.total_tax_minor,
    totalMinor: quote.totalMinor - quote.taxMinor + taxFacts.total_tax_minor,
  }
}

/** A tax rate as a percentage string for display: 2000 bps reads as "20%". */
export function formatTaxRate(taxRateBps: number): string {
  const percent = taxRateBps / 100
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2)}%`
}

export function parseTaxRatePercent(input: string): number | null {
  const cleaned = input.replace(/%/g, '').replace(/,/g, '.').trim()
  if (cleaned === '') return 0
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0 || value > 1000) return null
  return Math.round(value * 100)
}

/**
 * What the base charge disagrees with, or null when it agrees.
 *
 * THE PROMISE THIS KEEPS. public.rental_reschedule moves a booking's dates and
 * updates its day count, and deliberately leaves the charges alone -- its own
 * comment says a nudged booking must not silently reprice somebody's contract,
 * and that the mismatch is instead something "the interface shows and the desk
 * can correct". Nothing showed it. This is what the interface compares.
 *
 * Both inputs are already maintained: rescheduling keeps `billable_days`
 * honest, and substituting a vehicle now keeps `daily_rate_minor` honest. Only
 * the charge line lags, which is exactly the thing worth pointing at.
 *
 * THE BASE CHARGE IS THE EARLIEST `base_rental` LINE -- lowest sort order, then
 * oldest -- matching public.rental_reprice. An extension writes its own
 * `base_rental` line on purpose, and neither it nor any extra or discount is
 * part of this comparison.
 *
 * AND IT COVERS ONLY PART OF THE HIRE once a booking has been extended.
 * `billable_days` counts the whole of it, extensions included, while the base
 * line covers what came before them -- so the days compared here are
 * billable_days less the days every later base_rental line already charges
 * for. Comparing the whole hire against the original line reports a mismatch
 * on every extended booking, and repricing on that reading writes the
 * extension's days into the base charge as well, billing them twice. It did
 * exactly that before this was fixed.
 */
export interface BaseChargeMismatch {
  /** The rate and day count the booking carries, multiplied out. */
  readonly expectedMinor: number
  /** What the base line actually charges. Zero when there is no base line. */
  readonly chargedMinor: number
  readonly dailyRateMinor: number
  readonly days: number
}

export function baseChargeMismatch(
  rental: {
    readonly daily_rate_minor: number
    readonly billable_days: number | null
    readonly status: string
  },
  lines: readonly {
    readonly kind: RentalChargeKind
    readonly amount_minor: number
    /** Days, for a base_rental line. An extension states its own. */
    readonly quantity: number
    readonly sort_order: number
    readonly created_at: string
  }[],
): BaseChargeMismatch | null {
  // Once the customer has the car, what they were charged is a fact. Offering
  // to reprice it would be offering to rewrite history.
  if (rental.status !== 'draft' && rental.status !== 'reserved') return null

  const totalDays = rental.billable_days ?? 0
  if (totalDays <= 0) return null

  const baseLines = [...lines]
    .filter((line) => line.kind === 'base_rental')
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))

  const base = baseLines[0]
  // Every base line after the first is an extension, and states its own days.
  const extensionDays = baseLines
    .slice(1)
    .reduce((total, line) => total + Number(line.quantity ?? 0), 0)

  const days = totalDays - extensionDays
  // Extensions covering the whole hire is a drift no arithmetic here settles,
  // and rental_reprice refuses it rather than writing a nonsense charge.
  if (days <= 0) return null

  const chargedMinor = base === undefined ? 0 : Number(base.amount_minor)
  const expectedMinor = Number(rental.daily_rate_minor) * days

  // A booking deliberately built out of extras, with nothing to compare.
  if (chargedMinor === 0 && expectedMinor === 0) return null
  if (chargedMinor === expectedMinor) return null

  return {
    expectedMinor,
    chargedMinor,
    dailyRateMinor: Number(rental.daily_rate_minor),
    days,
  }
}
