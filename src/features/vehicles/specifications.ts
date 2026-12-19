import { Briefcase, Car, Disc3, type LucideIcon } from 'lucide-react'

import type { BodyType, Drivetrain } from '@/types/database'

/**
 * Three structured facts about a vehicle, named once.
 *
 * `energy.ts` is the precedent: a label, a glyph and a predicate for one
 * specification, in one module, so no two screens can disagree about the word.
 * This is the same arrangement for body type, drivetrain and luggage capacity.
 *
 * NOTHING HERE IS DERIVED FROM ANYTHING ELSE ON THE VEHICLE. A body type is
 * not guessed from the category, the model name or the number of doors; a
 * drivetrain is not guessed from the body type. An unrecorded specification
 * reads as unrecorded, because a plausible guess is the thing that gets quoted
 * to a customer and then disputed at the counter.
 *
 * `category` IS A DIFFERENT QUESTION and is deliberately not here. It is the
 * agency's own commercial class -- "Economy", "Premium", "Fleet B" -- free text
 * they choose and sort their price list by. Body type is what the car is.
 * Conflating them is what this module exists to stop: the two columns stay
 * independent, and neither is ever populated from the other.
 */

export interface SpecificationOption<T extends string> {
  readonly value: T
  readonly label: string
}

/**
 * The body shapes, in rough order of how common they are on a European rental
 * forecourt. The identifiers match `public.body_type` value for value.
 */
export const BODY_TYPE_OPTIONS: readonly SpecificationOption<BodyType>[] = [
  { value: 'hatchback', label: 'Hatchback' },
  { value: 'saloon', label: 'Saloon' },
  { value: 'estate', label: 'Estate' },
  { value: 'suv', label: 'SUV' },
  { value: 'coupe', label: 'Coupé' },
  { value: 'convertible', label: 'Convertible' },
  { value: 'mpv', label: 'MPV' },
  { value: 'van', label: 'Van' },
  { value: 'pickup', label: 'Pickup' },
] as const

/**
 * Which wheels are driven.
 *
 * `awd` and `4wd` are separate answers rather than synonyms: one is permanent
 * and one is selected by the driver, they behave differently in snow and on a
 * track, and an agency that already distinguishes them on its own paperwork
 * should not have to stop in order to use this product.
 */
export const DRIVETRAIN_OPTIONS: readonly SpecificationOption<Drivetrain>[] = [
  { value: 'fwd', label: 'Front-wheel drive' },
  { value: 'rwd', label: 'Rear-wheel drive' },
  { value: 'awd', label: 'All-wheel drive' },
  { value: '4wd', label: 'Four-wheel drive' },
] as const

export const BODY_TYPE_VALUES: readonly BodyType[] = BODY_TYPE_OPTIONS.map((option) => option.value)

export const DRIVETRAIN_VALUES: readonly Drivetrain[] = DRIVETRAIN_OPTIONS.map(
  (option) => option.value,
)

const BODY_TYPE_LABELS = new Map<string, string>(
  BODY_TYPE_OPTIONS.map((option) => [option.value, option.label]),
)

const DRIVETRAIN_LABELS = new Map<string, string>(
  DRIVETRAIN_OPTIONS.map((option) => [option.value, option.label]),
)

export function isBodyType(value: unknown): value is BodyType {
  return typeof value === 'string' && BODY_TYPE_LABELS.has(value)
}

export function isDrivetrain(value: unknown): value is Drivetrain {
  return typeof value === 'string' && DRIVETRAIN_LABELS.has(value)
}

/**
 * The label for a stored body type, or null when there is nothing to show.
 *
 * Null covers both "not recorded" and "a value this build has never heard of",
 * because a later migration can add one and a screen printing `micro_van` at a
 * customer is worse than a screen printing nothing.
 */
export function bodyTypeLabel(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return BODY_TYPE_LABELS.get(value) ?? null
}

/** The label for a stored drivetrain, or null when there is nothing to show. */
export function drivetrainLabel(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return DRIVETRAIN_LABELS.get(value) ?? null
}

/**
 * Luggage capacity as a sentence, in bags.
 *
 * NOUGHT IS A REAL ANSWER and reads as one. A roadster with no boot is a
 * vehicle an agency hires out, and "0 bags" is a fact somebody chose to
 * record; collapsing it to "not recorded" would throw away the more useful of
 * the two statements. Null -- nobody has said -- returns null, and the caller
 * decides what absence looks like on its own screen.
 */
export function luggageLabel(bags: number | null | undefined): string | null {
  if (bags === null || bags === undefined) return null
  if (!Number.isFinite(bags)) return null
  return bags === 1 ? '1 bag' : `${bags} bags`
}

/**
 * The glyphs, beside the labels, so no screen picks its own.
 *
 * Deliberately none of them is `Cog`: the specification grid already spends
 * that one on transmission, and two rows of the same card wearing the same
 * glyph is how a reader stops trusting the glyphs.
 */
export const BODY_TYPE_ICON: LucideIcon = Car
export const DRIVETRAIN_ICON: LucideIcon = Disc3
export const LUGGAGE_ICON: LucideIcon = Briefcase
