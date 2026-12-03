/**
 * Creates the authenticated QA identities the browser and authorization tests
 * run as, on staging, through Pevvy's own workflows.
 *
 * What this does NOT do is as important as what it does:
 *
 *  - It does not insert into auth.users. Users are created with the supported
 *    Auth Admin operation, with the address confirmed in the same call, so no
 *    message is ever queued to a QA address.
 *  - It does not bypass the second factor. Pevvy's `app.is_org_member` calls
 *    `app.has_second_factor()`, so every identity enrols a real TOTP factor
 *    and answers a real challenge. The tests then hold an aal2 session for
 *    the same reason a person would: they earned one.
 *  - It does not touch the owner's identities, QA Tenant A or QA Tenant B. It
 *    creates its own agencies and refuses to reuse any name but its own.
 *  - It does not place members by inserting rows. The owner issues an
 *    invitation and each member accepts it, so membership is produced by the
 *    authorization path the product actually ships.
 *
 * Secrets land in .qa-identities.local.json, which is git-ignored and never
 * published. Nothing here prints a password, a TOTP secret or a token.
 *
 *   node scripts/qa/provision-identities.mjs          # create or resume
 *   node scripts/qa/provision-identities.mjs --check  # report only
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { createStagingAuth } from './auth-admin.mjs'
import { loadStagingEnv } from './staging-env.mjs'

export const MANIFEST_PATH = 'E:/pevvy-master-integration/.qa-identities.local.json'

/** Reserved for this program. Anything else on staging is somebody else's. */
export const QA_EMAIL_DOMAIN = 'pevvy-automation.invalid'
export const PRIMARY_TENANT = 'Pevvy QA Automation'
export const OUTSIDER_TENANT = 'Pevvy QA Automation Outsider'

/** Agencies this program must never write to, named so a typo cannot reach them. */
export const PROTECTED_TENANTS = ['Pevvy QA Tenant A', 'Pevvy QA Tenant B']

export const IDENTITY_PLAN = [
  { key: 'owner', role: 'owner', tenant: 'primary', label: 'QA Automation Owner' },
  { key: 'manager', role: 'manager', tenant: 'primary', label: 'QA Automation Manager' },
  { key: 'staff', role: 'staff', tenant: 'primary', label: 'QA Automation Staff' },
  { key: 'outsider', role: 'owner', tenant: 'outsider', label: 'QA Automation Outsider' },
]

export function emailFor(key) {
  return 'qa-auto-' + key + '@' + QA_EMAIL_DOMAIN
}

/** Long, random, and never printed. Mixed classes to satisfy any password policy. */
export function generatePassword() {
  return 'Qa!' + randomBytes(24).toString('base64url') + '9z'
}

export function assertNotProtected(name) {
  if (PROTECTED_TENANTS.includes(name)) {
    throw new Error('Refused: "' + name + '" is a protected existing fixture.')
  }
  return name
}

function readManifest() {
  if (!existsSync(MANIFEST_PATH)) return null
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  } catch {
    return null
  }
}

