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
  /**
   * What the engine under these tests actually is, read from it rather than
   * assumed. Release D's certification requires PostgreSQL 17 and a
   * staging-equivalent collation, and an assertion that reads its own answer
   * out of the catalog is the only kind worth making about an environment.
   */
  engine: { serverVersion: string; majorVersion: number; collation: string; ctype: string }
  open(): Promise<Session>
  /** Waits until `pid` is genuinely waiting on a lock. Never sleeps blindly. */
  waitUntilBlocked(watcher: Session, pid: number): Promise<{ wait_event_type: string }>
  stop(): Promise<void>
}

export async function startWorld(files = migrationFiles()): Promise<World> {
  const db: DisposablePostgres = await startDisposablePostgres({ label: 'concurrency' })
  const sessions: Session[] = []

  try {
    const migrationsApplied = await replayMigrations(db.containerName, { files })

    const probe = new pg.Client({ connectionString: db.connectionString })
    await probe.connect()
    const { rows: engineRows } = await probe.query<{
      server_version: string
      collation: string
      ctype: string
    }>(
      `select current_setting('server_version') as server_version,
              datcollate as collation,
              datctype   as ctype
         from pg_database where datname = current_database()`,
    )
    await probe.end()
    const serverVersion = engineRows[0]!.server_version
    const majorVersion = Number.parseInt(serverVersion.split('.')[0] ?? '0', 10)
    const engine = {
      serverVersion,
      majorVersion,
      collation: engineRows[0]!.collation,
      ctype: engineRows[0]!.ctype,
    }

    /*
     * Fail here rather than let a suite report a pass obtained on the wrong
     * engine. `en_US.utf8` and `en_US.UTF-8` are the same locale spelled two
     * ways; `C` is not, and is the difference that once stopped a staging
     * apply halfway through.
     */
    if (majorVersion !== 17) {
      throw new Error(`Concurrency harness: PostgreSQL 17 is required, this is ${serverVersion}.`)
    }
    if (!/^en_US\.utf-?8$/i.test(engine.collation)) {
      throw new Error(
        `Concurrency harness: a staging-equivalent collation is required, this is ${engine.collation}.`,
      )
    }

    /*
     * The engine line, printed rather than merely held.
     *
     * A certification has to report the version, collation and ctype it
     * actually ran against -- not the ones the image is pinned to, which is a
     * statement about configuration rather than a measurement. This is the
     * only place that has read them out of the catalogue, so this is where
     * the evidence is produced.
     */
    // This line IS the evidence. A certification has to report the engine it
    // ran against, and stdout is where the run log and the CI artifact pick it
    // up. console.warn would file a measurement under "something went wrong".
    // eslint-disable-next-line no-console
    console.log(
      `Concurrency engine: PostgreSQL ${serverVersion} (major ${majorVersion}), ` +
        `collation ${engine.collation}, ctype ${engine.ctype}, ` +
        `${migrationsApplied} migrations replayed.`,
    )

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
      engine,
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

/**
 * Gives a fixture agency a live subscription, the way Pevvy's Stripe webhook
 * does.
 *
 * Without one, `app.billing_may_write` is false and every write is correctly
 * refused — which is right, and is tested elsewhere. A concurrency test about
 * numbering would otherwise be measuring the billing gate instead.
 */
export async function subscribeFixture(session: Session, organizationId: string): Promise<void> {
  await session.reset()
  await session.query(
    `select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`,
  )
  await session.query(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([
      {
        plan_key: 'standard',
        display_name: 'Standard',
        stripe_price_id: 'price_test_standard',
        currency: 'USD',
        amount_minor: 4900,
        interval: 'month',
        interval_count: 1,
        mode: 'test',
        sort_order: 0,
      },
    ]),
  ])
  await session.query(`select app.billing_claim_customer($1, $2, 'test', $3)`, [
    organizationId,
    `cus_test_${organizationId.slice(0, 8)}`,
    'billing@concurrency.invalid',
  ])
  await session.query(
    `select app.billing_apply_subscription(
       $1, $2, 'test', 'active'::public.stripe_subscription_status, 'price_test_standard',
       'USD', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $3
     )`,
    [
      `sub_test_${organizationId.slice(0, 8)}`,
      `cus_test_${organizationId.slice(0, 8)}`,
      `evt_${organizationId.slice(0, 8)}`,
    ],
  )
}

/** Puts a charge on a rental so there is something to invoice. */
export async function addCharge(
  session: Session,
  organizationId: string,
  rentalId: string,
  amountMinor: number,
): Promise<void> {
  await session.reset()
  await session.query(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,1)`,
    [organizationId, rentalId, amountMinor],
  )
  await session.query(`select app.recalculate_rental_totals($1)`, [rentalId])
}

/** Another rental in the same agency, so two sessions can invoice at once. */
export async function addRental(
  session: Session,
  fixture: Fixture,
  label: string,
): Promise<string> {
  await session.reset()
  const [rental] = await session.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'USD', 'reserved', 0, 0, 5000)
     returning id`,
    [
      fixture.organizationId,
      fixture.vehicleId,
      fixture.customerId,
      `2029-05-${label}T09:00:00Z`,
      `2029-05-${label}T18:00:00Z`,
    ],
  )
  return rental!.id
}
