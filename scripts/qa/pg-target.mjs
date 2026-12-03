/**
 * Which PostgreSQL the concurrency harness is allowed to connect to.
 *
 * The harness exists to create real lock contention, deadlocks and rolled-back
 * transactions. Pointed at a hosted database it would do that to real data.
 * It is also destructive by design: it drops and recreates schemas between
 * runs. So the target is a check, not a convention — only a database on this
 * machine is accepted, and anything hosted is refused by name.
 *
 * Kept beside the browser-target guard, and tested in the canonical chain for
 * the same reason: a guard exercised only when somebody runs the suite it
 * guards is not much of a guard.
 */

/** The authorized staging project. Never a concurrency target. */
export const STAGING_PROJECT = 'yeklucfthspvejlkffln'

/** The production project. Never a target of anything. */
export const PRODUCTION_PROJECT = 'ysnumxtzcgzyabrghxwq'

/** Hostnames that are this machine. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'])

/**
 * Returns the connection string when it names a database on this machine, and
 * throws otherwise. Never returns something it is unsure about: a concurrency
 * harness that silently retargets would be destructive against live data.
 */
export function assertLocalPostgres(connectionString) {
  const raw = String(connectionString ?? '').trim()
  if (raw === '') throw new Error('No PostgreSQL connection string was given.')

  if (raw.includes(PRODUCTION_PROJECT)) {
    throw new Error(
      `Refusing to run the concurrency harness against the production project (${PRODUCTION_PROJECT}).`,
    )
  }
  if (raw.includes(STAGING_PROJECT)) {
    throw new Error(
      `Refusing to run the concurrency harness against hosted staging (${STAGING_PROJECT}). ` +
        'It creates real contention and drops schemas. Use a disposable local database.',
    )
  }
  if (raw.includes('.supabase.co') || raw.includes('supabase.com')) {
    throw new Error('Refusing to run the concurrency harness against a hosted Supabase database.')
  }

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`Not a PostgreSQL connection URL: ${raw.replace(/:[^:@/]*@/, ':***@')}`)
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(`Not a PostgreSQL connection URL: protocol ${url.protocol}`)
  }
  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(
      `The concurrency harness only runs against a database on this machine, not ${url.hostname}.`,
    )
  }
  return raw
}
