/**
 * Authenticated verification against hosted staging, as real signed-in users.
 *
 * Until now every automated check in this repository ran either against a
 * local database or against the unauthenticated shell of the deployed site.
 * The authenticated half was carried entirely by the owner working scenarios
 * by hand. This is the automated counterpart: real identities, real
 * passwords, a real second factor, and the live PostgREST API — no service
 * key, no impersonation, no claim set by hand.
 *
 * Every check states what a pass actually proves, because "200 OK" is not
 * evidence of anything on its own.
 *
 *   node scripts/qa/verify-authenticated-access.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'

import { createStagingAuth } from './auth-admin.mjs'
import { loadStagingEnv } from './staging-env.mjs'
import { MANIFEST_PATH, openSession } from './provision-identities.mjs'

const REPORT_PATH =
  'E:/pevvy-car-rental-saas-main/Roadmap/Reports/MasterCompletionProgram/evidence/authenticated-access.json'

const results = []

function record(name, proves, passed, detail) {
  results.push({ name, proves, passed, detail })
  console.log((passed ? '  PASS  ' : '  FAIL  ') + name)
  if (detail) console.log('        ' + detail)
}

/** Reads the assurance level the server actually issued, from the token itself. */
function assuranceLevel(accessToken) {
  const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8'))
  return payload.aal ?? null
}

async function rest(env, { path, accessToken, method = 'GET', body }) {
  const headers = { apikey: env.publishableKey, 'Content-Type': 'application/json' }
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken
  const response = await fetch(env.supabaseUrl + '/rest/v1/' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = text
  }
  return { status: response.status, body: parsed }
}

