-- W2-P: convert a public request into a reserved rental atomically, reusing
-- the existing tax and lifecycle operations.
create or replace function public.convert_booking_lead(
  p_lead_id uuid,
  p_customer_overrides jsonb,
  p_base_tax_ids uuid[],
  p_existing_customer_id uuid,
  p_restricted_approval_reason text
)
returns table (customer_id uuid, rental_id uuid)
language plpgsql volatile security definer set search_path = '' as $fn$
declare
  v_lead public.booking_leads;
  v_vehicle public.vehicles;
  v_customer public.customers;
  v_customer_id uuid;
  v_rental_id uuid;
  v_days integer;
  v_overrides jsonb := coalesce(p_customer_overrides, '{}'::jsonb);
  v_first text;
  v_last text;
  v_space integer;
  v_active_tax_count integer;
  v_tax_ids uuid[] := coalesce(p_base_tax_ids, '{}'::uuid[]);
  v_tax_bps integer := 0;
  v_tax_label text;
  v_tax_row record;
  v_eligibility public.customer_eligibility_state;
  v_match record;
  v_identity_decisions jsonb := coalesce(v_overrides -> 'identity_decisions', '[]'::jsonb);
begin
  if jsonb_typeof(v_identity_decisions) <> 'array' then
    raise exception 'Review customer identity matches before conversion.' using errcode = '22023';
  end if;
  if auth.uid() is null then
    raise exception 'Sign in with an agency account to convert this request.' using errcode = '42501';
  end if;
  select l.* into v_lead from public.booking_leads l where l.id = p_lead_id for update;
  if not found or not app.has_min_role(v_lead.organization_id, 'staff'::public.org_role) then
    raise exception 'That booking request could not be found.' using errcode = '42501';
  end if;
  perform app.billing_require_write(v_lead.organization_id);
  if v_lead.status = 'converted'::public.booking_lead_status then
    raise exception 'That booking request has already been converted.' using errcode = '23505';
  end if;
  select v.* into v_vehicle from public.vehicles v
   where v.id = v_lead.vehicle_id and v.organization_id = v_lead.organization_id
     and v.archived_at is null for share;
  if not found then raise exception 'That vehicle is no longer in the fleet.' using errcode = '22023'; end if;
  if exists (select 1 from public.rental_period_conflicts(v_lead.vehicle_id, v_lead.starts_at, v_lead.ends_at)) then
    raise exception 'That vehicle is no longer free for those dates.' using errcode = '23P01';
  end if;

  select s.active_tax_count into v_active_tax_count
    from app.organization_tax_status(v_lead.organization_id) s;
  if v_active_tax_count > 1 and p_base_tax_ids is null then
    raise exception 'This agency has multiple active taxes; select the applicable taxes before converting this booking request.' using errcode = '23514';
  end if;
  if p_base_tax_ids is not null then
    perform app.assert_tax_selection(v_lead.organization_id, v_tax_ids);
    if cardinality(v_tax_ids) = 1 then
      select r.rate_ppm, r.display_name into v_tax_row
        from app.tax_selection_rows(v_lead.organization_id, v_tax_ids) r;
      if mod(v_tax_row.rate_ppm, 100) = 0 then v_tax_bps := (v_tax_row.rate_ppm / 100)::integer; end if;
      v_tax_label := v_tax_row.display_name;
    end if;
  else
    select s.tax_rate_bps, s.tax_label into v_tax_bps, v_tax_label
      from public.organization_settings s where s.organization_id = v_lead.organization_id;
  end if;

  if p_existing_customer_id is not null then
    select c.* into v_customer from public.customers c
     where c.id = p_existing_customer_id and c.organization_id = v_lead.organization_id
       and c.archived_at is null for update;
    if not found then raise exception 'The selected customer was not found in this agency.' using errcode = '42501'; end if;
    v_customer_id := v_customer.id;
    if jsonb_array_length(v_identity_decisions) <> 0 then
      raise exception 'Different-person decisions apply only when creating a separate customer.' using errcode = '22023';
    end if;
  else
    if v_lead.phone_country_code is null or v_lead.phone_e164 is null
       or v_lead.phone_e164 !~ '^\+[1-9][0-9]{1,14}$' then
      raise exception 'A validated country-qualified telephone is required to create a new customer. Select an existing customer or update this request through phone validation.' using errcode = '22023';
    end if;
    v_space := length(v_lead.full_name) - position(' ' in reverse(v_lead.full_name));
    if position(' ' in v_lead.full_name) = 0 then v_first := v_lead.full_name; v_last := null;
    else v_first := btrim(substr(v_lead.full_name, 1, v_space)); v_last := btrim(substr(v_lead.full_name, v_space + 2)); end if;
    insert into public.customers (
      organization_id, customer_type, first_name, last_name, email, phone,
      phone_country_code, phone_e164
    ) values (
      v_lead.organization_id,
      coalesce(nullif(v_overrides ->> 'customer_type', '')::public.customer_type, 'individual'::public.customer_type),
      coalesce(nullif(btrim(v_overrides ->> 'first_name'), ''), v_first),
      coalesce(nullif(btrim(v_overrides ->> 'last_name'), ''), v_last),
      coalesce(nullif(btrim(v_overrides ->> 'email'), ''), v_lead.email::text)::public.email_address,
      v_lead.phone, v_lead.phone_country_code, v_lead.phone_e164
    ) returning * into v_customer;
    v_customer_id := v_customer.id;

    -- Treat email and phone matches as review candidates. Creating another
    -- customer is allowed only when the authenticated staff member records
    -- why every matched agency record is a different person.
    for v_match in
      select c.id, candidate.match_kind
        from public.customers c
        cross join lateral (values
          ('email'::text, v_customer.email_normalized <> '' and c.email_normalized = v_customer.email_normalized),
          ('phone'::text, (c.phone_e164 is not null and c.phone_e164 = v_customer.phone_e164)
            or (c.phone_e164 is null and c.phone_normalized <> '' and c.phone_normalized = v_customer.phone_normalized))
        ) candidate(match_kind, is_match)
       where c.organization_id = v_lead.organization_id and c.id <> v_customer.id and candidate.is_match
    loop
      if not exists (
        select 1 from jsonb_to_recordset(v_identity_decisions) as d(
          matched_customer_id uuid, match_kind text, reason text
        ) where d.matched_customer_id = v_match.id and d.match_kind = v_match.match_kind
          and char_length(btrim(coalesce(d.reason, ''))) between 3 and 500
      ) then
        raise exception 'A possible customer match needs review. Select the existing customer or record why this is a different person.'
          using errcode = '23514';
      end if;
      insert into public.customer_identity_decisions (
        organization_id, customer_id, matched_customer_id, match_kind, reason, decided_by
      )
      select v_lead.organization_id, v_customer.id, d.matched_customer_id,
        d.match_kind, btrim(d.reason), auth.uid()
      from jsonb_to_recordset(v_identity_decisions) as d(
        matched_customer_id uuid, match_kind text, reason text
      ) where d.matched_customer_id = v_match.id and d.match_kind = v_match.match_kind;
    end loop;
    if exists (
      select 1 from jsonb_to_recordset(v_identity_decisions) as d(
        matched_customer_id uuid, match_kind text, reason text
      ) where d.match_kind not in ('email', 'phone')
        or char_length(btrim(coalesce(d.reason, ''))) not between 3 and 500
        or not exists (
          select 1 from public.customer_identity_decisions x
          where x.organization_id = v_lead.organization_id and x.customer_id = v_customer.id
            and x.matched_customer_id = d.matched_customer_id and x.match_kind = d.match_kind
        )
    ) then
      raise exception 'A separate-person decision no longer matches. Refresh the customer check and review again.' using errcode = '40001';
    end if;
  end if;

  select c.eligibility_state into v_eligibility from public.customers c
   where c.id = v_customer_id and c.organization_id = v_lead.organization_id for update;
  if v_eligibility = 'do_not_rent'::public.customer_eligibility_state then
    raise exception 'This customer is marked Do not rent. An owner or agency admin must reinstate the customer before conversion.' using errcode = '42501';
  end if;
  if v_eligibility = 'restricted'::public.customer_eligibility_state and
     (not app.has_min_role(v_lead.organization_id, 'manager'::public.org_role)
       or char_length(btrim(coalesce(p_restricted_approval_reason, ''))) not between 3 and 1000) then
    raise exception 'A manager or higher must provide a reason to approve this Restricted customer for a new rental.' using errcode = '42501';
  end if;
  if v_eligibility <> 'restricted'::public.customer_eligibility_state
     and nullif(btrim(coalesce(p_restricted_approval_reason, '')), '') is not null then
    raise exception 'An approval reason is accepted only for a Restricted customer.' using errcode = '22023';
  end if;

  v_days := public.rental_billable_days(v_lead.starts_at, v_lead.ends_at);
  if p_base_tax_ids is not null then
    select r.id into v_rental_id from public.rental_create_taxed(
      v_vehicle.id, v_customer_id, v_customer_id, v_lead.starts_at, v_lead.ends_at,
      v_days, v_tax_ids, '{}'::uuid[], null, null,
      case when v_lead.note is null then null else 'From booking request ' || v_lead.reference || ': ' || v_lead.note end,
      0, v_vehicle.pricing_model, v_vehicle.daily_rate_minor, v_vehicle.base_charge_minor,
      v_vehicle.distance_rate_minor, v_vehicle.included_distance,
      case when v_vehicle.pricing_model = 'daily_distance' then v_lead.estimated_distance else null end,
      '[]'::jsonb, false, gen_random_uuid()
    ) r;
  else
    insert into public.rentals (
      organization_id, vehicle_id, customer_id, status, starts_at, ends_at,
      currency, daily_rate_minor, billable_days, pricing_model, base_charge_minor,
      distance_rate_minor, included_distance, estimated_distance, tax_rate_bps,
      tax_label, notes, tax_contract_v2, tax_default_ids
    ) values (
      v_lead.organization_id, v_vehicle.id, v_customer_id, 'draft'::public.rental_status,
      v_lead.starts_at, v_lead.ends_at, v_vehicle.currency, v_vehicle.daily_rate_minor,
      v_days, v_vehicle.pricing_model, v_vehicle.base_charge_minor, v_vehicle.distance_rate_minor,
      v_vehicle.included_distance, case when v_vehicle.pricing_model = 'daily_distance' then v_lead.estimated_distance else null end,
      coalesce(v_tax_bps, 0), v_tax_label,
      case when v_lead.note is null then null else 'From booking request ' || v_lead.reference || ': ' || v_lead.note end,
      false, '{}'::uuid[]
    ) returning id into v_rental_id;
    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity, unit_amount_minor, amount_minor, currency
    ) values (
      v_lead.organization_id, v_rental_id, 'base_rental',
      case when v_vehicle.pricing_model in ('base_distance', 'base_included') then 'Starting charge' else v_days::text || ' day hire' end,
      case when v_vehicle.pricing_model in ('base_distance', 'base_included') then 1 else v_days end,
      case when v_vehicle.pricing_model in ('base_distance', 'base_included') then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor end,
      case when v_vehicle.pricing_model in ('base_distance', 'base_included') then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor * v_days end,
      v_vehicle.currency
    );
  end if;
  if p_base_tax_ids is null then
    insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
    values (v_lead.organization_id, v_rental_id, v_customer_id, 'primary'::public.rental_driver_role);
  end if;
  if v_eligibility = 'restricted'::public.customer_eligibility_state then
    perform public.customer_eligibility_approve_commitment(v_rental_id, v_customer_id, btrim(p_restricted_approval_reason));
  end if;
  perform public.rental_confirm(v_rental_id);
  update public.booking_leads set status = 'converted'::public.booking_lead_status,
    converted_customer_id = v_customer_id, converted_rental_id = v_rental_id where id = v_lead.id;
  return query select v_customer_id, v_rental_id;
