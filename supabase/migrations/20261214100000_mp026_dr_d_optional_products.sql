-- MP026-DR-D Phase 1: reusable agency products posted through the existing
-- rental line ledger and tax snapshot architecture.

create table public.optional_products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  charge_kind public.rental_charge_kind not null,
  lifecycle_class text not null check (lifecycle_class in ('standard', 'full_duration_protection')),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  currency public.currency_code not null,
  pricing_basis text not null check (pricing_basis in ('per_day', 'per_rental', 'per_unit')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (id, organization_id),
  constraint optional_products_supported_category check (
    charge_kind in ('additional_driver', 'delivery', 'collection', 'child_seat',
      'insurance', 'cleaning', 'administrative_fee', 'other')
  ),
  constraint optional_products_insurance_is_protection check (
    charge_kind <> 'insurance' or lifecycle_class = 'full_duration_protection'
  ),
  constraint optional_products_protection_is_daily check (
    lifecycle_class <> 'full_duration_protection' or pricing_basis = 'per_day'
  )
);

create table public.optional_product_taxes (
  organization_id uuid not null,
  optional_product_id uuid not null,
  tax_id uuid not null,
  component_order integer not null check (component_order >= 0),
  primary key (optional_product_id, tax_id),
  unique (optional_product_id, component_order),
  foreign key (optional_product_id, organization_id)
    references public.optional_products(id, organization_id) on delete cascade,
  foreign key (tax_id, organization_id)
    references public.organization_taxes(id, organization_id) on delete restrict
);

-- This is an immutable attribution bridge, not a second ledger. Each row
-- explains which catalogue selection produced one ordinary rental line.
create table public.rental_line_item_optional_products (
  line_item_id uuid primary key references public.rental_line_items(id) on delete restrict,
  organization_id uuid not null,
  rental_id uuid not null,
  selection_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  product_description text,
  charge_kind public.rental_charge_kind not null,
  lifecycle_class text not null check (lifecycle_class in ('standard', 'full_duration_protection')),
  pricing_basis text not null check (pricing_basis in ('per_day', 'per_rental', 'per_unit')),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  currency public.currency_code not null,
  quantity integer not null check (quantity > 0),
  service_starts_at timestamptz not null,
  service_ends_at timestamptz not null,
  billable_days integer not null check (billable_days > 0),
  selection_at timestamptz not null,
  is_extension boolean not null default false,
  request_id uuid,
  created_at timestamptz not null default now(),
  unique (line_item_id, organization_id),
  unique (organization_id, request_id),
  foreign key (rental_id, organization_id)
    references public.rentals(id, organization_id) on delete restrict,
  foreign key (product_id, organization_id)
    references public.optional_products(id, organization_id) on delete restrict,
  constraint rental_optional_product_period check (service_ends_at > service_starts_at)
);

create index rental_line_item_optional_products_rental_idx
  on public.rental_line_item_optional_products(rental_id, selection_id, service_starts_at);
create index optional_products_org_active_idx
  on public.optional_products(organization_id, archived_at, name);

alter table public.optional_products enable row level security;
alter table public.optional_product_taxes enable row level security;
alter table public.rental_line_item_optional_products enable row level security;
revoke all on public.optional_products, public.optional_product_taxes,
  public.rental_line_item_optional_products from anon, authenticated;
grant select on public.optional_products, public.optional_product_taxes,
  public.rental_line_item_optional_products to authenticated;
create policy optional_products_select on public.optional_products
  for select to authenticated using (app.is_org_member(organization_id));
create policy optional_product_taxes_select on public.optional_product_taxes
  for select to authenticated using (app.is_org_member(organization_id));
create policy rental_line_item_optional_products_select on public.rental_line_item_optional_products
  for select to authenticated using (app.is_org_member(organization_id));

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    'notification_preferences', 'notification_states', 'notification_events',
    'customer_messages',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_releases', 'rental_odometer_corrections',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_item_optional_products', 'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

alter table public.rental_line_item_optional_products
  alter column product_id drop not null;
alter table public.rental_line_item_optional_products
  add constraint rental_optional_product_selection_fkey
  foreign key (selection_id) references public.rental_line_items(id) on delete restrict;

create or replace function public.optional_product_create(
  p_organization_id uuid,
  p_name text,
  p_description text,
  p_charge_kind public.rental_charge_kind,
  p_unit_price_minor bigint,
  p_currency public.currency_code,
  p_pricing_basis text,
  p_lifecycle_class text,
  p_tax_ids uuid[]
)
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_default public.currency_code;
begin
  if not app.has_min_role(p_organization_id, 'admin') then
    raise exception 'Only an agency administrator can manage Optional Products.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);
  select default_currency into v_default from public.organizations
   where id = p_organization_id for update;
  if v_default is null then raise exception 'Agency not found.' using errcode = 'P0002'; end if;
  if p_currency <> v_default then
    raise exception 'Use the agency currency (%). Currency conversion is not supported.', v_default using errcode = '23514';
  end if;
  if p_unit_price_minor <= 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Enter a product name and a price above zero.' using errcode = '23514';
  end if;
  if p_charge_kind not in ('additional_driver', 'delivery', 'collection', 'child_seat',
      'insurance', 'cleaning', 'administrative_fee', 'other') then
    raise exception 'That charge category cannot be configured as an Optional Product.' using errcode = '23514';
  end if;
  if p_lifecycle_class not in ('standard', 'full_duration_protection') then
    raise exception 'Choose a supported product lifecycle.' using errcode = '23514';
  end if;
  if p_charge_kind = 'insurance' and p_lifecycle_class <> 'full_duration_protection' then
    raise exception 'Insurance products must use full-duration protection.' using errcode = '23514';
  end if;
  if p_lifecycle_class = 'full_duration_protection' and p_pricing_basis <> 'per_day' then
    raise exception 'Full-duration protection must use per-day pricing.' using errcode = '23514';
  end if;
  if p_pricing_basis not in ('per_day', 'per_rental', 'per_unit') then
    raise exception 'Choose per-day, per-rental or per-unit pricing.' using errcode = '23514';
  end if;
  perform app.assert_tax_selection(p_organization_id, coalesce(p_tax_ids, '{}'::uuid[]));
  insert into public.optional_products (
    organization_id, name, description, charge_kind, lifecycle_class,
    unit_price_minor, currency, pricing_basis, created_by, updated_by
  ) values (
    p_organization_id, btrim(p_name), nullif(btrim(p_description), ''), p_charge_kind,
    p_lifecycle_class, p_unit_price_minor, p_currency, p_pricing_basis, auth.uid(), auth.uid()
  ) returning id into v_id;
  insert into public.optional_product_taxes (organization_id, optional_product_id, tax_id, component_order)
  select p_organization_id, v_id, x.tax_id, x.ordinality::integer - 1
    from unnest(coalesce(p_tax_ids, '{}'::uuid[])) with ordinality x(tax_id, ordinality);
  return v_id;
