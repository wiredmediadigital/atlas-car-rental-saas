/**
 * A disposable real PostgreSQL, for concurrency tests PGlite cannot run.
 *
 * PGlite is single-connection. That is fine for schema and logic tests and it
 * is what `supabase/tests/` uses, but it means a lock test there can only
 * assert that `select … for update` appears in a function body — it can never
 * watch two sessions contend. Directive §23 asks for the real thing:
 * "real PostgreSQL with independent sessions", and explicitly refuses PGlite,
 * mocks and source inspection as substitutes.
 *
 * By default this starts a throwaway PostgreSQL in Docker. If Docker Desktop is
 * unavailable, a caller may supply a passwordless local test URL for a
 * separately initialized throwaway cluster; the harness creates and drops a
 * unique database for each test process. It replays every migration and hands
 * out independent connections. It is destructive by design and
 * `scripts/qa/pg-target.mjs` keeps it on this machine.
 *
 * Coordination is deterministic: `waitUntilBlocked` watches `pg_stat_activity`
 * for a backend that is genuinely waiting on a lock, rather than sleeping and
 * hoping. A test that sleeps is a test that passes on a fast machine.
 */
import { execFile, spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { assertLocalPostgres } from './pg-target.mjs'

const run = promisify(execFile)
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
/** The same doubles the PGlite suite applies, so both replay identically. */
const DOUBLES = join(ROOT, 'supabase', 'tests', 'support', 'supabase-doubles.sql')

/** The image to run. Pinned major so a host upgrade cannot silently change behaviour. */
export const POSTGRES_IMAGE = process.env.PEVVY_PG_IMAGE ?? 'postgres:17'

/**
 * The collation the cluster is initialised with, stated rather than inherited.
 *
 * It matters, and this programme has the scar: `order by` uses the database's
 * collation, PGlite sorts like C, and a Supabase database sorts like
 * `en_US.UTF-8` -- where the underscore is ignored at the primary level. A
 * migration that sorted an array and compared it with a literal applied
 * cleanly in PGlite and refused on real PostgreSQL, at migration 248 of 253,
 * halfway through a staging apply.
 *
 * The image already defaults to this. Passing it explicitly means a future
 * base-image change cannot move it quietly, and `assertStagingEquivalent`
 * below means a mismatch is a failure rather than a surprise months later.
 */
export const POSTGRES_LOCALE = process.env.PEVVY_PG_LOCALE ?? 'en_US.UTF-8'

/** How long to wait for the server to accept connections before giving up. */
const READY_TIMEOUT_MS = 90_000

/** How long to wait for a backend to show as blocked before calling it a failure. */
const BLOCKED_TIMEOUT_MS = 15_000

/** A TCP port nothing is listening on, asked of the OS rather than guessed. */
async function freePort() {
  return new Promise((ok, fail) => {
    const server = createServer()
    server.on('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => ok(port))
    })
  })
}

/** Every migration file, in the order the ledger applies them. */
export function migrationFiles(directory = MIGRATIONS) {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => join(directory, name))
}

/**
 * How a disposable container is removed, and why `--volumes` is on it.
 *
 * ID-07. Every container this harness starts is given an ANONYMOUS volume by
 * the `postgres` image, for `/var/lib/postgresql/data`. `docker rm --force`
 * removes the container and leaves that volume behind, so a full concurrency
 * run left one orphan per test file -- fourteen of them, about 1 GB, on
 * 2026-12-29 -- and three cleanups have now been done by hand for what the
 * harness should do itself.
 *
 * `--volumes` IS NARROW AND IS THE WHOLE FIX. On `docker rm` it removes only
 * the anonymous volumes created with THIS container. It cannot touch a named
 * volume, a volume another container references, or anything the harness did
 * not create: Docker refuses to remove a named volume this way at all. There
 * is no prune here, no filter, and nothing that reaches beyond the container
 * being removed -- which matters, because this machine holds hundreds of
 * unrelated volumes that are not this harness's business.
 *
 * Exported so the argument list can be asserted without starting Docker. The
 * empirical half is the volume count across a certification run.
 */
export function containerRemovalArgs(name) {
  return ['rm', '--force', '--volumes', name]
}

/**
 * Starts a disposable PostgreSQL and returns how to reach it and how to stop it.
 *
 * Docker containers are named for the process and removed with `--rm`. In
 * local URL mode, the caller owns the throwaway cluster while the harness owns
 * and removes its unique database.
 */