end;
$fn$;

create or replace function public.convert_booking_lead(p_lead_id uuid, p_customer_overrides jsonb, p_base_tax_ids uuid[])
returns table (customer_id uuid, rental_id uuid)
language sql volatile security invoker set search_path = '' as $fn$
  select * from public.convert_booking_lead(p_lead_id, p_customer_overrides, p_base_tax_ids, null::uuid, null::text)
$fn$;

create or replace function public.convert_booking_lead(p_lead_id uuid, p_customer_overrides jsonb default '{}'::jsonb)
returns table (customer_id uuid, rental_id uuid)
language plpgsql volatile security invoker set search_path = '' as $fn$
declare v_org uuid; v_count integer; v_tax_ids uuid[];
begin
  select organization_id into v_org from public.booking_leads where id = p_lead_id;
  select active_tax_count into v_count from app.organization_tax_status(v_org);
  if v_count = 1 then
    select array_agg(id order by created_at, id) into v_tax_ids from public.organization_taxes
     where organization_id = v_org and archived_at is null;
  end if;
  return query select * from public.convert_booking_lead(p_lead_id, p_customer_overrides,
    case when v_count = 1 then v_tax_ids else null::uuid[] end, null::uuid, null::text);
end;
$fn$;

revoke all on function public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text) from public, anon;
revoke all on function public.convert_booking_lead(uuid,jsonb,uuid[]) from public, anon;
revoke all on function public.convert_booking_lead(uuid,jsonb) from public, anon;
grant execute on function public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text) to authenticated;
grant execute on function public.convert_booking_lead(uuid,jsonb,uuid[]) to authenticated;
grant execute on function public.convert_booking_lead(uuid,jsonb) to authenticated;

