-- RD-2's category deposit policy could not be set from the product at all.
--
-- WHAT WAS WRONG. `public.vehicle_category_set_deposit` was created
-- SECURITY INVOKER. It does its own authorization -- membership, and a manager
-- check when the caller is `authenticated` -- and then UPDATEs
-- `public.vehicle_categories`. But `authenticated` holds SELECT on that table
-- and nothing else (20270208100000 grants exactly `select`), so the UPDATE is
-- refused for the only caller that matters:
--
--     permission denied for table vehicle_categories
--
-- `src/features/vehicles/categories.ts` calls this RPC over PostgREST as
-- `authenticated`. A manager setting a category deposit got that error, and
-- the policy never changed.
--
-- IT IS A MISSING KEYWORD, NOT A DESIGN. Every one of its five siblings --
-- vehicle_category_create, _update, _archive, _restore and _list -- is
-- SECURITY DEFINER with the same shape of guard. This one function, added by
-- RD-2 in 20270216100000, is the only one that is not.
--
-- WHY THIS AND NOT A GRANT. Granting UPDATE on public.vehicle_categories to
-- `authenticated` would work and would be wrong: it opens a direct table write
-- that bypasses the manager check entirely, which is the boundary
-- 20261206100100 exists to hold. The function is the write path. It needs the
-- rights to be one.
--
-- NOTHING ELSE CHANGES. The body below is the existing body, character for
-- character, with `security definer` added and `set search_path = ''` kept --
-- the combination every sibling already uses. No guard is added, removed or
-- reordered, no grant is issued, no row is touched, and no existing migration
-- is modified.
--
-- HOW IT WAS FOUND, and why it had not been. No test called this function as
-- an authenticated user. The PGlite suite never calls it at all; the only
-- caller in any test is `release-d-deposit-policy.concurrency.test.ts`, which
-- calls it through `asUser` -- and which had never run on any machine until
-- 2027-01-01, because the real-PostgreSQL gate had never been met. It failed
-- on its first execution, at the first line that tried to write.
--
-- Its sibling `public.vehicle_set_deposit` is also SECURITY INVOKER and is
-- deliberately left alone: `authenticated` does hold UPDATE on
-- `public.vehicles`, so that one works, and row-level security is doing real
-- work there. Changing it would be a change for symmetry's sake.

create or replace function public.vehicle_category_set_deposit(
  p_category_id uuid,
  p_deposit_minor bigint
)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.vehicle_categories;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id;
  if not found or not app.is_org_member(v_row.organization_id) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can set a category deposit policy.'
      using errcode = '42501';
  end if;
  if p_deposit_minor is not null and p_deposit_minor < 0 then
    raise exception 'A deposit policy cannot be negative.' using errcode = '23514';
  end if;

  update public.vehicle_categories
     set deposit_minor = p_deposit_minor,
         updated_at = now()
   where id = p_category_id
  returning * into v_row;

  return v_row;
end
$$;

comment on function public.vehicle_category_set_deposit(uuid, bigint) is
  'Sets or clears a category deposit policy. SECURITY DEFINER, like every other vehicle_category_* function: authenticated holds no UPDATE on vehicle_categories, and the manager check in this body is the control rather than a table grant. NULL means inherit; an explicit 0 means no deposit required, and the two are different answers.';

-- -----------------------------------------------------------------------------
-- The apply is refused unless the function can now do what it is for
-- -----------------------------------------------------------------------------

do $assert_category_deposit_writer$
declare
  v_sig text := 'public.vehicle_category_set_deposit(uuid,bigint)';
  v_def text := pg_get_functiondef(v_sig::regprocedure);
  v_rule text;
begin
  if not (select p.prosecdef from pg_proc p where p.oid = v_sig::regprocedure) then
    raise exception
      'vehicle_category_set_deposit is still SECURITY INVOKER, so it still cannot write.';
  end if;

  -- DEFINER without a pinned search_path is how a definer function becomes a
  -- privilege escalation. The two belong together.
  -- PostgreSQL stores the empty search_path as `search_path=""`, with the
  -- quotes, rather than as a bare trailing `=`. Both spellings are accepted
  -- here so that the assertion is about the VALUE rather than about how this
  -- server happens to render it.
  if not exists (
    select 1 from pg_proc p, unnest(p.proconfig) as entry
     where p.oid = v_sig::regprocedure
       and entry in ('search_path=', 'search_path=""')
  ) then
    raise exception
      'vehicle_category_set_deposit must pin search_path to the empty string; it has %',
      (select p.proconfig from pg_proc p where p.oid = v_sig::regprocedure);
  end if;

  -- Rights without the checks would be worse than no rights.
  foreach v_rule in array array[
    'is_org_member',
    'has_min_role',
    'Only a manager can set a category deposit policy',
    'A deposit policy cannot be negative'
  ] loop
    if position(v_rule in v_def) = 0 then
      raise exception 'vehicle_category_set_deposit lost the rule: %', v_rule;
    end if;
  end loop;

  if has_function_privilege('anon', v_sig, 'EXECUTE') then
    raise exception 'anon may set a category deposit policy.';
  end if;
  if not has_function_privilege('authenticated', v_sig, 'EXECUTE') then
    raise exception 'the desk cannot call the function it is meant to call.';
  end if;

  -- The grant this function exists to avoid needing.
  if has_table_privilege('authenticated', 'public.vehicle_categories', 'UPDATE') then
    raise exception
      'authenticated holds UPDATE on vehicle_categories. The function is the write path; the table must not be.';
  end if;
end;
$assert_category_deposit_writer$;

/*
 * And the convention itself, stated once.
 *
 * Every public vehicle_category_* function is SECURITY DEFINER because none of
 * them can rely on a table grant. This is the assertion that would have caught
 * the missing keyword the day it was written, instead of seven weeks later on
 * the first machine big enough to run the test that calls it.
 */
do $assert_category_writers_agree$
declare
  v_invoker text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    into v_invoker
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname like 'vehicle\_category\_%'
     and not p.prosecdef;

  if v_invoker is not null then
    raise exception
      'These vehicle_category_* functions are SECURITY INVOKER and cannot write: %', v_invoker;
  end if;
end;
$assert_category_writers_agree$;
