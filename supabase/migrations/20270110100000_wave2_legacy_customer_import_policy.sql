-- W2-I compatibility correction: preserve authorized historical/CSV customer
-- import without restoring direct table INSERT or fabricating phone identity.
-- The SECURITY DEFINER import RPC validates staff, tenant, billing and closure
-- boundaries before inserting; ordinary authenticated writes remain denied.

alter policy customers_insert on public.customers
  with check (
    app.has_min_role(organization_id, 'staff'::public.org_role)
    and app.billing_may_write(organization_id)
    and phone_e164 is not null
  );

create or replace function public.customer_import_create(
  p_organization_id uuid,
  p_customer jsonb
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
begin
  if not app.has_min_role(p_organization_id, 'staff'::public.org_role) then
    raise exception 'You do not have permission to import customers.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);

  insert into public.customers(
    organization_id, customer_type, first_name, last_name, company_name, email,
    phone, secondary_phone, date_of_birth, nationality_country_code, preferred_locale,
    address_line1, address_line2, city, region, postal_code, country_code, notes,
    phone_country_code, phone_e164
  )
  select p_organization_id, coalesce(x.customer_type, 'individual')::public.customer_type, x.first_name,
    x.last_name, x.company_name, x.email::public.email_address, x.phone,
    x.secondary_phone, x.date_of_birth, x.nationality_country_code::public.country_code,
    x.preferred_locale::public.locale_tag, x.address_line1, x.address_line2,
    x.city, x.region, x.postal_code, x.country_code::public.country_code, x.notes,
    null, null
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, secondary_phone text, date_of_birth date,
    nationality_country_code text, preferred_locale text, address_line1 text,
    address_line2 text, city text, region text, postal_code text, country_code text,
    notes text
  )
  returning * into v_customer;
  return v_customer;
end;
$$;

revoke all on function public.customer_import_create(uuid, jsonb) from public, anon;
grant execute on function public.customer_import_create(uuid, jsonb) to authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.customer_import_create(uuid,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.customer_import_create(uuid,jsonb)', 'EXECUTE')
     or not exists (
       select 1 from pg_catalog.pg_policy p
       where p.polrelid = 'public.customers'::regclass
         and p.polname = 'customers_insert'
         and pg_get_expr(p.polwithcheck, p.polrelid) like '%phone_e164 IS NOT NULL%'
     ) then
    raise exception 'The legacy customer import boundary is not preserved safely.';
  end if;
end;
$$;
