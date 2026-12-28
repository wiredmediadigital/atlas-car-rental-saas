/**
 * Executes the real migrations against a throwaway PostgreSQL instance so the
 * schema's security and integrity guarantees can be asserted, not assumed.
 *
 * PGlite is PostgreSQL compiled to WebAssembly — a genuine Postgres backend,
 * not a simulator — so exclusion constraints, RLS, triggers and generated
 * columns all behave exactly as they will in production.
 *
 * Two differences from a live Supabase project are worth keeping in mind when
 * reading a passing run:
 *   - `auth` and `storage` are test doubles (see supabase-doubles.sql).
 *   - PGlite tracks a newer PostgreSQL major than Supabase currently runs.
 * Neither affects the semantics exercised here.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
// Invitation tokens come from pgcrypto's CSPRNG, so the extension has to be
// genuinely present here — a stub would make the entropy of a bearer secret
// something the tests never look at.
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'

const here = path.dirname(fileURLToPath(import.meta.url))
const supabaseDir = path.resolve(here, '../..')

export const MIGRATIONS_DIR = path.join(supabaseDir, 'migrations')
const DOUBLES_PATH = path.join(supabaseDir, 'tests/support/supabase-doubles.sql')

export type QueryResult<T> = { rows: T[] }

/** Every migration up to and including the one named, or all of them. */
export function migrationsUpTo(prefix: string | undefined): string[] {
  const all = migrationFiles()
  if (prefix === undefined) return all
  const index = all.findIndex((file) => file.startsWith(prefix))
  if (index === -1) {
    throw new Error(`No migration starts with ${prefix}; the upgrade boundary has moved.`)
  }
  return all.slice(0, index + 1)
}

/** Every migration file, in the order the Supabase CLI would apply them. */
export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort()
}

export interface CreateOptions {
  /**
   * Stop after the migration whose filename starts with this prefix.
   *
   * Every test in this suite replays the whole history onto an empty
   * database, which proves the END STATE is coherent and proves nothing about
   * the STEP. A release applied to a database that already holds rentals is
   * where the damage happens -- a default on a populated table, a backfill
   * reaching contracts somebody agreed to, a constraint the existing rows do
   * not satisfy. Stopping at a known ledger, seeding, and then calling
   * `applyMigrationsAfter` is how that step gets exercised.
   */
  readonly upTo?: string
}

export class TestDatabase {
  private constructor(private readonly db: PGlite) {}

  static async create(options: CreateOptions = {}): Promise<TestDatabase> {
    const db = await PGlite.create({ extensions: { btree_gist, pg_trgm, pgcrypto } })

    await db.exec(readFileSync(DOUBLES_PATH, 'utf8'))
    for (const file of migrationsUpTo(options.upTo)) {
      await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
    }

    return new TestDatabase(db)
  }

  /**
   * Applies every migration after the one named, in order.
   *
   * The counterpart to `create({ upTo })`. It refuses an unknown name rather
   * than applying everything or nothing: a prefix that stopped matching after
   * a rename would otherwise turn an upgrade test into a fresh-replay test
   * that still passed.
   */
  async applyMigrationsAfter(prefix: string): Promise<void> {
    const all = migrationFiles()
    const index = all.findIndex((file) => file.startsWith(prefix))
    if (index === -1) {
      throw new Error(`No migration starts with ${prefix}; the upgrade boundary has moved.`)
    }
    for (const file of all.slice(index + 1)) {
      await this.db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
    }
  }

  /** Runs SQL with the ambient superuser identity (RLS does not apply). */
  async sql<T = Record<string, unknown>>(query: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.db.query<T>(query, params)
    return result.rows
  }

  async exec(query: string): Promise<void> {
    await this.db.exec(query)
  }

  /**
   * Runs `fn` as the `authenticated` Postgres role with `auth.uid()` resolving
   * to `userId` — the same position a browser request occupies. RLS applies.
   *
   * `claims.aal` is the assurance level GoTrue stamps on the session. It
   * defaults to `'aal2'` — a session that has passed its second factor — so a
   * test that is not about assurance reads like the product's ordinary state.
   * Pass `null` for a session carrying no `aal` claim at all: the shape of a
   * token minted before MFA existed.
   */
  async asUser<T>(
    userId: string,
    fn: (db: TestDatabase) => Promise<T>,
    claims: { aal?: 'aal1' | 'aal2' | null } = {},
  ): Promise<T> {
    const aal = claims.aal === undefined ? 'aal2' : claims.aal
    const jwt = aal ? `set request.jwt.claims = '{"aal":"${aal}"}';` : ''
    await this.db.exec(`set request.jwt.claim.sub = '${userId}'; ${jwt} set role authenticated;`)
    try {
      return await fn(this)
    } finally {
      await this.db.exec(`reset role; reset request.jwt.claim.sub; reset request.jwt.claims;`)
    }
  }