do $check$
declare
  v_definer boolean;
  v_config text[];
  v_wrapper_count integer;
begin
  if has_function_privilege('anon', 'public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text)', 'EXECUTE') then
    raise exception 'W2-P conversion grants are not restricted to authenticated callers.';
  end if;
  select p.prosecdef, p.proconfig into v_definer, v_config
    from pg_catalog.pg_proc p
   where p.oid = 'public.convert_booking_lead(uuid,jsonb,uuid[],uuid,text)'::regprocedure;
  if v_definer is distinct from true or not ('search_path=""' = any(coalesce(v_config, '{}'::text[]))) then
    raise exception 'W2-P conversion must use SECURITY DEFINER with an empty pinned search path.';
  end if;
  select count(*)::integer into v_wrapper_count
    from pg_catalog.pg_proc p
   where p.oid in (
     'public.convert_booking_lead(uuid,jsonb,uuid[])'::regprocedure,
     'public.convert_booking_lead(uuid,jsonb)'::regprocedure
   )
     and not p.prosecdef
     and 'search_path=""' = any(coalesce(p.proconfig, '{}'::text[]))
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_wrapper_count <> 2 then
    raise exception 'W2-P compatibility wrappers must remain invoker-secured and authenticated-only.';
  end if;
end;
$check$;
