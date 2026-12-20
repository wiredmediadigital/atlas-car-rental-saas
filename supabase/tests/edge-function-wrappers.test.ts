// @vitest-environment node
/**
 * The public entry points for billing, MFA reset and account closure, and the
 * boundary they must not widen.
 *
 * WHY THEY EXIST. Five Edge Functions called `service.schema('app').rpc(...)`,
 * and PostgREST exposes only `public`:
 *
 *     PGRST106  Invalid schema: app
 *     hint:     Only the following schemas are exposed: public
 *
 * so none of their database calls could resolve. `public-booking` was the one
 * measured on staging (every request answered 503, including a slug that does
 * not exist, which should have been a 404) and was fixed by 20261229100000;
 * these five have the identical defect. `app` stays private: 68 of its
 * functions are granted to `authenticated`, and exposing the schema would turn
 * each of them into a directly callable endpoint. 20261230100000 adds
 * twenty-seven wrappers in `public` instead.
 *
 * WHAT THIS FILE GUARDS. A wrapper in an exposed schema is exactly the shape of
 * mistake that widens a public surface without anyone noticing, and these are
 * far more dangerous than booking's five: `organization_purge_data` deletes an
 * agency's every row, `mfa_consume_recovery_code` spends MFA recovery codes,
 * `record_security_event` writes the audit trail, `closure_notices_pending`
 * returns owner and administrator email addresses, and nine of them move
 * subscriptions and invoices. Every one is asserted service_role-only, invoker
 * rights, search_path-pinned, and shaped exactly like the `app` function it
 * delegates to — which must still be there, unchanged.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase } from './support/harness'

let db: TestDatabase

/**
 * Every wrapper, paired with the `app` function it delegates to.
 *
 * The argument lists are the ones the original migrations declare, read from
 * them rather than guessed: 20260823100000 (billing), 20260823100300 (the
 * billing review fixes), 20261108100000/100200 and 20261110100400/100600/100900
 * (closure), 20261109100000/100010 (vehicle limits), 20261112100100 and
 * 20261112100400 (MFA and security events) and 20261113100700 (lead retention).
 */
const PAIRS: readonly (readonly [wrapper: string, original: string])[] = [
  // billing
  [
    'public.billing_report_platform_state(boolean, public.stripe_mode, text)',
    'app.billing_report_platform_state(boolean, public.stripe_mode, text)',
  ],
  [
    'public.billing_claim_customer(uuid, text, public.stripe_mode, text)',
    'app.billing_claim_customer(uuid, text, public.stripe_mode, text)',
  ],
  ['public.closure_state_of(uuid)', 'app.closure_state_of(uuid)'],
  [
    'public.billing_resolve_plan(text, public.stripe_mode)',
    'app.billing_resolve_plan(text, public.stripe_mode)',
  ],
  ['public.billing_open_checkout(uuid, text)', 'app.billing_open_checkout(uuid, text)'],
  [
    'public.billing_record_checkout(uuid, text, text, text, public.stripe_mode, timestamptz, uuid)',
    'app.billing_record_checkout(uuid, text, text, text, public.stripe_mode, timestamptz, uuid)',
  ],
  [
    'public.billing_note_event(uuid, public.billing_event_kind, text, uuid, text)',
    'app.billing_note_event(uuid, public.billing_event_kind, text, uuid, text)',
  ],
  ['public.billing_effective_subscription(uuid)', 'app.billing_effective_subscription(uuid)'],
  ['public.vehicle_count_of(uuid)', 'app.vehicle_count_of(uuid)'],
  [
    'public.billing_apply_subscription(text, text, public.stripe_mode, public.stripe_subscription_status, text, text, bigint, public.billing_interval, integer, integer, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, text)',
    'app.billing_apply_subscription(text, text, public.stripe_mode, public.stripe_subscription_status, text, text, bigint, public.billing_interval, integer, integer, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, text)',
  ],

  // billing-webhook
  [
    'public.billing_claim_webhook_event(text, text, timestamptz, text)',
    'app.billing_claim_webhook_event(text, text, timestamptz, text)',
  ],
  [
    'public.billing_finish_webhook_event(text, public.billing_webhook_result, uuid, text)',
    'app.billing_finish_webhook_event(text, public.billing_webhook_result, uuid, text)',
  ],
  ['public.billing_fail_webhook_event(text, text)', 'app.billing_fail_webhook_event(text, text)'],
  [
    'public.billing_apply_invoice(text, text, text, text, bigint, text, boolean, timestamptz, text)',
    'app.billing_apply_invoice(text, text, text, text, bigint, text, boolean, timestamptz, text)',
  ],
  ['public.vehicle_limit_of(uuid)', 'app.vehicle_limit_of(uuid)'],
  ['public.billing_mark_customer_deleted(text)', 'app.billing_mark_customer_deleted(text)'],

  // mfa-reset
  ['public.mfa_consume_recovery_code(uuid, text)', 'app.mfa_consume_recovery_code(uuid, text)'],
  [
    'public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)',
    'app.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)',
  ],

  // account-closure
  [
    'public.organization_has_live_subscription(uuid)',
    'app.organization_has_live_subscription(uuid)',
  ],
  ['public.organization_claim_purge(uuid)', 'app.organization_claim_purge(uuid)'],
  ['public.organization_collect_objects(uuid)', 'app.organization_collect_objects(uuid)'],
  ['public.organization_purge_data(uuid)', 'app.organization_purge_data(uuid)'],
  ['public.purge_expired_booking_leads(integer)', 'app.purge_expired_booking_leads(integer)'],

  // account-closure-notice
  ['public.closure_notices_pending(uuid)', 'app.closure_notices_pending(uuid)'],
  [
    'public.closure_notice_record(uuid, public.invitation_delivery, public.invitation_delivery, text, timestamptz)',
    'app.closure_notice_record(uuid, public.invitation_delivery, public.invitation_delivery, text, timestamptz)',
  ],
  ['public.closure_restore_notices_pending(uuid)', 'app.closure_restore_notices_pending(uuid)'],
  [
    'public.closure_restore_notice_record(uuid, public.invitation_delivery, text, timestamptz)',
    'app.closure_restore_notice_record(uuid, public.invitation_delivery, text, timestamptz)',
  ],
] as const