function writeManifest(manifest) {
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

async function rpc({ env, accessToken, fn, args }) {
  const response = await fetch(env.supabaseUrl + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: {
      apikey: env.publishableKey,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(fn + ' failed: ' + response.status + ' — ' + text.slice(0, 400))
  }
  return text ? JSON.parse(text) : null
}

/**
 * Create, sign in, enrol a second factor, and answer its challenge.
 *
 * When the identity already exists — a previous run died before the manifest
 * was written — it is adopted rather than duplicated: the password is reset
 * and any factor whose secret is no longer held is removed and enrolled
 * again. The identity is never left with no second factor, and no other
 * account can be reached, because `existing` only ever comes from a lookup
 * filtered to this program's reserved domain and marker.
 */
async function establishIdentity(auth, plan, existing = null) {
  const email = emailFor(plan.key)
  const password = generatePassword()

  let user = existing
  if (user) {
    // The list endpoint omits factors, so they are read per user. Enrolling
    // over a factor whose secret is lost fails with a name conflict, which is
    // GoTrue refusing to leave an identity holding two second factors.
    const full = await auth.getUser(user.id).catch(() => user)
    for (const factor of full.factors ?? []) {
      await auth.deleteFactor(user.id, factor.id)
      console.log('  removed stale factor on', plan.key)
    }
    user = await auth.updateUser(user.id, { password, email_confirm: true })
    console.log('adopted existing identity', plan.key)
  } else {
    user = await auth.createUser({
      email,
      password,
      metadata: { full_name: plan.label, pevvy_qa_automation: true },
    })
  }

  const first = await auth.signIn({ email, password })
  const factor = await auth.enrolTotp({
    accessToken: first.access_token,
    friendlyName: 'QA Automation',
  })
  const secret = factor.totp?.secret
  if (!secret) throw new Error('Enrolment returned no TOTP secret for ' + plan.key)

  const verified = await auth.verifyTotp({
    accessToken: first.access_token,
    factorId: factor.id,
    secret,
  })

  return {
    key: plan.key,
    role: plan.role,
    tenant: plan.tenant,
    label: plan.label,
    email,
    password,
    userId: user.id,
    factorId: factor.id,
    totpSecret: secret,
    accessToken: verified.access_token,
    refreshToken: verified.refresh_token ?? null,
  }
}

/**
 * The agency this identity already owns, or a new one.
 *
 * Reusing an agency a previous run created is the difference between a
 * resumable provisioner and one that leaves a trail of empty tenants behind
 * every time a later step fails.
 */
async function findOrCreateAgency(env, accessToken, name) {
  assertNotProtected(name)
  const mine = await rpc({ env, accessToken, fn: 'organization_overview', args: {} }).catch(
    () => null,
  )
  const rows = Array.isArray(mine) ? mine : mine ? [mine] : []
  const existing = rows.find((row) => row.name === name || row.organization_name === name)
  if (existing) return existing.id ?? existing.organization_id

  const created = await rpc({
    env,
    accessToken,
    fn: 'create_organization',
    args: { p_name: name, p_country: 'US', p_currency: 'USD', p_time_zone: 'UTC', p_locale: 'en' },
  })
  const row = Array.isArray(created) ? created[0] : created
  return row.id ?? row.organization_id
}

/** Signs an existing identity back in and climbs to aal2 with its stored secret. */
export async function openSession(auth, identity) {
  const first = await auth.signIn({ email: identity.email, password: identity.password })
  const verified = await auth.verifyTotp({
    accessToken: first.access_token,
    factorId: identity.factorId,
    secret: identity.totpSecret,
  })
  return verified.access_token
}

async function main() {
  const checkOnly = process.argv.includes('--check')
  const env = loadStagingEnv()
  const auth = createStagingAuth({
    supabaseUrl: env.supabaseUrl,
    serviceRoleKey: env.serviceRoleKey,
    publishableKey: env.publishableKey,
  })

  console.log('project:', env.projectRef, '(staging)')
  console.log('key shape:', env.serviceKeyShape)

  const { skewMs } = await auth.syncClock()
  console.log('clock skew vs server:', Math.round(skewMs / 1000) + 's (corrected for)')

  if (process.argv.includes('--reset')) {
    // Deletes ONLY accounts this program created: the reserved QA domain and
    // the marker it writes. It can reach no other identity, and no agency.
    const list = await auth.listUsers({ perPage: 100 })
    const mine = list.users.filter(
      (user) =>
        user.email?.endsWith('@' + QA_EMAIL_DOMAIN) &&
        user.user_metadata?.pevvy_qa_automation === true,
    )
    for (const user of mine) {
      await auth.deleteUser(user.id)
      console.log('removed QA identity', user.email)
    }
    if (existsSync(MANIFEST_PATH)) writeFileSync(MANIFEST_PATH, '', 'utf8')
    console.log('reset complete:', mine.length, 'identities removed')
    return
  }

  const existing = readManifest()
  if (existing && !checkOnly) {
    console.log('A manifest already exists with', existing.identities.length, 'identities.')
    console.log('Verifying each one can still reach aal2 rather than creating duplicates.')
    for (const identity of existing.identities) {
      const token = await openSession(auth, identity)
      console.log(' -', identity.key, 'signed in to aal2:', token ? 'yes' : 'no')
    }
    return
  }
  if (checkOnly) {
    console.log(
      existing ? 'manifest present: ' + existing.identities.length + ' identities' : 'no manifest',
    )
    return
  }

  assertNotProtected(PRIMARY_TENANT)
  assertNotProtected(OUTSIDER_TENANT)

  // Anything this program already left behind, so a half-finished run is
  // resumed rather than duplicated.
  const present = await auth.listUsers({ perPage: 100 })
  const mine = new Map(
    present.users
      .filter(
        (user) =>
          user.email?.endsWith('@' + QA_EMAIL_DOMAIN) &&
          user.user_metadata?.pevvy_qa_automation === true,
      )
      .map((user) => [user.email, user]),
  )

  const identities = []
  for (const plan of IDENTITY_PLAN) {
    const identity = await establishIdentity(auth, plan, mine.get(emailFor(plan.key)) ?? null)
    identities.push(identity)
    console.log('established', identity.key, '(aal2, TOTP verified)')
  }

  const byKey = Object.fromEntries(identities.map((i) => [i.key, i]))

  const primaryId = await findOrCreateAgency(env, byKey.owner.accessToken, PRIMARY_TENANT)
  const outsiderId = await findOrCreateAgency(env, byKey.outsider.accessToken, OUTSIDER_TENANT)
  console.log('agency', PRIMARY_TENANT, primaryId)
  console.log('agency', OUTSIDER_TENANT, outsiderId)

  // Written before the membership step, so a failure there costs a retry and
  // not the credentials: the first run lost four identities to exactly that.
  writeManifest({
    _why: 'Credentials and TOTP secrets for staging QA automation. Never committed, never deployed.',
    createdAt: new Date().toISOString(),
    runId: randomUUID(),
    projectRef: env.projectRef,
    supabaseUrl: env.supabaseUrl,
    complete: false,
    tenants: {
      primary: { id: primaryId, name: PRIMARY_TENANT },
      outsider: { id: outsiderId, name: OUTSIDER_TENANT },
    },
    identities,
  })

  for (const key of ['manager', 'staff']) {
    const invited = await rpc({
      env,
      accessToken: byKey.owner.accessToken,
      fn: 'create_team_invitation',
      args: { p_organization_id: primaryId, p_email: byKey[key].email, p_role: byKey[key].role },
    })
    const row = Array.isArray(invited) ? invited[0] : invited
    if (!row?.token) throw new Error('No invitation token for ' + key + ': ' + JSON.stringify(row))

    const accepted = await rpc({
      env,
      accessToken: byKey[key].accessToken,
      fn: 'accept_team_invitation',
      args: { p_token: row.token },
    })
    const result = Array.isArray(accepted) ? accepted[0] : accepted
    console.log('joined', key, 'as', result?.role, '—', result?.outcome)
  }

  writeManifest({
    _why: 'Credentials and TOTP secrets for staging QA automation. Never committed, never deployed.',
    createdAt: new Date().toISOString(),
    runId: randomUUID(),
    projectRef: env.projectRef,
    supabaseUrl: env.supabaseUrl,
    complete: true,
    tenants: {
      primary: { id: primaryId, name: PRIMARY_TENANT },
      outsider: { id: outsiderId, name: OUTSIDER_TENANT },
    },
    identities,
  })
  console.log('\nmanifest written to', MANIFEST_PATH, '(git-ignored)')
  console.log('identities:', identities.map((i) => i.key + ':' + i.role).join(', '))
}

if (import.meta.url === 'file:///' + process.argv[1].replace(/\\/g, '/')) {
  await main()
}
