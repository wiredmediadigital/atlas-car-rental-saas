// @vitest-environment node
/**
 * The guard that decides what the concurrency harness may connect to, and the
 * agreement that it replays the same chain the PGlite suite does.
 *
 * The harness creates real lock contention and drops schemas. If this guard is
 * wrong in the permissive direction it does that to live data, so it is tested
 * here, in the canonical chain, rather than only when somebody runs it.
 */
import { describe, expect, it } from 'vitest'

import {
  assertLocalPostgres,
  PRODUCTION_PROJECT,
  STAGING_PROJECT,
} from '../../scripts/qa/pg-target.mjs'
import { migrationFiles as harnessMigrationFiles } from '../../scripts/qa/pg-harness.mjs'
import { migrationFiles as pgliteMigrationFiles } from './support/harness'

const LOCAL = 'postgres://postgres:pw@127.0.0.1:54321/pevvy'

describe('assertLocalPostgres accepts', () => {
  it('a database on this machine', () => {
    expect(assertLocalPostgres(LOCAL)).toBe(LOCAL)
  })

  it('localhost by name, and the postgresql:// spelling', () => {
    expect(assertLocalPostgres('postgres://u:p@localhost:5432/db')).toContain('localhost')
    expect(assertLocalPostgres('postgresql://u:p@127.0.0.1:5432/db')).toContain('127.0.0.1')
  })

  it('IPv6 loopback', () => {
    expect(assertLocalPostgres('postgres://u:p@[::1]:5432/db')).toContain('::1')
  })
})

describe('assertLocalPostgres refuses', () => {
  it('the production project, by name', () => {
    expect(() =>
      assertLocalPostgres(`postgres://u:p@db.${PRODUCTION_PROJECT}.supabase.co:5432/postgres`),
    ).toThrow(/production/i)
  })

  it('hosted staging, and says why rather than just no', () => {
    const attempt = () =>
      assertLocalPostgres(`postgres://u:p@db.${STAGING_PROJECT}.supabase.co:5432/postgres`)
    expect(attempt).toThrow(/hosted staging/i)
    expect(attempt).toThrow(/disposable local database/i)
  })

  it('any hosted Supabase database, even one it does not recognise', () => {
    expect(() =>
      assertLocalPostgres('postgres://u:p@db.someother.supabase.co:5432/postgres'),
    ).toThrow(/hosted Supabase/i)
  })

  it('a remote host that is not Supabase at all', () => {
    expect(() => assertLocalPostgres('postgres://u:p@10.0.0.5:5432/db')).toThrow(/on this machine/i)
  })

  it('a host whose name merely contains "localhost"', () => {
    expect(() => assertLocalPostgres('postgres://u:p@localhost.evil.test:5432/db')).toThrow(
      /on this machine/i,
    )
  })

  it('a non-PostgreSQL URL', () => {
    expect(() => assertLocalPostgres('https://127.0.0.1:5432/db')).toThrow(/protocol/i)
  })

  it('nothing at all', () => {
    expect(() => assertLocalPostgres('')).toThrow(/No PostgreSQL connection string/i)
    expect(() => assertLocalPostgres(undefined)).toThrow(/No PostgreSQL connection string/i)
  })

  it('does not echo the password back in the error', () => {
    let message = ''
    try {
      assertLocalPostgres('postgres://user:hunter2@@@not a url')
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).not.toContain('hunter2')
  })
})

describe('the two harnesses replay the same chain', () => {
  // The Docker harness and the PGlite suite list migrations independently. If
  // they ever disagree, a concurrency result would be about a different schema
  // from the one every other test checks, which is worse than no result.
  it('agrees on every migration, in the same order', () => {
    const docker = harnessMigrationFiles().map((p: string) => p.split(/[\\/]/).pop())
    expect(docker).toEqual(pgliteMigrationFiles())
  })

  it('finds the migrations at all', () => {
    expect(harnessMigrationFiles().length).toBeGreaterThan(100)
  })
})
