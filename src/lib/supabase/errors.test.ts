import { describe, expect, it } from 'vitest'

import { functionErrorKind, toAppError, toErrorMessage } from './errors'

/** The shape supabase-js gives an Auth answer: name, HTTP status, code, message. */
function authError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { name: 'AuthApiError', status, code })
}

describe('toAppError — Auth', () => {
  it('explains an address Auth rejects instead of a generic failure', () => {
    // As returned by a live project for a reserved domain.
    const error = toAppError(
      authError(400, 'email_address_invalid', 'Email address "someone@example.com" is invalid'),
    )

    expect(error.kind).toBe('auth')
    expect(error.message).toBe(
      'That email address cannot be used. Check it for typos or use a different address.',
    )
    expect(error.message).not.toContain('someone@example.com')
  })

  it('matches on the code when the wording differs', () => {
    const error = toAppError(authError(400, 'email_address_invalid', 'Unable to validate email'))
    expect(error.message).toMatch(/cannot be used/)
  })

  it('says when the project cannot email that address yet', () => {
    const error = toAppError(
      authError(400, 'email_address_not_authorized', 'Email address cannot be used'),
    )
    expect(error.kind).toBe('auth')
    expect(error.message).toMatch(/set up email delivery/)
  })

  it('names the email rate limit, by message or by code', () => {
    expect(toAppError(authError(429, '', 'email rate limit exceeded')).message).toBe(
      'Too many emails requested. Try again in a few minutes.',
    )
    expect(
      toAppError(authError(429, 'over_email_send_rate_limit', 'Rate limit reached')).message,
    ).toBe('Too many emails requested. Try again in a few minutes.')
  })

  it('keeps the existing sign-in message', () => {
    const error = toAppError(authError(400, 'invalid_credentials', 'Invalid login credentials'))
    expect(error.message).toBe('That email and password combination is not recognised.')
  })

  it('still falls back to a generic message for anything unrecognised', () => {
    const error = toAppError(authError(400, 'something_new', 'Something internal happened'))
    expect(error.kind).toBe('unknown')
    expect(error.message).toBe('Something went wrong. Please try again.')
  })

  it('does not let an error code alone turn a database error into an Auth one', () => {
    const error = toAppError({ code: '42501', message: 'permission denied for table vehicles' })
    expect(error.kind).toBe('permission')
  })

  it('explains a billing restriction instead of saying "no permission"', () => {
    // The sentence app.billing_require_write raises, verbatim.
    const error = toAppError({
      code: '42501',
      message: 'This agency has no active subscription, so its records are read-only.',
    })

    expect(error.kind).toBe('permission')
    expect(error.message).toMatch(/read-only/i)
    // The two things somebody in this state most needs to know.
    expect(error.message).toMatch(/exported/i)
    expect(error.message).toMatch(/Billing/)
    expect(error.message).not.toBe('You do not have permission to do that.')
  })

  it('explains a closed or closing agency instead of showing SQL', () => {
    // The sentence app.require_write raises, verbatim.
    const error = toAppError({
      code: '42501',
      message: 'This agency is closed or closing, so its records are read-only.',
    })

    expect(error.kind).toBe('permission')
    expect(error.message).toMatch(/suspended for closure/i)
    expect(error.message).toMatch(/restore/i)
    expect(error.message).not.toMatch(/subscription/i)
  })

  it('reads the billing function’s own refusal categories', () => {
    /*
     * The billing Edge Function answers `{ error: { category, message } }`, and
     * the category decides what KIND of failure the interface treats it as. A
     * checkout refused because the agency is closing is a state conflict, not a
     * validation problem: the owner got nothing wrong, the agency is simply on
     * its way out and restoring it is what unblocks them.
     */
    expect(functionErrorKind('closing')).toBe('conflict')
    expect(functionErrorKind('permission_denied')).toBe('permission')
    expect(functionErrorKind('already_subscribed')).toBe('conflict')
    // Anything unrecognised still reaches a person as a sentence, not a crash.
    expect(functionErrorKind('something_new')).toBe('validation')
    expect(functionErrorKind(undefined)).toBe('validation')
  })

  it('explains each refusal the closure actions can give', () => {
    const cases: Array<[string, string, RegExp]> = [
      ['42501', 'Only an owner can close an agency.', /only an owner can close/i],
      ['55000', 'This agency is already closed or closing.', /already closing/i],
      [
        '55000',
        'The purge of this agency has started, so it can no longer be restored.',
        /purge has started/i,
      ],
      ['55000', 'This agency is not closing, so there is nothing to restore.', /not closing/i],
    ]
    for (const [code, message, expected] of cases) {
      const error = toAppError({ code, message })
      expect(error.message).toMatch(expected)
      expect(error.message).not.toBe('Something went wrong. Please try again.')
    }
  })

  // A browser can be talking to a project that has not had 20261107100100
  // applied, so both wordings have to reach the same friendly sentence. If the
  // pattern ever stops covering the older one, the raw SQL message goes in
  // front of the user instead.
  it('explains a held deposit whether or not the database has been migrated', () => {
    for (const raw of [
      'A deposit of 20000 is still held. Refund it before completing the rental.',
      'A deposit of 20000 is still held. Refund or retain it before completing the rental.',
    ]) {
      const error = toAppError({ code: '23514', message: raw })

      expect(error.kind).toBe('validation')
      expect(error.message).toBe(
        'A deposit is still being held on this contract. Refund it before completing the rental.',
      )
      // The action named has to be one that exists.
      expect(error.message).not.toMatch(/retain/i)
    }
  })
})

