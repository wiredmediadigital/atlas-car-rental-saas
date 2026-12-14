-- Allow an administrator to reactivate an archived tax identity without
-- changing its code or any immutable tax version/document snapshot.
create or replace function public.organization_tax_restore(p_tax_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org
    from public.organization_taxes where id = p_tax_id for update;
  if v_org is null or not app.has_min_role(v_org, 'admin') then
    raise exception 'Only an agency administrator can manage taxes.' using errcode = '42501';
  end if;
  perform app.billing_require_write(v_org);
  update public.organization_taxes set archived_at = null
   where id = p_tax_id and archived_at is not null;
end;
$$;

revoke all on function public.organization_tax_restore(uuid) from public, anon;
grant execute on function public.organization_tax_restore(uuid) to authenticated, service_role;
