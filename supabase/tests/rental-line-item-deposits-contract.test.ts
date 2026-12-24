// @vitest-environment node
/**
 * `public.rental_line_item_deposits` must return the whole charge, not the
 * charge as it looked in December.
 *
 * THE DEFECT THIS EXISTS FOR. 20261201100000 created the view as
 * `select l.*, app.deposit_applied_to_line(l.id) from public.rental_line_items l`.
 * PostgreSQL expands `*` ONCE, when the view is created, and stores the
 * resulting column list in the rewrite rule. Two columns were added to
 * `public.rental_line_items` afterwards:
 *
 *   distance_role          20261203100300
 *   tax_selection_recorded 20261211110000
 *
 * Neither reached the view. `fetchRentalLineItems` reads this projection with
 * `select('*')` and `quoteFromRows` splits the negative lines by
 * `distance_role`, so a distance reconciliation settled BELOW the estimate --
 * the odometer disagreeing with a figure already billed -- was reported to the
 * agency as a discount it had agreed to give. `app.recalculate_rental_totals`
 * never called it that. The totals matched to the minor unit; the
 * classification did not, and a classification is what an agency reads when it
 * asks why it gave money away.
 *
 * WHAT THIS FILE CHECKS, in the spirit of `wave2-type-contract.test.ts`: not
 * the figures, but the shape, read from `information_schema` on a database
 * with the whole migration history replayed, and held against the
 * hand-authored row type in `src/types/database.ts`.
 *
 * And one thing the catalog cannot answer. `pg_get_viewdef` prints an expanded
 * column list whether the author wrote `*` or not, so a view recreated with
 * `*` tomorrow looks identical to this one today and lags the table again the
 * day after. The last test therefore reads the migration SOURCE and refuses a
 * star projection in it.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { quoteFromRows } from '../../src/features/rentals/pricing'
import type { RentalLineItem } from '../../src/types/database'

import { MIGRATIONS_DIR, TestDatabase, signUp } from './support/harness'

const here = path.dirname(fileURLToPath(import.meta.url))
const DATABASE_TYPES = path.resolve(here, '../../src/types/database.ts')

const VIEW = 'rental_line_item_deposits'
const TABLE = 'rental_line_items'

/** The one column the view adds that the table does not have. */
const DERIVED_COLUMN = 'deposit_applied_minor'

/**
 * The three columns this defect was found through, named individually.
 *
 * The set comparison below subsumes them, deliberately twice over: a reader
 * arriving at a failure should see WHICH column went missing without having to
 * diff two generated lists, and these three are the ones with a known
 * consequence behind them.
 */
const COLUMNS_WITH_A_HISTORY = [
  // Added 20261203100300, after the view was created. Without it every
  // below-estimate distance reconciliation reads as a discount.
  'distance_role',
  // Added 20261211110000, after the view was created.
  'tax_selection_recorded',
  // Added 20261128120000, BEFORE the view, so it has always been returned --
  // and was missing from the hand-authored row type instead.
  'revision_no',
] as const

let db: TestDatabase
let types: string
let organizationId: string
let customerId: string
let seq = 0