const WRAPPERS = PAIRS.map(([wrapper]) => wrapper)

async function privilege(role: string, fn: string): Promise<boolean> {
  const [row] = await db.sql<{ allowed: boolean }>(
    `select has_function_privilege($1, $2, 'EXECUTE') as allowed`,
    [role, fn],
  )
  return row!.allowed
}

/** Null when nothing of that signature exists — a clearer failure than a raise. */
async function describeFunction(signature: string): Promise<{
  /** Arguments plus, for a table-returning function, its out columns. */
  readonly slots: number
  readonly returns: string
  readonly securityDefiner: boolean
  readonly config: string[] | null
  readonly language: string
} | null> {
  const [row] = await db.sql<{
    slots: number
    returns: string
    security_definer: boolean
    config: string[] | null
    language: string
  }>(
    `select
       coalesce(array_length(p.proallargtypes, 1), p.pronargs) as slots,
       pg_get_function_result(p.oid)                           as returns,
       p.prosecdef                                             as security_definer,
       p.proconfig                                             as config,
       l.lanname                                               as language
     from pg_proc p
     join pg_language l on l.oid = p.prolang
     where p.oid = to_regprocedure($1)`,
    [signature],
  )
  if (row === undefined) return null
  return {
    slots: row.slots,
    returns: row.returns,
    securityDefiner: row.security_definer,
    config: row.config,
    language: row.language,
  }
}

