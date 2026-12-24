// @vitest-environment node
/**
 * `src/types/database.ts` against the schema it claims to mirror.
 *
 * THE FAILURE THIS EXISTS FOR. That file's own header says it is
 * "hand-authored to mirror supabase/migrations/*.sql exactly". Nothing checked
 * that claim, and three Wave 2 row types were written by inferring their shape
 * from neighbouring tables rather than by reading the DDL. All three were
 * wrong, in the three ways a hand-authored type can be wrong:
 *
 *   - a column was left out entirely (`event_kind`, `match_kind`);
 *   - a NOT NULL column was typed as nullable (`previous_state`,
 *     `matched_customer_id`, `decided_by`, `opened_by`);
 *   - a column that does not exist was invented (`decided_by`/`decided_at` on
 *     the events table, `created_at` on two others).
 *
 * A type that is wrong in the first way hides a column from every reader. One
 * wrong in the second way makes callers write null checks for a case the
 * database cannot produce -- and, worse, lets a writer believe null is
 * acceptable. One wrong in the third way type-checks a `select` of a column
 * PostgREST will refuse at runtime.
 *
 * So this suite does not restate the schema a second time by hand, which would
 * only move the problem. It PARSES the row types out of `src/types/database.ts`
 * and compares them with `information_schema` on a database built by replaying
 * every migration. The expectation is the shipped file; drift in it is the
 * thing being detected.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

const here = path.dirname(fileURLToPath(import.meta.url))
const DATABASE_TYPES = path.resolve(here, '../../src/types/database.ts')

/**
 * The tables the 13 Wave 2 migrations (20270103100000 .. 20270113110000)
 * created or added columns to, and that are reachable through PostgREST.
 */
const WAVE2_TABLES = [
  'customers',
  'booking_leads',
  'customer_eligibility_events',
  'customer_eligibility_commitment_approvals',
  'customer_identity_decisions',
  'customer_import_sessions',
] as const

/**
 * Columns `information_schema` reports as nullable that the database can never
 * actually produce a null for, so the hand-authored type is right to omit
 * `| null`.
 *
 * Every one is a GENERATED column whose expression wraps its nullable inputs
 * in `coalesce`, which is what makes the result total. The test below proves
 * that rather than taking it on trust, so this list cannot be used to wave
 * through an ordinary nullable column.
 */
const TOTAL_GENERATED_COLUMNS: Record<string, string> = {
  'customers.display_name': "case over coalesce(company_name / first_name / last_name, '')",
  'customers.phone_normalized': "regexp_replace(coalesce(phone, ''), ...)",
  'customers.email_normalized': "lower(btrim(coalesce(email, '')))",
}

/** Text columns the schema narrows with a CHECK, and the type narrows to a union. */
const CHECKED_UNIONS: ReadonlyArray<{ table: string; column: string; constraint: string }> = [
  {
    table: 'customer_eligibility_events',
    column: 'event_kind',
    constraint: 'customer_eligibility_events_event_kind_check',
  },
  {
    table: 'customer_eligibility_events',
    column: 'reason_category',
    constraint: 'customer_eligibility_events_reason_category_check',
  },
  {
    table: 'customer_identity_decisions',
    column: 'match_kind',
    constraint: 'customer_identity_decisions_match_kind_check',
  },
  {
    table: 'customer_identity_decisions',
    column: 'decision',
    constraint: 'customer_identity_decisions_decision_check',
  },
]

let db: TestDatabase
let source: string

/** `type Name = { ... }` -- the brace-matched body, comments removed. */
function typeBody(name: string): string {
  const start = source.search(new RegExp(`\\btype ${name} = \\{`))
  if (start < 0) throw new Error(`src/types/database.ts no longer declares ${name}.`)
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
  return source
    .slice(open + 1, index)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
}

/**
 * The properties of a row type, as `name -> declared type text`.
 *
 * A property may wrap across lines (`reason_category:` and its union sit on
 * two), so a line that does not start a new property is appended to the one
 * before it.
 */
function properties(name: string): Map<string, string> {
  const found = new Map<string, string>()
  let current: string | null = null
  for (const raw of typeBody(name).split('\n')) {
    const line = raw.trim()
    if (line === '') continue
    const head = /^([a-z_][a-z0-9_]*)\s*\??:\s*(.*)$/i.exec(line)
    if (head) {
      current = head[1]!
      found.set(current, head[2]!.trim())
    } else if (current !== null) {
      found.set(current, `${found.get(current)!} ${line}`.trim())
    }
  }
  return found
}

/** The TS type a Tables entry names for its Row, so a rename cannot slip past. */
function rowTypeFor(table: string): string {
  const entry = new RegExp(`\\n      ${table}: \\{\\n\\s*Row: ([A-Za-z0-9_]+)`).exec(source)
  if (entry === null) {
    throw new Error(`src/types/database.ts has no Tables entry for public.${table}.`)
  }
  return entry[1]!
}