async function columnsOf(relation: string): Promise<string[]> {
  const rows = await db.sql<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = $1
      order by column_name`,
    [relation],
  )
  return rows.map((row) => row.column_name)
}

/** `type Name = { ... }` — the brace-matched body, comments removed. */
function typeBody(name: string): string {
  const start = types.search(new RegExp(`\\btype ${name} = \\{`))
  if (start < 0) throw new Error(`src/types/database.ts no longer declares ${name}.`)
  let depth = 0
  let index = types.indexOf('{', start)
  const open = index
  for (; index < types.length; index += 1) {
    if (types[index] === '{') depth += 1
    else if (types[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  return types
    .slice(open + 1, index)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
}

/** The property names of a row type, in declaration order. */
function propertyNames(name: string): string[] {
  const found: string[] = []
  for (const raw of typeBody(name).split('\n')) {
    const head = /^([a-z_][a-z0-9_]*)\s*\??:/i.exec(raw.trim())
    if (head) found.push(head[1]!)
  }
  return found
}

/** The last migration that creates the view, and the text of that statement. */
function lastViewDefinition(): { file: string; statement: string } {
  const pattern = new RegExp(`create\\s+(?:or\\s+replace\\s+)?view\\s+public\\.${VIEW}\\b`, 'i')
  let found: { file: string; statement: string } | null = null
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    const match = pattern.exec(sql)
    if (match === null) continue
    const rest = sql.slice(match.index)
    const end = rest.indexOf(';')
    found = { file, statement: end < 0 ? rest : rest.slice(0, end) }
  }
  if (found === null) throw new Error(`No migration creates public.${VIEW}.`)
  return found
}

/**
 * A confirmed-shape rental with a hire charge, an up-front distance estimate
 * and the settlement against it.
 *
 * Written with the table owner's connection, which is the only writer the
 * distance ledger has: `app.guard_rental_distance_charge` refuses a
 * hand-written distance line from anybody else, and the point here is the
 * arithmetic over the finished rows rather than the route they arrived by.
 */
async function rentalWithSettledDistance(settlementMinor: number): Promise<string> {
  seq += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer,
        daily_rate_minor, pricing_model, distance_rate_minor, included_distance)
     values ($1,'Mazda','Mazda3',$2,'USD',54500,3000,
             'daily_distance'::public.rental_pricing_model,100,0)
     returning id`,
    [organizationId, `DEP-${String(seq).padStart(4, '0')}`],
  )

  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
        daily_rate_minor, billable_days, deposit_minor, tax_rate_bps, tax_label,
        pricing_model, base_charge_minor, distance_rate_minor, included_distance,
        distance_unit, estimated_distance, status)
     values ($1,$2,$3,'2042-03-01T09:00:00Z','2042-03-03T09:00:00Z','USD',
             3000,2,0,0,'VAT','daily_distance'::public.rental_pricing_model,0,100,0,
             'km',200,'draft')
     returning id`,
    [organizationId, vehicle!.id, customerId],
  )
  const rentalId = rental!.id

  // The hire: two days at 3000.
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','2 days of hire',2,3000,6000,'USD',true,0)`,
    [organizationId, rentalId],
  )

  // The estimate billed with the contract — 200 km at 100 — is posted by
  // `app.rentals_post_estimated_distance` on the insert above, not by hand.

  // And the difference settled against it at return.
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, distance_role, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'distance','reconciliation','Distance settlement',1,$3,$3,'USD',true,11)`,
    [organizationId, rentalId, settlementMinor],
  )

  return rentalId
}

/** The charges as the screen reads them: through the view, with `select *`. */
async function linesAsTheScreenReadsThem(rentalId: string): Promise<RentalLineItem[]> {
  return db.sql<RentalLineItem>(
    `select * from public.rental_line_item_deposits
      where rental_id = $1 order by sort_order, created_at`,
    [rentalId],
  )
}

/** What the books say, as `app.recalculate_rental_totals` left it. */
async function books(rentalId: string) {
  const [row] = await db.sql<{
    subtotal_minor: string
    extras_minor: string
    discount_minor: string
    total_minor: string
  }>(
    `select subtotal_minor, extras_minor, discount_minor, total_minor
       from public.rentals where id = $1`,
    [rentalId],
  )
  return {
    subtotalMinor: Number(row!.subtotal_minor),
    extrasMinor: Number(row!.extras_minor),
    discountMinor: Number(row!.discount_minor),
    totalMinor: Number(row!.total_minor),
  }
}

beforeAll(async () => {
  db = await TestDatabase.create()
  types = readFileSync(DATABASE_TYPES, 'utf8')

  const owner = await signUp(db, {
    email: 'deposit-view-owner@agency.test',
    fullName: 'Deposit View Owner',
    organizationName: 'Deposit View Agency',
    currency: 'USD',
  })
  organizationId = owner.organizationId!

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Mark','John') returning id`,
    [organizationId],
  )
  customerId = customer!.id
}, 600_000)

