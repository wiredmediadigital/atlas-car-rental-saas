import { describe, expect, it } from 'vitest'

import {
  BODY_TYPE_OPTIONS,
  BODY_TYPE_VALUES,
  DRIVETRAIN_OPTIONS,
  DRIVETRAIN_VALUES,
  bodyTypeLabel,
  drivetrainLabel,
  isBodyType,
  isDrivetrain,
  luggageLabel,
} from './specifications'

/**
 * Body type, drivetrain and luggage capacity, as words.
 *
 * The same promises `energy.ts` makes about fuel: one definition, no screen
 * picking its own wording, and an absent answer that reads as absent rather
 * than as a guess. The one worth stating out loud is luggage: NOUGHT IS A REAL
 * ANSWER and must not collapse into "not recorded", because a roadster that
 * carries nothing is a fact somebody chose to write down.
 */

describe('the body shapes on offer', () => {
  it('matches the identifiers the database stores', () => {
    expect([...BODY_TYPE_VALUES]).toEqual([
      'hatchback',
      'saloon',
      'estate',
      'suv',
      'coupe',
      'convertible',
      'mpv',
      'van',
      'pickup',
    ])
  })

  it('gives every shape a name a person would use', () => {
    for (const option of BODY_TYPE_OPTIONS) {
      expect(option.label).not.toContain('_')
      expect(option.label.trim().length).toBeGreaterThan(0)
    }
    // Spelled the way the rest of the product spells things.
    expect(bodyTypeLabel('saloon')).toBe('Saloon')
    expect(bodyTypeLabel('suv')).toBe('SUV')
  })

  it('says nothing for an unrecorded or unknown shape', () => {
    // Never guessed from the category, the model or the door count.
    expect(bodyTypeLabel(null)).toBeNull()
    expect(bodyTypeLabel(undefined)).toBeNull()
    expect(bodyTypeLabel('spaceship')).toBeNull()
  })

  it('recognises only what it can name', () => {
    expect(isBodyType('estate')).toBe(true)
    expect(isBodyType('Estate')).toBe(false)
    expect(isBodyType(null)).toBe(false)
  })
})

describe('the drivetrains on offer', () => {
  it('keeps all-wheel and four-wheel drive as separate answers', () => {
    /*
     * Not synonyms. One is permanent and one is selected by the driver; they
     * behave differently in snow, and an agency that already distinguishes
     * them on its own paperwork should not have to stop to use this product.
     */
    expect([...DRIVETRAIN_VALUES]).toEqual(['fwd', 'rwd', 'awd', '4wd'])
    expect(drivetrainLabel('awd')).toBe('All-wheel drive')
    expect(drivetrainLabel('4wd')).toBe('Four-wheel drive')
    expect(drivetrainLabel('awd')).not.toBe(drivetrainLabel('4wd'))
  })

  it('spells out every abbreviation rather than printing it', () => {
    for (const option of DRIVETRAIN_OPTIONS) {
      expect(option.label).toMatch(/drive$/)
    }
  })

  it('says nothing for an unrecorded or unknown drivetrain', () => {
    expect(drivetrainLabel(null)).toBeNull()
    expect(drivetrainLabel('hovercraft')).toBeNull()
  })

  it('recognises only what it can name', () => {
    expect(isDrivetrain('fwd')).toBe(true)
    expect(isDrivetrain('6wd')).toBe(false)
  })
})

describe('luggage capacity', () => {
  it('counts bags, and agrees with itself about the plural', () => {
    expect(luggageLabel(1)).toBe('1 bag')
    expect(luggageLabel(3)).toBe('3 bags')
  })

  it('keeps a recorded nought as a recorded nought', () => {
    /*
     * THE DISTINCTION THIS FUNCTION EXISTS FOR. "0 bags" is a vehicle with no
     * boot, which somebody looked at and wrote down. Folding it into "not
     * recorded" would throw away the more useful of the two statements, and
     * `value ? ... : null` is exactly how that happens by accident.
     */
    expect(luggageLabel(0)).toBe('0 bags')
    expect(luggageLabel(0)).not.toBeNull()
  })

  it('says nothing when nobody has said', () => {
    expect(luggageLabel(null)).toBeNull()
    expect(luggageLabel(undefined)).toBeNull()
  })

  it('says nothing for a figure that is not a figure', () => {
    expect(luggageLabel(Number.NaN)).toBeNull()
  })
})
