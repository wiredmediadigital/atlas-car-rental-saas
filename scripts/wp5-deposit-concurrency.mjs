/**
 * WP5 — the deposit guards under genuinely concurrent sessions.
 *
 * The repository's ordinary database tests run on PGlite, which is one
 * connection. Everything about a reservation that matters is about two
 * sessions arriving at once, and a single-connection harness cannot say
 * anything about that: a check that reads stale data and a check that holds a
 * lock look identical when nothing ever competes.
 *
 * So this starts a DISPOSABLE PostgreSQL in Docker, replays every migration
 * into it, and drives the scenarios from independent clients with the second
 * session deliberately started while the first is still inside its
 * transaction.
 *
 * LOCAL ONLY, ALWAYS. It refuses to run against any connection string it did
 * not create, and never reads the staging or production environment. Nothing
 * here touches a hosted project.
 *
 *   node scripts/wp5-deposit-concurrency.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import pg from 'pg'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS_DIR = path.join(ROOT, 'supabase/migrations')
const DOUBLES = path.join(ROOT, 'supabase/tests/support/supabase-doubles.sql')
const IMAGE = 'postgres:17'
const CONTAINER = `pevvy-wp5-concurrency-${randomUUID().slice(0, 8)}`
const PASSWORD = randomUUID()

/*
 * The negative control.
 *
 * With --without-remediation the replay stops short of 20261130100000, so the
 * same five scenarios run against the schema as it stands on staging today. A
 * scenario that passes both ways proves nothing about this migration, and
 * running it the other way round is the only way to know which is which.
 */
const REMEDIATION = '20261130100000_deposit_release_settlement_integrity.sql'
const withoutRemediation = process.argv.includes('--without-remediation')

/*
 * A refusal rather than a precaution. These names appear nowhere else in this
 * file; the check exists so that a future edit which reaches for a hosted
 * connection string fails loudly instead of running a concurrency experiment
 * against somebody's data.
 */
for (const name of Object.keys(process.env)) {
  if (/^SUPABASE_.*_DB_URL$/.test(name)) delete process.env[name]
}

const results = []
let failures = 0

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  if (!ok) failures += 1
  process.stdout.write(
    `${ok ? '  PASS' : '  FAIL'}  ${name}\n${detail ? `        ${detail}\n` : ''}`,
  )
}

function docker(args, options = {}) {
  return execFileSync('docker', args, { encoding: 'utf8', ...options }).trim()
}

async function startPostgres() {
  process.stdout.write(`Starting a disposable ${IMAGE} as ${CONTAINER}\n`)
  docker([
    'run',
    '-d',
    '--name',
    CONTAINER,
    '-e',
    `POSTGRES_PASSWORD=${PASSWORD}`,
    '-e',
    'POSTGRES_DB=pevvy',
    '-p',
    '0:5432',
    IMAGE,
  ])

  const mapping = docker(['port', CONTAINER, '5432/tcp'])
  const port = Number(mapping.split(':').pop())
  const connectionString = `postgresql://postgres:${PASSWORD}@127.0.0.1:${port}/pevvy`

  /*
   * pg_isready on its own is not enough, and the way it is not enough is
   * exactly the kind of thing this script exists to catch elsewhere: the
   * official image starts a TEMPORARY server to run its initialisation, which
   * answers pg_isready, then shuts it down and starts the real one. A client
   * that connects in that window is dropped mid-session with "connection
   * terminated unexpectedly".
   *
   * So the init marker comes first, and only then readiness.
   */
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const logs = spawnSync('docker', ['logs', CONTAINER], { encoding: 'utf8' })
    const output = `${logs.stdout ?? ''}${logs.stderr ?? ''}`
    if (output.includes('PostgreSQL init process complete')) {
      const probe = spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-U', 'postgres'], {
        encoding: 'utf8',
      })
      if (probe.status === 0) return { connectionString, port }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  throw new Error('PostgreSQL did not finish initialising.')
}

