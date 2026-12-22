-- W2-I: retain the number as entered while recording a validated, country-
-- qualified identity for new selections. Historical numbers are not backfilled.
alter table public.customers
  add column phone_country_code public.country_code,
  add column phone_e164 text,
  add constraint customers_phone_identity_pair check (
    (phone_country_code is null and phone_e164 is null)
    or (phone_country_code is not null and phone_e164 ~ '^\+[1-9][0-9]{1,14}$')
  );

create index customers_phone_e164_idx
  on public.customers (organization_id, phone_e164)
  where phone_e164 is not null;

comment on column public.customers.phone is 'Original phone value as entered or imported; preserved for display and historical compatibility.';
comment on column public.customers.phone_e164 is 'Validated country-qualified E.164 identity for new or explicitly normalized phone values; no historical backfill.';

-- New ordinary staff inserts must carry the normalized identity. CSV imports
-- retain the lenient legacy contract through a dedicated authorized RPC.
alter policy customers_insert on public.customers
  with check (
    app.has_min_role(organization_id, 'staff'::public.org_role)
    and app.billing_may_write(organization_id)
    and phone_e164 is not null
  );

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
    x.phone_country_code::public.country_code, x.phone_e164
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, secondary_phone text, date_of_birth date,
    nationality_country_code text, preferred_locale text, address_line1 text,
    address_line2 text, city text, region text, postal_code text, country_code text,
    notes text, phone_country_code text, phone_e164 text
  )
  returning * into v_customer;
  return v_customer;
end;
$$;
revoke all on function public.customer_import_create(uuid, jsonb) from public, anon;
grant execute on function public.customer_import_create(uuid, jsonb) to authenticated;

-- Creation and ambiguous-contact resolutions are one transaction: if a chosen
-- different-person decision no longer matches, neither the new record nor its
-- partial set of decisions is left behind.
create or replace function public.customer_create_with_identity_decisions(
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
  if not app.has_min_role(p_organization_id, 'staff'::public.org_role) then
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
      v_decision.match_kind, btrim(v_decision.reason), auth.uid()
    );
  end loop;
  return v_customer;
end;
$$;
revoke all on function public.customer_create_with_identity_decisions(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.customer_create_with_identity_decisions(uuid, jsonb, jsonb) to authenticated;

-- Contact details are only candidates, never automatic merges. This append-only
-- record captures a staff decision that two tenant-local records are different
-- people without copying the underlying PII into an audit table.
create table public.customer_identity_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  matched_customer_id uuid not null,
  match_kind text not null check (match_kind in ('email', 'phone')),
  decision text not null default 'different_person' check (decision = 'different_person'),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  decided_by uuid not null references auth.users(id) on delete restrict,
  decided_at timestamptz not null default now(),
  constraint customer_identity_decisions_distinct check (customer_id <> matched_customer_id),
  constraint customer_identity_decisions_customer_fkey
    foreign key (customer_id, organization_id) references public.customers(id, organization_id) on delete cascade,
  constraint customer_identity_decisions_match_fkey
    foreign key (matched_customer_id, organization_id) references public.customers(id, organization_id) on delete cascade
);
comment on table public.customer_identity_decisions is
  'Persisted staff decisions for weak contact matches. Agency-closure retention/deletion is unresolved; the existing closure inventory checker must remain fail-closed until an owner decision adds this table to the appropriate disposition.';

create index customer_identity_decisions_tenant_pair_idx
  on public.customer_identity_decisions(organization_id, customer_id, matched_customer_id, decided_at desc);

alter table public.customer_identity_decisions enable row level security;
alter table public.customer_identity_decisions force row level security;
create policy customer_identity_decisions_select_member on public.customer_identity_decisions
  for select to authenticated using (app.has_min_role(organization_id, 'staff'::public.org_role));
revoke all on public.customer_identity_decisions from anon, authenticated;
grant select on public.customer_identity_decisions to authenticated;