  /**
   * Runs `fn` as `service_role` with auth.uid() resolving to `userId`.
   *
   * That role keeps its table grants and bypasses row-level security, so it is
   * where app.guard_membership_changes() is still the operative control now that
   * `authenticated` has no direct write path to organization_members at all. An
   * Edge Function that reached for the service key and skipped the Team
   * functions would land exactly here.
   */
  async asServiceRole<T>(userId: string, fn: (db: TestDatabase) => Promise<T>): Promise<T> {
    // No `aal` claim, deliberately: a service key is not a user session and the
    // JWT it carries has never had one.
    await this.db.exec(
      `set request.jwt.claim.sub = '${userId}'; reset request.jwt.claims; set role service_role;`,
    )
    try {
      return await fn(this)
    } finally {
      await this.db.exec(`reset role; reset request.jwt.claim.sub;`)
    }
  }

  /** Runs `fn` as the unauthenticated `anon` role. */
  async asAnon<T>(fn: (db: TestDatabase) => Promise<T>): Promise<T> {
    await this.db.exec(`reset request.jwt.claim.sub; reset request.jwt.claims; set role anon;`)
    try {
      return await fn(this)
    } finally {
      await this.db.exec(`reset role;`)
    }
  }

  /** Asserts that a statement is rejected, and returns the error message. */
  async expectRejection(run: () => Promise<unknown>, matcher?: RegExp): Promise<string> {
    let message: string | null = null
    try {
      await run()
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }

    if (message === null) {
      throw new Error('Expected the statement to be rejected, but it succeeded.')
    }
    if (matcher && !matcher.test(message)) {
      throw new Error(`Rejection message ${JSON.stringify(message)} did not match ${matcher}`)
    }
    return message
  }

  async close(): Promise<void> {
    await this.db.close()
  }
}

/** Normal on-time handover for legacy lifecycle tests with fixed future fixtures. */
type SqlSession = Pick<TestDatabase, 'sql'>

export async function checkOutAtAgreedStart(
  session: SqlSession,
  rentalId: string,
  odometer: number,
  fuelPercent: number | null = null,
  notes: string | null = null,
) {
  const [rental] = await session.sql<{ starts_at: string }>(
    `select starts_at::text from public.rentals where id = $1`,
    [rentalId],
  )
  if (!rental) throw new Error('Rental not found in the test fixture.')
  return session.sql(`select public.rental_check_out($1, $2, $3, $4, $5::timestamptz)`, [
    rentalId,
    odometer,
    fuelPercent,
    notes,
    rental.starts_at,
  ])
}

/** Existing lifecycle tests must commit extensions through the new server quote. */
export async function extendWithAuthoritativeQuote(
  session: SqlSession,
  rentalId: string,
  newEndsAt: string,
  chargeMinor = 0,
  description = 'Extension',
) {
  const [row] = await session.sql<{ quote: { quote_id: string } }>(
    `select public.rental_extension_preview($1, $2::timestamptz, $3, $4) as quote`,
    [rentalId, newEndsAt, chargeMinor, description],
  )
  if (!row) throw new Error('Extension preview returned no quote.')
  return session.sql(`select public.rental_extension_confirm($1)`, [row.quote.quote_id])
}

/** Early handover fixture that explicitly selects the keep-agreed-rate option. */
export async function earlyHandoverWithAuthoritativeQuote(
  session: SqlSession,
  rentalId: string,
  odometer: number,
) {
  const [quote] = await session.sql<{ preview: { quote_id: string } }>(
    `select public.rental_early_handover_preview(
       $1, clock_timestamp(), false, $2, null, 'Test early handover', false, null
     ) as preview`,
    [rentalId, odometer],
  )
  if (!quote) throw new Error('Early-handover preview returned no quote.')
  return session.sql(`select public.rental_early_handover_confirm($1)`, [quote.preview.quote_id])
}

export interface SeededAgency {
  userId: string
  organizationId: string
}

/**
 * Simulates a Supabase sign-up: GoTrue inserts into auth.users with the sign-up
 * metadata, and the on_auth_user_created trigger does the rest.
 */
