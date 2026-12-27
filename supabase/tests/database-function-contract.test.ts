// @vitest-environment node
/**
 * The `Functions` block of `src/types/database.ts` against the schema it claims
 * to mirror.
 *
 * THE FAILURE THIS EXISTS FOR, and it is a real one rather than a hypothetical.
 * `src/types/database.ts` declared `public.plan_allows_public_booking` and the
 * database had no such function: the only definition was
 * `app.plan_allows_public_booking`, and PostgREST exposes `public` only. Every
 * call from the Settings screen answered PGRST202, the card treats an
 * unanswered entitlement lookup as "allowed", and so the public booking plan
 * gate had never executed for any agency since the day it was written. Nothing
 * failed, nothing was logged, and no screen looked different.
 *
 * `wave2-type-contract.test.ts` does this for TABLE row types, and found three
 * wrong ones. This is the same idea pointed at functions, where the drift is
 * harder to see: a wrong row type usually breaks a render, while a function
 * that does not exist just returns an error somebody is already handling.
 *
 * DRIFT IS CHECKED IN BOTH DIRECTIONS.
 *
 *   Declared here, missing there  -- the plan_allows case. A client that cannot
 *                                    call what it compiles against.
 *   There, missing here           -- an internal function that has landed in
 *                                    the exposed schema without anybody
 *                                    declaring it, which is how a private
 *                                    primitive becomes a public endpoint.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO. It does not regenerate the hand-authored
 * file, and it does not ask the file to carry every column of every return
 * type: that file narrows unions, names row types and documents intent in ways
 * a generator would flatten, and `wave2-type-contract.test.ts` exists because
 * that precision is worth keeping. This asserts the contract, not the prose.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

const here = path.dirname(fileURLToPath(import.meta.url))
const DATABASE_TYPES = path.resolve(here, '../../src/types/database.ts')

/** Joined with a newline so a failure prints every name, not "…(12)". */
const NEWLINE = String.fromCharCode(10)

let db: TestDatabase
let source: string

interface DeclaredFunction {
  readonly name: string
  /** Argument names in declaration order, `p_`-prefixed as the schema has them. */
  readonly args: readonly string[]
  /** Whether every argument carries `?`, i.e. the call may pass none. */
  readonly allOptional: boolean
}

