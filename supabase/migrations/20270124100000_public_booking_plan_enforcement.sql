-- =============================================================================
-- The public booking plan entitlement, enforced where the write happens
-- =============================================================================
--
-- WHAT WAS WRONG, precisely. `app.public_booking_agency` already answers
-- `accepts_requests = app.billing_may_write(o.id) and
-- app.plan_includes_public_booking(o.id) is not false`, so a page belonging to
-- an agency whose plan excludes public booking already shows a telephone number
-- where the form would be. But `app.public_booking_create_lead` never asked the
-- plan question at all. It checks `public_booking_is_open` -- the master switch
-- and closure -- and `billing_require_write`, and nothing else.
--
-- So the entitlement was enforced by the absence of a form. A POST straight at
-- the Edge Function, which is a public endpoint by design, created the lead
-- regardless. That is frontend-only enforcement wearing a server-side coat: the
-- only thing standing between a non-entitled agency and a public booking was
-- that the page did not render a button.
--
-- WHAT THIS CHANGES FOR AGENCIES THAT ALREADY EXIST: nothing, and that was
-- measured rather than assumed. An earlier draft of this comment claimed
-- `app.billing_platform_configured()` was false in this deployment. **It is
-- true on staging** -- Stripe is reported configured and six plans are active
-- -- so the entitlement is live there, not dormant. The reason nothing changes
-- is different and narrower:
--
--   Pevvy QA Tenant A is the only agency with `public_booking_enabled`, and it
--   holds an ACTIVE `business_monthly` subscription, whose
--   `plan_vehicle_limits.allows_public_booking` is true. It is entitled.
--
--   The other three agencies have no subscription at all, so the effective
--   plan key is null, no `plan_vehicle_limits` row matches, and the existing
--   `coalesce(..., true)` answers true. All three have public booking switched
--   off regardless.
--
-- So zero existing agencies are refused by this migration. What it does change
-- is the future: `starter_monthly` and `starter_yearly` carry
-- `allows_public_booking = false`, so an agency moved onto a starter plan would
-- stop accepting public booking requests -- correctly, and for the first time,
-- because until now only the form was hidden and the endpoint still accepted.
--
-- WHAT IS DELIBERATELY NOT CHANGED.
--
--   * `app.public_booking_is_open` still asks only about the master switch and
--     closure. Gating it on the plan would take the whole page down -- the slug
--     would answer as though the agency did not exist -- and a fleet is still
--     the agency's whether or not their plan includes a booking form. The
--     established decision is that the page survives and the form is replaced
--     by a telephone number, and that decision stands.
--
--   * BILLING RESTRICTION IS NOT PLAN ENTITLEMENT. An agency behind on payment
--     keeps its page and loses the form, through `billing_require_write`, and
--     that is unchanged here. An agency whose plan never included the feature
--     is a different question, answered separately and with the same outcome.
--
--   * No subscription semantics, no plan row, no price and no Stripe setting is
--     touched. `plan_vehicle_limits.allows_public_booking` keeps its default of
--     true and its one exception, the starter tier, exactly as
--     `20261113100100` set them.
--
--   * The 9-argument overload is left alone. It is `app`-schema and granted to
--     `service_role` only, and the sole route from outside the database is
--     `public.public_booking_create_lead`, which reaches the 11-argument form
--     redefined here. The guard sits on the path that can actually be called.
--
-- THE REFUSAL SAYS NOTHING ABOUT THE PLAN. It is word for word the refusal a
-- closed page already gives, so a stranger cannot learn an agency's commercial
-- arrangements by probing the endpoint, and the Edge Function's existing
-- handling of that message needs no change.
--
-- WHY THERE IS NO CACHE, NO BOUNDED GRACE AND NO "UNAVAILABLE" STATE.
-- `app.plan_includes_public_booking` is a `stable` SQL read over
-- `organizations`, `plan_vehicle_limits` and the effective subscription, all
-- local. It performs no network call and has no failure mode of its own: if it
-- cannot answer, the transaction has already failed and the request is refused.
-- A previously verified entitlement reused for a bounded period would be a
-- cache over a local read -- more machinery, a new staleness window, and no
-- availability gained. The indefinite entitlement that did exist was in the
-- browser, where a PGRST202 became "allowed" because the wrapper this release
-- adds did not exist, and it is gone.
-- =============================================================================

