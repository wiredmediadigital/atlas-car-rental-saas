-- =============================================================================
-- R-1 / D-9: an import authorization stops working the moment its opener does
-- =============================================================================
--
-- WHAT WAS WRONG. `app.customer_import_session_claim` found a live session by
-- `opened_by = p_actor` and nothing else. The role that made the session worth
-- having was checked once, when `customer_import_session_open` created it, and
-- never again. A manager could open a session, be demoted to staff, and go on
-- spending it for the rest of its window -- up to 480 minutes -- because the
-- only role check on the import path is `customer_import_create`'s
-- `has_min_role(..., 'staff')`, which a demoted manager still satisfies.
--
-- WHY THAT IS A PRIVILEGE DEFECT AND NOT A TIMING WRINKLE. This session is the
-- entire authorization for creating a customer with no phone identity and no
-- duplicate review -- the one path in the product permitted to set that rule
-- aside. Its whole value rests on having been granted by a manager. A demotion
-- is the moment the agency decides someone should no longer hold manager
-- authority, and this was the one capability that outlived the decision.
--
-- THE FIX IS ONE PREDICATE. The claim now also requires that the caller still
-- holds manager in this organization. `app.has_min_role` reads the CURRENT
-- membership row for `auth.uid()` and requires a verified second factor, so it
-- re-asks the question every time rather than trusting a role recorded hours
-- ago. The session is personal to its opener -- the claim has always required
-- `opened_by = p_actor` -- so checking the caller is checking the opener.
--
-- WHAT THIS DELIBERATELY DOES NOT DO.
--   * It does not broaden anyone's permissions. The predicate can only refuse.
--   * It does not redesign the authorization model, add a role, or change
--     `has_min_role`, `customer_import_create` or `customer_import_session_open`.
--   * It does not close or delete the session row. A demotion makes the session
--     unusable, not absent: the audit record of who authorized what, and how
--     much of it was spent, is exactly what an agency needs after a demotion.
--     If the person is promoted back inside the window, it works again, and
--     that is correct -- the question the claim asks is "are you a manager now".
--   * It does not touch the counter. `imported_count` still increments only on
--     a successful claim, so a refused claim spends nothing.
--
-- WHY A FORWARD MIGRATION. `20270113100000` created this function and belongs
-- to the Wave 2 release boundary, which is closed and applied. The schema is
-- the migration history; this is a new, later file, not an edit to that one.
-- =============================================================================

create or replace function app.customer_import_session_claim(p_organization_id uuid, p_actor uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_organization_id is null or p_actor is null then
    return null;
  end if;

  -- R-1: the role is re-checked at spend time, not only at open time. Placed
  -- before the lookup so a demoted opener cannot even take the row lock.
  if not app.has_min_role(p_organization_id, 'manager'::public.org_role) then
    return null;
  end if;

  select s.id into v_id
    from public.customer_import_sessions s
   where s.organization_id = p_organization_id
     and s.opened_by = p_actor
     and s.closed_at is null
     and s.expires_at > now()
   order by s.opened_at desc
   limit 1
   for update;
  if v_id is null then
    return null;
  end if;
  update public.customer_import_sessions
     set imported_count = imported_count + 1
   where id = v_id;
  return v_id;
end;
$$;

comment on function app.customer_import_session_claim(uuid, uuid) is
  'Spends one record of the caller''s own open import authorization, and returns its id. Returns null when there is no live session for this caller OR when the caller no longer holds manager in this organization: the authorization is re-checked at spend time, so a demotion ends it immediately rather than at expiry.';

-- `create or replace` keeps the existing ACL, but the privilege is the point of
-- the function, so it is restated rather than assumed.
revoke all on function app.customer_import_session_claim(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The assertions that matter
-- ---------------------------------------------------------------------------

do $verify$
declare
  v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app'
     and p.proname = 'customer_import_session_claim'
     and pg_get_function_identity_arguments(p.oid) = 'p_organization_id uuid, p_actor uuid';

  if v_src is null then
    raise exception 'R-1: app.customer_import_session_claim(uuid, uuid) is missing.';
  end if;

  -- The predicate this migration exists for.
  if position('has_min_role' in v_src) = 0 then
    raise exception 'R-1: the claim does not re-check the role.';
  end if;

  -- Still a definer with an empty search path: the fix must not have cost the
  -- properties that let it read the membership table at all.
  if position('SECURITY DEFINER' in v_src) = 0 then
    raise exception 'R-1: the claim is no longer SECURITY DEFINER.';
  end if;
  if position('search_path TO ''''' in v_src) = 0 then
    raise exception 'R-1: the claim no longer pins an empty search_path.';
  end if;

  -- Still reachable by nobody but the definer-owned callers above it.
  if has_function_privilege('anon', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('service_role', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE') then
    raise exception 'R-1: the claim became directly callable.';
  end if;

  -- The caller this change is meant to protect is unchanged. If the import RPC
  -- had stopped going through the claim, the predicate would be decorative.
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'customer_import_create';
  if v_src is null or position('customer_import_session_claim' in v_src) = 0 then
    raise exception 'R-1: public.customer_import_create no longer claims a session.';
  end if;
end
$verify$;
