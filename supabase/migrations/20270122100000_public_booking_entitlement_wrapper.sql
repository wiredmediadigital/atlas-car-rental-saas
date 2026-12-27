-- =============================================================================
-- R-2 / D-8: the public booking entitlement gate has never once executed
-- =============================================================================
--
-- WHAT WAS WRONG. `BookingPageCard` calls `.rpc('plan_allows_public_booking')`.
-- The only function of that name is `app.plan_allows_public_booking(uuid)`, and
-- `config.toml` exposes `public` and `graphql_public` only, so PostgREST
-- answers `PGRST202` every time -- measured, not inferred: a request for the
-- `app` schema answers `PGRST106`, "Only the following schemas are exposed:
-- public".
--
-- WHY NO SCREEN EVER BROKE, AND WHY THAT IS THE PROBLEM. `fetchPlanAllows`
-- throws, TanStack Query captures the error, the card never renders it, and
-- `entitlement.data ?? true` resolves to true. So the gate has been open for
-- every agency since the day it was written. No agency has ever seen the
-- "your current plan does not include a public booking page" notice, and no
-- plan has ever prevented the switch being turned on. The entitlement is meant
-- to fail open -- a paying agency should not lose a feature to a lookup error
-- -- but it has been failing open *unconditionally*, which is not a gate.
--
-- THE `app` SCHEMA IS NOT EXPOSED. Not for this, not for anything. 68 of its
-- functions are granted to `authenticated`, including `assign_invoice_number`,
-- which increments an agency's statutory invoice counter with no membership
-- check of its own. The fix is the wrapper pattern CLAUDE.md mandates and that
-- `20261229100000` and `20261230100000` already demonstrate.
--
-- INVOKER RIGHTS, NEVER DEFINER. The wrapper carries no privilege. The inner
-- function is SECURITY DEFINER because it must read billing state, and it does
-- its own caller check: a verified member or the service role gets a boolean,
-- everyone else gets null -- the same answer as for an organization that does
-- not exist, so it reveals neither the plan nor whether the agency is real.
-- The wrapper must not add to that, and an invoker-rights wrapper cannot.
--
-- GRANTS MATCH THE FUNCTION IT WRAPS. `app.plan_allows_public_booking` is
-- granted to `authenticated` and `service_role` and revoked from `public` and
-- `anon`. The wrapper is granted identically. A wrapper that is reachable by
-- someone the inner function refuses would be a new door, not an entry point.
--
-- NOTHING ELSE IS EXPOSED. One function, named explicitly. No loop over a
-- schema, no `grant ... on all functions`.
--
-- THE COMMENT ON THE INNER FUNCTION WAS ALSO WRONG and is corrected here:
-- `20261113100100` says "Browsers use app.plan_allows_public_booking". Browsers
-- cannot reach the `app` schema and never could. That sentence is the whole
-- defect, written down as though it were the design.
--
-- WHAT THIS DOES NOT CHANGE. The inner function's signature, body, volatility,
-- security mode and grants are untouched -- only its comment. No RLS policy, no
-- role, no other function, and nothing about public booking's runtime path:
-- the Edge Function already reaches its own wrappers from `20261229100000`.
-- =============================================================================

create or replace function public.plan_allows_public_booking(p_organization_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.plan_allows_public_booking(p_organization_id);
$$;

comment on function public.plan_allows_public_booking(uuid) is
  'Public entry point for app.plan_allows_public_booking, so Settings can ask whether this agency''s plan includes a public booking page. PostgREST exposes only the public schema, so the app function was unreachable from a browser and the gate had never executed. Carries no privilege of its own: invoker rights, and the inner function does the member check.';

-- Identical to the grants on the function it wraps.
revoke all on function public.plan_allows_public_booking(uuid) from public, anon;
grant execute on function public.plan_allows_public_booking(uuid) to authenticated, service_role;

-- The sentence that described the defect as the design.
comment on function app.plan_includes_public_booking(uuid) is
  'Does the plan of this agency''s effective subscription include public booking? Fails open. No caller check: service_role only. Browsers reach it through public.plan_allows_public_booking, which wraps app.plan_allows_public_booking; the app schema is not exposed to PostgREST and never has been.';

-- ---------------------------------------------------------------------------
-- The assertions that matter
-- ---------------------------------------------------------------------------

do $verify$
declare
  v_oid oid;
  v_src text;
begin
  select p.oid into v_oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'plan_allows_public_booking'
     and pg_get_function_identity_arguments(p.oid) = 'p_organization_id uuid';

  if v_oid is null then
    raise exception 'R-2: public.plan_allows_public_booking(uuid) was not created.';
  end if;

  -- Invoker rights. A definer wrapper would silently become a second, wider
  -- door to billing state, which is the one thing this change must not do.
  if (select p.prosecdef from pg_proc p where p.oid = v_oid) then
    raise exception 'R-2: the wrapper is SECURITY DEFINER. It must carry no privilege of its own.';
  end if;

  -- An empty search_path, so the delegation cannot be redirected by a caller's
  -- own search_path.
  v_src := pg_get_functiondef(v_oid);
  if position('search_path TO ''''' in v_src) = 0 then
    raise exception 'R-2: the wrapper does not pin an empty search_path.';
  end if;

  -- It must delegate, not reimplement. A copy of the entitlement logic here
  -- would drift from the one the Edge Function and the guard use.
  if position('app.plan_allows_public_booking' in v_src) = 0 then
    raise exception 'R-2: the wrapper does not delegate to the app function.';
  end if;

  -- The grant shape, both directions.
  if has_function_privilege('anon', v_oid, 'EXECUTE') then
    raise exception 'R-2: anon can execute the wrapper.';
  end if;
  if not has_function_privilege('authenticated', v_oid, 'EXECUTE') then
    raise exception 'R-2: authenticated cannot execute the wrapper, so the gate still never runs.';
  end if;
  if not has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'R-2: service_role cannot execute the wrapper.';
  end if;

  -- The inner function is untouched apart from its comment.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'plan_allows_public_booking' and p.prosecdef
  ) then
    raise exception 'R-2: app.plan_allows_public_booking is missing or no longer SECURITY DEFINER.';
  end if;
  if has_function_privilege('anon', 'app.plan_allows_public_booking(uuid)', 'EXECUTE') then
    raise exception 'R-2: anon gained execute on the app function.';
  end if;

  -- The boundary this change exists to respect.
  if exists (
    select 1 from pg_namespace n
     where n.nspname = 'app' and has_schema_privilege('anon', n.nspname, 'USAGE')
  ) then
    raise exception 'R-2: anon has USAGE on the app schema.';
  end if;
end
$verify$;