describe('Optional Product lifecycle refusals', () => {
  // 20261224100000 moved commitment from the clock to actual handover and
  // rewrote this sentence with it. The assertion used to quote the retired
  // wording, so it passed while the live sentence reached the desk as the
  // generic 23514 fallback. It quotes what the database raises now.
  it('explains locked protection as a lifecycle rule', () => {
    expect(
      toErrorMessage({
        code: '23514',
        message: 'Full-duration protection is locked after the vehicle has been handed over.',
      }),
    ).toBe(
      'Protection cannot be removed once the vehicle has been handed over. A manager can correct a charge that was posted in error.',
    )
  })

  it('explains the refusal to add protection after handover', () => {
    for (const raw of [
      'Protection must be accepted before rental commencement.',
      'Protection can only be selected before rental commencement.',
      'Insurance charges must be agreed before rental commencement.',
    ]) {
      expect(toErrorMessage({ code: '23514', message: raw })).toBe(
        'Protection has to be agreed before the vehicle is handed over, so it can no longer be added to this rental.',
      )
    }
  })

  it('explains a second protection selection as a choice between packages', () => {
    expect(
      toErrorMessage({
        code: '23505',
        message:
          'This rental already has protection. Remove the protection it has before adding a different one.',
      }),
    ).toBe(
      'This rental already has protection. Remove the protection it has before adding a different package.',
    )
  })

  it('names the protection decision rather than highlighting a field that does not exist', () => {
    expect(
      toErrorMessage({
        code: '23514',
        message: 'Record the protection decision before handing the vehicle over.',
      }),
    ).toBe('Record whether the customer is taking protection before handing the vehicle over.')
    expect(
      toErrorMessage({
        code: '23514',
        message:
          'Protection acceptance is recorded by adding the protection product to the rental, not by recording a decision.',
      }),
    ).toBe('Add the protection product to the rental to record that the customer accepted it.')
  })

  it('explains committed standard product refusal without exposing SQL details', () => {
    expect(
      toErrorMessage({
        code: '23514',
        message: 'This Optional Product is committed because its service has begun.',
      }),
    ).toBe('This product is committed and cannot be removed after service has started.')
  })
})

/**
 * The defect this file has now been patched for three times is not any one
 * missing sentence. It is that a sentence can be added to a migration, or
 * reworded in one, with nothing anywhere noticing that the desk stopped being
 * told what happened.
 *
 * So this reads the migrations rather than a list kept by hand: every
 * protection refusal the database can raise has to map to something other than
 * a SQLSTATE fallback. A new one fails here, on the day it is written.
 */
