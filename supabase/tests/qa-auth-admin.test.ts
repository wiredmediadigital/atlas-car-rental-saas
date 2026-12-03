// @vitest-environment node
/**
 * The Supabase Auth client the QA provisioning tools use.
 *
 * Every request is asserted here against an injected transport rather than
 * discovered against the live project, because three of these properties are
 * not observable from a successful run:
 *
 *  - provisioning must never send a message to a QA address,
 *  - a user session must never be opened with the privileged key,
 *  - and the privileged key must never appear in an error.
 *
 * A live run that happens to behave would not prove any of them.
 */
import { describe, expect, it } from 'vitest'

import { createStagingAuth } from '../../scripts/qa/auth-admin.mjs'
import { STAGING_PROJECT, PRODUCTION_PROJECT } from '../../scripts/qa/staging-env.mjs'
import { totp } from '../../scripts/qa/totp.mjs'

const SERVICE_KEY = 'service-key-placeholder'
const PUBLISHABLE_KEY = 'sb_publishable_placeholder'
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

function recorder(responses: unknown[] = []) {
  const calls: RecordedCall[] = []
  const queue = [...responses]
  const fetchImpl = (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? (JSON.parse(init.body as string) as unknown) : null,
    })
    const next = queue.shift() ?? {}
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: () => Promise.resolve(next),
      text: () => Promise.resolve(JSON.stringify(next)),
    } as unknown as Response
  }
  return { calls, fetchImpl }
}

function auth(fetchImpl: unknown, overrides: Record<string, unknown> = {}) {
  return createStagingAuth({
    supabaseUrl: 'https://' + STAGING_PROJECT + '.supabase.co',
    serviceRoleKey: SERVICE_KEY,
    publishableKey: PUBLISHABLE_KEY,
    ...overrides,
    fetchImpl,
  })
}

describe('the client refuses to point anywhere but staging', () => {
  it('refuses the production project', () => {
    expect(() =>
      auth(fetch, { supabaseUrl: 'https://' + PRODUCTION_PROJECT + '.supabase.co' }),
    ).toThrow(/production/i)
  })

  it('refuses a host it does not recognise', () => {
    expect(() => auth(fetch, { supabaseUrl: 'https://elsewhere.supabase.co' })).toThrow(/staging/i)
  })

  it('refuses a plain-http staging URL', () => {
    expect(() =>
      auth(fetch, { supabaseUrl: 'http://' + STAGING_PROJECT + '.supabase.co' }),
    ).toThrow(/https/i)
  })
})

describe('creating a QA user', () => {
  it('uses the admin create-user operation, not an invitation', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'user-1', email: 'qa@example.test' }])
    await auth(fetchImpl).createUser({ email: 'qa@example.test', password: 'pw' })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://' + STAGING_PROJECT + '.supabase.co/auth/v1/admin/users')
    expect(calls[0]!.method).toBe('POST')
  })

  it('confirms the address itself, so no mail is ever sent', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'user-1' }])
    await auth(fetchImpl).createUser({ email: 'qa@example.test', password: 'pw' })

    expect((calls[0]!.body as { email_confirm: boolean }).email_confirm).toBe(true)
  })

  it('never touches an endpoint that would deliver a message', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'user-1' }])
    await auth(fetchImpl).createUser({ email: 'qa@example.test', password: 'pw' })

    for (const call of calls) {
      expect(call.url).not.toMatch(/\/(invite|magiclink|otp|recover|resend)\b/)
    }
  })

  it('presents the privileged key as both apikey and bearer', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'user-1' }])
    await auth(fetchImpl).createUser({ email: 'qa@example.test', password: 'pw' })

    expect(calls[0]!.headers.apikey).toBe(SERVICE_KEY)
    expect(calls[0]!.headers.Authorization).toBe('Bearer ' + SERVICE_KEY)
  })
})