end;
$$;

create or replace function public.optional_product_update(
  p_product_id uuid,
  p_name text,
  p_description text,
  p_charge_kind public.rental_charge_kind,
  p_unit_price_minor bigint,
  p_currency public.currency_code,
  p_pricing_basis text,
  p_lifecycle_class text,
  p_tax_ids uuid[]
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_product public.optional_products;
  v_default public.currency_code;
  v_org_id uuid;
begin
  select organization_id into v_org_id from public.optional_products where id = p_product_id;
  if v_org_id is null or not app.has_min_role(v_org_id, 'admin') then
    raise exception 'Optional Product not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org_id);
  select default_currency into v_default from public.organizations where id = v_org_id for update;
  select * into v_product from public.optional_products where id = p_product_id and organization_id = v_org_id for update;
  if p_currency <> v_default then
    raise exception 'Use the agency currency (%). Existing agreed prices keep their currency.', v_default using errcode = '23514';
  end if;
  if p_unit_price_minor <= 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Enter a product name and a price above zero.' using errcode = '23514';
  end if;
  if p_charge_kind not in ('additional_driver', 'delivery', 'collection', 'child_seat',
      'insurance', 'cleaning', 'administrative_fee', 'other')
     or p_lifecycle_class not in ('standard', 'full_duration_protection')
     or p_pricing_basis not in ('per_day', 'per_rental', 'per_unit') then
    raise exception 'Choose a supported product category, lifecycle and pricing basis.' using errcode = '23514';
  end if;
  if (p_charge_kind = 'insurance' and p_lifecycle_class <> 'full_duration_protection')
     or (p_lifecycle_class = 'full_duration_protection' and p_pricing_basis <> 'per_day') then
    raise exception 'Insurance protection must use full-duration, per-day pricing.' using errcode = '23514';
  end if;
  perform app.assert_tax_selection(v_product.organization_id, coalesce(p_tax_ids, '{}'::uuid[]));
  update public.optional_products set
    name = btrim(p_name), description = nullif(btrim(p_description), ''),
    charge_kind = p_charge_kind, lifecycle_class = p_lifecycle_class,
    unit_price_minor = p_unit_price_minor, currency = p_currency,
    pricing_basis = p_pricing_basis, updated_at = clock_timestamp(), updated_by = auth.uid()
   where id = p_product_id;
  delete from public.optional_product_taxes where optional_product_id = p_product_id;
  insert into public.optional_product_taxes (organization_id, optional_product_id, tax_id, component_order)
  select v_product.organization_id, p_product_id, x.tax_id, x.ordinality::integer - 1
    from unnest(coalesce(p_tax_ids, '{}'::uuid[])) with ordinality x(tax_id, ordinality);
end;
$$;

create or replace function public.optional_product_archive(p_product_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.optional_products where id = p_product_id;
  if v_org is null or not app.has_min_role(v_org, 'admin') then
    raise exception 'Optional Product not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);
  perform 1 from public.organizations where id = v_org for update;
  perform 1 from public.optional_products where id = p_product_id and organization_id = v_org for update;
  update public.optional_products set archived_at = coalesce(archived_at, clock_timestamp()),
    updated_at = clock_timestamp(), updated_by = auth.uid() where id = p_product_id;
end;
$$;

create or replace function public.optional_product_restore(p_product_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_product public.optional_products; v_default public.currency_code; v_tax_ids uuid[]; v_org uuid;
begin
  select organization_id into v_org from public.optional_products where id = p_product_id;
  if v_org is null or not app.has_min_role(v_org, 'admin') then
    raise exception 'Optional Product not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);
  select default_currency into v_default from public.organizations where id = v_org for update;
  select * into v_product from public.optional_products where id = p_product_id and organization_id = v_org for update;
  if v_product.currency <> v_default then
    raise exception 'This product uses %, but the agency now uses %. Edit its price and currency before restoring.',
      v_product.currency, v_default using errcode = '23514';
  end if;
  select coalesce(array_agg(tax_id order by component_order), '{}'::uuid[]) into v_tax_ids
    from public.optional_product_taxes where optional_product_id = p_product_id;
  perform app.assert_tax_selection(v_product.organization_id, v_tax_ids);
  update public.optional_products set archived_at = null, updated_at = clock_timestamp(), updated_by = auth.uid()
   where id = p_product_id;
end;
$$;

create or replace function public.optional_product_list(p_organization_id uuid)
returns table (
  id uuid, organization_id uuid, name text, description text,
  charge_kind public.rental_charge_kind, lifecycle_class text,
  unit_price_minor bigint, currency public.currency_code, pricing_basis text,
  archived_at timestamptz, tax_ids uuid[], tax_version_ids uuid[], tax_names text[]
  , tax_rates_ppm bigint[]
)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.organization_id, p.name, p.description, p.charge_kind,
         p.lifecycle_class, p.unit_price_minor, p.currency, p.pricing_basis,
         p.archived_at,
         coalesce(array_agg(pt.tax_id order by pt.component_order)
           filter (where pt.tax_id is not null), '{}'::uuid[]),
         coalesce(array_agg(v.id order by pt.component_order)
           filter (where v.id is not null), '{}'::uuid[]),
         coalesce(array_agg(v.display_name order by pt.component_order)
           filter (where v.id is not null), '{}'::text[]),
         coalesce(array_agg(v.rate_ppm order by pt.component_order)
           filter (where v.id is not null), '{}'::bigint[])
    from public.optional_products p
    left join public.optional_product_taxes pt on pt.optional_product_id = p.id
    left join lateral (
      select x.* from public.organization_tax_versions x
       where x.tax_id = pt.tax_id and x.effective_to is null
       order by x.version desc limit 1
    ) v on true
   where p.organization_id = p_organization_id and app.is_org_member(p_organization_id)
   group by p.id
   order by p.archived_at nulls first, p.name;
$$;

revoke all on function public.optional_product_create(uuid,text,text,public.rental_charge_kind,bigint,public.currency_code,text,text,uuid[]) from public, anon;
revoke all on function public.optional_product_update(uuid,text,text,public.rental_charge_kind,bigint,public.currency_code,text,text,uuid[]) from public, anon;
revoke all on function public.optional_product_archive(uuid), public.optional_product_restore(uuid) from public, anon;
revoke all on function public.optional_product_list(uuid) from public, anon;
grant execute on function public.optional_product_create(uuid,text,text,public.rental_charge_kind,bigint,public.currency_code,text,text,uuid[]) to authenticated;
grant execute on function public.optional_product_update(uuid,text,text,public.rental_charge_kind,bigint,public.currency_code,text,text,uuid[]) to authenticated;
grant execute on function public.optional_product_archive(uuid), public.optional_product_restore(uuid) to authenticated;
grant execute on function public.optional_product_list(uuid) to authenticated;

create or replace function app.capture_optional_product_line()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rental public.rentals;
  v_product public.optional_products;
  v_product_id uuid := nullif(current_setting('app.optional_product_id', true), '')::uuid;
  v_selection_id uuid := nullif(current_setting('app.optional_product_selection_id', true), '')::uuid;
  v_request_id uuid := nullif(current_setting('app.optional_product_request_id', true), '')::uuid;
  v_lifecycle text;
  v_basis text;
  v_starts timestamptz;
  v_ends timestamptz;
  v_days integer;
  v_is_extension boolean;
  v_is_taxed_protection boolean;
begin
  if new.reverses_line_item_id is not null then return new; end if;
  v_is_taxed_protection := new.kind = 'insurance';
  if v_product_id is null and not v_is_taxed_protection then return new; end if;
  select * into v_rental from public.rentals where id = new.rental_id;
  if v_rental.id is null then raise exception 'Rental not found.' using errcode = 'P0002'; end if;

  if v_product_id is not null then
    select * into v_product from public.optional_products
     where id = v_product_id and organization_id = new.organization_id;
    if v_product.id is null then raise exception 'Optional Product is not in this agency.' using errcode = '42501'; end if;
    v_lifecycle := coalesce(nullif(current_setting('app.optional_product_lifecycle', true), ''), v_product.lifecycle_class);
    v_basis := coalesce(nullif(current_setting('app.optional_product_basis', true), ''), v_product.pricing_basis);
    v_starts := nullif(current_setting('app.optional_product_service_start', true), '')::timestamptz;
    v_ends := nullif(current_setting('app.optional_product_service_end', true), '')::timestamptz;
    v_days := nullif(current_setting('app.optional_product_billable_days', true), '')::integer;
    v_is_extension := coalesce(nullif(current_setting('app.optional_product_is_extension', true), '')::boolean, false);
    if v_starts is null or v_ends is null or v_days is null then
      raise exception 'The Optional Product service period was not established.' using errcode = '23514';
    end if;
    if v_product.charge_kind = 'insurance' and v_lifecycle <> 'full_duration_protection' then
      raise exception 'Insurance products must remain full-duration protection.' using errcode = '23514';
    end if;
    if v_lifecycle = 'full_duration_protection'
       and (v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at) then
      raise exception 'Protection can only be selected before rental commencement.' using errcode = '23514';
    end if;
    if v_lifecycle = 'standard' and v_rental.status = 'active'
       and v_starts < clock_timestamp() - interval '1 second' then
      raise exception 'An active-rental product cannot be backdated.' using errcode = '23514';
    end if;
    if new.currency <> v_product.currency then
      raise exception 'The product currency does not match the rental.' using errcode = '23514';
    end if;
  else
    if v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at then
      raise exception 'Insurance charges must be agreed before rental commencement.' using errcode = '23514';
    end if;
    v_lifecycle := 'full_duration_protection';
    v_basis := 'per_day';
    v_starts := v_rental.starts_at;
    v_ends := v_rental.ends_at;
    v_days := coalesce(nullif(v_rental.billable_days, 0), public.rental_billable_days(v_starts, v_ends));
    if new.quantity <> v_days or new.amount_minor <> new.unit_amount_minor * v_days then
      raise exception 'Insurance charges must cover the full rental duration at the recorded daily price.' using errcode = '23514';
    end if;
  end if;

  v_selection_id := coalesce(v_selection_id, new.id);
  insert into public.rental_line_item_optional_products (
    line_item_id, organization_id, rental_id, selection_id, product_id,
    product_name, product_description, charge_kind, lifecycle_class,
    pricing_basis, unit_price_minor, currency, quantity, service_starts_at,
    service_ends_at, billable_days, selection_at, is_extension, request_id
  ) values (
    new.id, new.organization_id, new.rental_id, v_selection_id, v_product_id,
    coalesce(nullif(current_setting('app.optional_product_name', true), ''), v_product.name, new.description),
    coalesce(nullif(current_setting('app.optional_product_description', true), ''), v_product.description),
    new.kind, v_lifecycle, v_basis, new.unit_amount_minor, new.currency,
    greatest(1, round(new.quantity)::integer), v_starts, v_ends, v_days,
    coalesce(nullif(current_setting('app.optional_product_selection_at', true), '')::timestamptz, clock_timestamp()),
    v_is_extension, v_request_id
  );
  return new;
end;
$$;

drop trigger if exists rental_line_items_capture_optional_product on public.rental_line_items;
create trigger rental_line_items_capture_optional_product
  after insert on public.rental_line_items
  for each row execute function app.capture_optional_product_line();

create or replace function app.guard_optional_product_reversal()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_fact public.rental_line_item_optional_products; v_rental public.rentals;
begin
  if new.reverses_line_item_id is null then return new; end if;
  select * into v_fact from public.rental_line_item_optional_products
   where line_item_id = new.reverses_line_item_id;
  if v_fact.line_item_id is null then return new; end if;
  select * into v_rental from public.rentals where id = v_fact.rental_id;
  if v_rental.status = 'cancelled' then return new; end if;
  if coalesce(nullif(current_setting('app.optional_product_correction', true), '')::boolean, false) then
    return new;
  end if;
  if v_fact.lifecycle_class = 'full_duration_protection'
     and (v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at) then
    raise exception 'Full-duration protection is locked after rental commencement.' using errcode = '23514';
  end if;
  if v_fact.lifecycle_class = 'standard'
     and clock_timestamp() >= v_fact.service_starts_at then
    raise exception 'This Optional Product is committed because its service has begun.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_items_guard_optional_product_reversal on public.rental_line_items;
create trigger rental_line_items_guard_optional_product_reversal
  before insert on public.rental_line_items
  for each row execute function app.guard_optional_product_reversal();

-- Extension lines keep the originally selected tax versions even after the
-- agency archives or changes those definitions. Ordinary new lines continue
-- through the existing current-version snapshot path.
create or replace function app.auto_snapshot_b2_line()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ids uuid[];
begin
  if coalesce(nullif(current_setting('app.optional_product_frozen_snapshot', true), '')::boolean, false) then
    return new;
  end if;
  if new.tax_selection_recorded and new.reverses_line_item_id is null
     and not exists (select 1 from public.rental_line_item_tax_snapshots s where s.rental_line_item_id = new.id) then
    select tax_default_ids into v_ids from public.rentals where id = new.rental_id;
    perform app.rebuild_line_tax_snapshots(new.id, coalesce(v_ids, '{}'::uuid[]), new.amount_minor);
    perform app.recalculate_rental_totals(new.rental_id);
  end if;
  return new;
end;
$$;

create or replace function app.post_optional_product_extension(
  p_rental_id uuid,
  p_product_selection_id uuid,
  p_previous_end timestamptz,
  p_new_end timestamptz,
  p_added_days integer
)
returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_source public.rental_line_items;
  v_fact public.rental_line_item_optional_products;
  v_rental public.rentals;
  v_line public.rental_line_items;
  v_order integer;
  v_amount numeric;
  v_taxable boolean;
begin
  select * into v_fact from public.rental_line_item_optional_products
   where line_item_id = p_product_selection_id and rental_id = p_rental_id and not is_extension;
  if v_fact.line_item_id is null or v_fact.pricing_basis <> 'per_day' then return; end if;
  if exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = v_fact.line_item_id) then
    return;
  end if;
  select * into v_source from public.rental_line_items where id = p_product_selection_id;
  select * into v_rental from public.rentals where id = p_rental_id;
  if v_source.id is null or v_rental.id is null then return; end if;
  v_amount := v_fact.unit_price_minor::numeric * p_added_days;
  if v_amount > 9223372036854775807 then
    raise exception 'The extension exceeds the supported product amount.' using errcode = '22003';
  end if;
  select coalesce(max(sort_order), 0) + 1 into v_order
    from public.rental_line_items where rental_id = p_rental_id;
  select exists (select 1 from public.rental_line_item_tax_snapshots where rental_line_item_id = p_product_selection_id)
    into v_taxable;

  perform set_config('app.optional_product_frozen_snapshot', 'true', true);
  perform set_config('app.optional_product_id', coalesce(v_fact.product_id::text, ''), true);
  perform set_config('app.optional_product_selection_id', v_fact.selection_id::text, true);
  perform set_config('app.optional_product_lifecycle', v_fact.lifecycle_class, true);
  perform set_config('app.optional_product_basis', v_fact.pricing_basis, true);
  perform set_config('app.optional_product_service_start', p_previous_end::text, true);
  perform set_config('app.optional_product_service_end', p_new_end::text, true);
  perform set_config('app.optional_product_billable_days', p_added_days::text, true);
  perform set_config('app.optional_product_selection_at', v_fact.selection_at::text, true);
  perform set_config('app.optional_product_is_extension', 'true', true);
  perform set_config('app.optional_product_name', v_fact.product_name, true);
  perform set_config('app.optional_product_description', coalesce(v_fact.product_description, ''), true);
  perform set_config('app.optional_product_request_id', '', true);

  insert into public.rental_line_items (
    organization_id, rental_id, kind, description, quantity, unit_amount_minor,
    amount_minor, currency, is_taxable, sort_order, created_by, tax_selection_recorded
  ) values (
    v_rental.organization_id, p_rental_id, v_fact.charge_kind,
    left(v_fact.product_name || ' — extension', 200), p_added_days,
    v_fact.unit_price_minor, v_amount::bigint, v_fact.currency, v_taxable,
    v_order, auth.uid(), true
  ) returning * into v_line;

  insert into public.rental_line_item_tax_snapshots (
    rental_line_item_id, component_order, tax_id, tax_version_id, tax_code,
    display_name, rate_ppm, registration_identifier, taxable_base_minor, tax_minor
  )
  select v_line.id, s.component_order, s.tax_id, s.tax_version_id, s.tax_code,
         s.display_name, s.rate_ppm, s.registration_identifier, v_amount::bigint,
         app.tax_component_minor(v_amount::bigint, s.rate_ppm)
    from public.rental_line_item_tax_snapshots s
   where s.rental_line_item_id = p_product_selection_id;
  perform app.recalculate_rental_totals(p_rental_id);
  perform set_config('app.optional_product_frozen_snapshot', 'false', true);
  perform set_config('app.optional_product_id', '', true);
end;
$$;

create or replace function app.extend_selected_optional_products()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_fact record; v_days integer;
begin
  if new.ends_at <= old.ends_at or new.starts_at is distinct from old.starts_at then return new; end if;
  if old.status not in ('reserved', 'active') then return new; end if;
  if exists (
    select 1 from public.rental_line_items l
     where l.rental_id = new.id and l.kind = 'insurance' and l.amount_minor > 0
       and not exists (
         select 1 from public.rental_line_item_optional_products f where f.line_item_id = l.id
       )
       and not exists (
         select 1 from public.rental_line_items rev where rev.reverses_line_item_id = l.id
       )
  ) then
    raise exception 'An existing protection charge has no frozen duration and tax attribution. It cannot be extended safely; ask a manager to review the original contract.'
      using errcode = '23514';
  end if;
  v_days := public.rental_billable_days(old.ends_at, new.ends_at);
  for v_fact in
    select distinct f.selection_id
      from public.rental_line_item_optional_products f
      join public.rental_line_items l on l.id = f.line_item_id
     where f.rental_id = new.id and not f.is_extension
       and f.pricing_basis = 'per_day'
       and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.selection_id)
     order by f.selection_id
  loop
    perform app.post_optional_product_extension(new.id, v_fact.selection_id, old.ends_at, new.ends_at, v_days);
  end loop;
  return new;
end;
$$;

drop trigger if exists rentals_extend_optional_products on public.rentals;
create trigger rentals_extend_optional_products
  after update of ends_at on public.rentals
  for each row when (new.ends_at > old.ends_at)
  execute function app.extend_selected_optional_products();

-- Product posting resolves every commercial fact under locks. The caller only
-- supplies identity, quantity and the versioned quote it displayed.
create or replace function public.rental_add_optional_product(
  p_rental_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_expected_price_minor bigint,
  p_expected_tax_version_ids uuid[],
  p_request_id uuid
)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental public.rentals;
  v_product public.optional_products;
  v_tax_ids uuid[];
  v_tax_versions uuid[];
  v_unit_count integer;
  v_days integer;
  v_quantity integer;
  v_amount numeric;
  v_starts timestamptz;
  v_ends timestamptz;
  v_at timestamptz := clock_timestamp();
  v_line public.rental_line_items;
  v_existing public.rental_line_item_optional_products;
  v_order integer;
begin
  if p_request_id is null then raise exception 'Refresh and retry this product selection.' using errcode = '23514'; end if;
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null or not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff') then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  select f.* into v_existing
    from public.rental_line_item_optional_products f
   where f.organization_id = v_rental.organization_id and f.request_id = p_request_id;
  if found then
    if v_existing.rental_id <> p_rental_id or v_existing.product_id <> p_product_id then
      raise exception 'This selection request was already used for another product.' using errcode = '23505';
    end if;
    return v_existing.line_item_id;
  end if;

  perform 1 from public.organizations where id = v_rental.organization_id for share;
  select * into v_product from public.optional_products
   where id = p_product_id and organization_id = v_rental.organization_id for share;
  if v_product.id is null or v_product.archived_at is not null then
    raise exception 'This product is unavailable. Refresh the product list.' using errcode = '23514';
  end if;
  if v_product.currency <> v_rental.currency then
    raise exception 'This product uses %, and the rental uses %. Choose a product in the rental currency.',
      v_product.currency, v_rental.currency using errcode = '23514';
  end if;
  if v_product.charge_kind = 'insurance' and v_product.lifecycle_class <> 'full_duration_protection' then
    raise exception 'Insurance products must use full-duration protection.' using errcode = '23514';
  end if;
  if v_product.lifecycle_class = 'full_duration_protection'
     and v_product.pricing_basis <> 'per_day' then
    raise exception 'Full-duration protection must use per-day pricing.' using errcode = '23514';
  end if;
  if v_product.lifecycle_class = 'full_duration_protection'
     and (v_rental.status = 'active' or v_at >= v_rental.starts_at) then
    raise exception 'Protection must be accepted before rental commencement.' using errcode = '23514';
  end if;
  if v_rental.status in ('cancelled', 'completed') then
    raise exception 'This rental is closed; no Optional Products can be added.' using errcode = '42501';
  end if;
  if v_rental.status = 'active' and v_at >= v_rental.ends_at then
    raise exception 'The rental period has ended; no Optional Products can be added.' using errcode = '23514';
  end if;
  if v_rental.status <> 'active' and v_at >= v_rental.starts_at then
    raise exception 'Add this product before rental commencement. Refresh the rental status.' using errcode = '23514';
  end if;
  if p_expected_price_minor is distinct from v_product.unit_price_minor then
    raise exception 'The product price changed. Review the refreshed quote before adding it.' using errcode = '40001';
  end if;

  select coalesce(array_agg(pt.tax_id order by pt.component_order), '{}'::uuid[])
    into v_tax_ids from public.optional_product_taxes pt
   where pt.organization_id = v_rental.organization_id and pt.optional_product_id = p_product_id;
  -- Tax administration takes UPDATE locks on stable identities. SHARE locks
  -- here serialize selection against archive and version changes.
  perform 1 from public.organization_taxes t
    join public.optional_product_taxes pt on pt.tax_id = t.id and pt.organization_id = t.organization_id
   where pt.optional_product_id = p_product_id
   order by t.id for share of t;
  perform app.assert_tax_selection(v_rental.organization_id, v_tax_ids);
  select coalesce(array_agg(v.id order by pt.component_order), '{}'::uuid[])
    into v_tax_versions
    from public.optional_product_taxes pt
    join lateral (
      select x.id from public.organization_tax_versions x
       where x.tax_id = pt.tax_id and x.organization_id = pt.organization_id
         and x.effective_to is null order by x.version desc limit 1
    ) v on true
   where pt.optional_product_id = p_product_id;
  if coalesce(p_expected_tax_version_ids, '{}'::uuid[]) is distinct from v_tax_versions then
    raise exception 'The product tax configuration changed. Review the refreshed quote before adding it.' using errcode = '40001';
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 1000 then
    raise exception 'Enter a whole quantity between 1 and 1000.' using errcode = '23514';
  end if;
  if v_product.pricing_basis <> 'per_unit' and p_quantity <> 1 then
    raise exception 'This product is selected once; quantity is controlled by its pricing basis.' using errcode = '23514';
  end if;
  if v_product.pricing_basis = 'per_day' then
    if v_rental.status = 'active' then
      v_starts := v_at;
      v_ends := v_rental.ends_at;
    else
      v_starts := v_rental.starts_at;
      v_ends := v_rental.ends_at;
    end if;
    v_days := public.rental_billable_days(v_starts, v_ends);
    v_quantity := v_days;
  else
    v_starts := case when v_rental.status = 'active' then v_at else v_rental.starts_at end;
    v_ends := v_rental.ends_at;
    v_days := public.rental_billable_days(v_starts, v_ends);
    v_quantity := case when v_product.pricing_basis = 'per_unit' then p_quantity else 1 end;
  end if;
  v_amount := v_product.unit_price_minor::numeric * v_quantity;
  if v_amount > 9223372036854775807 then
    raise exception 'This product quantity exceeds the supported rental amount.' using errcode = '22003';
  end if;
  if exists (
    select 1 from public.rental_line_item_optional_products f
     where f.rental_id = p_rental_id and f.product_id = p_product_id
       and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.line_item_id)
  ) then
    raise exception 'This product is already selected. Change its quantity instead.' using errcode = '23505';
  end if;
  select coalesce(max(sort_order), 0) + 1 into v_order
    from public.rental_line_items where rental_id = p_rental_id;

  perform set_config('app.optional_product_id', p_product_id::text, true);
  perform set_config('app.optional_product_selection_id', '', true);
  perform set_config('app.optional_product_lifecycle', v_product.lifecycle_class, true);
  perform set_config('app.optional_product_basis', v_product.pricing_basis, true);
  perform set_config('app.optional_product_service_start', v_starts::text, true);
  perform set_config('app.optional_product_service_end', v_ends::text, true);
  perform set_config('app.optional_product_billable_days', v_days::text, true);
  perform set_config('app.optional_product_selection_at', v_at::text, true);
  perform set_config('app.optional_product_is_extension', 'false', true);
  perform set_config('app.optional_product_request_id', p_request_id::text, true);
  perform set_config('app.optional_product_name', v_product.name, true);
  perform set_config('app.optional_product_description', coalesce(v_product.description, ''), true);
  v_line := app.post_taxed_line_item(
    v_rental.organization_id, p_rental_id, v_product.charge_kind, null,
    left(v_product.name || case when v_product.description is null then '' else ' — ' || v_product.description end, 200),
    v_quantity, v_product.unit_price_minor, v_amount::bigint, v_product.currency,
    cardinality(v_tax_ids) > 0, v_order, v_tax_ids
  );
  perform set_config('app.optional_product_id', '', true);
  perform set_config('app.optional_product_selection_id', '', true);
  perform set_config('app.optional_product_request_id', '', true);
  return v_line.id;