/** Resolves a type alias to its union of string literals, e.g. CustomerEligibilityState. */
function aliasLiterals(alias: string): string[] {
  const declaration = new RegExp(
    `\\btype ${alias} =([^\\n]*(?:\\n(?!\\s*\\n|export|type )[^\\n]*)*)`,
  )
  const found = declaration.exec(source)
  if (found === null) throw new Error(`src/types/database.ts no longer declares ${alias}.`)
  return literalsIn(found[1]!)
}

function literalsIn(text: string): string[] {
  return [...text.matchAll(/'([^']*)'/g)].map((m) => m[1]!).sort()
}

/** Whether a declared type admits null. */
const admitsNull = (declared: string) => /(^|\|)\s*null\s*($|\|)/.test(declared)

type Column = { column_name: string; is_nullable: 'YES' | 'NO'; udt_name: string }

beforeAll(async () => {
  db = await TestDatabase.create()
  source = readFileSync(DATABASE_TYPES, 'utf8')
}, 600_000)

afterAll(async () => db?.close())

describe('every Wave 2 column the database has is in the hand-authored row type', () => {
  it.each(WAVE2_TABLES)('public.%s', async (table) => {
    const columns = await db.sql<Column>(
      `select column_name, is_nullable, udt_name
         from information_schema.columns
        where table_schema = 'public' and table_name = $1
        order by column_name`,
      [table],
    )
    expect(columns.length, `public.${table} has no columns -- wrong table name?`).toBeGreaterThan(0)

    const declared = properties(rowTypeFor(table))

    // An omitted column: present in the catalog, absent from the type.
    expect(
      columns.map((c) => c.column_name).filter((name) => !declared.has(name)),
      `public.${table} has columns the row type leaves out`,
    ).toEqual([])

    // An invented column: declared in the type, absent from the catalog.
    const real = new Set(columns.map((c) => c.column_name))
    expect(
      [...declared.keys()].filter((name) => !real.has(name)),
      `the row type for public.${table} declares columns the table does not have`,
    ).toEqual([])
  })
})

describe('nullability matches the catalog, column by column', () => {
  it.each(WAVE2_TABLES)('public.%s', async (table) => {
    const columns = await db.sql<Column>(
      `select column_name, is_nullable, udt_name
         from information_schema.columns
        where table_schema = 'public' and table_name = $1
        order by column_name`,
      [table],
    )
    const declared = properties(rowTypeFor(table))

    const wrong: string[] = []
    for (const column of columns) {
      const text = declared.get(column.column_name)
      if (text === undefined) continue // reported by the suite above
      const key = `${table}.${column.column_name}`
      const nullableInDatabase =
        column.is_nullable === 'YES' && TOTAL_GENERATED_COLUMNS[key] === undefined
      if (nullableInDatabase !== admitsNull(text)) {
        wrong.push(
          `${key}: database says ${column.is_nullable === 'YES' ? 'NULLABLE' : 'NOT NULL'}, ` +
            `the type says ${admitsNull(text) ? 'nullable' : 'not null'} (${text})`,
        )
      }
    }
    expect(wrong, `public.${table} nullability drifted`).toEqual([])
  })
})

describe('the allowance for generated columns is earned, not assumed', () => {
  it('only covers generated columns whose expression coalesces its inputs', async () => {
    for (const key of Object.keys(TOTAL_GENERATED_COLUMNS)) {
      const [table, column] = key.split('.')
      const [fact] = await db.sql<{ generated: string; expression: string | null }>(
        `select a.attgenerated as generated,
                pg_get_expr(d.adbin, d.adrelid) as expression
           from pg_attribute a
           left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
          where a.attrelid = ('public.' || $1)::regclass and a.attname = $2`,
        [table, column],
      )
      expect(fact, `${key} does not exist`).toBeDefined()
      expect(fact!.generated, `${key} is not a generated column`).not.toBe('')
      expect(
        (fact!.expression ?? '').toLowerCase(),
        `${key} is allowed to be non-null only because it coalesces`,
      ).toContain('coalesce')
    }
  })
})

describe('enums and CHECK-narrowed unions carry the values the database has', () => {
  it('customer_eligibility_state', async () => {
    const values = await db.sql<{ enumlabel: string }>(
      `select e.enumlabel from pg_enum e
         join pg_type t on t.oid = e.enumtypid
        where t.typname = 'customer_eligibility_state' order by e.enumlabel`,
    )
    expect(aliasLiterals('CustomerEligibilityState')).toEqual(values.map((v) => v.enumlabel))
  })

  it.each(CHECKED_UNIONS)('$table.$column', async ({ table, column, constraint }) => {
    const [found] = await db.sql<{ definition: string }>(
      `select pg_get_constraintdef(oid) as definition from pg_constraint
        where connamespace = 'public'::regnamespace and conname = $1`,
      [constraint],
    )
    expect(found, `${constraint} is gone -- the column is no longer narrowed`).toBeDefined()

    const allowed = literalsIn(found!.definition)
    const declared = properties(rowTypeFor(table)).get(column)
    expect(declared, `${table}.${column} is not declared`).toBeDefined()
    expect(literalsIn(declared!), `${table}.${column} union drifted from ${constraint}`).toEqual(
      allowed,
    )
  })
})