describe('every protection refusal in the migration tree reaches the desk', () => {
  const GENERIC = [
    'Some of the values entered are not valid. Check the highlighted fields.',
    'That record already exists.',
    'You do not have permission to do that.',
    'Something went wrong. Please try again.',
  ]

  // Read through the bundler rather than the filesystem: this suite runs in a
  // browser-like environment with no node globals.
  const MIGRATIONS: Record<string, string> = import.meta.glob(
    '../../../supabase/migrations/*.sql',
    { query: '?raw', import: 'default', eager: true },
  )

  function protectionSentences(): string[] {
    const found = new Set<string>()
    // Only a refusal that carries a SQLSTATE can reach a person. The bare
    // `raise exception` in a migration's own assertion block aborts `db push`
    // in front of whoever is applying it, and has no desk to reach.
    const RAISE = /raise exception\s+'([^']*)'[^;]*?using\s+errcode/gis
    for (const sql of Object.values(MIGRATIONS)) {
      // Patch migrations carry their replacement bodies as SQL string
      // literals, so a sentence introduced by one appears only with its quotes
      // doubled. The second pass un-escapes those; between them every raise in
      // the tree is read in its plain form.
      for (const text of [sql, sql.replace(/''/g, "'")]) {
        for (const match of text.matchAll(RAISE)) {
          const sentence = match[1]!
          if (/protection/i.test(sentence) || /insurance (?:charges|products)/i.test(sentence)) {
            found.add(sentence)
          }
        }
      }
    }
    return [...found].sort()
  }

  it('reads the migration tree it is checking', () => {
    expect(Object.keys(MIGRATIONS).length).toBeGreaterThanOrEqual(230)
  })

  it('finds the protection refusals, so the check is not silently reading nothing', () => {
    const sentences = protectionSentences()
    expect(sentences.length).toBeGreaterThanOrEqual(20)
    // One raised plainly, one that only exists inside a patch migration's
    // replacement body: both forms have to be read, or the check has a blind
    // spot exactly where new refusals are written.
    expect(sentences).toContain('Protection must be accepted before rental commencement.')
    expect(sentences).toContain(
      'Full-duration protection is locked after the vehicle has been handed over.',
    )
    expect(sentences).toContain(
      'This rental already has protection. Remove the protection it has before adding a different one.',
    )
  })

  it('distinguishes the two refusals that share an opening clause', () => {
    expect(
      toErrorMessage({
        code: '23514',
        message:
          'This rental already has protection. Remove the protection it has before recording a different decision.',
      }),
    ).toBe(
      'Protection is on this rental, so it is already accepted. Remove it before recording a different decision.',
    )
  })

  it('maps every one of them', () => {
    const unmapped = protectionSentences().filter((sentence) => {
      // The code a refusal carries does not change whether it is mapped: a
      // constraint message is matched on the text. Both of the codes these
      // refusals use are checked so neither fallback can hide one.
      const byCheck = toErrorMessage({ code: '23514', message: sentence })
      const byUnique = toErrorMessage({ code: '23505', message: sentence })
      return GENERIC.includes(byCheck) || GENERIC.includes(byUnique)
    })
    expect(unmapped).toEqual([])
  })
})