export async function startDisposablePostgres({ label = 'concurrency' } = {}) {
  // A caller may provide a separately initialized, passwordless local cluster
  // when Docker Desktop is unavailable. The harness creates a new database in
  // that cluster. Never accept hosted URLs or embed a password in this path.
  const localTestUrl = process.env.PEVVY_PG_TEST_URL
  if (localTestUrl) {
    const connectionString = assertLocalPostgres(localTestUrl)
    const parsed = new URL(connectionString)
    if (parsed.password) {
      throw new Error('PEVVY_PG_TEST_URL must not contain a password.')
    }
    const port = Number(parsed.port || 5432)
    const maintenanceDatabase = decodeURIComponent(parsed.pathname.slice(1))
    const username = decodeURIComponent(parsed.username || 'postgres')
    const databaseName = `pevvy_${String(label).replace(/[^a-z0-9_]/gi, '_')}_${process.pid}_${Date.now()}`
    const adminArgs = ['-h', parsed.hostname, '-p', String(port), '-U', username]
    await run('createdb', [...adminArgs, `--maintenance-db=${maintenanceDatabase}`, databaseName])
    const isolatedUrl = new URL(connectionString)
    isolatedUrl.pathname = `/${databaseName}`
    await psql(isolatedUrl.toString(), 'select 1;')
    return {
      connectionString: isolatedUrl.toString(),
      containerName: isolatedUrl.toString(),
      port,
      async stop() {
        await run('dropdb', [
          ...adminArgs,
          `--maintenance-db=${maintenanceDatabase}`,
          '--if-exists',
          databaseName,
        ])
      },
    }
  }

  const port = await freePort()
  const name = `pevvy-${label}-${process.pid}-${port}`
  const password = 'harness-only-not-a-secret'

  await run('docker', [
    'run',
    '--rm',
    '--detach',
    '--name',
    name,
    '--publish',
    `127.0.0.1:${port}:5432`,
    '--env',
    `POSTGRES_PASSWORD=${password}`,
    '--env',
    'POSTGRES_DB=pevvy',
    '--env',
    `LANG=${POSTGRES_LOCALE}`,
    '--env',
    `POSTGRES_INITDB_ARGS=--locale=${POSTGRES_LOCALE}`,
    // Durability is pointless for a database that is destroyed at the end, and
    // fsync dominates the runtime of a migration replay.
    POSTGRES_IMAGE,
    '-c',
    'fsync=off',
    '-c',
    'full_page_writes=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'max_connections=50',
  ])

  const connectionString = `postgres://postgres:${password}@127.0.0.1:${port}/pevvy`
  assertLocalPostgres(connectionString)

  const stop = async () => {
    try {
      await run('docker', containerRemovalArgs(name))
    } catch {
      // Already gone, which is the outcome we wanted.
    }
  }

  try {
    await waitForReady(name)
  } catch (error) {
    await stop()
    throw error
  }
  return { connectionString, containerName: name, port, stop }
}

/**
 * Waits for the server that will still be there afterwards.
 *
 * THE FLAKE THIS FIXES, which cost two of four concurrency suites on a loaded
 * machine. The official postgres image runs initdb and then starts a
 * TEMPORARY server, on the socket only, so the entrypoint can create the
 * database and run any init scripts. It shuts that server down and starts the
 * real one. `pg_isready` cannot tell the two apart: it answers "accepting
 * connections" for the temporary one, this function returned, the migration
 * replay connected — and then the temporary server stopped underneath it,
 * which surfaced as "connection to server on socket ... failed: No such file
 * or directory" from the very first statement.
 *
 * It is a race, so it looked like load-related flakiness and it was not: it is
 * a question asked of the wrong server. The entrypoint announces the handover
 * in one line, so this waits for that line and only then asks pg_isready.
 */
async function waitForReady(containerName) {
  const deadline = Date.now() + READY_TIMEOUT_MS
  let last = 'never ran'

  // 1. The entrypoint's own handover line. Printed once initdb and the init
  // scripts are done and the temporary server has been stopped.
  while (Date.now() < deadline) {
    try {
      const { stdout, stderr } = await run('docker', ['logs', containerName], {
        maxBuffer: 10 * 1024 * 1024,
      })
      if (/PostgreSQL init process complete/.test(stdout + stderr)) break
      last = 'the entrypoint has not finished initialising'
    } catch (error) {
      last = error.stderr?.trim() || error.message
    }
    await new Promise((ok) => setTimeout(ok, 250))
  }

  // 2. And only now, the real server. Over TCP rather than the socket: the
  // socket is what the temporary server used, and the tests connect over TCP.
  while (Date.now() < deadline) {
    try {
      await run('docker', [
        'exec',
        containerName,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'postgres',
        '-d',
        'pevvy',
      ])
      return
    } catch (error) {
      last = error.stdout?.trim() || error.message
      await new Promise((ok) => setTimeout(ok, 250))
    }
  }

  throw new Error(
    `PostgreSQL in ${containerName} did not accept connections within ${READY_TIMEOUT_MS}ms (${last}).`,
  )
}

