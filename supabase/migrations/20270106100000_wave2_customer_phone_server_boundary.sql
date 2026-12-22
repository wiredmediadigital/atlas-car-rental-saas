-- W2-I follow-up: normalized phone identity must be derived at a trusted Edge
-- boundary. Authenticated clients may keep/edit legacy raw phone values but may
-- not mint or alter the country/E.164 identity pair through PostgREST or a RPC.

create or replace function app.guard_customer_phone_identity_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Security-definer product operations (including the service-only phone
  -- identity RPCs and existing internal writers) run as their function owner.
  -- A direct authenticated PostgREST write runs as `authenticated` and cannot
  -- set this pair or change the raw number behind an established pair.
  if current_user not in ('postgres', 'service_role') then
    if tg_op = 'INSERT' then
      if new.phone_country_code is not null or new.phone_e164 is not null then
        raise exception 'Phone identity must be validated through the customer workflow.'
          using errcode = '42501';
      end if;
    elsif new.phone_country_code is distinct from old.phone_country_code
       or new.phone_e164 is distinct from old.phone_e164
       or (old.phone_e164 is not null and new.phone is distinct from old.phone) then
      raise exception 'Phone identity must be validated through the customer workflow.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger customers_phone_identity_write_guard
before insert or update of phone, phone_country_code, phone_e164 on public.customers
for each row execute function app.guard_customer_phone_identity_write();
revoke all on function app.guard_customer_phone_identity_write() from public, anon, authenticated;

-- Staff creation is exclusively through the server-validated create RPC. The
-- SECURITY DEFINER import and internal lifecycle functions retain their own
-- narrowly authorized path; authenticated direct INSERT is removed entirely.
revoke insert on public.customers from public, anon, authenticated;

-- CSV and legacy imports preserve the original text only. Ignore any normalized
-- identity supplied in a file; imports have no country-verification contract.
create or replace function public.customer_import_create(p_organization_id uuid, p_customer jsonb)
returns public.customers
language plpgsql volatile security definer set search_path = '' as $$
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
  select p_organization_id, x.customer_type::public.customer_type, x.first_name,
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

-- Retire the client-callable function that accepted caller-supplied E.164.
revoke all on function public.customer_create_with_identity_decisions(uuid, jsonb, jsonb)
  from public, anon, authenticated;

create or replace function public.customer_create_with_phone_identity(
  p_actor_user_id uuid,
  p_actor_aal2 boolean,
  p_organization_id uuid,
  p_customer jsonb,
  p_decisions jsonb default '[]'::jsonb
)
returns public.customers
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_customer public.customers;
  v_decision record;
begin
  if p_actor_user_id is null or p_actor_aal2 is distinct from true then
    raise exception 'A verified staff session is required.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = p_actor_user_id
      and m.status = 'active'
      and app.role_rank(m.role) >= app.role_rank('staff'::public.org_role)
  ) then
    raise exception 'You do not have permission to add customers.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);
  insert into public.customers(
    organization_id, customer_type, first_name, last_name, company_name, email,
    phone, secondary_phone, date_of_birth, nationality_country_code, preferred_locale,
    address_line1, address_line2, city, region, postal_code, country_code, notes,
    phone_country_code, phone_e164
  )
  select p_organization_id, x.customer_type::public.customer_type, x.first_name,
    x.last_name, x.company_name, x.email::public.email_address, x.phone,
    x.secondary_phone, x.date_of_birth, x.nationality_country_code::public.country_code,
    x.preferred_locale::public.locale_tag, x.address_line1, x.address_line2,
    x.city, x.region, x.postal_code, x.country_code::public.country_code, x.notes,
    x.phone_country_code::public.country_code, x.phone_e164
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, secondary_phone text, date_of_birth date,
    nationality_country_code text, preferred_locale text, address_line1 text,
    address_line2 text, city text, region text, postal_code text, country_code text,
    notes text, phone_country_code text, phone_e164 text
  ) returning * into v_customer;

  if v_customer.phone_e164 is null or v_customer.phone_country_code is null then
    raise exception 'A country-qualified phone is required for a new customer.' using errcode = '22023';
  end if;
  for v_decision in
    select * from jsonb_to_recordset(coalesce(p_decisions, '[]'::jsonb)) as d(
      matched_customer_id uuid, match_kind text, reason text
    )
  loop
    if v_decision.match_kind not in ('email', 'phone')
       or char_length(btrim(coalesce(v_decision.reason, ''))) not between 3 and 500 then
      raise exception 'A separate-person decision needs a supported match and a reason.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.customers c where c.id = v_decision.matched_customer_id
        and c.organization_id = p_organization_id
        and (
          (v_decision.match_kind = 'email' and c.email_normalized <> ''
            and c.email_normalized = v_customer.email_normalized)
          or (v_decision.match_kind = 'phone' and (
            (c.phone_e164 is not null and c.phone_e164 = v_customer.phone_e164)
            or (c.phone_normalized <> '' and c.phone_normalized = v_customer.phone_normalized)
          ))
        )
    ) then
      raise exception 'A contact match changed. Refresh the customer check and review again.' using errcode = '40001';
    end if;
    insert into public.customer_identity_decisions(
      organization_id, customer_id, matched_customer_id, match_kind, reason, decided_by
    ) values (
      p_organization_id, v_customer.id, v_decision.matched_customer_id,
      v_decision.match_kind, btrim(v_decision.reason), p_actor_user_id
    );
  end loop;
  return v_customer;