describe('toAppError — the vehicle limit', () => {
  // Fails if the trigger sentence is left unmapped: the raw "covers 1 vehicles"
  // database wording reaches a person who opens /vehicles/new at the limit.
  it('rewrites the trigger refusal instead of quoting the database', () => {
    const error = toAppError({
      code: '55000',
      message: 'Your plan covers 1 vehicles. You have 1.',
    })

    expect(error.message).toBe(
      'Your plan covers 1 vehicle and you have 1. Retire one you no longer rent, or see Billing to move up.',
    )
    expect(error.message).not.toMatch(/1 vehicles/)
  })

  /*
   * This layer sees an error and nothing else: no agency, no tier, no reader. At
   * limit 1 "Your agency's limit is 1 vehicle" read naturally and hid that it was
   * asserting a bespoke limit. At 5, for an agency on Starter, it was simply
   * untrue -- and it sent an owner to a support mailbox for something one click
   * on Billing fixes. The sentence names no tier, claims no bespoke limit, and
   * points at Billing; the Vehicles page's own hooks replace it with the tiered
   * sentence (src/features/vehicles/limit-refusal.test.tsx pins that they agree).
   */
  it('claims no bespoke limit and names no mailbox for an ordinary Starter agency', () => {
    const error = toAppError({
      code: '55000',
      message: 'Your plan covers 5 vehicles. You have 5.',
    })

    expect(error.message).toBe(
      'Your plan covers 5 vehicles and you have 5. Retire one you no longer rent, or see Billing to move up.',
    )
    expect(error.message).not.toMatch(/agency's limit/i)
    expect(error.message).not.toMatch(/contact us/i)
  })

  // The two numbers the server compared, for the caller that knows the tier.
  it('carries the limit and the count it read', () => {
    const error = toAppError({
      code: '55000',
      message: 'Your plan covers 5 vehicles. You have 5.',
    })

    expect(error.detail).toEqual({ limit: 5, count: 5 })
  })

  // Fails if the batch sentence is left unmapped, or if the free-slot count is
  // dropped from the copy.
  it('rewrites the batch refusal and names the free slots', () => {
    const error = toAppError({
      code: '55000',
      message:
        'This import has 40 vehicles but your plan has room for 3 more (limit 5, in use 2). Nothing was imported.',
    })

    expect(error.kind).toBe('validation')
    expect(error.message).toContain('40 vehicles')
    expect(error.message).toContain('room for 3 more')
    expect(error.message).not.toMatch(/your plan has room/)
  })

  it('says there is no room at all when the fleet is full', () => {
    const error = toAppError({
      code: '55000',
      message:
        'This import has 2 vehicles but your plan has room for 0 more (limit 5, in use 5). Nothing was imported.',
    })

    expect(error.message).toContain('no room for more')
  })
})

describe('toAppError — a plate collision', () => {
  const PLATE_DETAILS =
    'Key (organization_id, upper(btrim(registration_plate::text)))=(0b8f6c1e-2a54-4d0e-9a4b-5d3f0c1d7a11, 12-A-34567) already exists.'

  // Fails if the details are not read: the user is told "no" without being told
  // which plate in the file collided.
  it('names the plate that collided', () => {
    const error = toAppError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "vehicles_plate_unique_idx"',
      details: PLATE_DETAILS,
    })

    expect(error.kind).toBe('conflict')
    expect(error.message).toBe(
      'A vehicle with the registration plate 12-A-34567 is already in your fleet.',
    )
  })

  // Fails if the mapping assumes details are always present.
  it('falls back to the generic sentence when the details carry no plate', () => {
    const error = toAppError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "vehicles_plate_unique_idx"',
    })

    expect(error.message).toBe('A vehicle with this registration plate is already in your fleet.')
  })
})

/*
 * These five refusals are raised by the database as 23514, and 23514 has a
 * generic fallback: "Some of the values entered are not valid. Check the
 * highlighted fields." Each sentence below is already written for the desk and
 * names the step that unblocks it, so being swallowed by that fallback would
 * be a real loss. These tests are what keep the mapping honest.
 */
describe('toAppError — a cost attached to maintenance', () => {
  const asPostgres = (message: string) => toAppError({ code: '23514', message })

  it('keeps the refusal about another maintenance record', () => {
    const error = asPostgres('This cost is already attached to another maintenance record.')
    expect(error.kind).toBe('conflict')
    expect(error.message).toMatch(/already attached to another maintenance record/i)
    expect(error.message).toMatch(/unlink/i)
  })

  it('keeps the refusal about the allocation', () => {
    const error = asPostgres('A cost attached to maintenance has to stay a vehicle cost.')
    expect(error.message).toMatch(/has to stay a vehicle cost/i)
    expect(error.message).toMatch(/unlink/i)
  })

  it('keeps the refusal about the vehicle', () => {
    const error = asPostgres(
      'A cost attached to maintenance has to stay on the vehicle that was worked on.',
    )
    expect(error.message).toMatch(/vehicle that was worked on/i)
    expect(error.message).toMatch(/unlink/i)
  })

  it('keeps the refusal about cancelled maintenance', () => {
    const error = asPostgres('That maintenance was cancelled, so no new costs can be attached.')
    expect(error.message).toMatch(/cancelled/i)
  })

  it('still falls back for an unrelated check violation', () => {
    expect(asPostgres('some other check failed').message).toBe(
      'Some of the values entered are not valid. Check the highlighted fields.',
    )
  })
})

describe('toAppError — a rental is returned once', () => {
  it('keeps the refusal naming the recorded return', () => {
    const error = toAppError({
      code: '23514',
      message:
        'This rental has already been returned. The return recorded at 2026-11-27 10:04 stands.',
    })
    expect(error.kind).toBe('conflict')
    expect(error.message).toMatch(/already been returned/i)
  })
})

