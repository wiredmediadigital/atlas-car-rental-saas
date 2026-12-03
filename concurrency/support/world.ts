/**
 * One disposable PostgreSQL, shared by every concurrency test in a run.
 *
 * Standing it up costs roughly a minute and a half — a container, then 162
 * migrations — so it is paid once per run rather than once per file.
 *
 * Everything here hands out *independent* connections. That is the whole point:
 * `supabase/tests/` runs on PGlite, which is single-connection and therefore
 * cannot watch two sessions contend. Directive §23 asks for the real thing.
 */
import pg from 'pg'

import {
  migrationFiles,
  replayMigrations,
  startDisposablePostgres,
  waitUntilBlocked,
  type DisposablePostgres,
} from '../../scripts/qa/pg-harness.mjs'

export interface Session {
  client: pg.Client
  /** The server-side backend id, so another session can watch this one block. */
  pid: number
  /** Runs as a signed-in user at the given assurance level. */
  asUser(userId: string, aal?: 'aal1' | 'aal2'): Promise<void>
  /** Runs as the service role. */
  asService(): Promise<void>
  /** Drops back to an unauthenticated connection. */
  reset(): Promise<void>
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  end(): Promise<void>
}

export interface World {
  connectionString: string
  migrationsApplied: number
  open(): Promise<Session>
  /** Waits until `pid` is genuinely waiting on a lock. Never sleeps blindly. */
  waitUntilBlocked(watcher: Session, pid: number): Promise<{ wait_event_type: string }>
  stop(): Promise<void>
}

export async function startWorld(): Promise<World> {
  const db: DisposablePostgres = await startDisposablePostgres({ label: 'concurrency' })
  const sessions: Session[] = []

  try {
    const files = migrationFiles()
    const migrationsApplied = await replayMigrations(db.containerName, { files })

    const open = async (): Promise<Session> => {
      const client = new pg.Client({ connectionString: db.connectionString })
      await client.connect()
      const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
      const pid = rows[0]!.pid

      const session: Session = {
        client,
        pid,
        async asUser(userId, aal = 'aal2') {
          // The same impersonation the PGlite suite uses, so a result here
          // means the same thing a result there does.
          await client.query(`set request.jwt.claim.sub = '${userId}'`)
          await client.query(`set request.jwt.claims = '{"aal":"${aal}"}'`)
          await client.query('set role authenticated')
        },
        async asService() {
          await client.query('reset request.jwt.claims')
          await client.query('set role service_role')
        },
        async reset() {
          await client.query('reset role')
          await client.query('reset request.jwt.claim.sub')
          await client.query('reset request.jwt.claims')
        },
        async query<T>(sql: string, params: unknown[] = []) {
          const result = await client.query(sql, params)
          return result.rows as T[]
        },
        async end() {
          await client.end()
        },
      }
      sessions.push(session)
      return session
    }

    return {
      connectionString: db.connectionString,
      migrationsApplied,
      open,
      waitUntilBlocked: (watcher, pid) => waitUntilBlocked(watcher.client, pid),
      async stop() {
        for (const session of sessions) await session.end().catch(() => undefined)
        await db.stop()
      },
    }
  } catch (error) {
    // A container must never outlive a failed setup.
    await db.stop()
    throw error
  }
}

/** An owner, an agency, a vehicle, a customer and a rental to contend over. */
export interface Fixture {
  ownerId: string
  organizationId: string
  vehicleId: string
  customerId: string
  rentalId: string
}

export async function seedFixture(session: Session, label: string): Promise<Fixture> {
  await session.reset()

  const [owner] = await session.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data)
     values ($1, '{"full_name":"Harness Owner"}'::jsonb) returning id`,
    [`${label}-owner@concurrency.invalid`],
  )
  const ownerId = owner!.id

  // The agency is created through the application's own entry point rather
  // than by inserting rows, so settings, membership and defaults are whatever
  // the product actually produces.
  await session.asUser(ownerId)
  const [org] = await session.query<{ id: string }>(
    `select id from public.create_organization($1, 'US', 'USD', 'UTC', 'en')`,
    [`Harness ${label}`],
  )
  await session.reset()
  const organizationId = org!.id

  const [vehicle] = await session.query<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Harness', 'Contender', $2, 'USD', 5000) returning id`,
    [organizationId, `CNC-${label.toUpperCase()}`],
  )
  const [customer] = await session.query<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Concurrency', 'Customer') returning id`,
    [organizationId],
  )
  const [rental] = await session.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, '2029-03-01T09:00:00Z', '2029-03-04T09:00:00Z', 'USD', 'reserved',
             0, 0, 5000)
     returning id`,
    [organizationId, vehicle!.id, customer!.id],
  )

  return {
    ownerId,
    organizationId,
    vehicleId: vehicle!.id,
    customerId: customer!.id,
    rentalId: rental!.id,
  }
}