end;
$$;

revoke all on function public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid) from public, anon;
grant execute on function public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid) to authenticated;

create or replace function public.rental_create_taxed_with_optional_products(
  p_rental_input jsonb,
  p_optional_products jsonb default '[]'::jsonb
)
returns public.rentals
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_vehicle public.vehicles;
  v_rental public.rentals;
  v_item jsonb;
  v_tax_ids uuid[];
  v_driver_ids uuid[];
  v_existing public.rentals;
begin
  if jsonb_typeof(p_rental_input) <> 'object' or jsonb_typeof(coalesce(p_optional_products, '[]'::jsonb)) <> 'array' then
    raise exception 'The rental quote is invalid. Review it and try again.' using errcode = '23514';
  end if;
  select * into v_vehicle from public.vehicles where id = (p_rental_input ->> 'vehicle_id')::uuid;
  if v_vehicle.id is null or not app.is_org_member(v_vehicle.organization_id)
     or not app.has_min_role(v_vehicle.organization_id, 'staff') then
    raise exception 'That vehicle is not in your fleet.' using errcode = 'P0002';
  end if;
  if nullif(p_rental_input ->> 'idempotency_key', '') is not null then
    select * into v_existing from public.rentals
     where organization_id = v_vehicle.organization_id
       and creation_idempotency_key = (p_rental_input ->> 'idempotency_key')::uuid;
    if v_existing.id is not null then return v_existing; end if;
  end if;
  select coalesce(array_agg(value::uuid), '{}'::uuid[]) into v_tax_ids
    from jsonb_array_elements_text(coalesce(p_rental_input -> 'base_tax_ids', '[]'::jsonb));
  select coalesce(array_agg(value::uuid), '{}'::uuid[]) into v_driver_ids
    from jsonb_array_elements_text(coalesce(p_rental_input -> 'additional_driver_ids', '[]'::jsonb));

  select * into v_rental from public.rental_create_taxed(
    (p_rental_input ->> 'vehicle_id')::uuid,
    (p_rental_input ->> 'customer_id')::uuid,
    (p_rental_input ->> 'primary_driver_id')::uuid,
    (p_rental_input ->> 'starts_at')::timestamptz,
    (p_rental_input ->> 'ends_at')::timestamptz,
    (p_rental_input ->> 'billable_days')::integer,
    v_tax_ids, v_driver_ids,
    p_rental_input ->> 'pickup_location', p_rental_input ->> 'return_location',
    p_rental_input ->> 'notes', coalesce((p_rental_input ->> 'deposit_minor')::bigint, 0),
    coalesce((p_rental_input ->> 'pricing_model')::public.rental_pricing_model, 'daily'),
    coalesce((p_rental_input ->> 'daily_rate_minor')::bigint, 0),
    coalesce((p_rental_input ->> 'base_charge_minor')::bigint, 0),
    coalesce((p_rental_input ->> 'distance_rate_minor')::bigint, 0),
    coalesce((p_rental_input ->> 'included_distance')::integer, 0),
    nullif(p_rental_input ->> 'estimated_distance', '')::integer,
    coalesce(p_rental_input -> 'extras', '[]'::jsonb),
    coalesce((p_rental_input ->> 'confirm')::boolean, false),
    nullif(p_rental_input ->> 'idempotency_key', '')::uuid
  );

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_optional_products, '[]'::jsonb)) x
    group by x ->> 'product_id' having count(*) > 1
  ) then
    raise exception 'Select each Optional Product once and set its quantity.' using errcode = '23505';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_optional_products, '[]'::jsonb)) loop
    perform public.rental_add_optional_product(
      v_rental.id, (v_item ->> 'product_id')::uuid,
      coalesce((v_item ->> 'quantity')::integer, 1),
      (v_item ->> 'expected_price_minor')::bigint,
      (select coalesce(array_agg(value::uuid), '{}'::uuid[])
         from jsonb_array_elements_text(coalesce(v_item -> 'expected_tax_version_ids', '[]'::jsonb))),
      (v_item ->> 'request_id')::uuid
    );
  end loop;
  select * into v_rental from public.rentals where id = v_rental.id;
  return v_rental;
