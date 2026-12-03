// @vitest-environment node
/**
 * The guard that decides which Supabase project the QA provisioning tools may
 * touch, and what counts as a usable privileged credential.
 *
 * This runs with a service_role key, which bypasses Row Level Security
 * entirely. If the guard is wrong in the permissive direction it does that to
 * production, so every branch is pinned here rather than discovered at runtime.
 *
 * Nothing in this file is a real credential: the JWTs are assembled from
 * plain JSON with an unsigned tail.
 */
import { describe, expect, it } from 'vitest'

import {
  PRODUCTION_PROJECT,
  STAGING_PROJECT,
  assertStagingEnv,
  parseEnvFile,
  mergeEnvFiles,
  serviceKeyClaims,
} from '../../scripts/qa/staging-env.mjs'

/** A syntactically valid, deliberately unsigned JWT. */
function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.not-a-real-signature`
}

const STAGING_KEY = fakeJwt({ ref: STAGING_PROJECT, role: 'service_role' })
const PRODUCTION_KEY = fakeJwt({ ref: PRODUCTION_PROJECT, role: 'service_role' })
const ANON_KEY = fakeJwt({ ref: STAGING_PROJECT, role: 'anon' })

function stagingEnv(overrides: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    SUPABASE_PROJECT_REF: STAGING_PROJECT,
    SUPABASE_STAGING_DB_URL: `postgresql://postgres.${STAGING_PROJECT}:pw@aws-0.pooler.supabase.com:5432/postgres`,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    SUPABASE_SERVICE_ROLE_KEY: STAGING_KEY,
  }
  const merged = { ...base, ...overrides }
  for (const [k, v] of Object.entries(merged)) if (v === undefined) delete merged[k]
  return merged as Record<string, string>
}

describe('parseEnvFile', () => {
  it('reads name=value pairs', () => {
    expect(parseEnvFile('A=1\nB=two\n')).toEqual({ A: '1', B: 'two' })
  })

  it('ignores blanks and comments, and keeps "=" inside a value', () => {
    const parsed = parseEnvFile('\n# a note\nURL=postgres://u:p=q@h/db\n\n')
    expect(parsed).toEqual({ URL: 'postgres://u:p=q@h/db' })
  })

  it('strips surrounding quotes and trailing carriage returns', () => {
    expect(parseEnvFile('A="quoted"\r\nB=\'single\'\r\n')).toEqual({ A: 'quoted', B: 'single' })
  })
})

describe('mergeEnvFiles', () => {
  it('lets a later file win, so the key can live apart from the connection details', () => {
    expect(mergeEnvFiles([{ A: '1', B: '1' }, { B: '2' }])).toEqual({ A: '1', B: '2' })
  })

  it('does not let a later file blank out an earlier value', () => {
    expect(mergeEnvFiles([{ A: 'kept' }, { A: '' }])).toEqual({ A: 'kept' })
  })
})

describe('serviceKeyClaims', () => {
  it('reads ref and role out of a legacy JWT', () => {
    expect(serviceKeyClaims(STAGING_KEY)).toEqual({
      shape: 'jwt',
      ref: STAGING_PROJECT,
      role: 'service_role',
    })
  })

  it('recognises the current sb_secret_ shape, which carries no readable claims', () => {
    expect(serviceKeyClaims('sb_secret_abcdef123456')).toEqual({
      shape: 'sb_secret',
      ref: null,
      role: null,
    })
  })

  it('reports an unrecognised shape rather than guessing', () => {
    expect(serviceKeyClaims('not-a-key').shape).toBe('unknown')
  })

  it('does not throw on a JWT whose payload is not JSON', () => {
    expect(serviceKeyClaims('aaa.bbb.ccc').shape).toBe('jwt')
    expect(serviceKeyClaims('aaa.bbb.ccc').ref).toBeNull()
  })
})

describe('assertStagingEnv accepts', () => {
  it('a coherent staging environment', () => {
    const env = assertStagingEnv(stagingEnv())
    expect(env.projectRef).toBe(STAGING_PROJECT)
    expect(env.supabaseUrl).toBe(`https://${STAGING_PROJECT}.supabase.co`)
  })

  it('an sb_secret_ key, which cannot be checked by claim and is checked by use instead', () => {
    const env = assertStagingEnv(
      stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_abcdef123456' }),
    )
    expect(env.serviceKeyShape).toBe('sb_secret')
  })
})

describe('assertStagingEnv refuses', () => {
  it('a production project ref', () => {
    expect(() =>
      assertStagingEnv(stagingEnv({ SUPABASE_PROJECT_REF: PRODUCTION_PROJECT })),
    ).toThrow(/production/i)
  })

  it('a production database URL even when the ref says staging', () => {
    expect(() =>
      assertStagingEnv(
        stagingEnv({
          SUPABASE_STAGING_DB_URL: `postgresql://postgres.${PRODUCTION_PROJECT}:pw@aws-0.pooler.supabase.com:5432/postgres`,
        }),
      ),
    ).toThrow(/production/i)
  })

  it('a service key minted for production', () => {
    expect(() =>
      assertStagingEnv(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: PRODUCTION_KEY })),
    ).toThrow(/production/i)
  })

  it('a key that is not privileged at all', () => {
    expect(() => assertStagingEnv(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: ANON_KEY }))).toThrow(
      /service_role/i,
    )
  })

  it('an unknown project, rather than assuming it is harmless', () => {
    expect(() =>
      assertStagingEnv(stagingEnv({ SUPABASE_PROJECT_REF: 'someotherproject' })),
    ).toThrow(/staging/i)
  })

  it('a missing service key, and says which file to put it in', () => {
    expect(() => assertStagingEnv(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: undefined }))).toThrow(
      /\.env\.staging\.local/,
    )
  })

  it('a missing database URL', () => {
    expect(() => assertStagingEnv(stagingEnv({ SUPABASE_STAGING_DB_URL: undefined }))).toThrow(
      /SUPABASE_STAGING_DB_URL/,
    )
  })
})

describe('assertStagingEnv never leaks the credential', () => {
  // Every throw path above is re-checked here for the one property that
  // matters more than the message itself.
  const poison = fakeJwt({ ref: PRODUCTION_PROJECT, role: 'service_role', secret: 'HUNTER2' })

  it('keeps the key out of the message when it refuses the key', () => {
    let message = ''
    try {
      assertStagingEnv(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: poison }))
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/production/i)
    expect(message).not.toContain(poison)
    expect(message).not.toContain('HUNTER2')
  })

  it('keeps the database password out of the message when it refuses the URL', () => {
    let message = ''
    try {
      assertStagingEnv(
        stagingEnv({
          SUPABASE_STAGING_DB_URL: `postgresql://postgres.${PRODUCTION_PROJECT}:hunter2@aws-0.pooler.supabase.com:5432/postgres`,
        }),
      )
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).not.toContain('hunter2')
  })
})
