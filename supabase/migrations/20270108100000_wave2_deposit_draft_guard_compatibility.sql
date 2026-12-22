-- W2-D correction: draft terms remain editable until they are confirmed.
-- Once a rental is reserved, the frozen agency requirement changes only via
-- the reasoned manager adjustment RPC. This is forward-only; the original W2-D
-- migration remains unchanged.

create or replace function app.guard_frozen_rental_deposit_requirement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment_id uuid;
begin
  if new.deposit_minor is not distinct from old.deposit_minor then
    return new;
  end if;

  if old.status = 'draft'::public.rental_status
     and new.status = 'draft'::public.rental_status then
    return new;
  end if;

  if old.status = 'draft'::public.rental_status
     and new.status = 'reserved'::public.rental_status then
    return new;
  end if;

  if old.status <> 'reserved'::public.rental_status
     or new.status <> 'reserved'::public.rental_status then
    raise exception 'The deposit requirement cannot be changed after handover or outside a confirmed reservation.'
      using errcode = '23514';
  end if;

  select a.id
    into v_adjustment_id
    from public.rental_deposit_requirement_adjustments a
   where a.rental_id = old.id
     and a.organization_id = old.organization_id
     and a.previous_minor = old.deposit_minor
     and a.required_minor = new.deposit_minor
     and a.actor_id = (select auth.uid())
     and a.consumed_at is null
   order by a.created_at desc
   limit 1
   for update;

  if v_adjustment_id is null then
    raise exception 'Use the authorized deposit adjustment action and provide a reason.'
      using errcode = '42501';
  end if;

  update public.rental_deposit_requirement_adjustments
     set consumed_at = statement_timestamp()
   where id = v_adjustment_id;
  return new;
end;
$$;

revoke all on function app.guard_frozen_rental_deposit_requirement()
  from public, anon, authenticated, service_role;

create policy rental_deposit_requirement_adjustments_no_api_access
  on public.rental_deposit_requirement_adjustments
  for all to authenticated
  using (false)
  with check (false);

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_policy p
    where p.polrelid = 'public.rental_deposit_requirement_adjustments'::regclass
      and p.polname = 'rental_deposit_requirement_adjustments_no_api_access'
  ) then
    raise exception 'The deposit adjustment history must retain its deny-by-default API policy.';
  end if;
  if has_function_privilege('authenticated',
       'app.guard_frozen_rental_deposit_requirement()', 'EXECUTE')
     or has_function_privilege('anon',
       'app.guard_frozen_rental_deposit_requirement()', 'EXECUTE') then
    raise exception 'The deposit requirement trigger must not be directly callable.';
  end if;
end;
$$;