/** The brace-matched body of `Functions: { ... }` inside the public schema block. */
function functionsBlock(): string {
  const start = source.indexOf('    Functions: {')
  if (start < 0) throw new Error('src/types/database.ts no longer declares a Functions block.')
  let depth = 0
  let index = source.indexOf('{', start)
  const open = index
  for (; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  return source.slice(open + 1, index)
}

/** The brace-matched value that follows `label:` at `from`, or null. */
function valueAfter(body: string, from: number, label: string): string | null {
  const at = body.indexOf(label, from)
  if (at < 0) return null
  let index = at + label.length
  const NL = String.fromCharCode(10)
  while (index < body.length && (body[index] === ' ' || body[index] === NL)) index += 1
  if (body[index] !== '{') {
    // A scalar, a union or a named type: everything to the end of the line.
    return body.slice(index).split(String.fromCharCode(10))[0]!.trim()
  }
  let depth = 0
  const open = index
  for (; index < body.length; index += 1) {
    if (body[index] === '{') depth += 1
    else if (body[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  return body.slice(open, index + 1)
}

function parseDeclarations(): DeclaredFunction[] {
  const body = functionsBlock()
  const found: DeclaredFunction[] = []

  const entry = /^ {6}([a-z_][a-z0-9_]*): \{$/gm
  let match: RegExpExecArray | null
  while ((match = entry.exec(body)) !== null) {
    const name = match[1]!
    const argsText = valueAfter(body, match.index, 'Args:')
    if (argsText === null) continue

    const args: string[] = []
    let allOptional = true
    // `Record<string, never>` is how a no-argument function is declared.
    if (argsText.startsWith('{')) {
      for (const arg of argsText.matchAll(/([a-z_][a-z0-9_]*)(\??):/g)) {
        args.push(arg[1]!)
        if (arg[2] !== '?') allOptional = false
      }
    }
    found.push({ name, args, allOptional: args.length > 0 && allOptional })
  }
  return found
}

interface SchemaFunction {
  proname: string
  identity_arguments: string
  arg_names: string | null
  prosecdef: boolean
  anon: boolean
  authenticated: boolean
  service_role: boolean
  returns_set: boolean
  return_type: string
}

/**
 * Drift that exists today, each entry naming why it is not simply a bug to fix
 * in this change. The point of writing them down is that anything NOT on these
 * lists fails, so the next one is caught the day it appears rather than the day
 * somebody notices a feature has never worked.
 */

/** Declared for the client, and deliberately not callable by a browser. */
const WITHDRAWN_FROM_CLIENTS: Record<string, string> = {
  rental_swap_vehicle:
    '20261124120000 withdrew the active-vehicle swap and revoked it from anon and authenticated; ' +
    '20261128140000 carries an assertion that FAILS the migration if anybody grants it back. ' +
    'The database is right. What is stale is the client: src/types/database.ts still declares it ' +
    'and src/features/rentals/api.ts still has a call site for a capability no screen offers.',
}

/**
 * Callable by `authenticated` and absent from `src/types/database.ts`.
 *
 * These are not an accidental exposure -- every one is an intended endpoint of a
 * shipped feature. They are undeclared because `src/features/maintenance/api.ts`
 * holds `const db = getSupabaseClient() as any`, and an `as any` client needs no
 * declaration to compile. That single cast is why a whole feature area's
 * argument names, return shapes and even the existence of its functions go
 * unchecked, and it is the actual contract-verification deficiency behind this
 * list rather than thirteen separate oversights.
 */
const UNDECLARED_BUT_INTENDED: Record<string, string> = {
  maintenance_cancel: 'maintenance API, reached through the `as any` client',
  maintenance_complete: 'maintenance API, reached through the `as any` client',
  maintenance_conflicts: 'maintenance API, reached through the `as any` client',
  maintenance_create: 'maintenance API, reached through the `as any` client',
  maintenance_due_summary: 'maintenance API, reached through the `as any` client',
  maintenance_fleet_downtime: 'maintenance API, reached through the `as any` client',
  maintenance_start: 'maintenance API, reached through the `as any` client',
  maintenance_reschedule: 'maintenance API, reached through the `as any` client',
  maintenance_set_service_plan: 'maintenance API, reached through the `as any` client',
  optional_product_archive: 'optional product catalogue, no declaration',
  optional_product_restore: 'optional product catalogue, no declaration',
  rental_billable_distance: 'distance pricing helper, granted to authenticated and undeclared',
  rental_correct_optional_product_charge: 'optional product correction, no declaration',
  rental_distance_allowance: 'distance pricing helper, granted to authenticated and undeclared',
  rental_distance_charge_minor: 'distance pricing helper, granted to authenticated and undeclared',
}

/**
 * Set-returning functions the hand-authored file types loosely.
 *
 * `Json` is permissive rather than wrong -- a caller gets what PostgREST sends
 * either way -- so these are precision debt, not defects. `driver_availability`
 * is the one worth fixing first: it is typed as a single object while the
 * function returns a set, so the declared shape and the delivered shape differ
 * in kind rather than only in detail.
 */
const LOOSE_SET_RETURNS = new Set([
  'organization_deposit_summary',
  'rental_deposit_position',
  'rental_allocation_position',
  'invoice_summary',
  'money_summary',
  'driver_availability',
])

let schemaFunctions: SchemaFunction[] = []
let declared: DeclaredFunction[] = []

beforeAll(async () => {
  db = await TestDatabase.create()
  source = readFileSync(DATABASE_TYPES, 'utf8')
  declared = parseDeclarations()

  schemaFunctions = await db.sql<SchemaFunction>(`
    select p.proname,
           pg_get_function_identity_arguments(p.oid) as identity_arguments,
           array_to_string(p.proargnames, ',') as arg_names,
           p.prosecdef,
           has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
           has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role,
           p.proretset as returns_set,
           pg_get_function_result(p.oid) as return_type
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
     order by p.proname`)
}, 600_000)

afterAll(async () => db?.close())

const byName = (name: string) => schemaFunctions.filter((fn) => fn.proname === name)

describe('every function the client compiles against exists in the exposed schema', () => {
  it('parses a sane number of declarations, so a parser failure cannot pass as a clean run', () => {
    expect(declared.length).toBeGreaterThan(150)
    expect(new Set(declared.map((d) => d.name)).size).toBe(declared.length)
  })

  it('finds each declared function in public', () => {
    const missing = declared.filter((d) => byName(d.name).length === 0).map((d) => d.name)
    expect(missing.join(NEWLINE), 'declared in src/types/database.ts but absent from public').toBe(
      '',
    )
  })

  it('finds each declared argument on some overload of that function', () => {
    const wrong: string[] = []
    for (const d of declared) {
      if (d.args.length === 0) continue
      const overloads = byName(d.name)
      if (overloads.length === 0) continue
      const satisfied = overloads.some((fn) => {
        const names = (fn.arg_names ?? '').split(',').filter(Boolean)
        return d.args.every((arg) => names.includes(arg))
      })
      if (!satisfied) {
        wrong.push(
          `${d.name}(${d.args.join(', ')}) — schema has ${overloads
            .map((fn) => `(${fn.arg_names ?? ''})`)
            .join(' | ')}`,
        )
      }
    }
    expect(wrong.join(NEWLINE), 'argument names the schema does not have').toBe('')
  })

  it('declares an array return exactly where the function returns a set', () => {
    const wrong: string[] = []
    for (const d of declared) {
      const overloads = byName(d.name)
      if (overloads.length !== 1) continue
      const fn = overloads[0]!
      const returnsLine = returnsOf(d.name)
      if (returnsLine === null) continue
      const declaresArray = /\[\]\s*$/.test(returnsLine) || returnsLine.startsWith('Array<')
      if (LOOSE_SET_RETURNS.has(d.name)) continue
      if (fn.returns_set !== declaresArray) {
        wrong.push(
          `${d.name}: schema ${fn.returns_set ? 'returns a set' : 'returns one value'} (${fn.return_type}), type says "${returnsLine}"`,
        )
      }
    }
    expect(wrong.join(NEWLINE), 'set-returning contracts that disagree with the schema').toBe('')
  })
})

/** The declared `Returns:` value for a function, brace-matched when it is an object. */
function returnsOf(name: string): string | null {
  const body = functionsBlock()
  const entry = new RegExp(`^ {6}${name}: [{]$`, 'm').exec(body)
  if (entry === null) return null
  return valueAfter(body, entry.index, 'Returns:')
}

describe('a declared function is one a signed-in client can actually call', () => {
  /**
   * The plan_allows_public_booking shape of failure, generalised: a function the
   * client compiles against, present in `public`, and not executable by the role
   * the client connects as. It answers 403 rather than 404, and a caller with a
   * fallback swallows both the same way.
   */
  it('grants authenticated or service_role execute on each declared function', () => {
    const unreachable: string[] = []
    for (const d of declared) {
      const overloads = byName(d.name)
      if (overloads.length === 0) continue
      if (d.name in WITHDRAWN_FROM_CLIENTS) continue
      if (!overloads.some((fn) => fn.authenticated || fn.service_role)) {
        unreachable.push(d.name)
      }
    }
    expect(
      unreachable.join(NEWLINE),
      'declared for the client but executable by neither role',
    ).toBe('')
  })

  it('grants anon nothing it was not deliberately given', () => {
    // Public booking is served by an Edge Function holding the service role.
    // anon is granted nothing anywhere, and this is the assertion that keeps
    // saying so as functions are added.
    const anonCallable = schemaFunctions.filter((fn) => fn.anon).map((fn) => fn.proname)
    expect(anonCallable.join(NEWLINE)).toBe('')
  })
})

describe('the exposed schema holds nothing the client was never told about', () => {
  /**
   * The other direction. A `public` function callable by `authenticated` is an
   * API endpoint for every signed-in user of every agency, whether or not
   * anybody meant it to be one. Declaring it in the client's types is the
   * cheapest possible record that somebody intended it.
   */
  it('declares every public function that authenticated may execute', () => {
    const names = new Set(declared.map((d) => d.name))
    const undeclared = [
      ...new Set(
        schemaFunctions
          .filter(
            (fn) =>
              fn.authenticated &&
              !names.has(fn.proname) &&
              !(fn.proname in UNDECLARED_BUT_INTENDED),
          )
          .map((fn) => fn.proname),
      ),
    ].sort()

    expect(
      undeclared.join(NEWLINE),
      'callable by any signed-in user and not declared in src/types/database.ts — ' +
        'either declare it or revoke it',
    ).toBe('')
  })

  it('keeps the private schema private, which is what makes the wrapper pattern worth anything', async () => {
    const [row] = await db.sql<{ anon_usage: boolean; authenticated_usage: boolean }>(
      `select has_schema_privilege('anon','app','USAGE') as anon_usage,
              has_schema_privilege('authenticated','app','USAGE') as authenticated_usage`,
    )
    expect(row!.anon_usage).toBe(false)
    // `authenticated` holds USAGE on app so that SECURITY DEFINER functions in
    // public can delegate; what it must never gain is the schema being exposed
    // to PostgREST, which config.toml controls and migration 20261229100000
    // documents at length.
    expect(row!.authenticated_usage).toBe(true)
  })
})