end;
$$;
revoke all on function public.customer_create_with_phone_identity(uuid, boolean, uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.customer_create_with_phone_identity(uuid, boolean, uuid, jsonb, jsonb)
  to service_role;

create or replace function public.customer_update_with_phone_identity(
  p_actor_user_id uuid,
  p_actor_aal2 boolean,
  p_organization_id uuid,
  p_customer_id uuid,
  p_customer jsonb
)
returns public.customers
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_customer public.customers;
begin
  if p_actor_user_id is null or p_actor_aal2 is distinct from true then
    raise exception 'A verified staff session is required.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = p_actor_user_id
      and m.status = 'active'
      and app.role_rank(m.role) >= app.role_rank('staff'::public.org_role)
  ) then
    raise exception 'You do not have permission to edit customers.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);
  update public.customers c set
    customer_type = x.customer_type::public.customer_type,
    first_name = x.first_name,
    last_name = x.last_name,
    company_name = x.company_name,
    email = x.email::public.email_address,
    phone = x.phone,
    phone_country_code = x.phone_country_code::public.country_code,
    phone_e164 = x.phone_e164,
    secondary_phone = x.secondary_phone,
    date_of_birth = x.date_of_birth,
    nationality_country_code = x.nationality_country_code::public.country_code,
    preferred_locale = x.preferred_locale::public.locale_tag,
    address_line1 = x.address_line1,
    address_line2 = x.address_line2,
    city = x.city,
    region = x.region,
    postal_code = x.postal_code,
    country_code = x.country_code::public.country_code,
    notes = x.notes
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, phone_country_code text, phone_e164 text,
    secondary_phone text, date_of_birth date, nationality_country_code text,
    preferred_locale text, address_line1 text, address_line2 text, city text,
    region text, postal_code text, country_code text, notes text
  )
  where c.id = p_customer_id and c.organization_id = p_organization_id
  returning c.* into v_customer;
  if not found then
    raise exception 'The customer was not found in this agency.' using errcode = '42501';
  end if;
  return v_customer;
end;
$$;
revoke all on function public.customer_update_with_phone_identity(uuid, boolean, uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.customer_update_with_phone_identity(uuid, boolean, uuid, uuid, jsonb)
  to service_role;

comment on function public.customer_create_with_phone_identity(uuid, boolean, uuid, jsonb, jsonb) is
  'Service-role-only customer create called by the authenticated customer-phone-identity Edge Function after libphonenumber-js validation; actor and aal2 are derived from a verified JWT, and current tenant role/billing are rechecked here.';
comment on function public.customer_update_with_phone_identity(uuid, boolean, uuid, uuid, jsonb) is
  'Service-role-only customer update called by the authenticated customer-phone-identity Edge Function after libphonenumber-js validation; actor and aal2 are derived from a verified JWT, and current tenant role/billing are rechecked here.';