async function main() {
  const env = loadStagingEnv()
  const auth = createStagingAuth({
    supabaseUrl: env.supabaseUrl,
    serviceRoleKey: env.serviceRoleKey,
    publishableKey: env.publishableKey,
  })
  await auth.syncClock()

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const byKey = Object.fromEntries(manifest.identities.map((i) => [i.key, i]))
  const primaryId = manifest.tenants.primary.id
  const outsiderId = manifest.tenants.outsider.id

  console.log('project:', env.projectRef, '(staging)')
  console.log('')

  // ---- the second factor is real, and the server says so -------------------
  const tokens = {}
  for (const key of ['owner', 'outsider']) {
    const token = await openSession(auth, byKey[key])
    tokens[key] = token
    const aal = assuranceLevel(token)
    record(
      key + ' reaches aal2 by answering a TOTP challenge',
      'The second factor is enforced and was satisfied, not bypassed. The level is read from the issued token, not assumed.',
      aal === 'aal2',
      'aal claim = ' + aal,
    )
  }

  // ---- an aal1 session is not enough --------------------------------------
  const aal1 = await auth.signIn({ email: byKey.owner.email, password: byKey.owner.password })
  record(
    'a password-only session is issued at aal1, not aal2',
    'A correct password alone does not reach the assurance level Pevvy requires.',
    assuranceLevel(aal1.access_token) === 'aal1',
    'aal claim = ' + assuranceLevel(aal1.access_token),
  )

  const aal1Read = await rest(env, {
    path: 'organizations?select=id,name',
    accessToken: aal1.access_token,
  })
  record(
    'an aal1 session reads no agency data',
    'app.is_org_member calls app.has_second_factor(), so a half-authenticated session sees nothing. This is the control that would have let a stolen password through.',
    Array.isArray(aal1Read.body) && aal1Read.body.length === 0,
    'status ' +
      aal1Read.status +
      ', rows ' +
      (Array.isArray(aal1Read.body) ? aal1Read.body.length : '?'),
  )

  // ---- an anonymous caller sees nothing ------------------------------------
  const anon = await rest(env, { path: 'organizations?select=id,name' })
  record(
    'an anonymous caller reads no agency data',
    'anon is granted nothing. A public key alone is not access.',
    anon.status === 401 || (Array.isArray(anon.body) && anon.body.length === 0),
    'status ' + anon.status,
  )

  // ---- a signed-in owner sees their own agency and only that ---------------
  const ownerOrgs = await rest(env, {
    path: 'organizations?select=id,name',
    accessToken: tokens.owner,
  })
  const ownerIds = Array.isArray(ownerOrgs.body) ? ownerOrgs.body.map((row) => row.id) : []
  record(
    'the owner reads exactly one agency: their own',
    'Row Level Security scopes reads to membership for a genuinely authenticated caller.',
    ownerIds.length === 1 && ownerIds[0] === primaryId,
    'saw ' + ownerIds.length + ' agency/agencies',
  )

  // ---- cross-tenant isolation, with two real identities --------------------
  const outsiderOrgs = await rest(env, {
    path: 'organizations?select=id,name',
    accessToken: tokens.outsider,
  })
  const outsiderIds = Array.isArray(outsiderOrgs.body) ? outsiderOrgs.body.map((row) => row.id) : []
  record(
    'a member of another agency cannot see this one',
    'Tenant isolation between two real signed-in users, which no local test can demonstrate — PGlite has one connection and one claim set.',
    !outsiderIds.includes(primaryId) && outsiderIds.includes(outsiderId),
    'outsider saw ' + outsiderIds.length + ' agency/agencies, none of them the primary',
  )

  const targeted = await rest(env, {
    path: 'vehicles?select=id&organization_id=eq.' + primaryId,
    accessToken: tokens.outsider,
  })
  record(
    'naming another agency id directly returns nothing',
    'Isolation is enforced by policy, not by the client choosing not to ask.',
    Array.isArray(targeted.body) && targeted.body.length === 0,
    'status ' +
      targeted.status +
      ', rows ' +
      (Array.isArray(targeted.body) ? targeted.body.length : '?'),
  )

  // ---- writing into someone else's agency -----------------------------------
  const intrusion = await rest(env, {
    path: 'customers',
    accessToken: tokens.outsider,
    method: 'POST',
    body: { organization_id: primaryId, first_name: 'Should', last_name: 'NotExist' },
  })
  record(
    'a stranger cannot insert a record into this agency',
    'The write side of tenant isolation, exercised rather than inferred from policy source.',
    intrusion.status >= 400,
    'status ' + intrusion.status,
  )

  // ---- the billing control -------------------------------------------------
  const unsubscribed = await rest(env, {
    path: 'customers',
    accessToken: tokens.owner,
    method: 'POST',
    body: { organization_id: primaryId, first_name: 'Billing', last_name: 'Probe' },
  })
  // Two layers refuse this, and which one answers depends on how the write
  // arrives. A direct table insert is stopped by the Row Level Security
  // policy, which folds the billing state into its own condition; an RPC is
  // stopped by app.require_write with a message naming the subscription. The
  // check asserts the refusal and records the layer, because asserting the
  // wording once mistook a correct policy refusal for a failure.
  const billingWording = JSON.stringify(unsubscribed.body)
  const layer = billingWording.includes('subscription')
    ? 'app.require_write'
    : billingWording.includes('row-level security')
      ? 'row level security policy'
      : 'unknown'
  record(
    'an agency with no subscription is refused writes',
    'The restricted-agency control holds against a real owner holding a valid aal2 session. Authorization was not weakened to make QA work.',
    unsubscribed.status >= 400 && layer !== 'unknown',
    'status ' + unsubscribed.status + ', refused by the ' + layer,
  )

  const rpcRefusal = await fetch(env.supabaseUrl + '/rest/v1/rpc/create_team_invitation', {
    method: 'POST',
    headers: {
      apikey: env.publishableKey,
      Authorization: 'Bearer ' + tokens.owner,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_organization_id: primaryId,
      p_email: 'nobody@' + 'pevvy-automation.invalid',
      p_role: 'staff',
    }),
  })
  const rpcBody = await rpcRefusal.text()
  record(
    'the same agency is refused an RPC write, by name',
    'The other half of the same control: app.require_write answers on the RPC path and says why.',
    rpcRefusal.status >= 400 && rpcBody.includes('subscription'),
    'status ' + rpcRefusal.status + ' — ' + rpcBody.slice(0, 110),
  )

  const passed = results.filter((r) => r.passed).length
  console.log('\n' + passed + ' of ' + results.length + ' checks passed')

  writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        projectRef: env.projectRef,
        method: 'live PostgREST, real identities, TOTP-verified aal2 sessions, no service key',
        passed,
        total: results.length,
        results,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  )
  console.log('report written to', REPORT_PATH)

  if (passed !== results.length) process.exitCode = 1
}

await main()