function stopPostgres() {
  try {
    docker(['rm', '-f', CONTAINER], { stdio: 'ignore' })
  } catch {
    /* The container is gone, which is the outcome this wanted. */
  }
}

async function connect(connectionString, applicationName) {
  const client = new pg.Client({ connectionString, application_name: applicationName })
  await client.connect()
  return client
}

async function applySchema(client) {
  await client.query(readFileSync(DOUBLES, 'utf8'))
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .filter((file) => !(withoutRemediation && file === REMEDIATION))
    .sort()
  for (const file of files) {
    try {
      await client.query(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))
    } catch (error) {
      throw new Error(`${file}: ${error.message}`)
    }
  }
  process.stdout.write(
    `Replayed ${files.length} migrations${withoutRemediation ? ' (WITHOUT 20261130100000)' : ''}\n`,
  )
}

/** The acceptance shape: one agency, one manager, one rental with a deposit. */
async function seed(client) {
  const [owner] = (
    await client.query(
      `insert into auth.users (email, raw_user_meta_data)
       values ('owner@concurrency.test',
               '{"full_name":"Concurrency Owner","organization_name":"Concurrency Agency","default_currency":"EUR"}'::jsonb)
       returning id`,
    )
  ).rows
  const [membership] = (
    await client.query(
      `select organization_id from public.organization_members where user_id = $1`,
      [owner.id],
    )
  ).rows
  const organizationId = membership.organization_id

  const [customer] = (
    await client.query(
      `insert into public.customers (organization_id, first_name, last_name, email)
       values ($1, 'Con', 'Current', 'con@current.test') returning id`,
      [organizationId],
    )
  ).rows

  const [vehicle] = (
    await client.query(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Test', 'Concurrency', 'CON-0001', 'EUR', 5000) returning id`,
      [organizationId],
    )
  ).rows

  return { ownerId: owner.id, organizationId, customerId: customer.id, vehicleId: vehicle.id }
}

let rentalSeq = 0

