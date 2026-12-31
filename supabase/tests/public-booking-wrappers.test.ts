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
  // RD-2. The deposit a visitor would be asked for on one opted-in vehicle,
  // resolved through the same function the internal flow uses.
  'public.public_booking_deposits(uuid, uuid[])',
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
  it('declares all six in public', async () => {
    const rows = await db.sql<{ proname: string }>(
      `select p.proname from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'public_booking%'
        order by p.proname`,
    )
    expect(rows.map((r) => r.proname)).toEqual([
      'public_booking_agency',
      'public_booking_create_lead',
      // RD-2 added this one. It is held to the same rules as the other five
      // and the assertions below cover it without exception.
      'public_booking_deposits',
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
      // RD-2: app.public_booking_deposits. Sorted after the two lead
      // signatures because "_ids uuid[]" orders after "_id uuid, ...".
      'p_organization_id uuid, p_vehicle_ids uuid[]',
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
     * the migration: `authenticated` holds execute on none of the six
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
    expect(rows).toHaveLength(6)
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

/**
 * R-2 / D-8: the entitlement wrapper, which is granted differently and
 * deliberately.
 *
 * The six wrappers above are service_role-only because the Edge Function is
 * their only caller. This one is called by a browser — Settings asks whether
 * the agency's plan includes a public booking page — so it is granted to
 * `authenticated`, exactly as the `app` function it wraps already was. That is
 * the one case where "granted to authenticated" is the correct answer rather
 * than the mistake this file exists to catch, so it is asserted explicitly
 * instead of being folded into the list.
 *
 * Until `20270122100000` there was no wrapper at all, the browser's `.rpc` call
 * answered PGRST202 every time, and the card's `?? true` turned every failure
 * into "allowed". The gate had never executed for any agency.
 */
describe('the public booking entitlement wrapper', () => {
  const WRAPPER = 'public.plan_allows_public_booking(uuid)'
  const INNER = 'app.plan_allows_public_booking(uuid)'

  it('exists in the schema PostgREST exposes', async () => {
    const rows = await db.sql<{ proname: string }>(
      `select p.proname
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'plan_allows_public_booking'
          and pg_get_function_identity_arguments(p.oid) = 'p_organization_id uuid'`,
    )
    expect(rows).toHaveLength(1)
  })

  it('carries no privilege of its own', async () => {
    const [row] = await db.sql<{ prosecdef: boolean; config: string[] | null }>(
      `select p.prosecdef, p.proconfig as config
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'plan_allows_public_booking'`,
    )
    expect(row!.prosecdef).toBe(false)
    expect(row!.config).toContain('search_path=""')
  })

  it('delegates rather than reimplementing the entitlement', async () => {
    const [row] = await db.sql<{ src: string }>(
      `select pg_get_functiondef(p.oid) as src
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'plan_allows_public_booking'`,
    )
    expect(row!.src).toContain('app.plan_allows_public_booking')
  })

  it('refuses anon and admits authenticated, matching the function it wraps', async () => {
    expect(await privilege('anon', WRAPPER)).toBe(false)
    expect(await privilege('authenticated', WRAPPER)).toBe(true)
    expect(await privilege('service_role', WRAPPER)).toBe(true)

    // The grants are copied from the inner function, not invented here.
    expect(await privilege('anon', INNER)).toBe(false)
    expect(await privilege('authenticated', INNER)).toBe(true)
  })

  it('leaves the inner function a definer with its own caller check', async () => {
    const [row] = await db.sql<{ prosecdef: boolean; src: string }>(
      `select p.prosecdef, pg_get_functiondef(p.oid) as src
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'plan_allows_public_booking'`,
    )
    expect(row!.prosecdef).toBe(true)
    expect(row!.src).toContain('is_org_member')
  })

  it('does not expose the billing primitive the entitlement reads', async () => {
    // plan_includes_public_booking has no caller check of its own. Wrapping the
    // member-gated function and not this one is the whole point.
    expect(await privilege('anon', 'app.plan_includes_public_booking(uuid)')).toBe(false)
    expect(await privilege('authenticated', 'app.plan_includes_public_booking(uuid)')).toBe(false)

    const rows = await db.sql<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'plan_includes_public_booking'`,
    )
    expect(rows).toHaveLength(0)
  })

  it('corrects the comment that described the defect as the design', async () => {
    const [row] = await db.sql<{ description: string | null }>(
      `select obj_description(p.oid, 'pg_proc') as description
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'plan_includes_public_booking'`,
    )
    expect(row!.description).not.toMatch(/Browsers use app\./)
    expect(row!.description).toMatch(/public\.plan_allows_public_booking/)
  })
})
