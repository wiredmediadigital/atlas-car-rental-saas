/**
 * A small Supabase Auth client for provisioning QA identities on staging.
 *
 * Two rules shape it, and both come from the directive rather than from
 * convenience:
 *
 *  1. Users are created with the supported Auth Admin operation and their
 *     address is confirmed in the same call. Nothing is ever delivered to a
 *     QA address, so no live SMTP configuration is exercised by test setup.
 *
 *  2. The privileged key creates users and nothing else. Every session is
 *     opened with the publishable key and a password, and every second factor
 *     is enrolled and verified on the user's own token, by the same endpoints
 *     the browser uses. There is no path through this file that produces an
 *     aal2 session without computing a real one-time code.
 *
 * The transport is injectable so those properties can be asserted rather than
 * assumed — a successful live run would not demonstrate any of them.
 */
import { PRODUCTION_PROJECT, STAGING_PROJECT } from './staging-env.mjs'
import { totp, totpForTyping } from './totp.mjs'

/**
 * How much of a window must remain for a code to be worth sending. Measured
 * from the server's clock, not this machine's.
 */
const MINIMUM_WINDOW_MS = 5_000

const STAGING_ORIGIN = 'https://' + STAGING_PROJECT + '.supabase.co'

function assertStagingOrigin(supabaseUrl) {
  if (typeof supabaseUrl !== 'string' || supabaseUrl === '') {
    throw new Error('QA auth refused: no Supabase URL was given.')
  }
  if (supabaseUrl.includes(PRODUCTION_PROJECT)) {
    throw new Error('QA auth refused: that URL is the production project.')
  }
  if (supabaseUrl.startsWith('http://')) {
    throw new Error('QA auth refused: the Supabase URL must be https.')
  }
  const trimmed = supabaseUrl.replace(/\/+$/, '')
  if (trimmed !== STAGING_ORIGIN) {
    throw new Error('QA auth refused: ' + trimmed + ' is not the staging project.')
  }
  return trimmed
}

/** Keeps a credential out of anything that is about to be printed. */
function scrub(text, secrets) {
  let out = String(text)
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) {
      out = out.split(secret).join('«redacted»')
    }
  }
  return out
}

export function createStagingAuth({
  supabaseUrl,
  serviceRoleKey,
  publishableKey,
  fetchImpl = globalThis.fetch,
  clockImpl = () => Date.now(),
  sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const origin = assertStagingOrigin(supabaseUrl)
  const secrets = [serviceRoleKey, publishableKey]

  /** Local clock minus server clock. Zero until measured. */
  let skewMs = 0

  async function request(path, { method = 'POST', apikey, bearer, body, label }) {
    const headers = { apikey, 'Content-Type': 'application/json' }
    if (bearer) headers.Authorization = 'Bearer ' + bearer
    const response = await fetchImpl(origin + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(
        (label ?? path) +
          ' failed: ' +
          response.status +
          ' ' +
          response.statusText +
          ' — ' +
          scrub(text, secrets).slice(0, 400),
      )
    }
    return response.json()
  }

  return {
    origin,

    /**
     * Measures this machine's clock against the server's.
     *
     * A one-time password is only as good as the clock behind it, and the
     * clock that decides is the server's. This host was found running 18
     * seconds ahead, which put most generated codes in the wrong 30-second
     * window and read as "invalid code" rather than "wrong time".
     */
    async syncClock() {
      const response = await fetchImpl(origin + '/auth/v1/health', {
        method: 'GET',
        headers: { apikey: publishableKey },
      })
      const header = response.headers?.get?.('date')
      if (!header) throw new Error('clock sync failed: the server sent no Date header')
      const serverMs = new Date(header).getTime()
      if (!Number.isFinite(serverMs)) throw new Error('clock sync failed: unreadable Date header')
      skewMs = clockImpl() - serverMs
      return { skewMs }
    },

    /** This instant, as the server would date it. */
    serverNow() {
      return clockImpl() - skewMs
    },

    /**
     * Creates a confirmed user. `email_confirm` is not optional here: without
     * it GoTrue queues a confirmation message, and a QA address is not a real
     * inbox.
     */
    createUser({ email, password, metadata = {} }) {
      return request('/auth/v1/admin/users', {
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        body: {
          email,
          password,
          email_confirm: true,
          user_metadata: metadata,
        },
        label: 'admin create-user',
      })
    },

    listUsers({ page = 1, perPage = 50 } = {}) {
      return request('/auth/v1/admin/users?page=' + page + '&per_page=' + perPage, {
        method: 'GET',
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        label: 'admin list-users',
      })
    },

    getUser(userId) {
      return request('/auth/v1/admin/users/' + userId, {
        method: 'GET',
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        label: 'admin get-user',
      })
    },

    /** Resets a QA identity's password so a lost manifest can be rebuilt. */
    updateUser(userId, changes) {
      return request('/auth/v1/admin/users/' + userId, {
        method: 'PUT',
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        body: changes,
        label: 'admin update-user',
      })
    },

    /**
     * Removes a factor whose secret is no longer held. The identity is then
     * back to one factor, enrolled fresh — never to none that still works.
     */
    deleteFactor(userId, factorId) {
      return request('/auth/v1/admin/users/' + userId + '/factors/' + factorId, {
        method: 'DELETE',
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        label: 'admin delete-factor',
      })
    },

    deleteUser(userId) {
      return request('/auth/v1/admin/users/' + userId, {
        method: 'DELETE',
        apikey: serviceRoleKey,
        bearer: serviceRoleKey,
        label: 'admin delete-user',
      })
    },

    /** A password grant with the publishable key: exactly what the app does. */
    signIn({ email, password }) {
      return request('/auth/v1/token?grant_type=password', {
        apikey: publishableKey,
        body: { email, password },
        label: 'sign-in',
      })
    },

    enrolTotp({ accessToken, friendlyName }) {
      return request('/auth/v1/factors', {
        apikey: publishableKey,
        bearer: accessToken,
        body: { factor_type: 'totp', friendly_name: friendlyName },
        label: 'enrol second factor',
      })
    },

    listFactors({ accessToken }) {
      return request('/auth/v1/factors', {
        method: 'GET',
        apikey: publishableKey,
        bearer: accessToken,
        label: 'list factors',
      })
    },

    /**
     * Challenge, then answer with a code computed from the shared secret at
     * SERVER time, waiting out a window that is about to close.
     *
     * `now` pins the instant explicitly; without it the corrected clock is
     * used and a nearly-expired code is deferred rather than sent, because a
     * code that expires in transit reads as a broken second factor rather
     * than a slow one.
     */
    async verifyTotp({ accessToken, factorId, secret, now }) {
      let code
      if (now === undefined) {
        const { waitMilliseconds } = totpForTyping(secret, clockImpl() - skewMs, {
          minimumMilliseconds: MINIMUM_WINDOW_MS,
        })
        if (waitMilliseconds > 0) await sleepImpl(waitMilliseconds)
        code = totp(secret, clockImpl() - skewMs)
      } else {
        code = totp(secret, now)
      }

      const challenge = await request('/auth/v1/factors/' + factorId + '/challenge', {
        apikey: publishableKey,
        bearer: accessToken,
        body: {},
        label: 'challenge second factor',
      })
      return request('/auth/v1/factors/' + factorId + '/verify', {
        apikey: publishableKey,
        bearer: accessToken,
        body: { challenge_id: challenge.id, code },
        label: 'verify second factor',
      })
    },
  }
}