/*
 * The security deposit refusals, which the database raises as 23514 with
 * wording already written for the desk.
 *
 * Without a pattern for each, toAppError answers every one of them with "Some
 * of the values entered are not valid. Check the highlighted fields." For a
 * refund refused because the money is promised to the customer under a
 * standing authorization, that sends the operator to inspect the form when
 * nothing is wrong with the form.
 */
describe('toAppError — security deposits', () => {
  const refused = (message: string) => toAppError({ code: '23514', message, details: '', hint: '' })

  it('explains a refund that would spend reserved funds, and names the way forward', () => {
    const error = refused(
      'Only 0 of the deposit is available to refund; 5000 is already authorized for release.',
    )
    expect(error.kind).toBe('conflict')
    expect(error.message).toMatch(/already authorized to be returned/i)
    expect(error.message).toMatch(/against the authorization/i)
    expect(error.message).not.toMatch(/values entered are not valid/i)
  })

  it('explains a deduction larger than what is available', () => {
    const error = refused('Only 5000 is available from the deposit on this contract.')
    expect(error.message).toMatch(/Less of the deposit is available/i)
  })

  it('explains an authorization that has already been paid', () => {
    const error = refused('That release has already been paid.')
    expect(error.kind).toBe('conflict')
    expect(error.message).toMatch(/already been paid/i)
  })

  it('explains an authorization that was cancelled', () => {
    expect(refused('That release was cancelled.').message).toMatch(/was cancelled/i)
    expect(refused('That release has already been cancelled.').message).toMatch(/was cancelled/i)
  })

  it('points at the paired reversal when one side of a deduction is voided', () => {
    const error = refused('A deposit deduction is reversed as a whole, not one side at a time.')
    expect(error.message).toMatch(/Reverse deduction/i)
  })

  it('explains a deduction that has already been reversed', () => {
    expect(refused('That deduction has already been reversed.').message).toMatch(
      /already been reversed/i,
    )
  })

  it('explains a deposit aimed at something that is not a charge', () => {
    const error = refused(
      'A deposit can only be applied to a charge, not to a discount or a reversal.',
    )
    expect(error.message).toMatch(/not to a discount or a reversal/i)
  })

  it('explains a charge that has been reversed', () => {
    const error = refused('That charge has been reversed, so nothing is owed on it.')
    expect(error.message).toMatch(/Choose another charge/i)
  })

  it('still answers an unrecognised 23514 with the generic sentence', () => {
    // The fallback has to stay reachable: these patterns narrow it, not replace it.
    expect(refused('some_new_constraint_nobody_has_mapped').message).toMatch(
      /values entered are not valid/i,
    )
  })
})

/*
 * The refusals the consolidated acceptance round found arriving as "some of
 * the values entered are not valid".
 */
describe('toAppError - the remaining deposit refusals', () => {
  const refused = (message: string) => toAppError({ code: '23514', message, details: '', hint: '' })

  it('explains a charge that still carries deposit money', () => {
    const error = refused(
      'Deposit money of 9000 has been applied to that charge, so it cannot be reversed yet.',
    )
    expect(error.kind).toBe('conflict')
    expect(error.message).toMatch(/reverse the deposit deduction first/i)
    expect(error.message).not.toMatch(/values entered are not valid/i)
  })

  it('explains a deduction larger than what is left on the charge', () => {
    const error = refused('Only 2000 of that charge is left to settle from the deposit.')
    expect(error.message).toMatch(/more of a charge than the charge is worth/i)
  })

  it('explains a deduction larger than the rental still owes', () => {
    const error = refused('Only 3000 is outstanding on this contract.')
    expect(error.message).toMatch(/more than the rental still owes/i)
  })
})

/*
 * DR-D R4.2. The early-handover amendment surface.
 *
 * R4.1-01 failed owner acceptance and could not be diagnosed from the screen,
 * because the database wrote an exact sentence about a driver who was already
 * committed elsewhere and this layer replaced it with a SQLSTATE fallback. The
 * responses below are the real ones: the 23P01 body is the authenticated staging
 * response, and every other message is copied from the migration that raises it.
 */
