/**
 * The contract each Edge Function's wrapper is published under.
 *
 * Two things can only be got wrong once and then stay wrong quietly: a function
 * that reaches production with no `[functions.<slug>]` block, inheriting a
 * platform default nobody chose, and a function whose own authentication is
 * assumed rather than read. `customer-phone-identity` had neither a config
 * block nor any test of its request boundary, while being the only path that
 * mints a country-qualified phone identity.
 *
 * These assertions read the published artefacts — supabase/config.toml and the
 * function sources — rather than running Deno, because what is being checked is
 * what is deployed, not what a mock would do. The database half of each
 * contract is proved in supabase/tests/; this file is about the request
 * boundary and the deployment configuration.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const here = path.dirname(fileURLToPath(import.meta.url))
const functionsDir = path.resolve(here, '..')
const supabaseDir = path.resolve(functionsDir, '..')

const configToml = readFileSync(path.join(supabaseDir, 'config.toml'), 'utf8')
/** A sentinel so the last block in the file terminates like every other one. */
const configBlocks = `${configToml}\n[end-of-file]\n`

/** Every deployable function slug: a directory holding an index.ts. */
function functionSlugs(): string[] {
  return readdirSync(functionsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && entry.name !== 'tests')
    .filter((entry) => readdirSync(path.join(functionsDir, entry.name)).includes('index.ts'))
    .map((entry) => entry.name)
    .sort()
}

/** The verify_jwt the config declares for a slug, or null when it says nothing. */
function declaredVerifyJwt(slug: string): boolean | null {
  const block = new RegExp(
    `^\\[functions\\.${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]\\s*$([\\s\\S]*?)(?=^\\[)`,
    'm',
  ).exec(configBlocks)
  if (block === null) return null
  const setting = /^\s*verify_jwt\s*=\s*(true|false)\s*$/m.exec(block[1] ?? '')
  return setting === null ? null : setting[1] === 'true'
}

const source = (slug: string) => readFileSync(path.join(functionsDir, slug, 'index.ts'), 'utf8')

/**
 * The functions whose platform JWT check is deliberately off, and why. Anything
 * not on this list must either declare verify_jwt = true or say nothing and
 * inherit the platform default, which is on.
 */
const PUBLIC_OR_SECRET_BEARER = new Set([
  'team-invitations',
  'billing-webhook',
  'pricing',
  'public-booking',
  'account-closure',
  'account-closure-notice',
  'customer-messages',
])