create or replace function app.public_booking_create_lead(
  p_organization_id uuid, p_vehicle_id uuid, p_from timestamptz, p_to timestamptz,
  p_full_name text, p_email text, p_phone text, p_note text,
  p_estimated_distance integer, p_phone_country_code text, p_phone_e164 text
)
returns table (lead_id uuid, reference text, created boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_result record;
  v_country public.country_code;
begin
  -- The plan, asked before anything about the visitor is looked at. `is false`
  -- rather than `not`, so it matches app.public_booking_agency exactly: a null
  -- means the agency does not exist, which public_booking_is_open already
  -- refuses inside the delegation below.
  if app.plan_includes_public_booking(p_organization_id) is false then
    raise exception 'This agency is not accepting booking requests.' using errcode = '42501';
  end if;

  if nullif(btrim(coalesce(p_phone, '')), '') is null
     or p_phone_country_code is null
     or p_phone_e164 !~ '^\+[1-9][0-9]{1,14}$' then
    raise exception 'A valid country-qualified phone number is required.' using errcode = '22023';
  end if;
  begin v_country := upper(btrim(p_phone_country_code))::public.country_code;
  exception when invalid_text_representation then
    raise exception 'Choose a valid phone country.' using errcode = '22023';
  end;
  select * into v_result from app.public_booking_create_lead(
    p_organization_id, p_vehicle_id, p_from, p_to, p_full_name, p_email,
    p_phone, p_note, p_estimated_distance
  );
  if v_result.created then
    update public.booking_leads l set phone_country_code = v_country, phone_e164 = p_phone_e164
     where l.id = v_result.lead_id and l.organization_id = p_organization_id;
  end if;
  return query select v_result.lead_id, v_result.reference, v_result.created;
end;
$$;

comment on function app.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text) is
  'Records a public booking request, with a country-qualified phone. Refuses when the agency''s plan does not include public booking, in the same words a closed page uses, so the endpoint cannot be probed for an agency''s commercial arrangements. The page already hid the form; this is the half that was missing.';

-- ---------------------------------------------------------------------------
-- The assertions that matter
-- ---------------------------------------------------------------------------

do $verify$
declare
  v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'public_booking_create_lead'
     and p.pronargs = 11;

  if v_src is null then
    raise exception 'Public booking: the 11-argument create_lead is missing.';
  end if;
  if position('plan_includes_public_booking' in v_src) = 0 then
    raise exception 'Public booking: the write path does not check the plan entitlement.';
  end if;
  if position('SECURITY DEFINER' in v_src) = 0 then
    raise exception 'Public booking: create_lead is no longer SECURITY DEFINER.';
  end if;
  if position('search_path TO ''''' in v_src) = 0 then
    raise exception 'Public booking: create_lead no longer pins an empty search_path.';
  end if;

  -- Still unreachable by a browser role. The Edge Function holds the service
  -- role; anon and authenticated must hold nothing, here or on the entitlement.
  if has_function_privilege('anon', 'app.public_booking_create_lead(uuid,uuid,timestamptz,timestamptz,text,text,text,text,integer,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.public_booking_create_lead(uuid,uuid,timestamptz,timestamptz,text,text,text,text,integer,text,text)', 'EXECUTE') then
    raise exception 'Public booking: create_lead became callable by a browser role.';
  end if;
  if has_function_privilege('anon', 'app.plan_includes_public_booking(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.plan_includes_public_booking(uuid)', 'EXECUTE') then
    raise exception 'Public booking: the entitlement primitive became client-callable.';
  end if;

  -- The page's own answer must keep agreeing with the write path, or the form
  -- and the endpoint drift apart again.
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'public_booking_agency';
  if v_src is null or position('plan_includes_public_booking' in v_src) = 0 then
    raise exception 'Public booking: the page no longer reflects the plan entitlement.';
  end if;
end
$verify$;
