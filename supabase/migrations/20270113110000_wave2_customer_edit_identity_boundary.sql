-- W2-I: tell CREATE and EDIT apart at the server boundary.
--
-- The mandatory country-qualified phone identity is a rule about establishing
-- or changing a normalized primary phone identity. It is NOT a rule about
-- touching an existing customer. Two paths reach `public.customers` today:
--
--   create/edit of contact details -> the authenticated `customer-phone-identity`
--     Edge Function -> the service-role-only
--     public.customer_create_with_phone_identity / _update_with_phone_identity
--   unrelated profile fields (notes, archive/restore) -> direct PostgREST
--     UPDATE under the `customers_update` RLS policy, with
--     app.guard_customer_phone_identity_write() refusing any change to the
--     identity pair or any change to the raw number behind an established pair.
--
-- The second path is already correct and is deliberately left alone: a legacy
-- customer with no identity pair stays editable for everything else without
-- anyone being asked for a phone number.
--
-- What was missing is the first path. `customer_update_with_phone_identity`
-- wrote whatever pair it was handed, including a null one, so an edit of an
-- unrelated field on a customer who HAS a verified identity could silently
-- drop that identity, and a changed raw number could be left behind a stale
-- pair. The Edge Function refuses both cases before it calls, but the owner
-- asked for this to hold when the RPC is reached directly, and a boundary that
-- is only a client-side convention is not a boundary. The checks are therefore
-- repeated here, where the write happens.
--
-- Nothing is backfilled and nothing is retroactively invalidated: a record
-- that has no identity today is not required to acquire one, and no country is
-- ever inferred from nationality, address, locale or the agency.

create or replace function public.customer_update_with_phone_identity(
  p_actor_user_id uuid,
  p_actor_aal2 boolean,
  p_organization_id uuid,
  p_customer_id uuid,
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
  v_previous public.customers;
  v_next record;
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

  select * into v_previous
    from public.customers c
   where c.id = p_customer_id
     and c.organization_id = p_organization_id
   for update;
  if v_previous.id is null then
    raise exception 'The customer was not found in this agency.' using errcode = '42501';
  end if;

  select * into v_next
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, phone_country_code text, phone_e164 text,
    secondary_phone text, date_of_birth date, nationality_country_code text,
    preferred_locale text, address_line1 text, address_line2 text, city text,
    region text, postal_code text, country_code text, notes text
  );

  -- An established identity is never dropped by an edit. A legacy record with
  -- no identity is left exactly as it is; it is not required to gain one here.
  if v_previous.phone_e164 is not null then
    if v_next.phone_e164 is null or v_next.phone_country_code is null then
      raise exception 'A country-qualified phone is required to change this customer''s phone number.'
        using errcode = '22023';
    end if;
    -- A new number behind the old pair is a stale identity, which is the thing
    -- the pair exists to make impossible. Revalidate, do not re-label.
    if v_next.phone is distinct from v_previous.phone
       and v_next.phone_e164 = v_previous.phone_e164
       and v_next.phone_country_code = v_previous.phone_country_code::text then
      raise exception 'Revalidate the phone number against its country before saving it.'
        using errcode = '22023';
    end if;
  end if;

  update public.customers c set
    customer_type = v_next.customer_type::public.customer_type,
    first_name = v_next.first_name,
    last_name = v_next.last_name,
    company_name = v_next.company_name,
    email = v_next.email::public.email_address,
    phone = v_next.phone,
    phone_country_code = v_next.phone_country_code::public.country_code,
    phone_e164 = v_next.phone_e164,
    secondary_phone = v_next.secondary_phone,
    date_of_birth = v_next.date_of_birth,
    nationality_country_code = v_next.nationality_country_code::public.country_code,
    preferred_locale = v_next.preferred_locale::public.locale_tag,
    address_line1 = v_next.address_line1,
    address_line2 = v_next.address_line2,
    city = v_next.city,
    region = v_next.region,
    postal_code = v_next.postal_code,
    country_code = v_next.country_code::public.country_code,
    notes = v_next.notes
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

comment on function public.customer_update_with_phone_identity(uuid, boolean, uuid, uuid, jsonb) is
  'Service-role-only customer update called by the authenticated customer-phone-identity Edge Function after libphonenumber-js validation; actor and aal2 are derived from a verified JWT, and current tenant role/billing are rechecked here. An established country-qualified identity cannot be dropped or left stale by an edit; a legacy record with no identity is not required to acquire one.';

-- The advisory duplicate read model already excludes the record being edited
-- when the caller names it, and already matches the primary number only. Both
-- are contracts the Edit screen depends on, so they are stated here and proved
-- in supabase/tests/customer-edit-identity-regression.test.ts rather than left
-- to be inferred from the function body.
comment on function public.find_customer_duplicates(uuid, text, text, jsonb, uuid) is
  'Advisory duplicate candidates within one agency. Never merges anything. p_exclude_customer_id removes the record being edited so a customer cannot match itself. Primary phone only: secondary_phone is deliberately outside identity matching, and phone_normalized is generated from `phone` alone.';

do $$
begin
  if has_function_privilege('authenticated',
       'public.customer_update_with_phone_identity(uuid,boolean,uuid,uuid,jsonb)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.customer_update_with_phone_identity(uuid,boolean,uuid,uuid,jsonb)', 'EXECUTE')
     or not has_function_privilege('service_role',
       'public.customer_update_with_phone_identity(uuid,boolean,uuid,uuid,jsonb)', 'EXECUTE') then
    raise exception 'The customer edit boundary is not restricted to the trusted server path.';
  end if;

  -- The unrelated-profile-field path must stay open, and stay guarded.
  if not has_table_privilege('authenticated', 'public.customers', 'update') then
    raise exception 'Editing an existing customer must remain possible for ordinary staff.';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.customers'::regclass
       and t.tgname = 'customers_phone_identity_write_guard'
       and not t.tgisinternal
  ) then
    raise exception 'The direct-write phone identity guard is missing.';
  end if;
end;
$$;