describe('deployment configuration', () => {
  it('leaves no function on an unchosen platform default without saying so', () => {
    const undeclared = functionSlugs().filter(
      (slug) => declaredVerifyJwt(slug) === null && !configToml.includes(`[functions.${slug}]`),
    )
    // `billing` is the documented exception: config.toml explains in prose that
    // it inherits the platform check on purpose and calls auth.getUser() itself.
    expect(undeclared).toEqual(['billing'])
  })

  it('turns the platform check off only for the callers that cannot carry a session', () => {
    const off = functionSlugs().filter((slug) => declaredVerifyJwt(slug) === false)
    expect(new Set(off)).toEqual(PUBLIC_OR_SECRET_BEARER)
  })

  it('keeps public booking on its intentional public access model', () => {
    // Visitors to an agency's booking page are not signed in and never will be.
    // This is deliberate and must not be "fixed" by turning the check on.
    expect(declaredVerifyJwt('public-booking')).toBe(false)
    expect(configToml).toMatch(/\[functions\.public-booking\][\s\S]*?verify_jwt = false/)
    expect(configToml).toMatch(/visitors who\s*#\s*are not signed in/)
  })

  it('pins the customer phone identity boundary to an authenticated-only check', () => {
    expect(declaredVerifyJwt('customer-phone-identity')).toBe(true)
    expect(declaredVerifyJwt('mfa-reset')).toBe(true)
  })

  it('never exposes the private app schema through the Data API', () => {
    expect(configToml).toMatch(/^schemas = \["public", "graphql_public"\]$/m)
    expect(configToml).not.toMatch(/^schemas = .*"app".*$/m)
  })
})

describe('customer-phone-identity is authenticated-only, and says so in code', () => {
  const index = source('customer-phone-identity')

  it('refuses a request that carries no Bearer token', () => {
    expect(index).toMatch(/const authorization = request\.headers\.get\('Authorization'\)/)
    expect(index).toMatch(/!authorization\.startsWith\('Bearer '\)[\s\S]*?response\(401,/)
  })

  it('establishes the caller itself rather than trusting the platform check', () => {
    expect(index).toMatch(/asUser\.auth\.getUser\(\)/)
    expect(index).toMatch(/authError \|\| !auth\.user[\s\S]{0,80}response\(401,/)
  })

  it('requires a verified second factor read from the token', () => {
    expect(index).toMatch(/readAalClaim\(authorization\) === 'aal2'/)
    expect(index).toMatch(/if \(!actorAal2\)[\s\S]{0,120}response\(403,/)
  })

  it('rechecks active membership and role under the caller’s own token', () => {
    // The membership query must run on the user client, not the service one, or
    // it proves nothing about who is asking.
    expect(index).toMatch(
      /await asUser\s*\n?\s*\.from\('organization_members'\)[\s\S]*?\.eq\('status', 'active'\)/,
    )
    expect(index).toMatch(/new Set\(\['owner', 'admin', 'manager', 'staff'\]\)/)
    expect(index).toMatch(/!allowedRoles\.has\(membership\.role\)[\s\S]{0,120}response\(403,/)
    // The service client must not be built before that check has been made.
    expect(index.indexOf('const service = serviceClient')).toBeGreaterThan(
      index.indexOf('allowedRoles.has'),
    )
  })

  it('reads the customer it is about to edit inside the named agency only', () => {
    expect(index).toMatch(
      /\.eq\('organization_id', organizationId\)[\s\S]{0,60}\.eq\('id', customerId\)/,
    )
  })

  it('hands the actor and assurance to the database rather than letting it assume', () => {
    expect(index).toMatch(/p_actor_user_id: auth\.user\.id/)
    expect(index).toMatch(/p_actor_aal2: actorAal2/)
    expect(index).toMatch(/customer_create_with_phone_identity/)
    expect(index).toMatch(/customer_update_with_phone_identity/)
  })

  it('never lets the client choose the normalized identity', () => {
    // Whatever the body claimed is overwritten by what the server derived.
    expect(index).toMatch(/const safeCustomer = \{ \.\.\.customer, \.\.\.identity \}/)
    expect(index).toMatch(/isSupportedCountry\(selected\)/)
  })

  it('refuses rather than guessing when the country is not answered', () => {
    // A legacy record stays legacy; a changed number behind an established pair
    // is refused outright. Nothing is inferred from nationality or address.
    expect(index).toMatch(
      /if \(previous\?\.phone_e164 && previous\.phone !== rawPhone\) return null/,
    )
    expect(index).not.toMatch(/nationality_country_code\s*\|\|/)
    expect(index).not.toMatch(/country_code.*\?\?.*nationality/)
  })

  it('maps a database refusal to a status that does not leak why', () => {
    expect(index).toMatch(/code === '42501' \? 403/)
    expect(index).toMatch(/You are not authorized to change customers in this agency\./)
  })

  it('answers only POST, and does not widen CORS beyond what the browser needs', () => {
    expect(index).toMatch(/request\.method !== 'POST'[\s\S]{0,60}response\(405,/)
    expect(index).toMatch(/'Access-Control-Allow-Methods': 'POST, OPTIONS'/)
  })
})

describe('the tenant boundary the function depends on', () => {
  const migrationsDir = path.join(supabaseDir, 'migrations')
  const migrations = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => readFileSync(path.join(migrationsDir, file), 'utf8'))
    .join('\n')

  it('keeps both identity RPCs granted to service_role alone', () => {
    for (const fn of [
      'public.customer_create_with_phone_identity(uuid, boolean, uuid, jsonb, jsonb)',
      'public.customer_update_with_phone_identity(uuid, boolean, uuid, uuid, jsonb)',
    ]) {
      expect(migrations).toContain(`grant execute on function ${fn}\n  to service_role;`)
    }
    expect(migrations).not.toMatch(
      /grant execute on function public\.customer_(create|update)_with_phone_identity[\s\S]{0,80}to authenticated/,
    )
  })

  it('still rechecks role and billing in the database, not only in the function', () => {
    expect(migrations).toMatch(/perform app\.billing_require_write\(p_organization_id\);/)
    expect(migrations).toMatch(/A verified staff session is required\./)
  })
})