end;
$$;

revoke all on function public.rental_create_taxed_with_optional_products(jsonb,jsonb) from public, anon;
grant execute on function public.rental_create_taxed_with_optional_products(jsonb,jsonb) to authenticated;

-- A manager can retain the established full-line correction path for genuine
-- posting errors. A small reason code makes this auditable and cannot be used
-- as a customer cancellation or unused-service refund.
create or replace function public.rental_correct_optional_product_charge(
  p_line_item_id uuid,
  p_correction_code text,
  p_reason text
)
returns public.rental_line_items
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_fact public.rental_line_item_optional_products; v_reversal public.rental_line_items;
begin
  select * into v_fact from public.rental_line_item_optional_products where line_item_id = p_line_item_id;
  if v_fact.line_item_id is null or not app.has_min_role(v_fact.organization_id, 'manager') then
    raise exception 'Optional Product correction not found.' using errcode = 'P0002';
  end if;
  if p_correction_code not in ('duplicate_post', 'wrong_configured_price', 'wrong_tax_selection', 'wrong_quantity')
     or char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then
    raise exception 'Choose a supported billing correction and explain the evidence.' using errcode = '23514';
  end if;
  perform app.billing_require_write(v_fact.organization_id);
  perform set_config('app.optional_product_correction', 'true', true);
  v_reversal := public.rental_reverse_charge(
    p_line_item_id, 'Billing correction (' || p_correction_code || '): ' || btrim(p_reason));
  perform set_config('app.optional_product_correction', 'false', true);
  return v_reversal;