describe('toAppError - DR-D early handover and driver availability', () => {
  /** A PostgREST error body, in the shape supabase-js hands the caller. */
  const refused = (code: string, message: string) =>
    toAppError({ code, message, details: null, hint: null })

  /** The authenticated staging response, verbatim. */
  const DRIVER_CONFLICT =
    'Driver availability conflict: NOW TEST is already assigned on rental RNT-2026-00035 ' +
    'from 2026-12-17 14:00 +00:00 to 2026-12-20 14:00 +00:00. Vehicle: DEMO-012 - Honda CR-V. ' +
    'Select another driver or adjust the rental dates.'

  it('keeps every fact the server named about the conflicting commitment', () => {
    const error = refused('23P01', DRIVER_CONFLICT)

    expect(error.kind).toBe('conflict')
    expect(error.code).toBe('23P01')
    expect(error.message).toContain('NOW TEST')
    expect(error.message).toContain('RNT-2026-00035')
    expect(error.message).toContain('DEMO-012 - Honda CR-V')
    expect(error.message).toContain('2026-12-17 14:00 +00:00')
    expect(error.message).toContain('2026-12-20 14:00 +00:00')
    expect(error.message).toMatch(/assign a different driver/i)
  })

  it('does not substitute the generic conflict or highlighted-field sentence', () => {
    const error = refused('23P01', DRIVER_CONFLICT)

    expect(error.message).not.toMatch(/conflicts with an existing record for the same period/i)
    expect(error.message).not.toMatch(/values entered are not valid/i)
    expect(error.message).not.toMatch(/check the highlighted fields/i)
  })

  it('carries the conflict as structured detail, not only as prose', () => {
    expect(refused('23P01', DRIVER_CONFLICT).detail).toEqual({
      driver: 'NOW TEST',
      reference: 'RNT-2026-00035',
      vehicle: 'DEMO-012 - Honda CR-V',
      from: '2026-12-17 14:00 +00:00',
      to: '2026-12-20 14:00 +00:00',
    })
  })

  it('explains a driver still holding a checked-out vehicle', () => {
    const error = refused(
      '23P01',
      'NOW TEST is still assigned to checked-out vehicle under rental RNT-2026-00035 ' +
        '(DEMO-012 - Honda CR-V). Return the previous vehicle or assign another eligible ' +
        'driver before checkout.',
    )

    expect(error.kind).toBe('conflict')
    expect(error.message).toContain('NOW TEST')
    expect(error.message).toContain('RNT-2026-00035')
    expect(error.message).toMatch(/record that return/i)
  })

  it('bounds a single fact so one long value cannot flood the dialog', () => {
    const error = refused(
      '23P01',
      'Driver availability conflict: ' +
        'A'.repeat(400) +
        ' is already assigned on rental R-1 from 2026-12-17 14:00 +00:00 to ' +
        '2026-12-20 14:00 +00:00. Vehicle: P-1 - Make Model. ' +
        'Select another driver or adjust the rental dates.',
    )

    expect(String(error.detail?.driver).length).toBeLessThanOrEqual(120)
  })

  it('still falls back safely for an unrecognised period conflict', () => {
    const error = refused('23P01', 'conflicting key value violates exclusion constraint x_excl')

    expect(error.kind).toBe('conflict')
    expect(error.message).toBe('This conflicts with an existing record for the same period.')
    expect(error.message).not.toContain('x_excl')
  })

  it.each([
    ['42501', 'Early handover access denied.', 'permission', /billing access/i],
    ['23514', 'This is not a valid early handover amendment.', 'validation', /not in the future/i],
    [
      '23514',
      'The vehicle is not available for the revised handover period.',
      'conflict',
      /maintenance booking overlaps/i,
    ],
    [
      '23514',
      'The vehicle is no longer available for the revised handover period.',
      'conflict',
      /maintenance booking overlaps/i,
    ],
    [
      '23514',
      'This issued invoice lacks supported tax attribution for the amended charges. Complete an authorized invoice correction before changing the financial terms.',
      'conflict',
      /authorised invoice correction/i,
    ],
    [
      '23514',
      'An early handover requires an explicit schedule and pricing amendment preview.',
      'conflict',
      /accepted schedule and pricing preview/i,
    ],
    [
      '22023',
      'Choose to keep the agreed hire or enter a valid daily rate to reprice.',
      'validation',
      /keep the agreed hire price or reprice/i,
    ],
    [
      '22003',
      'Enter a valid daily hire amount within the supported monetary range.',
      'validation',
      /outside the supported range/i,
    ],
    [
      '42501',
      'Handover preview expired or access denied. Refresh the amendment.',
      'conflict',
      /expired or is no longer yours/i,
    ],
    [
      '40001',
      'Rental, availability or financial facts changed after preview. Refresh the amendment.',
      'conflict',
      /request a fresh preview/i,
    ],
    [
      '23514',
      'The assigned vehicle is no longer available for handover.',
      'conflict',
      /no longer available for handover/i,
    ],
    [
      '23514',
      'Confirm a current server extension preview before extending this rental.',
      'conflict',
      /accepted extension preview/i,
    ],
    [
      '42501',
      'Extension quote expired or access denied. Refresh the preview.',
      'conflict',
      /expired or is no longer yours/i,
    ],
  ])('maps the %s refusal to an actionable %s message', (code, message, kind, expected) => {
    const error = refused(code, message)

    expect(error.kind).toBe(kind)
    expect(error.message).toMatch(expected)
    expect(error.message).not.toMatch(/values entered are not valid/i)
    expect(error.message).not.toMatch(/check the highlighted fields/i)
  })

  it('puts the amendment refusals on the field they belong to', () => {
    expect(refused('23514', 'This is not a valid early handover amendment.').field).toBe('at')
    expect(
      refused('23514', 'The vehicle is not available for the revised handover period.').field,
    ).toBe('at')
    expect(
      refused('22023', 'Choose to keep the agreed hire or enter a valid daily rate to reprice.')
        .field,
    ).toBe('dailyRate')
  })

  it('leaves an unexpected internal failure on the safe generic fallback', () => {
    const error = refused('XX000', 'cache lookup failed for type 2139062143')

    expect(error.kind).toBe('unknown')
    expect(error.message).toBe('Something went wrong. Please try again.')
    expect(error.message).not.toContain('cache lookup failed')
    expect(toErrorMessage(error)).toBe('Something went wrong. Please try again.')
  })
})

