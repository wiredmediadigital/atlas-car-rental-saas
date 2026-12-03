/**
 * Which deployment the browser tests are allowed to run against.
 *
 * Browser tests sign in, create records and move money in the application's own
 * terms. Pointed at production they would do all of that to a real agency's
 * real books. So the target is not a convention, it is a check: the only
 * accepted origins are the approved staging frontend and a local dev server,
 * and anything production-shaped is refused by name rather than by omission.
 *
 * It lives here, beside the TOTP generator, rather than in `e2e/`, so the
 * canonical test chain covers it. A guard against touching production that is
 * only exercised when someone runs the browser suite is not much of a guard.
 */

/** The approved staging frontend. */
export const STAGING_ORIGIN = 'https://quantum-lavenderblush-buffalo-97.hostingersite.com'

/** The production frontend. Never a target. */
export const PRODUCTION_ORIGIN = 'https://pevvy.io'

/** The production Supabase project. Never referenced by anything served to a browser. */
export const PRODUCTION_PROJECT = 'ysnumxtzcgzyabrghxwq'

/** The approved staging Supabase project. */
export const STAGING_PROJECT = 'yeklucfthspvejlkffln'

/** Hosts a local development server may legitimately run on. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/**
 * The origin to test, from `PEVVY_E2E_BASE_URL` or the approved staging
 * default. Throws rather than returning anything it is not certain of: a
 * browser suite that silently retargets is worse than one that will not start.
 */
export function resolveBaseUrl(env = process.env) {
  const raw = String(env.PEVVY_E2E_BASE_URL ?? STAGING_ORIGIN).trim()

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`PEVVY_E2E_BASE_URL is not a URL: ${raw}`)
  }

  const origin = url.origin
  const host = url.hostname.toLowerCase()

  if (origin === PRODUCTION_ORIGIN || host === 'pevvy.io' || host.endsWith('.pevvy.io')) {
    throw new Error(
      `Refusing to run browser tests against production (${origin}). ` +
        'These tests sign in and write records. Production is out of scope for this program.',
    )
  }
  if (raw.includes(PRODUCTION_PROJECT)) {
    throw new Error(
      `Refusing to run browser tests against the production project (${PRODUCTION_PROJECT}).`,
    )
  }
  if (origin === STAGING_ORIGIN) return origin
  if (LOCAL_HOSTS.has(host)) return origin

  throw new Error(
    `PEVVY_E2E_BASE_URL is neither the approved staging frontend nor a local dev server: ${origin}. ` +
      `Approved: ${STAGING_ORIGIN}, or localhost.`,
  )
}

/**
 * The viewports directive §20 names, smallest first. A run covers all of them;
 * a screenshot of one proves nothing about the others.
 */
export const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '375x812', width: 375, height: 812 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '820x1180', width: 820, height: 1180 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1180x820', width: 1180, height: 820 },
  { name: '1024x1366', width: 1024, height: 1366 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
]
