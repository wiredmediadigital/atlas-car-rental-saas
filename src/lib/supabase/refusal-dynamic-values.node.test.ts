// @vitest-environment node
/**
 * W2-F04, focused assurance — the pass-through under runtime values.
 *
 * `refusals-reach-the-desk.node.test.ts` enumerates every refusal template in
 * the migration tree and proves each one reaches the desk. That is a statement
 * about 604 fixed sentences. It is not a statement about what those sentences
 * carry once `%` has been filled in, and a template is safe only if every value
 * it can be given is safe.
 *
 * So this file works the other way round. It feeds the mapper the values a
 * sentence could carry — a tenant row identifier, a credential, a confidential
 * eligibility reason, Postgres's own diagnostics, an enormous string, a shape
 * nothing in the schema produces — and asserts what reaches a screen in each
 * case. The last test closes the loop by asserting the schema still does not
 * interpolate an identifier into any refusal, so this cannot drift.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { toAppError } from './errors'

const MIGRATIONS = path.resolve(process.cwd(), 'supabase/migrations')

/** Shape of the object PostgREST hands the client. */
const refusal = (code: string, message: string) => ({
  code,
  message,
  details: '',
  hint: '',
  name: 'PostgrestError',
})

const GENERIC_VALIDATION = 'Some of the values entered are not valid. Check the highlighted fields.'
const GENERIC_PERMISSION = 'You do not have permission to do that.'
const GENERIC_UNKNOWN = 'Something went wrong. Please try again.'

describe('tenant identifiers never reach a screen', () => {
  it('drops a refusal carrying a row identifier, however well written the sentence is', () => {
    const mapped = toAppError(
      refusal(
        '23514',
        'Tax 3f2b1c4e-9a7d-4e21-8c6b-5d0f1a2b3c4d is archived and cannot be applied.',
      ),
    )
    expect(mapped.message).toBe(GENERIC_VALIDATION)
    expect(mapped.message).not.toContain('3f2b1c4e')
  })

  it('drops a membership refusal that names the organization', () => {
    const mapped = toAppError(
      refusal(
        '42501',
        'You are not a member of organization 3f2b1c4e-9a7d-4e21-8c6b-5d0f1a2b3c4d.',
      ),
    )
    expect(mapped.message).toBe(GENERIC_PERMISSION)
  })

  it('drops a refusal carrying a long opaque token', () => {
    const mapped = toAppError(
      refusal('23514', 'The invitation 9f8e7d6c5b4a39281706f5e4d3c2b1a0 has already been used.'),
    )
    expect(mapped.message).toBe(GENERIC_VALIDATION)
  })

  it('drops a refusal carrying anything key-shaped', () => {
    for (const value of [
      'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature',
      'sb_publishable_abcdefghijklmnop',
      'sb_secret_abcdefghijklmnop',
    ]) {
      const mapped = toAppError(refusal('23514', `The value ${value} was rejected.`))
      expect(mapped.message).toBe(GENERIC_VALIDATION)
    }
  })
})

describe('confidential eligibility reasoning never reaches a screen', () => {
  it('replaces a Do-not-rent refusal wholesale, so an appended reason cannot survive', () => {
    const mapped = toAppError(
      refusal('42501', 'This customer is marked Do not rent: suspected fraud on a prior rental.'),
    )
    expect(mapped.message).not.toContain('fraud')
    expect(mapped.message).not.toContain(':')
    expect(mapped.kind).toBe('permission')
  })
})

describe('internal database diagnostics stay suppressed', () => {
  it.each([
    ['a cache lookup failure', 'XX000', 'internal error: cache lookup failed for type 2950'],
    ['a table-level refusal', '42501', 'permission denied for table rentals'],
    [
      'a row-level security refusal',
      '42501',
      'new row violates row-level security policy for table "rentals"',
    ],
    [
      'a not-null violation',
      '23502',
      'null value in column "organization_id" violates not-null constraint',
    ],
    ['a cast failure', '22023', 'invalid input syntax for type uuid: "not-a-uuid"'],
  ])('suppresses %s', (_label, code, message) => {
    const mapped = toAppError(refusal(code, message))
    expect(mapped.message).not.toContain('rentals')
    expect(mapped.message).not.toContain('organization_id')
    expect(mapped.message).not.toContain('cache lookup')
  })
})

describe('genuine authorization refusals stay generic', () => {
  it('does not dress a Postgres permission refusal up as domain advice', () => {
    expect(
      toAppError(refusal('42501', 'permission denied for function rental_check_out')).message,
    ).toBe(GENERIC_PERMISSION)
  })
})