-- Extend the existing advisory duplicate read model to country-qualified phone
-- facts while preserving document matches as strong and contact matches weak.
create or replace function public.find_customer_duplicates(
  p_organization_id uuid,
  p_email text default null,
  p_phone text default null,
  p_documents jsonb default '[]'::jsonb,
  p_exclude_customer_id uuid default null
)
returns table (
  customer_id uuid, display_name text, archived_at timestamptz,
  match_reason text, match_strength text
)
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if not app.is_org_member(p_organization_id) then
    raise exception 'Not a member of this organization.' using errcode = '42501';
  end if;
  return query
  with candidates as (
    select c.id, c.display_name, c.archived_at,
      case d.document_type
        when 'passport' then 'Same passport number'
        when 'national_id' then 'Same national ID number'
        when 'residence_permit' then 'Same residence permit number'
        when 'driver_license' then 'Same driving licence number'
        else 'Same document number'
      end as reason,
      'strong' as strength
    from jsonb_to_recordset(coalesce(p_documents, '[]'::jsonb))
      as incoming(document_type text, document_number text, issuing_country text)
    join public.customer_documents d
      on d.organization_id = p_organization_id
     and d.document_type = incoming.document_type::public.customer_document_type
     and d.document_number_normalized = upper(regexp_replace(coalesce(incoming.document_number, ''), '[^A-Za-z0-9]', '', 'g'))
     and coalesce(d.issuing_country, '~~') =
         coalesce(nullif(upper(btrim(coalesce(incoming.issuing_country, ''))), '')::public.country_code, '~~')
    join public.customers c on c.id = d.customer_id
    where coalesce(incoming.document_number, '') <> ''
    union all
    select c.id, c.display_name, c.archived_at, 'Same email address', 'weak'
    from public.customers c
    where c.organization_id = p_organization_id and v_email <> '' and c.email_normalized = v_email
    union all
    select c.id, c.display_name, c.archived_at, 'Same phone number', 'weak'
    from public.customers c
    where c.organization_id = p_organization_id and length(v_phone) >= 6
      and (c.phone_normalized = v_phone or c.phone_e164 = '+' || v_phone)
  )
  select candidates.id, candidates.display_name, candidates.archived_at,
    string_agg(distinct candidates.reason, ', '),
    case when bool_or(candidates.strength = 'strong') then 'strong' else 'weak' end
  from candidates
  where p_exclude_customer_id is null or candidates.id <> p_exclude_customer_id
  group by candidates.id, candidates.display_name, candidates.archived_at
  order by 5 desc, 2;
end;
$$;
revoke all on function public.find_customer_duplicates(uuid, text, text, jsonb, uuid) from public, anon;
grant execute on function public.find_customer_duplicates(uuid, text, text, jsonb, uuid) to authenticated;

-- Public booking keeps the original input and records the explicit country and
-- normalized value atomically by wrapping the existing authoritative RPC.
alter table public.booking_leads
  add column phone_country_code public.country_code,
  add column phone_e164 text,
  add constraint booking_leads_phone_identity_pair check (
    (phone_country_code is null and phone_e164 is null)
    or (phone_country_code is not null and phone_e164 ~ '^\+[1-9][0-9]{1,14}$')
  );

create or replace function app.public_booking_create_lead(
  p_organization_id uuid, p_vehicle_id uuid, p_from timestamptz, p_to timestamptz,
  p_full_name text, p_email text, p_phone text, p_note text,
  p_estimated_distance integer, p_phone_country_code text, p_phone_e164 text
)
returns table (lead_id uuid, reference text, created boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_result record;
  v_country public.country_code;
begin
  if nullif(btrim(coalesce(p_phone, '')), '') is null
     or p_phone_country_code is null
     or p_phone_e164 !~ '^\+[1-9][0-9]{1,14}$' then
    raise exception 'A valid country-qualified phone number is required.' using errcode = '22023';
  end if;
  begin v_country := upper(btrim(p_phone_country_code))::public.country_code;
  exception when invalid_text_representation then
    raise exception 'Choose a valid phone country.' using errcode = '22023';
  end;
  select * into v_result from app.public_booking_create_lead(
    p_organization_id, p_vehicle_id, p_from, p_to, p_full_name, p_email,
    p_phone, p_note, p_estimated_distance
  );
  if v_result.created then
    update public.booking_leads l set phone_country_code = v_country, phone_e164 = p_phone_e164
     where l.id = v_result.lead_id and l.organization_id = p_organization_id;
  end if;
  return query select v_result.lead_id, v_result.reference, v_result.created;
end;
$$;
revoke all on function app.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text) from public, anon, authenticated;
grant execute on function app.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text) to service_role;

create or replace function public.public_booking_create_lead(
  p_organization_id uuid, p_vehicle_id uuid, p_from timestamptz, p_to timestamptz,
  p_full_name text, p_email text, p_phone text, p_note text,
  p_estimated_distance integer, p_phone_country_code text, p_phone_e164 text
)
returns table (lead_id uuid, reference text, created boolean)
language sql volatile set search_path = '' as $$
  select * from app.public_booking_create_lead(
    p_organization_id, p_vehicle_id, p_from, p_to, p_full_name, p_email,
    p_phone, p_note, p_estimated_distance, p_phone_country_code, p_phone_e164
  );
$$;
revoke all on function public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer, text, text) to service_role;
