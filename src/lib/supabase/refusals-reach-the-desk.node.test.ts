// @vitest-environment node
/**
 * W2-F04 — every refusal this schema writes for the desk must reach the desk.
 *
 * The owner archived a tax in agency settings. Seven optional products then
 * answered "You do not have permission to do that." They were an agency
 * administrator; it was not a permission problem; and the database had in fact
 * said something accurate, which the client threw away.
 *
 * This is the structural version of that fix. It reads the migration tree,
 * extracts every `raise exception` that carries a SQLSTATE, and puts each one
 * through `toAppError`. A refusal that comes back as the generic sentence for
 * its SQLSTATE fails this test, so the defect class cannot quietly return the
 * next time somebody adds a `raise exception` to a migration.
 *
 * It is scoped to the workflows this remediation is responsible for. The scope
 * is a regular expression rather than a list of files, so a refusal added to a
 * new migration in the same workflow is covered the day it is written.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { toAppError } from './errors'

const MIGRATIONS = path.resolve(process.cwd(), 'supabase/migrations')

/** The workflows W2-F01 through W2-F10 and D-28 cover. */
const IN_SCOPE =
  /\btax(es|ed)?\b|optional product|deposit|checkout|check out|hand(ed|ing)? over|pick-?up|eligib|restricted|do not rent|reinstat|waiv/i

/** The sentence `toAppError` falls back to for each SQLSTATE it knows. */
const GENERIC = new Set([
  'That record already exists.',
  'This record is still referenced elsewhere and cannot be removed. Archive it instead.',
  'Some of the values entered are not valid. Check the highlighted fields.',
  'This conflicts with an existing record for the same period.',
  'A required value was missing.',
  'One of the values entered is not valid.',
  'You do not have permission to do that.',
  'You do not have permission to do that in this agency.',
  'That record could not be found.',
  'Something went wrong. Please try again.',
])

interface Refusal {
  readonly code: string
  readonly message: string
  readonly file: string
}

function collectRefusals(): Refusal[] {
  const found = new Map<string, Refusal>()
  for (const file of readdirSync(MIGRATIONS).filter((name: string) => name.endsWith('.sql'))) {
    const sql = readFileSync(path.join(MIGRATIONS, file), 'utf8')
    const pattern = /raise\s+exception\s+'((?:[^']|'')*)'([^;]*?)using\s+errcode\s*=\s*'(\w+)'/gis
    let match: RegExpExecArray | null
    while ((match = pattern.exec(sql))) {
      // `%` is a format placeholder the server fills at runtime. Substituting a
      // plausible value keeps the sentence the shape the desk actually sees.
      const message = match[1]!.replace(/''/g, "'").replace(/%/g, '2')
      const code = match[3]!
      const key = `${code}|${message}`
      if (!found.has(key)) found.set(key, { code, message, file })
    }
  }
  return [...found.values()]
}

const refusals = collectRefusals()
const inScope = refusals.filter((refusal) => IN_SCOPE.test(refusal.message))

describe('every refusal in the affected workflows reaches the desk', () => {
  it('finds the refusals to check, so an empty sweep cannot pass by accident', () => {
    expect(refusals.length).toBeGreaterThan(400)
    expect(inScope.length).toBeGreaterThan(80)
  })

  it('maps every one of them to something other than the generic fallback', () => {
    const swallowed = inScope
      .filter((refusal) =>
        GENERIC.has(toAppError({ code: refusal.code, message: refusal.message }).message),
      )
      .map((refusal) => `${refusal.file} [${refusal.code}] ${refusal.message}`)

    expect(swallowed).toEqual([])
  })

  it('never shows the desk a database identifier', () => {
    const leaking = inScope
      .map((refusal) => toAppError({ code: refusal.code, message: refusal.message }).message)
      .filter((message) => /\b(pg_[a-z_]+|app\.[a-z_]+|public\.[a-z_]+)\b|::[a-z_]+/i.test(message))

    expect(leaking).toEqual([])
  })
})

describe('the pass-through keeps its nerve', () => {
  it("still falls back when the text is Postgres's own", () => {
    expect(
      toAppError({
        code: '23514',
        message: 'new row for relation "rentals" violates check constraint "rentals_dates_check"',
      }).message,
    ).toBe('Some of the values entered are not valid. Check the highlighted fields.')

    expect(
      toAppError({
        code: '42501',
        message: 'permission denied for table customers',
      }).message,
    ).toBe('You do not have permission to do that.')

    expect(
      toAppError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "customers_email_key"',
      }).message,
    ).toBe('That record already exists.')
  })

  it('refuses to pass through a sentence naming database internals', () => {
    expect(
      toAppError({
        code: '23514',
        message: 'app.guard_rental_status_transition rejected this change.',
      }).message,
    ).toBe('Some of the values entered are not valid. Check the highlighted fields.')
  })

  it('refuses to pass through a fragment that is not a sentence', () => {
    expect(toAppError({ code: '23514', message: 'rentals_status_chk' }).message).toBe(
      'Some of the values entered are not valid. Check the highlighted fields.',
    )
  })

  it('does not pass through a SQLSTATE it has no kind for', () => {
    expect(
      toAppError({ code: '42P01', message: 'The schema is behind. Apply the migrations.' }).message,
    ).toBe('The database schema is out of date. Apply the pending migrations.')
  })

  it('keeps the sentence the server wrote, with the kind its SQLSTATE implies', () => {
    // Deliberately a refusal nothing maps explicitly. A sentence that IS in
    // CONSTRAINT_MESSAGES is rewritten by it, which is the designed precedence:
    // the table is where a refusal goes when the server's own wording is not
    // the one the desk needs.
    const error = toAppError({
      code: '23514',
      message: 'The agency calendar is closed on that date.',
    })
    expect(error.message).toBe('The agency calendar is closed on that date.')
    expect(error.kind).toBe('validation')
  })

  it('lets the explicit table rewrite a refusal it has an opinion about', () => {
    const error = toAppError({
      code: '23514',
      message: 'Record the pick-up time and odometer before checking a vehicle out.',
    })
    expect(error.message).toBe('Record the odometer reading before continuing.')
    expect(error.kind).toBe('validation')
  })
})
