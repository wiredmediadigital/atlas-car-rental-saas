// @vitest-environment node
/**
 * The public entry points for booking, and the boundary they must not widen.
 *
 * WHY THEY EXIST. The deployed Edge Function called
 * `service.schema('app').rpc(...)`, and PostgREST exposes only `public`, so
 * every booking request answered 503 -- including one for a slug that does not
 * exist, which should have been a 404, because it failed before resolving any
 * slug. `app` stays private: 68 of its functions are granted to
 * `authenticated`, and exposing the schema would turn each of them into a
 * directly callable endpoint. Five wrappers in `public` carry the calls
 * instead.
 *
 * WHAT THIS FILE GUARDS. A wrapper in an exposed schema is exactly the shape
 * of mistake that widens a public surface without anyone noticing, so every
 * one of them is asserted service_role-only, and the private schema is
 * asserted still private. `public_booking_lead_notice` alone returns renter
 * and recipient email addresses.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

let db: TestDatabase

const WRAPPERS = [
  'public.public_booking_agency(text)',
  'public.public_booking_vehicles(uuid, timestamptz, timestamptz)',
  'public.public_booking_is_open(uuid)',
  'public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text)',
  'public.public_booking_lead_notice(uuid)',
] as const

async function privilege(role: string, fn: string): Promise<boolean> {
  const [row] = await db.sql<{ allowed: boolean }>(
    `select has_function_privilege($1, $2, 'EXECUTE') as allowed`,
    [role, fn],
  )
  return row!.allowed
}

beforeAll(async () => {
  db = await TestDatabase.create()
})

afterAll(async () => {
  await db.close()
})

describe('the wrappers exist in the schema PostgREST exposes', () => {
  it('declares all five in public', async () => {
    const rows = await db.sql<{ proname: string }>(
      `select p.proname from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'public_booking%'
        order by p.proname`,
    )
    expect(rows.map((r) => r.proname)).toEqual([
      'public_booking_agency',
      'public_booking_create_lead',
      'public_booking_is_open',
      'public_booking_lead_notice',
      'public_booking_vehicles',
    ])
  })

  it('keeps the app originals exactly where they were', async () => {
    // The wrappers delegate; they do not replace. If an original disappeared,
    // the wrapper would still exist and would fail at runtime instead.
    const rows = await db.sql<{ identity_arguments: string }>(
      `select pg_get_function_identity_arguments(p.oid) as identity_arguments from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname like 'public_booking%'
        order by pg_get_function_identity_arguments(p.oid)`,
    )
    expect(rows.map((r) => r.identity_arguments)).toEqual([
      'p_lead_id uuid',
      'p_organization_id uuid',
      'p_organization_id uuid, p_from timestamp with time zone, p_to timestamp with time zone',
      'p_organization_id uuid, p_vehicle_id uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_full_name text, p_email text, p_phone text, p_note text, p_estimated_distance integer',
      'p_organization_id uuid, p_vehicle_id uuid, p_from timestamp with time zone, p_to timestamp with time zone, p_full_name text, p_email text, p_phone text, p_note text, p_estimated_distance integer, p_phone_country_code text, p_phone_e164 text',
      'p_slug text',
    ])
  })

  it('projects the same twenty-four columns as the function it wraps', async () => {
    const [row] = await db.sql<{ wrapper: number; original: number }>(
      `select
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'public_booking_vehicles') * 0
         + array_length((select p.proallargtypes from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'public_booking_vehicles'), 1) as wrapper,
         array_length((select p.proallargtypes from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname = 'public_booking_vehicles'), 1) as original`,
    )
    // 3 arguments + 24 out columns on both sides.
    expect(row!.wrapper).toBe(27)
    expect(row!.original).toBe(27)
  })
})

describe('the wrappers do not widen the public surface', () => {
  it('refuses anon on every one of them', async () => {
    for (const fn of WRAPPERS) {
      expect(await privilege('anon', fn), `anon on ${fn}`).toBe(false)
    }
  })

  it('refuses authenticated on every one of them', async () => {
    /*
     * The one that matters most here is `public_booking_lead_notice`: it
     * returns renter name, renter email and the agency's recipient list. A
     * signed-in member of any other agency must not be able to call it.
     */
    for (const fn of WRAPPERS) {
      expect(await privilege('authenticated', fn), `authenticated on ${fn}`).toBe(false)
    }
  })

  it('grants service_role on every one of them', async () => {
    // Without this the wrappers are inert and booking stays as broken as it
    // was, which would look identical from the outside: another 503.
    for (const fn of WRAPPERS) {
      expect(await privilege('service_role', fn), `service_role on ${fn}`).toBe(true)
    }
  })

  it('keeps anon out of the app schema entirely', async () => {
    /*
     * `authenticated` DOES hold USAGE on `app`, and must: 68 helpers there are
     * granted to it so that RLS policies and invoker-rights paths can call
     * them from inside SQL. So schema USAGE is NOT what keeps `app` private --
     * that is PostgREST's exposed-schema list, which is project configuration
     * and cannot be asserted from here.
     *
     * What this file can assert, and does above, is the part that travels with
     * the migration: `authenticated` holds execute on none of the five
     * wrappers, so moving the call into an exposed schema handed it nothing.
     * anon is kept out of `app` altogether.
     */
    const [anon] = await db.sql<{ allowed: boolean }>(
      `select has_schema_privilege('anon', 'app', 'USAGE') as allowed`,
    )
    expect(anon!.allowed, 'anon USAGE on app').toBe(false)

    const [authed] = await db.sql<{ allowed: boolean }>(
      `select has_schema_privilege('authenticated', 'app', 'USAGE') as allowed`,
    )
    expect(authed!.allowed, 'authenticated USAGE on app is expected').toBe(true)
  })

  it('carries no privilege of its own', async () => {
    /*
     * Invoker rights, deliberately. A SECURITY DEFINER wrapper would run as
     * its owner and could hand out access the caller was refused on the
     * function underneath; these cannot, so the existing grants stay the only
     * gate.
     */
    const rows = await db.sql<{ proname: string; prosecdef: boolean }>(
      `select p.proname, p.prosecdef from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'public_booking%'`,
    )
    expect(rows).toHaveLength(5)
    for (const row of rows) {
      expect(row.prosecdef, `${row.proname} is SECURITY DEFINER`).toBe(false)
    }
  })

  it('pins each wrapper search_path so it cannot be redirected', async () => {
    const rows = await db.sql<{ proname: string; config: string[] | null }>(
      `select p.proname, p.proconfig as config from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'public_booking%'`,
    )
    for (const row of rows) {
      expect(row.config?.join(','), `${row.proname} search_path`).toContain('search_path=')
    }
  })
})