describe('signing a QA user in', () => {
  it('uses the publishable key, exactly as a browser would', async () => {
    const { calls, fetchImpl } = recorder([{ access_token: 'at', refresh_token: 'rt' }])
    await auth(fetchImpl).signIn({ email: 'qa@example.test', password: 'pw' })

    expect(calls[0]!.url).toContain('/auth/v1/token?grant_type=password')
    expect(calls[0]!.headers.apikey).toBe(PUBLISHABLE_KEY)
  })

  it('never signs a user in with the privileged key', async () => {
    const { calls, fetchImpl } = recorder([{ access_token: 'at' }])
    await auth(fetchImpl).signIn({ email: 'qa@example.test', password: 'pw' })

    expect(JSON.stringify(calls)).not.toContain(SERVICE_KEY)
  })
})

describe('enrolling a second factor', () => {
  it('enrols as the user, on their own access token', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'factor-1', totp: { secret: SECRET } }])
    await auth(fetchImpl).enrolTotp({ accessToken: 'user-token', friendlyName: 'QA' })

    expect(calls[0]!.url).toContain('/auth/v1/factors')
    expect(calls[0]!.headers.Authorization).toBe('Bearer user-token')
    expect(calls[0]!.headers.apikey).toBe(PUBLISHABLE_KEY)
    expect((calls[0]!.body as { factor_type: string }).factor_type).toBe('totp')
  })

  it('challenges, then verifies with a code derived from the secret', async () => {
    const { calls, fetchImpl } = recorder([
      { id: 'challenge-1' },
      { access_token: 'aal2-token', refresh_token: 'rt' },
    ])
    const at = 1_700_000_000_000
    await auth(fetchImpl).verifyTotp({
      accessToken: 'user-token',
      factorId: 'factor-1',
      secret: SECRET,
      now: at,
    })

    expect(calls[0]!.url).toContain('/auth/v1/factors/factor-1/challenge')
    expect(calls[1]!.url).toContain('/auth/v1/factors/factor-1/verify')
    const sent = calls[1]!.body as { challenge_id: string; code: string }
    expect(sent.challenge_id).toBe('challenge-1')
    expect(sent.code).toBe(totp(SECRET, at))
    expect(sent.code).toMatch(/^\d{6}$/)
  })

  it('does not bypass the factor — there is no path that skips the verify call', async () => {
    const { calls, fetchImpl } = recorder([{ id: 'c' }, { access_token: 'aal2' }])
    const session = await auth(fetchImpl).verifyTotp({
      accessToken: 'user-token',
      factorId: 'factor-1',
      secret: SECRET,
      now: 1_700_000_000_000,
    })
    expect(calls.some((call) => call.url.includes('/verify'))).toBe(true)
    expect(session.access_token).toBe('aal2')
  })
})