/**
 * Wave 2 commercial refusals.
 *
 * Each case here is a sentence the database really raises, taken from
 * 20270103100000 … 20270112100000, with the SQLSTATE it raises it under. The
 * assertions are deliberately two-sided: the message has to be the specific
 * one, AND it must not be the SQLSTATE fallback it used to fall through to —
 * 23514's "Some of the values entered are not valid" and 42501's "You do not
 * have permission to do that" are the two wrong answers this work exists to
 * remove.
 */
describe('toAppError — Wave 2 commercial refusals', () => {
  const refused = (code: string, message: string) =>
    toAppError({ code, message, details: '', hint: '' })

  it.each([
    [
      '23514',
      'Collect the full required deposit before handing over the vehicle. 15000 of 50000 is currently available.',
      'validation',
      /collect the full required deposit/i,
    ],
    [
      '23514',
      'The deposit requirement can only be adjusted on a confirmed reservation before checkout.',
      'conflict',
      /before checkout/i,
    ],
    [
      '23514',
      'Enter a non-negative deposit amount within the supported monetary limit.',
      'validation',
      /zero or more/i,
    ],
    [
      '23514',
      'Select waive only when setting the requirement to zero.',
      'validation',
      /waiving a deposit sets the requirement to zero/i,
    ],
    [
      '42501',
      'Use the authorized deposit adjustment action and provide a reason.',
      'permission',
      /change deposit requirement/i,
    ],
    [
      '42501',
      'This customer is marked Do not rent. An owner or agency admin must reinstate the customer before a new rental commitment.',
      'permission',
      /marked do not rent/i,
    ],
    [
      '42501',
      'Manager approval is required for this Restricted customer before confirming the rental.',
      'permission',
      /a manager must approve the commitment/i,
    ],
    [
      '42501',
      'Only an owner or agency admin may reinstate a Do not rent customer.',
      'permission',
      /only an owner or agency administrator can reinstate/i,
    ],
    [
      '42501',
      'Manager access is required to change customer eligibility.',
      'permission',
      /only a manager, administrator or owner/i,
    ],
    [
      '23514',
      'Select a reason category and record a reason.',
      'validation',
      /choose a reason category and write a reason/i,
    ],
    [
      '23505',
      'A manager approval is already recorded for this customer and rental.',
      'conflict',
      /already recorded/i,
    ],
    [
      '22023',
      'A country-qualified phone is required for a new customer.',
      'validation',
      /a new customer needs a telephone number/i,
    ],
    [
      '22023',
      'Choose a valid phone country.',
      'validation',
      /choose the country this telephone number belongs to/i,
    ],
    [
      '40001',
      'A contact match changed. Refresh the customer check and review again.',
      'conflict',
      /refresh the customer check/i,
    ],
    [
      '23514',
      'This agency has multiple active taxes; select the applicable taxes before converting this booking request.',
      'validation',
      /choose which taxes apply/i,
    ],
  ] as const)('maps the %s refusal "%s"', (code, message, kind, expected) => {
    const error = refused(code, message)

    expect(error.kind).toBe(kind)
    expect(error.message).toMatch(expected)
    expect(error.message).not.toMatch(/values entered are not valid/i)
    expect(error.message).not.toMatch(/you do not have permission to do that/i)
    expect(error.message).not.toBe('Something went wrong. Please try again.')
  })

  it('sends a refused import to a manager rather than back to the spreadsheet', () => {
    /*
     * The database's own sentence opens "A country-qualified phone is
     * required", which on its own reads as a data problem and sends somebody
     * away to find telephone numbers they do not have. What is missing is a
     * manager's authorization, and that is what the screen has to say.
     */
    const error = refused(
      '42501',
      'A country-qualified phone is required. Have a manager authorize a customer import before adding records without one.',
    )

    expect(error.kind).toBe('permission')
    expect(error.message).toMatch(/manager/i)
    expect(error.message).toMatch(/authoriz/i)
    expect(error.message).not.toMatch(/you do not have permission to do that/i)
  })

  it.each([
    [
      '42501',
      'Only a manager can authorize a customer import.',
      /only a manager, administrator or owner/i,
    ],
    [
      '23514',
      'Give a reason between 3 and 500 characters for this import.',
      /between three and 500 characters/i,
    ],
    [
      '23514',
      'An import authorization lasts between 1 and 480 minutes.',
      /one minute and eight hours/i,
    ],
    ['42501', 'That customer import authorization was not found.', /could not be found/i],
  ] as const)('maps the import authorization refusal "%s"', (code, message, expected) => {
    const error = refused(code, message)

    expect(error.message).toMatch(expected)
    expect(error.message).not.toMatch(/values entered are not valid/i)
    expect(error.message).not.toMatch(/you do not have permission to do that/i)
  })

  it('puts the phone refusals on the box they belong to', () => {
    expect(refused('22023', 'A valid country-qualified phone number is required.').field).toBe(
      'phone',
    )
    expect(refused('22023', 'Choose a valid phone country.').field).toBe('phoneCountryCode')
    expect(refused('23514', 'Provide a reason between 3 and 1000 characters.').field).toBe('reason')
    expect(
      refused('23514', 'Give a reason between 3 and 500 characters for this import.').field,
    ).toBe('reason')
  })

  it('does not accuse somebody who edited a legacy customer record', () => {
    const error = refused(
      '42501',
      'Phone identity must be validated through the customer workflow.',
    )

    expect(error.message).toMatch(/saved through the customer form/i)
    expect(error.message).not.toMatch(/invalid|wrong|incorrect|not allowed/i)
  })

  it('never repeats a recorded eligibility reason back to the screen', () => {
    /*
     * The database does not put the reason or the confidential management
     * explanation in these sentences, and neither does this layer. The guard is
     * here because the one way that could change is somebody deciding a refusal
     * would be more helpful with the reason in it — and the reason is readable
     * by managers only.
     */
    const error = refused(
      '42501',
      'This customer is marked Do not rent. An owner or agency admin must reinstate the customer before a new rental commitment.',
    )

    expect(error.message).not.toMatch(/confidential/i)
    expect(error.message).not.toMatch(/explanation/i)
  })

  it('leaves an unrecognised Wave 2 failure on the generic fallback', () => {
    const error = refused('XX000', 'deadlock detected on relation 16432')

    expect(error.kind).toBe('unknown')
    expect(error.message).toBe('Something went wrong. Please try again.')
    expect(error.message).not.toContain('16432')
  })
})