describe('approved domain messages stay actionable', () => {
  it('passes the archived-tax sentence through with its dynamic name intact', () => {
    const mapped = toAppError(
      refusal(
        '23514',
        'VAT 20% is archived and cannot be applied to this item. Replace it with an active tax, remove it to leave the item untaxed, or restore it in Settings.',
      ),
    )
    expect(mapped.message).toContain('VAT 20%')
    expect(mapped.message).toContain('restore it in Settings')
    expect(mapped.kind).toBe('validation')
  })

  it('falls back rather than passing through a value that is too large to be a name', () => {
    expect(toAppError(refusal('23514', `${'A'.repeat(420)} is archived.`)).message).toBe(
      GENERIC_VALIDATION,
    )
  })

  it('falls back when a dynamic name is shaped like a database object', () => {
    expect(
      toAppError(refusal('23514', 'public.rentals is archived and cannot be applied.')).message,
    ).toBe(GENERIC_VALIDATION)
  })
})

describe('unexpected database responses', () => {
  it.each([
    ['an unmapped SQLSTATE', refusal('XX000', 'something the schema never raises')],
    ['no code at all', { message: 'something odd happened', name: 'PostgrestError' }],
    ['an empty object', {}],
    ['a string', 'not an error object'],
    ['null', null],
    ['undefined', undefined],
    ['a number', 42],
  ])('answers %s with the generic sentence and does not throw', (_label, input) => {
    const mapped = toAppError(input)
    expect(mapped.message).toBe(GENERIC_UNKNOWN)
    expect(mapped.kind).toBe('unknown')
  })
})

describe('the schema still does not interpolate an identifier into a refusal', () => {
  /**
   * Splits a `raise exception` argument list on commas that are not inside a
   * string literal or a function call, so `f(a, b)` counts as one argument.
   */
  function topLevelArguments(text: string): string[] {
    const out: string[] = []
    let depth = 0
    let quoted = false
    let current = ''
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]!
      if (quoted) {
        current += ch
        if (ch === "'") quoted = text[i + 1] === "'"
        continue
      }
      if (ch === "'") {
        quoted = true
        current += ch
      } else if (ch === '(') {
        depth++
        current += ch
      } else if (ch === ')') {
        depth--
        current += ch
      } else if (ch === ',' && depth === 0) {
        out.push(current)
        current = ''
      } else {
        current += ch
      }
    }
    out.push(current)
    return out.map((a) => a.trim()).filter(Boolean)
  }

  /**
   * A bare column or variable reference, as opposed to a call or an expression.
   * This is deliberately the narrow test: an expression that merely *mentions*
   * an id-named parameter, such as `app.closure_state_of(p_organization_id)`,
   * interpolates that call's return value — a closure state — and not the id.
   * Six refusals in the tree are of exactly that shape, and none of them puts
   * an identifier on a screen.
   */
  const BARE_REFERENCE = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)*$/i
  const NAMES_AN_IDENTIFIER = /(^|[._])(id|uuid|email|phone|token|secret)$|_id$|_uuid$|_token$/i

  /**
   * The ranges of `do $$ ... $$` blocks, which are migration-time assertions.
   * They run once, during `supabase db push`, against synthetic probe rows, and
   * no client ever sees what they raise. One of them deliberately interpolates
   * a hard-coded `@example.invalid` address while proving that `profiles.email`
   * cannot be forged, and excluding it is the difference between a test about
   * what reaches a screen and a test about every `raise` in the tree.
   */
  function assertionBlocks(sql: string): Array<[number, number]> {
    const ranges: Array<[number, number]> = []
    const opener = /\bdo\s+\$\$/gi
    let open: RegExpExecArray | null
    while ((open = opener.exec(sql)) !== null) {
      const end = sql.indexOf('$$', open.index + open[0].length)
      if (end === -1) break
      ranges.push([open.index, end])
      opener.lastIndex = end
    }
    return ranges
  }

  it('finds no runtime refusal interpolating a row identifier, address or token', () => {
    const offenders: string[] = []
    for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'))) {
      const sql = readFileSync(path.join(MIGRATIONS, file), 'utf8')
      const blocks = assertionBlocks(sql)
      const pattern = /raise\s+exception\s+'((?:[^']|'')*%(?:[^']|'')*)'\s*,([^;]*)/gi
      let match: RegExpExecArray | null
      while ((match = pattern.exec(sql)) !== null) {
        if (blocks.some(([from, to]) => match!.index > from && match!.index < to)) continue
        for (const argument of topLevelArguments(match[2]!)) {
          const value = argument.replace(/\s+using\s+errcode[\s\S]*$/i, '').trim()
          if (BARE_REFERENCE.test(value) && NAMES_AN_IDENTIFIER.test(value)) {
            offenders.push(`${file}: ${match[1]!.slice(0, 50)} <- ${value}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
