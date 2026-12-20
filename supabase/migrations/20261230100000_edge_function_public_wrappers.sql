-- The remaining Edge Functions reach their database functions through the exposed schema
--
-- THE DEFECT, measured rather than guessed. 20261229100000 fixed `public-booking`
-- after every request to it answered HTTP 503 on staging -- including a request
-- for a slug that does not exist, which should have been a 404, because it
-- failed before any slug was resolved. PostgREST said why:
--
--     PGRST106  Invalid schema: app
--     hint:     Only the following schemas are exposed: public
--
-- `public-booking` was not the only function calling `service.schema('app')`.
-- Five others do, and every one of their database calls fails the same way:
--
--     billing                  10 functions  (platform state, customer claim,
--                                            closure state, plan resolution,
--                                            checkout, the event note, the
--                                            effective subscription, the fleet
--                                            count, subscription application)
--     billing-webhook           9 functions  (the webhook ledger, subscription
--                                            and invoice application, the fleet
--                                            check, the deleted customer)
--     mfa-reset                 2 functions  (recovery code, security event)
--     account-closure           6 functions  (live subscription, purge claim,
--                                            closure state, object collection,
--                                            data purge, lead retention)
--     account-closure-notice    4 functions  (the notice finders and recorders)
--
-- Twenty-seven distinct functions once the overlaps are counted once:
-- `closure_state_of` is shared by billing and account-closure, and
-- `billing_note_event`, `vehicle_count_of` and `billing_apply_subscription` are
-- shared by billing and billing-webhook.
--
-- WHY THE SCHEMA IS NOT SIMPLY EXPOSED. The reasoning in 20261229100000 has not
-- changed: 68 functions in `app` are granted to `authenticated`, and they are
-- internal primitives meant to run inside a guarded transaction, not endpoints.
-- Exposing the schema would turn every one of them into a directly callable API
-- route for any signed-in user. That boundary is not moved to fix billing.
--
-- WHAT THIS DOES INSTEAD. Twenty-seven thin wrappers in `public`, which is
-- exposed, each delegating to its `app` counterpart. Exactly the pattern
-- 20261229100000 established, and the one `public.fleet_status_counts` and
-- `public.vehicles_import_batch` already used before it.
--
-- INVOKER RIGHTS, NOT DEFINER. The wrappers carry no privilege of their own.
-- `service_role` already holds EXECUTE on each `app` function, and the inner
-- functions are themselves SECURITY DEFINER where they need to be, so a plain
-- invoker-rights wrapper is enough. The existing grants stay the only gate:
-- anon and authenticated are refused here exactly as they are refused there,
-- and a wrapper cannot become a way around a boundary it does not hold.
--
-- These are the most privileged functions in the product -- they move money,
-- delete second factors and purge whole agencies -- so the boundary matters
-- more here than it did for booking, not less. Every one of them is
-- service_role only, and the verification block at the end of this file
-- refuses to apply the migration unless that is true of all twenty-seven.
--
-- NOTHING ABOUT THE `app` FUNCTIONS CHANGES. No signature, no body, no grant,
-- no volatility. Stripe signature verification, webhook idempotency, billing
-- authorization, tenant isolation, the MFA safeguards, the closure protections
-- and the audit trail are all exactly where they were.

set search_path = public, extensions, pg_temp;

-- =========================================================== billing ========