/**
 * Applies every migration in order, each in its own transaction, through psql
 * inside the container — the same path `supabase db push` uses, rather than a
 * driver that might tolerate something the server would not.
 *
 * Returns the number applied. Throws naming the first file that failed, because
 * "migration 134 failed" is a diagnosis and "replay failed" is not.
 */
export async function replayMigrations(containerName, { files = migrationFiles() } = {}) {
  // A bare PostgreSQL has no `extensions` schema, no anon/authenticated/
  // service_role, and no auth or storage. Supabase provides those, and
  // `supabase/tests/support/supabase-doubles.sql` is the repository's existing
  // stand-in for them. Reused here rather than reinvented, so this harness and
  // the PGlite suite replay the same chain onto the same foundation.
  try {
    await psql(containerName, readFileSync(DOUBLES, 'utf8'))
  } catch (error) {
    throw new Error(`Supabase doubles failed to apply: ${error.stderr?.trim() || error.message}`)
  }

  for (const [index, file] of files.entries()) {
    const sql = readFileSync(file, 'utf8')
    try {
      await psql(containerName, sql)
    } catch (error) {
      throw new Error(
        `Migration ${index + 1} of ${files.length} failed (${file.split(/[\\/]/).pop()}): ` +
          `${error.stderr?.trim() || error.message}`,
      )
    }
  }
  return files.length
}

/** Runs SQL inside the container, with the statement text on stdin. */
function psql(containerName, sql) {
  let command = 'docker'
  let args = [
    'exec',
    '--interactive',
    containerName,
    'psql',
    '-U',
    'postgres',
    '-d',
    'pevvy',
    '--quiet',
    '--no-psqlrc',
    '-v',
    'ON_ERROR_STOP=1',
    '-f',
    '-',
  ]
  if (containerName.startsWith('postgres://') || containerName.startsWith('postgresql://')) {
    const parsed = new URL(containerName)
    command = 'psql'
    args = [
      '-h',
      parsed.hostname,
      '-p',
      parsed.port || '5432',
      '-U',
      decodeURIComponent(parsed.username || 'postgres'),
      '-d',
      decodeURIComponent(parsed.pathname.slice(1)),
      '--quiet',
      '--no-psqlrc',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      '-',
    ]
  }
  return new Promise((ok, fail) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let stderr = ''
    let stdout = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', fail)
    child.on('close', (code) =>
      code === 0
        ? ok(stdout)
        : fail(Object.assign(new Error(`psql exited ${code}`), { stderr, stdout })),
    )
    child.stdin.end(sql)
  })
}

export { psql }

/**
 * Waits until `backendPid` is genuinely waiting on a lock, and returns what it
 * is waiting for.
 *
 * This is what makes a contention test deterministic. Without it a test sleeps,
 * and a sleep long enough to be reliable is long enough to be slow, while a
 * sleep short enough to be quick passes for the wrong reason on a fast machine.
 */
export async function waitUntilBlocked(
  client,
  backendPid,
  { timeoutMs = BLOCKED_TIMEOUT_MS } = {},
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { rows } = await client.query(
      `select wait_event_type, wait_event, state, left(query, 80) as query
         from pg_stat_activity
        where pid = $1`,
      [backendPid],
    )
    const row = rows[0]
    if (row && row.wait_event_type === 'Lock') return row
    await new Promise((ok) => setTimeout(ok, 20))
  }
  throw new Error(
    `Backend ${backendPid} never blocked on a lock within ${timeoutMs}ms. ` +
      'Either the lock being tested is not taken, or it is not the lock the test thinks it is.',
  )
}

/** True once `backendPid` is no longer waiting on a lock. */
export async function waitUntilUnblocked(
  client,
  backendPid,
  { timeoutMs = BLOCKED_TIMEOUT_MS } = {},
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { rows } = await client.query(
      `select wait_event_type from pg_stat_activity where pid = $1`,
      [backendPid],
    )
    if (!rows[0] || rows[0].wait_event_type !== 'Lock') return true
    await new Promise((ok) => setTimeout(ok, 20))
  }
  throw new Error(`Backend ${backendPid} was still blocked after ${timeoutMs}ms.`)
}