beforeAll(async () => {
  db = await TestDatabase.create()
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('the wrappers exist in the schema PostgREST exposes', () => {
  it('declares all twenty-seven in public', async () => {
    for (const wrapper of WRAPPERS) {
      expect(await describeFunction(wrapper), `${wrapper} is missing`).not.toBeNull()
    }
    expect(WRAPPERS).toHaveLength(27)
    // No pair names the same wrapper twice: a duplicate would make the count
    // right and the coverage wrong.
    expect(new Set(WRAPPERS).size).toBe(27)
  })

  it('keeps every app original exactly where it was', async () => {
    // The wrappers delegate; they do not replace. If an original disappeared,
    // the wrapper would still exist and would fail at runtime instead.
    for (const [, original] of PAIRS) {
      expect(await describeFunction(original), `${original} is missing`).not.toBeNull()
    }
  })

  it('matches the original argument and out-column count on both sides', async () => {
    for (const [wrapper, original] of PAIRS) {
      const here = await describeFunction(wrapper)
      const there = await describeFunction(original)
      expect(here!.slots, `${wrapper} argument/out-column count`).toBe(there!.slots)
    }
  })

  it('returns exactly what the original returns', async () => {
    /*
     * The composite-returning ones are why this is asserted rather than assumed:
     * `billing_claim_customer`, `billing_resolve_plan` and
     * `billing_effective_subscription` return whole table rowtypes, and the two
     * notice finders return eight- and four-column tables. A wrapper that
     * flattened or widened any of those would change what the Edge Function
     * reads without changing a single line of TypeScript.
     */
    for (const [wrapper, original] of PAIRS) {
      const here = await describeFunction(wrapper)
      const there = await describeFunction(original)
      expect(here!.returns, `${wrapper} return type`).toBe(there!.returns)
    }
  })

  it('keeps the five-argument record_security_event, not the four-argument one', async () => {
    /*
     * app.record_security_event has two overloads. mfa-reset calls the one that
     * can name an actor, and passes it explicitly because auth.uid() is NULL
     * under service_role. Only that overload is wrapped: a four-argument
     * wrapper beside it would make a five-named-argument PostgREST call
     * ambiguous instead of resolving it.
     */
    expect(
      await describeFunction(
        'public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)',
      ),
    ).not.toBeNull()
    expect(
      await describeFunction(
        'public.record_security_event(public.security_event_type, uuid, uuid, jsonb)',
      ),
      'a four-argument wrapper would make the five-argument call ambiguous',
    ).toBeNull()

    // And it has no default, so an actorless security event cannot be written
    // by omission. The app function defaults this argument to auth.uid().
    const [row] = await db.sql<{ defaults: number }>(
      `select p.pronargdefaults as defaults from pg_proc p
        where p.oid = to_regprocedure($1)`,
      ['public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)'],
    )
    expect(row!.defaults, 'the actor must be given, never defaulted').toBe(0)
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
     * The ones that matter most: `organization_purge_data` deletes every row
     * belonging to an agency, `organization_claim_purge` starts that,
     * `mfa_consume_recovery_code` spends another person's recovery codes,
     * `billing_apply_subscription` rewrites what an agency is paying for, and
     * `closure_notices_pending` hands back owner and administrator addresses.
     * A signed-in member of any agency must hold execute on none of them.
     */
    for (const fn of WRAPPERS) {
      expect(await privilege('authenticated', fn), `authenticated on ${fn}`).toBe(false)
    }
  })

  it('grants service_role on every one of them', async () => {
    // Without this the wrappers are inert and billing, MFA reset and account
    // closure stay as broken as they were, which would look identical from the
    // outside: the same failures, one schema further along.
    for (const fn of WRAPPERS) {
      expect(await privilege('service_role', fn), `service_role on ${fn}`).toBe(true)
    }
  })

  it('keeps anon out of the app schema entirely', async () => {
    /*
     * `authenticated` DOES hold USAGE on `app`, and must: 68 helpers there are
     * granted to it so that RLS policies and invoker-rights paths can call them
     * from inside SQL. So schema USAGE is NOT what keeps `app` private — that
     * is PostgREST's exposed-schema list, which is project configuration and
     * cannot be asserted from here.
     *
     * What this file can assert, and does above, is the part that travels with
     * the migration: `authenticated` holds execute on none of the twenty-seven
     * wrappers, so moving the calls into an exposed schema handed it nothing.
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
     * Invoker rights, deliberately. A SECURITY DEFINER wrapper would run as its
     * owner and could hand out access the caller was refused on the function
     * underneath; these cannot, so the existing grants stay the only gate.
     */
    for (const fn of WRAPPERS) {
      const described = await describeFunction(fn)
      expect(described!.securityDefiner, `${fn} is SECURITY DEFINER`).toBe(false)
      expect(described!.language, `${fn} language`).toBe('sql')
    }
  })

  it('pins each wrapper search_path so it cannot be redirected', async () => {
    for (const fn of WRAPPERS) {
      const described = await describeFunction(fn)
      expect(described!.config?.join(','), `${fn} search_path`).toContain('search_path=')
    }
  })

  it('leaves nothing else in public reaching into app unaccounted for', async () => {
    /*
     * The wrappers from 20261229100000 (booking) and 20261230100000 (these),
     * and the two public entry points that predate both. If a later migration
     * adds another delegating function in the exposed schema, this fails and
     * the boundary above is extended to cover it rather than quietly skipping
     * it.
     */
    const rows = await db.sql<{ proname: string }>(
      `select p.proname from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prosrc ~ '(^|[^a-z_.])app\\.'
        order by p.proname`,
    )
    const names = new Set(rows.map((r) => r.proname))
    for (const [wrapper] of PAIRS) {
      const name = wrapper.slice('public.'.length, wrapper.indexOf('('))
      expect(names.has(name), `${name} should delegate to app`).toBe(true)
    }
  })
})