afterAll(async () => db?.close())

describe('the deposit projection returns the whole charge', () => {
  it.each(COLUMNS_WITH_A_HISTORY)('returns %s', async (column) => {
    expect(await columnsOf(VIEW)).toContain(column)
  })

  it('returns every column rental_line_items has, and the derived figure', async () => {
    const table = await columnsOf(TABLE)
    const view = await columnsOf(VIEW)

    expect(table.length, `public.${TABLE} has no columns — wrong table name?`).toBeGreaterThan(0)

    // A column the table has and the projection drops: the defect itself.
    expect(
      table.filter((name) => !view.includes(name)),
      `public.${VIEW} drops columns public.${TABLE} has`,
    ).toEqual([])

    // A column the projection has that the table does not: the derived one,
    // and nothing else.
    expect(
      view.filter((name) => !table.includes(name)),
      `public.${VIEW} returns columns public.${TABLE} does not have`,
    ).toEqual([DERIVED_COLUMN])
  })

  it('is still read under the caller’s row level security, and not by anon', async () => {
    /*
     * 20270114100000 DROPS and recreates the view rather than replacing it, and
     * Supabase grants ALL on a new object in `public` to anon, authenticated
     * and service_role by default. A fix for a reporting defect that quietly
     * widened who can read a rental's charges would be a worse defect, so the
     * posture is asserted here as well as inside the migration.
     */
    const [row] = await db.sql<{ invoker: boolean; anon: boolean }>(
      `select c.reloptions @> array['security_invoker=true'] as invoker,
              has_table_privilege('anon', 'public.${VIEW}', 'select') as anon
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = $1`,
      [VIEW],
    )
    expect(row!.invoker).toBe(true)
    expect(row!.anon).toBe(false)

    const grants = await db.sql<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = $1 and grantee = 'authenticated'
        order by privilege_type`,
      [VIEW],
    )
    expect(grants.map((g) => g.privilege_type)).toEqual(['SELECT'])
  })
})

describe('the hand-authored row type matches the projection', () => {
  it('declares exactly the columns the view returns', async () => {
    const view = await columnsOf(VIEW)
    const declared = propertyNames('RentalLineItemRow')

    // The Views entry is `RentalLineItemRow & { deposit_applied_minor: number }`,
    // so the type's claim about the view is the row type plus that one name.
    expect(types).toMatch(
      new RegExp(`${VIEW}: \\{\\s*Row: RentalLineItemRow & \\{ ${DERIVED_COLUMN}: number \\}`),
    )

    const claimed = [...declared, DERIVED_COLUMN].sort()
    expect(
      claimed.filter((name) => !view.includes(name)),
      'src/types/database.ts claims columns the view does not return',
    ).toEqual([])
    expect(
      view.filter((name) => !claimed.includes(name)),
      'the view returns columns src/types/database.ts does not declare',
    ).toEqual([])
  })

  it('carries every value of rental_distance_role', async () => {
    const values = await db.sql<{ enumlabel: string }>(
      `select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = 'rental_distance_role' order by e.enumlabel`,
    )
    const declaration = /\btype RentalDistanceRole =([^\n]*)/.exec(types)
    expect(
      declaration,
      'src/types/database.ts no longer declares RentalDistanceRole',
    ).not.toBeNull()
    const declared = [...declaration![1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!).sort()
    expect(declared).toEqual(values.map((v) => v.enumlabel))
  })
})

/**
 * The half the column list does not prove.
 *
 * The shape tests above would have failed on the old view, but a shape is not
 * a classification. These read a real settled rental back through the view the
 * way `fetchRentalLineItems` does, run the screen's own `quoteFromRows` over
 * the rows, and hold the answer against what `app.recalculate_rental_totals`
 * wrote on the rental. The two have to say the same thing about the same
 * money, not merely add up to the same total.
 */
describe('the screen classifies a settled distance line the way the books do', () => {
  it('counts a below-estimate settlement as a reversal, not a discount', async () => {
    const rentalId = await rentalWithSettledDistance(-4000)
    const lines = await linesAsTheScreenReadsThem(rentalId)

    const settlement = lines.find((line) => line.distance_role === 'reconciliation')
    expect(
      settlement,
      'the view did not return distance_role — this is the defect itself',
    ).toBeDefined()

    const quote = quoteFromRows(lines, 'USD', 0)
    const ledger = await books(rentalId)

    // THE DEFECT, stated as the two numbers that disagreed. Before
    // 20270114100000 `distance_role` was undefined on every row, the 4000
    // landed in `discountMinor`, and the screen reported a discount of $40 on
    // a contract where nobody had agreed one.
    expect(quote.reversalMinor).toBe(4000)
    expect(quote.discountMinor).toBe(0)

    // And the books agree: no discount, the settlement inside extras.
    expect(ledger.discountMinor).toBe(0)
    expect(quote.discountMinor).toBe(ledger.discountMinor)
    expect(quote.subtotalMinor).toBe(ledger.subtotalMinor)
    expect(quote.totalMinor).toBe(ledger.totalMinor)
  })

  it('counts an above-estimate settlement as an ordinary extra', async () => {
    const rentalId = await rentalWithSettledDistance(4000)
    const quote = quoteFromRows(await linesAsTheScreenReadsThem(rentalId), 'USD', 0)
    const ledger = await books(rentalId)

    expect(quote.reversalMinor).toBe(0)
    expect(quote.discountMinor).toBe(0)
    expect(quote.extrasMinor).toBe(24000)
    expect(quote.extrasMinor).toBe(ledger.extrasMinor)
    expect(quote.totalMinor).toBe(ledger.totalMinor)
  })

  it('counts a settlement that came out level as neither', async () => {
    const rentalId = await rentalWithSettledDistance(0)
    const quote = quoteFromRows(await linesAsTheScreenReadsThem(rentalId), 'USD', 0)
    const ledger = await books(rentalId)

    expect(quote.reversalMinor).toBe(0)
    expect(quote.discountMinor).toBe(0)
    expect(quote.extrasMinor).toBe(ledger.extrasMinor)
    expect(quote.totalMinor).toBe(ledger.totalMinor)
  })
})

describe('the projection may not go back to a star', () => {
  /*
   * THE TEST THE CATALOG CANNOT PROVIDE.
   *
   * `select l.*` recreated today would produce exactly the column list the
   * tests above check for, pass all of them, and then silently stop matching
   * the table the next time a column is added — which is precisely how this
   * defect got in. The catalog cannot tell the two apart because
   * `pg_get_viewdef` prints the expanded list either way. The migration source
   * can.
   */
  it('names its columns instead of expanding one', () => {
    const { file, statement } = lastViewDefinition()
    const projection = statement
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--[^\n]*/g, '')
      .replace(/count\(\*\)/gi, '')

    expect(
      /(^|[\s,(])([a-z_][a-z0-9_]*\s*\.\s*)?\*/i.test(projection),
      `${file} creates public.${VIEW} with a star projection. ` +
        `PostgreSQL freezes it at creation, so the view silently stops matching ` +
        `public.${TABLE} the next time that table gains a column. Name the columns.`,
    ).toBe(false)
  })

  it('names the three columns a star would have hidden', () => {
    const { statement } = lastViewDefinition()
    for (const column of COLUMNS_WITH_A_HISTORY) {
      expect(statement).toContain(column)
    }
  })
})
