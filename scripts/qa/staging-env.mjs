/**
 * Where the QA provisioning tools are allowed to point, and what counts as a
 * usable privileged credential.
 *
 * These tools run with a service_role key. That key bypasses Row Level
 * Security completely, so the only thing standing between a mistyped variable
 * and the production tenant is this file. It therefore refuses anything it
 * cannot positively identify as staging, rather than allowing anything it
 * cannot positively identify as production.
 *
 * Nothing here ever puts a secret into an error message. A guard that leaks
 * the credential while refusing to use it has not helped anybody.
 */
import { readFileSync } from 'node:fs'

export const STAGING_PROJECT = 'yeklucfthspvejlkffln'
export const PRODUCTION_PROJECT = 'ysnumxtzcgzyabrghxwq'

/** Where each variable is expected to live, so a failure can say so. */
export const ENV_FILES = [
  'E:/pevvy-car-rental-saas-main/.env.staging.local',
  'E:/pevvy-master-integration/.env.staging.local',
]

export function parseEnvFile(text) {
  const out = {}
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const name = line.slice(0, eq).trim()
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, '$2')
    out[name] = value
  }
  return out
}

/**
 * Later files win, so the privileged key can be kept in a different file from
 * the connection details. An empty value never overwrites a real one — that
 * would turn a half-written file into a confusing failure further down.
 */
export function mergeEnvFiles(maps) {
  const out = {}
  for (const map of maps) {
    for (const [name, value] of Object.entries(map ?? {})) {
      if (value === undefined || value === '') continue
      out[name] = value
    }
  }
  return out
}

/** What a key says about itself. Shape only; never the key. */
export function serviceKeyClaims(key) {
  if (typeof key !== 'string' || key === '') return { shape: 'unknown', ref: null, role: null }
  if (key.startsWith('sb_secret_')) return { shape: 'sb_secret', ref: null, role: null }
  const parts = key.split('.')
  if (parts.length !== 3) return { shape: 'unknown', ref: null, role: null }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return { shape: 'jwt', ref: payload.ref ?? null, role: payload.role ?? null }
  } catch {
    return { shape: 'jwt', ref: null, role: null }
  }
}

function refuse(message) {
  throw new Error(`QA provisioning refused: ${message}`)
}

/**
 * Checks a raw variable map and returns the resolved, safe-to-log settings.
 * Throws rather than returning a partial result.
 */
export function assertStagingEnv(raw) {
  const projectRef = raw.SUPABASE_PROJECT_REF
  if (!projectRef) refuse('SUPABASE_PROJECT_REF is not set.')
  if (projectRef === PRODUCTION_PROJECT)
    refuse('SUPABASE_PROJECT_REF names the production project.')
  if (projectRef !== STAGING_PROJECT) {
    refuse(`SUPABASE_PROJECT_REF is "${projectRef}", which is not the staging project.`)
  }

  const dbUrl = raw.SUPABASE_STAGING_DB_URL
  if (!dbUrl) refuse('SUPABASE_STAGING_DB_URL is not set.')
  // Checked by substring, not by parsing: the password must never reach a message.
  if (dbUrl.includes(PRODUCTION_PROJECT))
    refuse('SUPABASE_STAGING_DB_URL points at the production project.')
  if (!dbUrl.includes(STAGING_PROJECT))
    refuse('SUPABASE_STAGING_DB_URL does not point at the staging project.')

  const serviceRoleKey = raw.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) {
    refuse(
      'SUPABASE_SERVICE_ROLE_KEY is not set. It belongs in .env.staging.local, which is not committed.',
    )
  }
  const claims = serviceKeyClaims(serviceRoleKey)
  if (claims.shape === 'unknown')
    refuse('SUPABASE_SERVICE_ROLE_KEY is not a recognised Supabase key.')
  if (claims.ref === PRODUCTION_PROJECT)
    refuse('SUPABASE_SERVICE_ROLE_KEY was minted for the production project.')
  if (claims.shape === 'jwt' && claims.ref && claims.ref !== STAGING_PROJECT) {
    refuse(`SUPABASE_SERVICE_ROLE_KEY was minted for project "${claims.ref}", not staging.`)
  }
  if (claims.shape === 'jwt' && claims.role && claims.role !== 'service_role') {
    refuse(`SUPABASE_SERVICE_ROLE_KEY carries role "${claims.role}", not service_role.`)
  }

  return {
    projectRef,
    supabaseUrl: `https://${projectRef}.supabase.co`,
    dbUrl,
    serviceRoleKey,
    serviceKeyShape: claims.shape,
    publishableKey: raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? null,
  }
}

export function loadStagingEnv({ files = ENV_FILES } = {}) {
  const maps = files.map((file) => {
    try {
      return parseEnvFile(readFileSync(file, 'utf8'))
    } catch {
      return {}
    }
  })
  return assertStagingEnv(mergeEnvFiles(maps))
}
