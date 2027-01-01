-- The gate that ledger 268 made necessary.
--
-- 20270220100000 gave public.vehicle_category_set_deposit the rights to write,
-- which it had never had. That immediately made it the one SECURITY DEFINER
-- write path in `public`, reachable by `authenticated`, that does not ask
-- app.billing_require_write -- and `supabase/tests/billing-restricted-access.test.ts`
-- said so on the next run:
--
--     expected [ 'vehicle_category_set_deposit' ] to deeply equal []
--
-- THAT TEST IS THE RULE. An agency whose subscription has lapsed keeps its
-- records and can read and export them; it cannot change them. A definer
-- function bypasses row-level security by construction, so the gate cannot be
-- a policy -- it has to be a line in the function, and the invariant is that
-- every such function carries one or is registered as an exemption with a
-- written reason.
--
-- This is not an exemption. Setting a deposit policy is ordinary configuration
-- and there is no safety argument for allowing it on a lapsed subscription --
-- unlike `incident_create` or `maintenance_start`, the four registered
-- exemptions, where refusing the write would mean a vehicle stays rentable
-- after somebody reports it damaged.
--
-- WHY IT WAS NOT THERE ALREADY. Nobody left it out on purpose. The function
-- was SECURITY INVOKER and could not write at all, so it never reached the
-- point where the gate would have mattered, and the invariant only looks at
-- definer functions. The defect hid the omission; fixing the defect revealed
-- it. Both halves were found on the same day by the same chain of runs.
--
-- The body below is 20270220100000's body with one line added, in the position
-- its five siblings use: after membership and role, before anything is
-- validated or written. Nothing else changes -- same signature, same
-- SECURITY DEFINER, same `set search_path = ''`, same guards in the same
-- order, no grant, no row touched, no existing migration modified.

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

  -- A lapsed agency reads and exports; it does not reconfigure.
  perform app.billing_require_write(v_row.organization_id);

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
  'Sets or clears a category deposit policy. SECURITY DEFINER, like every other vehicle_category_* function: authenticated holds no UPDATE on vehicle_categories, so the membership, manager and billing checks in this body are the controls rather than a table grant. NULL means inherit; an explicit 0 means no deposit required, and the two are different answers.';

-- -----------------------------------------------------------------------------
-- The same assertions as ledger 268, plus the one that brought us here
-- -----------------------------------------------------------------------------

do $assert_category_deposit_gate$
declare
  v_sig text := 'public.vehicle_category_set_deposit(uuid,bigint)';
  v_def text := pg_get_functiondef(v_sig::regprocedure);
  v_rule text;
begin
  foreach v_rule in array array[
    'billing_require_write',                              -- the gate this migration adds
    'is_org_member',
    'has_min_role',
    'Only a manager can set a category deposit policy',
    'A deposit policy cannot be negative'
  ] loop
    if position(v_rule in v_def) = 0 then
      raise exception 'vehicle_category_set_deposit lost the rule: %', v_rule;
    end if;
  end loop;

  -- The gate is worth nothing if it runs after the write.
  if position('billing_require_write' in v_def) > position('update public.vehicle_categories' in v_def) then
    raise exception 'The billing gate must be asked before the row is written, not after.';
  end if;

  if not (select p.prosecdef from pg_proc p where p.oid = v_sig::regprocedure) then
    raise exception 'vehicle_category_set_deposit must stay SECURITY DEFINER.';
  end if;

  if not exists (
    select 1 from pg_proc p, unnest(p.proconfig) as entry
     where p.oid = v_sig::regprocedure
       and entry in ('search_path=', 'search_path=""')
  ) then
    raise exception 'vehicle_category_set_deposit must pin search_path to the empty string.';
  end if;

  if has_function_privilege('anon', v_sig, 'EXECUTE') then
    raise exception 'anon may set a category deposit policy.';
  end if;

  if has_table_privilege('authenticated', 'public.vehicle_categories', 'UPDATE') then
    raise exception
      'authenticated holds UPDATE on vehicle_categories. The function is the write path; the table must not be.';
  end if;
end;
$assert_category_deposit_gate$;

/*
 * THE GENERAL INVARIANT IS NOT RESTATED HERE, deliberately.
 *
 * The first draft of this migration carried a `do` block asserting the whole
 * rule: that every SECURITY DEFINER function in `public` which writes a
 * `public.` table and is executable by `authenticated` must ask the billing
 * gate. It named sixteen functions on its first run -- Team, Notifications,
 * the closure lifecycle, the off-road action and more -- every one of them a
 * legitimate, long-standing exemption listed in
 * `supabase/tests/billing-restricted-access.test.ts` with a paragraph of
 * reasoning each.
 *
 * Reproducing that list in a migration would mean maintaining it twice, and
 * the copy that is not maintained is the one that starts lying. The rule lives
 * in the test, which runs on every replay in every campaign and fails with the
 * offending name. The assertions above are this migration's own business:
 * that THIS function carries the gate, asks it before it writes, and has not
 * quietly become something else.
 */
