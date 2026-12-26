-- W2-F01: the deposit requirement history exists and nothing can read it.
--
-- `public.rental_deposit_requirement_adjustments` has recorded the previous
-- amount, the revised amount, whether it was an adjustment or a waiver, the
-- reason, the actor and the time since 20270103100000. Every field the desk
-- needs is already there and correct. What is missing is a way to see it:
-- 20270103100000:34 revokes all table privileges from every role, and
-- 20270108100000:63 adds a deny-all policy that a later assertion block
-- requires to stay in place.
--
-- So the interface could not tell an intentionally waived requirement from a
-- rental that never required a deposit, and could not show that a requirement
-- had ever moved. Both facts were sitting in the table.
--
-- The deny-all policy is deliberately left exactly as it is. The read path is a
-- `security definer` function that does its own membership check, which is what
-- keeps that asserted invariant true while still answering the question.
--
-- Requirement state and money movement stay separate concepts: nothing here
-- reads a payment, a held balance or a release. The deposit position function
-- remains the only authority on money.

create or replace function public.rental_deposit_requirement_history(p_rental_id uuid)
returns table (
  id uuid,
  previous_minor bigint,
  required_minor bigint,
  adjustment_kind text,
  reason text,
  actor_id uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_is_manager boolean;
begin
  select r.organization_id into v_org
    from public.rentals r
   where r.id = p_rental_id;

  -- Same shape as every other tenant-scoped read in this schema: a rental in
  -- another agency is not found rather than forbidden, so the answer carries
  -- no information about whether it exists.
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  v_is_manager := app.has_min_role(v_org, 'manager'::public.org_role);

  return query
    select a.id,
           a.previous_minor,
           a.required_minor,
           a.adjustment_kind,
           -- The fact that a requirement was adjusted or waived is operational:
           -- a member of staff has to be able to tell a waiver from a rental
           -- that never required a deposit. WHY a manager waived it is
           -- management reasoning, and stays with management, exactly as the
           -- confidential explanation on an eligibility decision does.
           case when v_is_manager then a.reason else null end,
           a.actor_id,
           a.created_at
      from public.rental_deposit_requirement_adjustments a
     where a.rental_id = p_rental_id
       and a.organization_id = v_org
     order by a.created_at asc, a.id asc;
end;
$$;

revoke all on function public.rental_deposit_requirement_history(uuid) from public, anon, service_role;
grant execute on function public.rental_deposit_requirement_history(uuid) to authenticated;

comment on function public.rental_deposit_requirement_history(uuid) is
  'The recorded adjustments and waivers of one rental''s frozen deposit requirement, oldest first. The original inherited requirement is the first row''s previous amount; a rental with no rows has never had its requirement changed. The reason is returned to management only. Reads no money: requirement state and funds are separate questions.';

do $$
begin
  -- The deny-all API policy and the revoked table grants are what this function
  -- exists to work around rather than remove. If either is ever relaxed, this
  -- read path stops being the only door and the assertion below says so.
  if not exists (
    select 1 from pg_catalog.pg_policy p
     where p.polrelid = 'public.rental_deposit_requirement_adjustments'::regclass
       and p.polname = 'rental_deposit_requirement_adjustments_no_api_access'
  ) then
    raise exception 'The deposit adjustment history must retain its deny-by-default API policy.';
  end if;

  if has_table_privilege('authenticated', 'public.rental_deposit_requirement_adjustments', 'SELECT')
     or has_table_privilege('anon', 'public.rental_deposit_requirement_adjustments', 'SELECT') then
    raise exception 'The deposit adjustment history must stay unreadable except through its read function.';
  end if;

  if not has_function_privilege('authenticated',
       'public.rental_deposit_requirement_history(uuid)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.rental_deposit_requirement_history(uuid)', 'EXECUTE') then
    raise exception 'The deposit requirement history read path is not restricted to authenticated staff.';
  end if;
end;
$$;