export async function signUp(
  db: TestDatabase,
  options: {
    email: string
    fullName?: string
    organizationName?: string
    currency?: string
    timeZone?: string
    countryCode?: string
  },
): Promise<{ userId: string; organizationId: string | null }> {
  const metadata: Record<string, string> = {}
  if (options.fullName) metadata.full_name = options.fullName
  if (options.organizationName) metadata.organization_name = options.organizationName
  if (options.currency) metadata.default_currency = options.currency
  if (options.timeZone) metadata.time_zone = options.timeZone
  if (options.countryCode) metadata.country_code = options.countryCode

  const [user] = await db.sql<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [options.email, JSON.stringify(metadata)],
  )
  if (!user) throw new Error('Sign-up did not return a user.')

  const [membership] = await db.sql<{ organization_id: string }>(
    `select organization_id from public.organization_members where user_id = $1`,
    [user.id],
  )

  return { userId: user.id, organizationId: membership?.organization_id ?? null }
}

/** Adds an existing user to an organization with a given role. */
export async function addMember(
  db: TestDatabase,
  organizationId: string,
  userId: string,
  role: 'owner' | 'admin' | 'manager' | 'staff',
): Promise<void> {
  await db.sql(
    `insert into public.organization_members (organization_id, user_id, role) values ($1, $2, $3)`,
    [organizationId, userId, role],
  )
}

/**
 * Seeds a row the way a contract signed before the withdrawal exists.
 *
 * `20261205100100` refuses a NEW vehicle or rental on the two starting-charge
 * pricing models the owner withdrew. Records already on one are untouched and
 * stay fully editable — that is the historical compatibility guarantee, and it
 * is what the suites covering those models are now about.
 *
 * A test cannot create such a row through the product any more, and should not
 * be able to: that is the point of the guard. So it is seeded the only way one
 * can now come into existence, which is to have existed before the guard did.
 * Suspending the trigger for the insert and restoring it in a `finally` says
 * exactly that, and keeps the arithmetic those agreements depend on covered.
 *
 * Never use this to seed a row a current workflow is supposed to produce. If a
 * test needs it for anything but a starting-charge model, the guard is telling
 * it something true.
 */
export async function withHistoricalPricing<T>(
  db: TestDatabase,
  work: () => Promise<T>,
): Promise<T> {
  await db.sql(`alter table public.vehicles disable trigger vehicles_guard_withdrawn_pricing`)
  await db.sql(`alter table public.rentals disable trigger rentals_guard_withdrawn_pricing`)
  try {
    return await work()
  } finally {
    await db.sql(`alter table public.vehicles enable trigger vehicles_guard_withdrawn_pricing`)
    await db.sql(`alter table public.rentals enable trigger rentals_guard_withdrawn_pricing`)
  }
}

/**
 * Moves an agency's distance unit the way history could, and the product no
 * longer can.
 *
 * `20270125100000` refuses a change to `organization_settings.distance_unit`
 * once the agency has a reading that carries no unit of its own -- an odometer,
 * a service threshold, a cost recorded against one -- because relabelling those
 * would silently restate the fleet.
 *
 * An agency whose unit differs from a rental it already agreed can therefore
 * only have got there before the guard existed, or before it had any readings.
 * That divergence is still real, still has to keep working, and can no longer
 * be produced through the product -- which is exactly the shape
 * `withHistoricalPricing` exists for. Suspending the trigger for the update and
 * restoring it in a `finally` says so, and keeps the snapshot behaviour covered.
 */
export async function withHistoricalDistanceUnit<T>(
  db: TestDatabase,
  organizationId: string,
  unit: 'km' | 'mi',
  work: () => Promise<T>,
): Promise<T> {
  const [before] = await db.sql<{ distance_unit: string }>(
    `select distance_unit from public.organization_settings where organization_id = $1`,
    [organizationId],
  )
  const trigger = 'organization_settings_guard_distance_unit'
  await db.sql(`alter table public.organization_settings disable trigger ${trigger}`)
  try {
    await db.sql(
      `update public.organization_settings set distance_unit = $2 where organization_id = $1`,
      [organizationId, unit],
    )
    return await work()
  } finally {
    // Restored inside the suspension: the agency has readings, so putting the
    // unit back is a change the guard would refuse just as firmly.
    await db.sql(
      `update public.organization_settings set distance_unit = $2 where organization_id = $1`,
      [organizationId, before!.distance_unit],
    )
    await db.sql(`alter table public.organization_settings enable trigger ${trigger}`)
  }
}

/** The two pricing models withdrawn from new configuration on 2026-12-05. */
export function isWithdrawnPricingModel(model: string): boolean {
  return model === 'base_distance' || model === 'base_included'
}