/**
 * W2-F. `public.convert_booking_lead` is three separate functions, and
 * PostgREST chooses between them by the SET OF ARGUMENT NAMES in the body.
 * Only the two-argument form carries a default, so an argument set that merely
 * looks reasonable matches nothing and comes back as PGRST202 in front of a
 * member of staff holding a booking request.
 *
 * `src/features/leads/leads.test.ts` already checks that the caller only ever
 * emits one of three name sets -- but against a list written by hand in that
 * file. These ask the database itself, so the list cannot quietly stop being
 * true. A single all-optional `Args` interface is what hid this: it admits all
 * sixteen combinations below, and only four of them exist.
 */
describe('convert_booking_lead resolves exactly the overloads it has', () => {
  const RESOLVES: ReadonlyArray<readonly string[]> = [
    ['p_lead_id'],
    ['p_lead_id', 'p_customer_overrides'],
    ['p_lead_id', 'p_customer_overrides', 'p_base_tax_ids'],
    [
      'p_lead_id',
      'p_customer_overrides',
      'p_base_tax_ids',
      'p_existing_customer_id',
      'p_restricted_approval_reason',
    ],
  ]

  const REFUSES: ReadonlyArray<readonly string[]> = [
    ['p_lead_id', 'p_base_tax_ids'],
    ['p_lead_id', 'p_existing_customer_id'],
    ['p_lead_id', 'p_customer_overrides', 'p_existing_customer_id'],
    ['p_lead_id', 'p_customer_overrides', 'p_restricted_approval_reason'],
    // The set a conditional spread over p_base_tax_ids alone used to produce.
    ['p_lead_id', 'p_customer_overrides', 'p_base_tax_ids', 'p_existing_customer_id'],
    ['p_lead_id', 'p_existing_customer_id', 'p_restricted_approval_reason'],
  ]

  const CAST: Record<string, string> = {
    p_lead_id: 'null::uuid',
    p_customer_overrides: `'{}'::jsonb`,
    p_base_tax_ids: 'null::uuid[]',
    p_existing_customer_id: 'null::uuid',
    p_restricted_approval_reason: 'null::text',
  }

  /** Resolution only: `limit 0` means the body never runs. */
  const resolve = (names: readonly string[]) =>
    db.sql(
      `select 1 from public.convert_booking_lead(` +
        names.map((n) => `${n} => ${CAST[n]}`).join(', ') +
        `) limit 0`,
    )

  it('has exactly three signatures', async () => {
    const signatures = await db.sql<{ args: string }>(
      `select pg_get_function_arguments(oid) as args from pg_proc
        where pronamespace = 'public'::regnamespace and proname = 'convert_booking_lead'
        order by pronargs`,
    )
    expect(signatures.map((s) => s.args)).toEqual([
      `p_lead_id uuid, p_customer_overrides jsonb DEFAULT '{}'::jsonb`,
      'p_lead_id uuid, p_customer_overrides jsonb, p_base_tax_ids uuid[]',
      'p_lead_id uuid, p_customer_overrides jsonb, p_base_tax_ids uuid[], ' +
        'p_existing_customer_id uuid, p_restricted_approval_reason text',
    ])
  })

  it.each(RESOLVES.map((names) => [names.join(', '), names] as const))(
    'accepts { %s }',
    async (_label, names) => {
      await expect(resolve(names)).resolves.toBeDefined()
    },
  )

  it.each(REFUSES.map((names) => [names.join(', '), names] as const))(
    'has no function for { %s }',
    async (_label, names) => {
      await expect(resolve(names)).rejects.toThrow(/does not exist/i)
    },
  )
})

/**
 * `rental_deposit_requirement_adjustments` is the one Wave 2 table that is
 * deliberately absent from `database.ts`: 20270108100000 gives it a policy
 * permitting nothing, so no API role can read or write it at all. A type for it
 * would describe a table the browser cannot reach. If the policy ever goes, the
 * absence stops being deliberate and becomes an omission.
 */
describe('the deposit adjustment ledger stays off the API surface', () => {
  it('permits no API access and is therefore absent from the type', async () => {
    const policies = await db.sql<{ polname: string; qual: string | null; cmd: string }>(
      `select polname, pg_get_expr(polqual, polrelid) as qual, polcmd::text as cmd
         from pg_policy where polrelid = 'public.rental_deposit_requirement_adjustments'::regclass`,
    )
    expect(policies.map((p) => p.polname)).toEqual([
      'rental_deposit_requirement_adjustments_no_api_access',
    ])
    expect(policies[0]!.qual).toBe('false')
    expect(source).not.toContain('rental_deposit_requirement_adjustments')
  })
})