async function freshRental(client, fixture, { deposit = 20_000, collect = 20_000 } = {}) {
  rentalSeq += 1
  const starts = new Date(Date.UTC(2034, 0, 1 + rentalSeq * 5, 9)).toISOString()
  const ends = new Date(Date.UTC(2034, 0, 3 + rentalSeq * 5, 9)).toISOString()

  const [rental] = (
    await client.query(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          deposit_minor, tax_rate_bps, daily_rate_minor)
       values ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'EUR', 'reserved', $6, 0, 5000)
       returning id`,
      [fixture.organizationId, fixture.vehicleId, fixture.customerId, starts, ends, deposit],
    )
  ).rows

  if (collect > 0) {
    await asUser(client, fixture.ownerId, async () => {
      await client.query(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
        rental.id,
        collect,
      ])
    })
  }
  return rental.id
}

/** The position a signed-in member occupies: the authenticated role, with a uid. */
async function asUser(client, userId, fn) {
  await client.query(`set request.jwt.claim.sub = '${userId}'`)
  await client.query(`set request.jwt.claims = '{"aal":"aal2"}'`)
  await client.query(`set role authenticated`)
  try {
    return await fn()
  } finally {
    await client.query('reset role')
  }
}

const position = async (client, rentalId) =>
  (await client.query(`select * from app.rental_deposit_position($1)`, [rentalId])).rows[0]

const refundCount = async (client, rentalId) =>
  Number(
    (
      await client.query(
        `select count(*) from public.payments
          where rental_id = $1 and direction = 'outbound' and purpose = 'deposit'
            and voided_at is null and deposit_transfer_id is null`,
        [rentalId],
      )
    ).rows[0].count,
  )

/**
 * Two sessions, and the second one starts while the first still holds its
 * transaction open. Returns both outcomes without throwing, because which one
 * loses is the thing being measured.
 */
async function race(first, second) {
  const settle = async (fn) => {
    try {
      return { ok: true, value: await fn() }
    } catch (error) {
      return { ok: false, error: error.message }
    }
  }
  const a = settle(first)
  await new Promise((resolve) => setTimeout(resolve, 150))
  const b = settle(second)
  return { first: await a, second: await b }
}

async function main() {
  const { connectionString } = await startPostgres()
  const admin = await connect(connectionString, 'pevvy-wp5-setup')
  const sessionA = await connect(connectionString, 'pevvy-wp5-session-a')
  const sessionB = await connect(connectionString, 'pevvy-wp5-session-b')

  try {
    await applySchema(admin)
    const fixture = await seed(admin)
    process.stdout.write('\nIndependent-session scenarios\n')

    // -- 1. Two ordinary refunds for the whole balance, at the same time ------
    {
      const rental = await freshRental(admin, fixture)
      const refund = (client) => async () => {
        await client.query('begin')
        await asUser(client, fixture.ownerId, async () => {
          await client.query(
            `select public.rental_record_payment($1, 20000, 'outbound', 'deposit')`,
            [rental],
          )
        })
        await new Promise((resolve) => setTimeout(resolve, 400))
        await client.query('commit')
      }
      const outcome = await race(refund(sessionA), refund(sessionB))
      for (const client of [sessionA, sessionB]) {
        await client.query('rollback').catch(() => undefined)
      }

      const after = await position(admin, rental)
      const won = [outcome.first, outcome.second].filter((r) => r.ok).length
      record(
        'concurrent ordinary refunds cannot overconsume the held balance',
        won === 1 && Number(after.refunded_minor) === 20_000 && Number(after.held_minor) === 0,
        `winners=${won} refunded=${after.refunded_minor} held=${after.held_minor}`,
      )
    }

    // -- 2. An ordinary refund racing an authorized settlement ---------------
    {
      const rental = await freshRental(admin, fixture)
      const [release] = (
        await admin.query(
          `select id from public.rental_authorize_deposit_release($1, 20000, 'Agreed')`,
          [rental],
        )
      ).rows

      const settle = async () => {
        await sessionA.query('begin')
        await asUser(sessionA, fixture.ownerId, async () => {
          await sessionA.query(`select public.rental_settle_deposit_release($1, 'cash')`, [
            release.id,
          ])
        })
        await new Promise((resolve) => setTimeout(resolve, 400))
        await sessionA.query('commit')
      }
      const refund = async () => {
        await sessionB.query('begin')
        await asUser(sessionB, fixture.ownerId, async () => {
          await sessionB.query(
            `select public.rental_record_payment($1, 20000, 'outbound', 'deposit')`,
            [rental],
          )
        })
        await sessionB.query('commit')
      }

      const outcome = await race(settle, refund)
      for (const client of [sessionA, sessionB]) {
        await client.query('rollback').catch(() => undefined)
      }

      const after = await position(admin, rental)
      record(
        'a refund racing the settlement of the same funds is refused',
        outcome.first.ok &&
          !outcome.second.ok &&
          Number(after.refunded_minor) === 20_000 &&
          (await refundCount(admin, rental)) === 1,
        `settle=${outcome.first.ok ? 'committed' : outcome.first.error} refund=${
          outcome.second.ok ? 'COMMITTED' : 'refused'
        } refunded=${after.refunded_minor}`,
      )
    }

    // -- 3. An authorization racing an ordinary refund -----------------------
    {
      const rental = await freshRental(admin, fixture)

      const authorizeThenHold = async () => {
        await sessionA.query('begin')
        await asUser(sessionA, fixture.ownerId, async () => {
          await sessionA.query(
            `select public.rental_authorize_deposit_release($1, 20000, 'Agreed')`,
            [rental],
          )
        })
        await new Promise((resolve) => setTimeout(resolve, 400))
        await sessionA.query('commit')
      }
      const refund = async () => {
        await sessionB.query('begin')
        await asUser(sessionB, fixture.ownerId, async () => {
          await sessionB.query(
            `select public.rental_record_payment($1, 20000, 'outbound', 'deposit')`,
            [rental],
          )
        })
        await sessionB.query('commit')
      }

      const outcome = await race(authorizeThenHold, refund)
      for (const client of [sessionA, sessionB]) {
        await client.query('rollback').catch(() => undefined)
      }

      const after = await position(admin, rental)
      /*
       * The refund must see the authorization that committed first. Serializing
       * is the whole point: without the rental lock the refund reads a reserve
       * of zero that was already on its way to being 20000.
       */
      record(
        'a refund started during an authorization serializes behind it and is refused',
        outcome.first.ok && !outcome.second.ok && Number(after.release_pending_minor) === 20_000,
        `authorize=${outcome.first.ok ? 'committed' : outcome.first.error} refund=${
          outcome.second.ok ? 'COMMITTED' : 'refused'
        } reserved=${after.release_pending_minor}`,
      )
    }

    // -- 4. The same authorization settled twice at once ---------------------
    {
      const rental = await freshRental(admin, fixture)
      const [release] = (
        await admin.query(
          `select id from public.rental_authorize_deposit_release($1, 5000, 'Agreed')`,
          [rental],
        )
      ).rows

      const settle = (client) => async () => {
        await client.query('begin')
        await asUser(client, fixture.ownerId, async () => {
          await client.query(`select public.rental_settle_deposit_release($1, 'cash')`, [
            release.id,
          ])
        })
        await new Promise((resolve) => setTimeout(resolve, 400))
        await client.query('commit')
      }

      const outcome = await race(settle(sessionA), settle(sessionB))
      for (const client of [sessionA, sessionB]) {
        await client.query('rollback').catch(() => undefined)
      }

      const won = [outcome.first, outcome.second].filter((r) => r.ok).length
      const refunds = await refundCount(admin, rental)
      record(
        'the same authorization cannot be settled twice, and writes one refund',
        won === 1 && refunds === 1,
        `winners=${won} refunds=${refunds}`,
      )
    }

    // -- 5. Two direct client INSERTs of a deposit refund --------------------
    {
      const rental = await freshRental(admin, fixture)
      await admin.query(`select public.rental_authorize_deposit_release($1, 20000, 'Agreed')`, [
        rental,
      ])

      const directInsert = (client) => async () => {
        await client.query('begin')
        await asUser(client, fixture.ownerId, async () => {
          await client.query(
            `insert into public.payments
               (organization_id, rental_id, customer_id, direction, purpose, method,
                amount_minor, currency, paid_at)
             values ($1, $2, $3, 'outbound', 'deposit', 'cash', 20000, 'EUR', now())`,
            [fixture.organizationId, rental, fixture.customerId],
          )
        })
        await new Promise((resolve) => setTimeout(resolve, 400))
        await client.query('commit')
      }

      const outcome = await race(directInsert(sessionA), directInsert(sessionB))
      for (const client of [sessionA, sessionB]) {
        await client.query('rollback').catch(() => undefined)
      }

      const refunds = await refundCount(admin, rental)
      record(
        'a direct client INSERT cannot spend reserved funds, concurrently or at all',
        !outcome.first.ok && !outcome.second.ok && refunds === 0,
        `first=${outcome.first.ok ? 'COMMITTED' : 'refused'} second=${
          outcome.second.ok ? 'COMMITTED' : 'refused'
        } refunds=${refunds}`,
      )
    }

    process.stdout.write(`\n${results.length - failures}/${results.length} scenarios passed\n`)
  } finally {
    for (const client of [admin, sessionA, sessionB]) {
      await client.end().catch(() => undefined)
    }
    stopPostgres()
  }

  /*
   * Inverted for the control run. A scenario that still passes without the
   * migration is one it did not fix, and a control where everything passes
   * would mean the migration changed nothing worth testing.
   */
  if (withoutRemediation) {
    process.stdout.write(
      `\nControl: ${failures} of ${results.length} scenarios fail without 20261130100000.\n`,
    )
    process.exit(failures > 0 ? 0 : 1)
  }

  process.exit(failures === 0 ? 0 : 1)
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error.message}\n`)
  stopPostgres()
  process.exit(1)
})