end;
$$;
revoke all on function public.rental_correct_optional_product_charge(uuid,text,text) from public, anon;
grant execute on function public.rental_correct_optional_product_charge(uuid,text,text) to authenticated;

revoke all on function app.capture_optional_product_line(), app.guard_optional_product_reversal(),
  app.extend_selected_optional_products() from public, anon, authenticated;
revoke all on function app.post_optional_product_extension(uuid,uuid,timestamptz,timestamptz,integer)
  from public, anon, authenticated;

create or replace function public.rental_optional_product_timeline(p_rental_id uuid)
returns table (
  line_item_id uuid, selection_id uuid, product_id uuid, product_name text,
  lifecycle_class text, pricing_basis text, unit_price_minor bigint,
  currency public.currency_code, quantity integer, service_starts_at timestamptz,
  service_ends_at timestamptz, billable_days integer, is_extension boolean,
  amount_minor bigint, tax_components jsonb, rental_status public.rental_status,
  is_reversed boolean, rental_is_commenced boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.line_item_id, f.selection_id, f.product_id, f.product_name, f.lifecycle_class,
         f.pricing_basis, f.unit_price_minor, f.currency, f.quantity,
         f.service_starts_at, f.service_ends_at, f.billable_days,
         f.is_extension, l.amount_minor,
         coalesce((select jsonb_agg(jsonb_build_object(
           'tax_id', s.tax_id, 'tax_version_id', s.tax_version_id,
           'display_name', s.display_name, 'rate_ppm', s.rate_ppm,
           'taxable_base_minor', s.taxable_base_minor, 'tax_minor', s.tax_minor
         ) order by s.component_order) from public.rental_line_item_tax_snapshots s
             where s.rental_line_item_id = f.line_item_id), '[]'::jsonb), r.status,
         exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.line_item_id),
         (r.status = 'active' or clock_timestamp() >= r.starts_at)
    from public.rental_line_item_optional_products f
    join public.rental_line_items l on l.id = f.line_item_id
    join public.rentals r on r.id = f.rental_id and r.organization_id = f.organization_id
   where r.id = p_rental_id and app.is_org_member(r.organization_id)
   order by f.selection_at, f.is_extension, f.service_starts_at;