describe('the clock the codes are computed against', () => {
  // This host ran 18 seconds ahead of Supabase, which put roughly half of all
  // generated codes in the wrong 30-second window. A one-time password is only
  // as good as the clock behind it, and the local clock is not the one that
  // decides. These pin the correction so it cannot quietly regress.
  function clockedAuth({
    serverDate,
    localNow,
    responses = [],
  }: {
    serverDate: string
    localNow: number
    responses?: unknown[]
  }) {
    const slept: number[] = []
    // The fake clock advances when the client sleeps, as a real one would.
    let current = localNow
    const queue = [...responses]
    const calls: RecordedCall[] = []
    const fetchImpl = (url: string, init: RequestInit = {}) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        headers: (init.headers ?? {}) as Record<string, string>,
        body: init.body ? (JSON.parse(init.body as string) as unknown) : null,
      })
      if (url.includes('/health')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ date: serverDate }),
          json: () => Promise.resolve({}),
          text: () => Promise.resolve('{}'),
        } as unknown as Response
      }
      const next = queue.shift() ?? {}
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        json: () => Promise.resolve(next),
        text: () => Promise.resolve(JSON.stringify(next)),
      } as unknown as Response
    }
    const client = createStagingAuth({
      supabaseUrl: 'https://' + STAGING_PROJECT + '.supabase.co',
      serviceRoleKey: SERVICE_KEY,
      publishableKey: PUBLISHABLE_KEY,
      fetchImpl,
      clockImpl: () => current,
      sleepImpl: (ms: number) => {
        slept.push(ms)
        current += ms
        return Promise.resolve()
      },
    })
    return { client, calls, slept }
  }

  it('measures how far the local clock is from the server', async () => {
    const serverMs = Date.UTC(2026, 11, 3, 19, 5, 27)
    const { client } = clockedAuth({
      serverDate: new Date(serverMs).toUTCString(),
      localNow: serverMs + 18_000,
    })
    const { skewMs } = await client.syncClock()
    expect(Math.round(skewMs / 1000)).toBe(18)
    expect(client.serverNow()).toBe(serverMs)
  })

  it('computes the code at server time, not local time', async () => {
    // Local time sits in the next window; the server is still in this one.
    const serverMs = Date.UTC(2026, 11, 3, 19, 5, 25)
    const localNow = serverMs + 18_000
    expect(totp(SECRET, serverMs)).not.toBe(totp(SECRET, localNow))

    const { client, calls } = clockedAuth({
      serverDate: new Date(serverMs).toUTCString(),
      localNow,
      responses: [{ id: 'challenge-1' }, { access_token: 'aal2' }],
    })
    await client.syncClock()
    await client.verifyTotp({ accessToken: 'user-token', factorId: 'factor-1', secret: SECRET })

    const verify = calls.find((call) => call.url.includes('/verify'))!
    expect((verify.body as { code: string }).code).toBe(totp(SECRET, serverMs))
  })

  it('waits out a window that is about to close rather than sending a doomed code', async () => {
    // 1s left in the window: valid now, expired by the time it is checked.
    const serverMs = Math.floor(Date.UTC(2026, 11, 3, 19, 5, 29) / 1000) * 1000
    const { client, calls, slept } = clockedAuth({
      serverDate: new Date(serverMs).toUTCString(),
      localNow: serverMs,
      responses: [{ id: 'challenge-1' }, { access_token: 'aal2' }],
    })
    await client.syncClock()
    await client.verifyTotp({ accessToken: 'user-token', factorId: 'factor-1', secret: SECRET })

    expect(slept.length).toBe(1)
    expect(slept[0]).toBeGreaterThan(0)
    const verify = calls.find((call) => call.url.includes('/verify'))!
    expect((verify.body as { code: string }).code).toBe(totp(SECRET, serverMs + slept[0]!))
  })

  it('still honours an explicit instant, so the earlier pins stay meaningful', async () => {
    const serverMs = Date.UTC(2026, 11, 3, 19, 5, 10)
    const { client, calls, slept } = clockedAuth({
      serverDate: new Date(serverMs).toUTCString(),
      localNow: serverMs + 18_000,
      responses: [{ id: 'challenge-1' }, { access_token: 'aal2' }],
    })
    await client.syncClock()
    await client.verifyTotp({
      accessToken: 'user-token',
      factorId: 'factor-1',
      secret: SECRET,
      now: 1_700_000_000_000,
    })
    expect(slept).toEqual([])
    const verify = calls.find((call) => call.url.includes('/verify'))!
    expect((verify.body as { code: string }).code).toBe(totp(SECRET, 1_700_000_000_000))
  })
})

describe('when a request fails', () => {
  it('reports the status and body but never the privileged key', async () => {
    const fetchImpl = () =>
      ({
        ok: false,
        status: 422,
        statusText: 'Unprocessable',
        json: () => Promise.resolve({ msg: 'already registered' }),
        text: () => Promise.resolve('{"msg":"already registered","echo":"' + SERVICE_KEY + '"}'),
      }) as unknown as Response

    let message = ''
    try {
      await auth(fetchImpl).createUser({ email: 'qa@example.test', password: 'pw' })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('422')
    expect(message).toContain('already registered')
    expect(message).not.toContain(SERVICE_KEY)
  })
})