create or replace function public.billing_report_platform_state(
  p_configured boolean,
  p_mode       public.stripe_mode,
  p_reason     text
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.billing_report_platform_state(p_configured, p_mode, p_reason);
$$;

comment on function public.billing_report_platform_state(boolean, public.stripe_mode, text) is
  'Public entry point for app.billing_report_platform_state. Exists because the Edge Function reaches PostgREST, which exposes only the public schema. Carries no privilege of its own: service_role holds execute here and on the function it calls, and anon and authenticated hold neither.';

create or replace function public.billing_claim_customer(
  p_organization_id    uuid,
  p_stripe_customer_id text,
  p_mode               public.stripe_mode,
  p_billing_email      text default null
)
returns public.billing_customers
language sql
volatile
set search_path = ''
as $$
  select app.billing_claim_customer(
    p_organization_id, p_stripe_customer_id, p_mode, p_billing_email
  );
$$;

comment on function public.billing_claim_customer(uuid, text, public.stripe_mode, text) is
  'Public entry point for app.billing_claim_customer. The advisory lock, the first-mapping-wins rule and the row it returns are all unchanged.';

create or replace function public.closure_state_of(p_organization_id uuid)
returns public.closure_state
language sql
stable
set search_path = ''
as $$
  select app.closure_state_of(p_organization_id);
$$;

comment on function public.closure_state_of(uuid) is
  'Public entry point for app.closure_state_of. Called by billing (to refuse a checkout for a closing agency) and by the closure runner.';

create or replace function public.billing_resolve_plan(p_plan_key text, p_mode public.stripe_mode)
returns public.billing_plans
language sql
stable
set search_path = ''
as $$
  select app.billing_resolve_plan(p_plan_key, p_mode);
$$;

comment on function public.billing_resolve_plan(text, public.stripe_mode) is
  'Public entry point for app.billing_resolve_plan. This is where a plan KEY becomes a Stripe PRICE; a price arriving in a request body is still never read.';

create or replace function public.billing_open_checkout(
  p_organization_id uuid,
  p_plan_key        text
)
returns text
language sql
stable
set search_path = ''
as $$
  select app.billing_open_checkout(p_organization_id, p_plan_key);
$$;

comment on function public.billing_open_checkout(uuid, text) is
  'Public entry point for app.billing_open_checkout.';

create or replace function public.billing_record_checkout(
  p_organization_id   uuid,
  p_stripe_session_id text,
  p_plan_key          text,
  p_stripe_price_id   text,
  p_mode              public.stripe_mode,
  p_expires_at        timestamptz,
  p_created_by        uuid
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.billing_record_checkout(
    p_organization_id, p_stripe_session_id, p_plan_key, p_stripe_price_id,
    p_mode, p_expires_at, p_created_by
  );
$$;

comment on function public.billing_record_checkout(uuid, text, text, text, public.stripe_mode, timestamptz, uuid) is
  'Public entry point for app.billing_record_checkout.';

create or replace function public.billing_note_event(
  p_organization_id uuid,
  p_kind            public.billing_event_kind,
  p_summary         text,
  p_actor_user_id   uuid default null,
  p_stripe_object_id text default null
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.billing_note_event(
    p_organization_id, p_kind, p_summary, p_actor_user_id, p_stripe_object_id
  );
$$;

comment on function public.billing_note_event(uuid, public.billing_event_kind, text, uuid, text) is
  'Public entry point for app.billing_note_event. This is the billing audit trail an owner reads; both billing and billing-webhook write through it.';

create or replace function public.billing_effective_subscription(p_organization_id uuid)
returns public.billing_subscriptions
language sql
stable
set search_path = ''
as $$
  select app.billing_effective_subscription(p_organization_id);
$$;

comment on function public.billing_effective_subscription(uuid) is
  'Public entry point for app.billing_effective_subscription.';

create or replace function public.vehicle_count_of(p_organization_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select app.vehicle_count_of(p_organization_id);
$$;

comment on function public.vehicle_count_of(uuid) is
  'Public entry point for app.vehicle_count_of. The fleet count the plan-change rule and the webhook tier check both compare against.';

create or replace function public.billing_apply_subscription(
  p_stripe_subscription_id text,
  p_stripe_customer_id     text,
  p_mode                   public.stripe_mode,
  p_status                 public.stripe_subscription_status,
  p_stripe_price_id        text,
  p_currency               text,
  p_amount_minor           bigint,
  p_interval               public.billing_interval,
  p_interval_count         integer,
  p_quantity               integer,
  p_current_period_start   timestamptz,
  p_current_period_end     timestamptz,
  p_cancel_at_period_end   boolean,
  p_cancel_at              timestamptz,
  p_canceled_at            timestamptz,
  p_ended_at               timestamptz,
  p_trial_start            timestamptz,
  p_trial_end              timestamptz,
  p_event_at               timestamptz,
  p_event_id               text default null
)
returns text
language sql
volatile
set search_path = ''
as $$
  select app.billing_apply_subscription(
    p_stripe_subscription_id, p_stripe_customer_id, p_mode, p_status,
    p_stripe_price_id, p_currency, p_amount_minor, p_interval,
    p_interval_count, p_quantity, p_current_period_start, p_current_period_end,
    p_cancel_at_period_end, p_cancel_at, p_canceled_at, p_ended_at,
    p_trial_start, p_trial_end, p_event_at, p_event_id
  );
$$;

comment on function public.billing_apply_subscription(text, text, public.stripe_mode, public.stripe_subscription_status, text, text, bigint, public.billing_interval, integer, integer, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, text) is
  'Public entry point for app.billing_apply_subscription. Staleness, the unknown-customer ruling and the anomaly outcome are all still decided inside the function it calls, and it still returns which of them happened.';

-- ==================================================== billing-webhook =======

create or replace function public.billing_claim_webhook_event(
  p_stripe_event_id  text,
  p_event_type       text,
  p_event_created_at timestamptz,
  p_object_id        text
)
returns text
language sql
volatile
set search_path = ''
as $$
  select app.billing_claim_webhook_event(
    p_stripe_event_id, p_event_type, p_event_created_at, p_object_id
  );
$$;

comment on function public.billing_claim_webhook_event(text, text, timestamptz, text) is
  'Public entry point for app.billing_claim_webhook_event. Event idempotency is unchanged: the claim still returns "duplicate" for an event already seen.';

create or replace function public.billing_finish_webhook_event(
  p_stripe_event_id  text,
  p_result           public.billing_webhook_result,
  p_organization_id  uuid default null,
  p_failure_category text default null
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.billing_finish_webhook_event(
    p_stripe_event_id, p_result, p_organization_id, p_failure_category
  );
$$;

comment on function public.billing_finish_webhook_event(text, public.billing_webhook_result, uuid, text) is
  'Public entry point for app.billing_finish_webhook_event.';

create or replace function public.billing_fail_webhook_event(
  p_stripe_event_id  text,
  p_failure_category text
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.billing_fail_webhook_event(p_stripe_event_id, p_failure_category);
$$;

comment on function public.billing_fail_webhook_event(text, text) is
  'Public entry point for app.billing_fail_webhook_event.';

create or replace function public.billing_apply_invoice(
  p_stripe_customer_id     text,
  p_stripe_subscription_id text,
  p_invoice_id             text,
  p_invoice_status         text,
  p_amount_minor           bigint,
  p_currency               text,
  p_failed                 boolean,
  p_event_at               timestamptz,
  p_event_id               text default null
)
returns text
language sql
volatile
set search_path = ''
as $$
  select app.billing_apply_invoice(
    p_stripe_customer_id, p_stripe_subscription_id, p_invoice_id,
    p_invoice_status, p_amount_minor, p_currency, p_failed,
    p_event_at, p_event_id
  );
$$;

comment on function public.billing_apply_invoice(text, text, text, text, bigint, text, boolean, timestamptz, text) is
  'Public entry point for app.billing_apply_invoice.';

create or replace function public.vehicle_limit_of(p_organization_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select app.vehicle_limit_of(p_organization_id);
$$;

comment on function public.vehicle_limit_of(uuid) is
  'Public entry point for app.vehicle_limit_of. Null still means unlimited, and the override still wins, because none of that is decided here.';

create or replace function public.billing_mark_customer_deleted(p_stripe_customer_id text)
returns text
language sql
volatile
set search_path = ''
as $$
  select app.billing_mark_customer_deleted(p_stripe_customer_id);
$$;

comment on function public.billing_mark_customer_deleted(text) is
  'Public entry point for app.billing_mark_customer_deleted. The guard trigger that refused the direct table update this replaced is untouched.';

-- =========================================================== mfa-reset ======

create or replace function public.mfa_consume_recovery_code(p_user_id uuid, p_code text)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select app.mfa_consume_recovery_code(p_user_id, p_code);
$$;

comment on function public.mfa_consume_recovery_code(uuid, text) is
  'Public entry point for app.mfa_consume_recovery_code. It spends one unused code and answers whether it matched; nothing about that moves here. It is service_role only, as it must be: a function anon could call would be a recovery-code oracle.';

/*
 * The FIVE-ARGUMENT overload, deliberately, and with no default.
 *
 * app.record_security_event has two overloads -- (type, uuid, uuid, jsonb) and
 * (type, uuid, uuid, jsonb, uuid). mfa-reset calls the five-argument one,
 * because the four-argument one cannot name an actor. Only that overload is
 * wrapped: a four-argument wrapper in the same schema would make a five-named-
 * argument PostgREST call ambiguous rather than resolving it.
 *
 * The app function defaults p_actor_user_id to auth.uid(). An invoker-rights
 * wrapper called by service_role has no auth.uid() -- it is NULL -- so a
 * default here would quietly record an actorless security event. mfa-reset
 * already passes the actor explicitly; this wrapper requires it, so a caller
 * that forgets is refused rather than silently writing a trace that names
 * nobody.
 */
create or replace function public.record_security_event(
  p_event_type      public.security_event_type,
  p_subject_user_id uuid,
  p_organization_id uuid,
  p_detail          jsonb,
  p_actor_user_id   uuid
)
returns uuid
language sql
volatile
set search_path = ''
as $$
  select app.record_security_event(
    p_event_type, p_subject_user_id, p_organization_id, p_detail, p_actor_user_id
  );
$$;

comment on function public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid) is
  'Public entry point for the five-argument app.record_security_event. The actor has no default here: auth.uid() is NULL under service_role, and a security event that names nobody is worse than a refused one.';

-- ===================================================== account-closure ======

create or replace function public.organization_has_live_subscription(p_organization_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.organization_has_live_subscription(p_organization_id);
$$;

comment on function public.organization_has_live_subscription(uuid) is
  'Public entry point for app.organization_has_live_subscription. The purge refuses while a subscription is live; this is how the runner asks.';

create or replace function public.organization_claim_purge(p_organization_id uuid)
returns boolean
language sql
volatile
set search_path = ''
as $$
  select app.organization_claim_purge(p_organization_id);
$$;

comment on function public.organization_claim_purge(uuid) is
  'Public entry point for app.organization_claim_purge. The claim is what stops two runners purging one agency at once, and it still is.';

create or replace function public.organization_collect_objects(p_organization_id uuid)
returns integer
language sql
volatile
set search_path = ''
as $$
  select app.organization_collect_objects(p_organization_id);
$$;

comment on function public.organization_collect_objects(uuid) is
  'Public entry point for app.organization_collect_objects.';

create or replace function public.organization_purge_data(p_organization_id uuid)
returns jsonb
language sql
volatile
set search_path = ''
as $$
  select app.organization_purge_data(p_organization_id);
$$;

comment on function public.organization_purge_data(uuid) is
  'Public entry point for app.organization_purge_data. It returns the per-table counts the run report prints, unchanged.';

create or replace function public.purge_expired_booking_leads(p_limit integer default 1000)
returns integer
language sql
volatile
set search_path = ''
as $$
  select app.purge_expired_booking_leads(p_limit);
$$;

comment on function public.purge_expired_booking_leads(integer) is
  'Public entry point for app.purge_expired_booking_leads. Booking lead retention, swept by the closure runner.';

-- ============================================== account-closure-notice ======

create or replace function public.closure_notices_pending(p_organization_id uuid default null)
returns table (
  organization_id   uuid,
  organization_name text,
  requested_by_name text,
  requested_at      timestamptz,
  purge_after       timestamptz,
  send_members      boolean,
  send_operator     boolean,
  recipients        text[]
)
language sql
stable
set search_path = ''
as $$
  select * from app.closure_notices_pending(p_organization_id);
$$;

comment on function public.closure_notices_pending(uuid) is
  'Public entry point for app.closure_notices_pending. It returns owner and administrator addresses, so it is service_role only, exactly like the function it calls.';

create or replace function public.closure_notice_record(
  p_organization_id uuid,
  p_members_state   public.invitation_delivery,
  p_operator_state  public.invitation_delivery,
  p_detail          text,
  p_requested_at    timestamptz
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.closure_notice_record(
    p_organization_id, p_members_state, p_operator_state, p_detail, p_requested_at
  );
$$;

comment on function public.closure_notice_record(uuid, public.invitation_delivery, public.invitation_delivery, text, timestamptz) is
  'Public entry point for app.closure_notice_record. The requested_at guard that makes a stale attempt a no-op rather than a false "sent" is unchanged.';

create or replace function public.closure_restore_notices_pending(p_organization_id uuid default null)
returns table (
  organization_id   uuid,
  organization_name text,
  restored_at       timestamptz,
  closing_again     boolean
)
language sql
stable
set search_path = ''
as $$
  select * from app.closure_restore_notices_pending(p_organization_id);
$$;

comment on function public.closure_restore_notices_pending(uuid) is
  'Public entry point for app.closure_restore_notices_pending.';

create or replace function public.closure_restore_notice_record(
  p_organization_id uuid,
  p_state           public.invitation_delivery,
  p_detail          text,
  p_restored_at     timestamptz
)
returns void
language sql
volatile
set search_path = ''
as $$
  select app.closure_restore_notice_record(
    p_organization_id, p_state, p_detail, p_restored_at
  );
$$;

comment on function public.closure_restore_notice_record(uuid, public.invitation_delivery, text, timestamptz) is
  'Public entry point for app.closure_restore_notice_record.';

-- ========================================================= the boundary =====
--
-- Every wrapper is revoked from public, anon and authenticated and granted to
-- service_role alone. `create function` grants EXECUTE to PUBLIC by default, so
-- the revoke is not belt and braces -- without it every one of these would be
-- callable by anon the moment it existed, in the schema PostgREST exposes.

do $grant$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.billing_report_platform_state(boolean, public.stripe_mode, text)',
    'public.billing_claim_customer(uuid, text, public.stripe_mode, text)',
    'public.closure_state_of(uuid)',
    'public.billing_resolve_plan(text, public.stripe_mode)',
    'public.billing_open_checkout(uuid, text)',
    'public.billing_record_checkout(uuid, text, text, text, public.stripe_mode, timestamptz, uuid)',
    'public.billing_note_event(uuid, public.billing_event_kind, text, uuid, text)',
    'public.billing_effective_subscription(uuid)',
    'public.vehicle_count_of(uuid)',
    'public.billing_apply_subscription(text, text, public.stripe_mode, public.stripe_subscription_status, text, text, bigint, public.billing_interval, integer, integer, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, text)',
    'public.billing_claim_webhook_event(text, text, timestamptz, text)',
    'public.billing_finish_webhook_event(text, public.billing_webhook_result, uuid, text)',
    'public.billing_fail_webhook_event(text, text)',
    'public.billing_apply_invoice(text, text, text, text, bigint, text, boolean, timestamptz, text)',
    'public.vehicle_limit_of(uuid)',
    'public.billing_mark_customer_deleted(text)',
    'public.mfa_consume_recovery_code(uuid, text)',
    'public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)',
    'public.organization_has_live_subscription(uuid)',
    'public.organization_claim_purge(uuid)',
    'public.organization_collect_objects(uuid)',
    'public.organization_purge_data(uuid)',
    'public.purge_expired_booking_leads(integer)',
    'public.closure_notices_pending(uuid)',
    'public.closure_notice_record(uuid, public.invitation_delivery, public.invitation_delivery, text, timestamptz)',
    'public.closure_restore_notices_pending(uuid)',
    'public.closure_restore_notice_record(uuid, public.invitation_delivery, text, timestamptz)'
  ]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
  end loop;
end
$grant$;

/*
 * The assertion that matters.
 *
 * These twenty-seven now sit in the schema PostgREST exposes, and they are the
 * most dangerous functions in the product to have put there: one of them spends
 * MFA recovery codes, one writes the security audit trail, one purges every
 * table belonging to an agency, and nine of them move subscriptions and
 * invoices. If any were callable by anon or authenticated, a signed-in member of
 * any agency could purge another agency's data or strip a stranger's second
 * factor.
 *
 * The migration refuses to apply unless every one of them is service_role only,
 * and unless none of them lost execute for service_role -- which would leave
 * billing, MFA reset and account closure just as broken as they are now, and
 * would look identical from outside: another 503.
 */
do $verify$
declare
  v_fn text;
  v_checked integer := 0;
begin
  foreach v_fn in array array[
    'public.billing_report_platform_state(boolean, public.stripe_mode, text)',
    'public.billing_claim_customer(uuid, text, public.stripe_mode, text)',
    'public.closure_state_of(uuid)',
    'public.billing_resolve_plan(text, public.stripe_mode)',
    'public.billing_open_checkout(uuid, text)',
    'public.billing_record_checkout(uuid, text, text, text, public.stripe_mode, timestamptz, uuid)',
    'public.billing_note_event(uuid, public.billing_event_kind, text, uuid, text)',
    'public.billing_effective_subscription(uuid)',
    'public.vehicle_count_of(uuid)',
    'public.billing_apply_subscription(text, text, public.stripe_mode, public.stripe_subscription_status, text, text, bigint, public.billing_interval, integer, integer, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, text)',
    'public.billing_claim_webhook_event(text, text, timestamptz, text)',
    'public.billing_finish_webhook_event(text, public.billing_webhook_result, uuid, text)',
    'public.billing_fail_webhook_event(text, text)',
    'public.billing_apply_invoice(text, text, text, text, bigint, text, boolean, timestamptz, text)',
    'public.vehicle_limit_of(uuid)',
    'public.billing_mark_customer_deleted(text)',
    'public.mfa_consume_recovery_code(uuid, text)',
    'public.record_security_event(public.security_event_type, uuid, uuid, jsonb, uuid)',
    'public.organization_has_live_subscription(uuid)',
    'public.organization_claim_purge(uuid)',
    'public.organization_collect_objects(uuid)',
    'public.organization_purge_data(uuid)',
    'public.purge_expired_booking_leads(integer)',
    'public.closure_notices_pending(uuid)',
    'public.closure_notice_record(uuid, public.invitation_delivery, public.invitation_delivery, text, timestamptz)',
    'public.closure_restore_notices_pending(uuid)',
    'public.closure_restore_notice_record(uuid, public.invitation_delivery, text, timestamptz)'
  ]
  loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception 'Edge Function wrapper: anon can execute %.', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception 'Edge Function wrapper: authenticated can execute %.', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception 'Edge Function wrapper: service_role cannot execute %.', v_fn;
    end if;
    v_checked := v_checked + 1;
  end loop;

  -- A wrapper that was never created cannot be refused, and has_function_
  -- privilege would have raised on it rather than returned false. The count is
  -- here so that a silently shortened list is a failure too.
  if v_checked <> 27 then
    raise exception 'Edge Function wrapper: % checked, expected 27.', v_checked;
  end if;

  -- The private schema stays private. If this ever fails, the wrappers are
  -- pointless and the boundary has moved without anybody deciding to move it.
  if exists (
    select 1 from pg_namespace n
     where n.nspname = 'app'
       and has_schema_privilege('anon', n.nspname, 'USAGE')
  ) then
    raise exception 'Edge Function wrapper: anon has USAGE on the app schema.';
  end if;
end
$verify$;