$$;
revoke all on function public.rental_optional_product_timeline(uuid) from public, anon;
grant execute on function public.rental_optional_product_timeline(uuid) to authenticated;

-- Read-only quote for the existing-rental picker. It shares the authoritative
-- billable-day function and current tax versions with the posting RPC.
create or replace function public.rental_optional_product_preview(
  p_rental_id uuid, p_product_id uuid, p_quantity integer default 1
)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_rental public.rentals;
  v_product public.optional_products;
  v_start timestamptz;
  v_end timestamptz;
  v_days integer;
  v_count integer;
  v_net bigint;
  v_tax jsonb;
  v_tax_total bigint;
  v_tax_ids uuid[];
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if v_rental.id is null or not app.is_org_member(v_rental.organization_id) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  select * into v_product from public.optional_products
    where id = p_product_id and organization_id = v_rental.organization_id and archived_at is null;
  if v_product.id is null then raise exception 'This product is unavailable.' using errcode = '23514'; end if;
  if v_rental.status in ('cancelled', 'completed') then
    raise exception 'This rental is closed; no Optional Products can be added.' using errcode = '42501';
  end if;
  if v_rental.status <> 'active' and clock_timestamp() >= v_rental.starts_at then
    raise exception 'Add this product before rental commencement.' using errcode = '23514';
  end if;
  if v_rental.status = 'active' and clock_timestamp() >= v_rental.ends_at then
    raise exception 'The rental period has ended.' using errcode = '23514';
  end if;
  if v_product.currency <> v_rental.currency then
    raise exception 'This product uses %, and the rental uses %.', v_product.currency, v_rental.currency using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000
     or (v_product.pricing_basis <> 'per_unit' and p_quantity <> 1) then
    raise exception 'Enter a valid product quantity.' using errcode = '23514';
  end if;
  if v_product.lifecycle_class = 'full_duration_protection'
     and (v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at) then
    raise exception 'Protection must be accepted before rental commencement.' using errcode = '23514';
  end if;
  v_start := case when v_rental.status = 'active' then clock_timestamp() else v_rental.starts_at end;
  v_end := v_rental.ends_at;
  v_days := public.rental_billable_days(v_start, v_end);
  v_count := case v_product.pricing_basis
    when 'per_day' then v_days
    when 'per_unit' then p_quantity
    else 1 end;
  if v_product.unit_price_minor::numeric * v_count > 9223372036854775807 then
    raise exception 'This product quantity exceeds the supported rental amount.' using errcode = '22003';
  end if;
  v_net := (v_product.unit_price_minor::numeric * v_count)::bigint;
  select coalesce(array_agg(tax_id order by component_order), '{}'::uuid[])
    into v_tax_ids from public.optional_product_taxes
   where organization_id = v_rental.organization_id and optional_product_id = p_product_id;
  perform app.assert_tax_selection(v_rental.organization_id, v_tax_ids);
  select coalesce(jsonb_agg(jsonb_build_object(
      'tax_id', v.id, 'display_name', v.display_name, 'rate_ppm', v.rate_ppm,
      'taxable_base_minor', v_net,
      'tax_minor', round(v_net::numeric * v.rate_ppm / 1000000)::bigint
    ) order by pt.component_order), '[]'::jsonb),
    coalesce(sum(round(v_net::numeric * v.rate_ppm / 1000000)), 0)::bigint
    into v_tax, v_tax_total
    from public.optional_product_taxes pt
    join lateral (
      select x.* from public.organization_tax_versions x
       where x.tax_id = pt.tax_id and x.organization_id = pt.organization_id
         and x.effective_to is null order by x.version desc limit 1
    ) v on true
   where pt.organization_id = v_rental.organization_id and pt.optional_product_id = p_product_id;
  return jsonb_build_object(
    'product_id', v_product.id, 'name', v_product.name,
    'lifecycle_class', v_product.lifecycle_class, 'pricing_basis', v_product.pricing_basis,
    'currency', v_product.currency, 'unit_price_minor', v_product.unit_price_minor,
    'quantity', v_count, 'billable_days', v_days, 'service_starts_at', v_start,
    'service_ends_at', v_end, 'net_minor', v_net, 'tax_components', v_tax,
    'tax_minor', v_tax_total, 'gross_minor', v_net + v_tax_total
  );
end;
$$;
revoke all on function public.rental_optional_product_preview(uuid,uuid,integer) from public, anon;
grant execute on function public.rental_optional_product_preview(uuid,uuid,integer) to authenticated;
