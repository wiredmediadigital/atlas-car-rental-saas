-- Customer activity must use the actual recorded return event, not the
-- contractual scheduled end date retained in the directory read model.
create or replace function public.customer_last_returned_at(p_customer_id uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_organization_id uuid;
  v_returned_at timestamptz;
begin
  select c.organization_id into v_organization_id
    from public.customers c where c.id = p_customer_id;
  if v_organization_id is null or not app.is_org_member(v_organization_id)
     or not app.has_min_role(v_organization_id, 'staff'::public.org_role) then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;

  select max(r.returned_at) into v_returned_at
    from public.rentals r
   where r.organization_id = v_organization_id
     and r.customer_id = p_customer_id
     and r.returned_at is not null;
  return v_returned_at;
end;
$$;
revoke all on function public.customer_last_returned_at(uuid) from public, anon;
grant execute on function public.customer_last_returned_at(uuid) to authenticated;

-- Customer contract rows need a server-computed current obligation alongside
-- the unchanged original charge total. This projection reuses the persisted
-- concession amount and does not define a second settlement model.
create or replace view public.customer_rental_obligation
with (security_invoker = true) as
select
  r.id as rental_id,
  r.organization_id,
  r.customer_id,
  greatest(r.total_minor - r.customer_obligation_credit_minor, 0)::bigint
    as adjusted_obligation_minor
from public.rentals r;
revoke all on public.customer_rental_obligation from public, anon;
grant select on public.customer_rental_obligation to authenticated;
