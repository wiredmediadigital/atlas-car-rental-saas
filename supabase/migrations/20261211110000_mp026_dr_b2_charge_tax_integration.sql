-- MP-026 DR-B2: international charge tax integration.
--
-- B2 keeps the existing rental_line_items ledger authoritative. A B2 line is
-- marked as having an explicit tax-selection decision and its immutable tax
-- components are stored in the DR-B1 snapshot table. Legacy lines remain on
-- the frozen one-rate compatibility calculation until they are amended by an
-- existing authorized pricing path.

alter table public.rentals
  add column if not exists tax_contract_v2 boolean not null default false,
  add column if not exists tax_default_ids uuid[] not null default '{}'::uuid[];

comment on column public.rentals.tax_contract_v2 is
  'True when the rental uses the DR-B2 charge-level tax selection contract. Legacy rentals remain on tax_rate_bps.';
comment on column public.rentals.tax_default_ids is
  'The selected tax identities used by system-generated ordinary rental charges. Tax versions are snapshotted per line.';

alter table public.rental_line_items
  add column if not exists tax_selection_recorded boolean not null default false;

comment on column public.rental_line_items.tax_selection_recorded is
  'True when this line was posted through the DR-B2 tax contract, including an explicit no-tax decision.';

drop trigger if exists rentals_freeze_columns on public.rentals;
create trigger rentals_freeze_columns
  before update on public.rentals
  for each row execute function app.freeze_columns(
    'id', 'organization_id', 'reference', 'created_at', 'created_by',
    'tax_contract_v2', 'tax_default_ids'
  );

drop trigger if exists rental_line_items_freeze_columns on public.rental_line_items;
create trigger rental_line_items_freeze_columns
  before update on public.rental_line_items
  for each row execute function app.freeze_columns(
    'id', 'organization_id', 'rental_id', 'currency', 'created_at', 'created_by',
    'tax_selection_recorded'
  );

-- Direct authenticated line writes remain a legacy compatibility path only.
-- DR-B2 writes go through the server helper, which validates selected tax IDs
-- and records immutable components in the same transaction.
drop policy if exists rental_line_items_insert on public.rental_line_items;
create policy rental_line_items_insert on public.rental_line_items
  for insert to authenticated
  with check (
    app.has_min_role(organization_id, 'staff'::public.org_role)
    and app.billing_may_write(organization_id)
    and (reverses_line_item_id is null
         or app.has_min_role(organization_id, 'manager'::public.org_role)
         or exists (select 1 from public.rentals r
                    where r.id = rental_id and r.status = 'cancelled'))
    and coalesce(tax_selection_recorded, false) = false
  );

-- A caller cannot turn a legacy rental into a B2 rental by writing the marker
-- columns directly. The authenticated role has no update access to those
-- columns through the normal contract update path.
create or replace function app.guard_tax_contract_columns()
returns trigger
language plpgsql
as $$
declare
  v_owner text;
begin
  select pg_get_userbyid(c.relowner) into v_owner
    from pg_class c where c.oid = 'public.rentals'::regclass;

  if current_user <> v_owner then
    if tg_op = 'INSERT' and (new.tax_contract_v2 or cardinality(new.tax_default_ids) > 0) then
      raise exception 'Tax transaction setup is server-controlled.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE'
       and (new.tax_contract_v2 is distinct from old.tax_contract_v2
            or new.tax_default_ids is distinct from old.tax_default_ids) then
      raise exception 'Tax transaction setup is immutable.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists rentals_guard_tax_contract on public.rentals;
create trigger rentals_guard_tax_contract
  before insert or update on public.rentals
  for each row execute function app.guard_tax_contract_columns();

-- The DR-B1 guard remains the protection for the old rental_create signature.
-- Authorized B2 creation is SECURITY DEFINER and has its own membership, role,
-- billing, vehicle, customer and driver checks below.
create or replace function app.guard_legacy_tax_configuration()
returns trigger
language plpgsql
as $$
declare
  v_status record;
  v_owner text;
begin
  select pg_get_userbyid(c.relowner) into v_owner
    from pg_class c where c.oid = 'public.rentals'::regclass;
  if current_user = v_owner then
    return new;
  end if;

  select * into v_status from app.organization_tax_status(new.organization_id);
  if v_status.active_tax_count > 1 then
    raise exception 'Multiple taxes require DR-B2 charge selection.' using errcode = '23514';
  end if;
  if not v_status.legacy_compatible then
    raise exception 'This exact tax rate requires the DR-B2 charge selection path.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Resolve current definitions and versions only on the server. The caller can
-- select identities, never a rate, label, tax amount or version.
create or replace function app.tax_selection_rows(
  p_organization_id uuid,
  p_tax_ids uuid[]
)
returns table (
  tax_id uuid,
  tax_code text,
  display_name text,
  rate_ppm bigint,
  registration_identifier text,
  tax_version_id uuid,
  version integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select t.id, t.tax_code, v.display_name, v.rate_ppm,
         v.registration_identifier, v.id, v.version
    from (
      select distinct value as tax_id
        from unnest(coalesce(p_tax_ids, '{}'::uuid[])) as value
    ) selected
    join public.organization_taxes t on t.id = selected.tax_id
    join public.organization_tax_versions v
      on v.tax_id = t.id and v.organization_id = t.organization_id
     and v.effective_to is null
   where t.organization_id = p_organization_id
     and t.archived_at is null
   order by array_position(coalesce(p_tax_ids, '{}'::uuid[]), t.id);
$$;

revoke all on function app.tax_selection_rows(uuid, uuid[]) from public, anon;
grant execute on function app.tax_selection_rows(uuid, uuid[]) to authenticated, service_role;

create or replace function app.assert_tax_selection(
  p_organization_id uuid,
  p_tax_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[] := coalesce(p_tax_ids, '{}'::uuid[]);
  v_found bigint;
begin
  if cardinality(v_ids) = 0 then
    return;
  end if;

  if cardinality(v_ids) <> (select count(distinct x)::integer from unnest(v_ids) as x) then
    raise exception 'A tax can only be selected once.' using errcode = '23514';
  end if;

  select count(*) into v_found
    from app.tax_selection_rows(p_organization_id, v_ids);
  if v_found <> cardinality(v_ids) then
    raise exception 'One or more selected taxes are invalid, archived or belong to another agency.'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function app.assert_tax_selection(uuid, uuid[]) from public, anon;
grant execute on function app.assert_tax_selection(uuid, uuid[]) to authenticated, service_role;

create or replace function app.line_tax_ids(p_line_item_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(s.tax_id order by s.component_order) filter (where s.tax_id is not null), '{}'::uuid[])
    from public.rental_line_item_tax_snapshots s
   where s.rental_line_item_id = p_line_item_id;
$$;

revoke all on function app.line_tax_ids(uuid) from public, anon;
grant execute on function app.line_tax_ids(uuid) to authenticated, service_role;

create or replace function app.rebuild_line_tax_snapshots(
  p_line_item_id uuid,
  p_tax_ids uuid[],
  p_taxable_base_minor bigint
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.rental_line_items;
  v_component record;
  v_order integer := 0;
begin
  select * into v_line from public.rental_line_items where id = p_line_item_id for update;
  if v_line.id is null then
    raise exception 'Charge not found.' using errcode = 'P0002';
  end if;

  perform app.assert_tax_selection(v_line.organization_id, p_tax_ids);
  delete from public.rental_line_item_tax_snapshots
   where rental_line_item_id = p_line_item_id;

  if v_line.is_taxable then
    for v_component in
      select * from app.tax_selection_rows(v_line.organization_id, p_tax_ids)
    loop
      insert into public.rental_line_item_tax_snapshots (
        rental_line_item_id, component_order, tax_id, tax_version_id,
        tax_code, display_name, rate_ppm, registration_identifier,
        taxable_base_minor, tax_minor
      ) values (
        p_line_item_id, v_order, v_component.tax_id, v_component.tax_version_id,
        v_component.tax_code, v_component.display_name, v_component.rate_ppm,
        v_component.registration_identifier, p_taxable_base_minor,
        app.tax_component_minor(p_taxable_base_minor, v_component.rate_ppm)
      );
      v_order := v_order + 1;
    end loop;
  end if;
end;
$$;

revoke all on function app.rebuild_line_tax_snapshots(uuid, uuid[], bigint) from public, anon;
grant execute on function app.rebuild_line_tax_snapshots(uuid, uuid[], bigint) to authenticated, service_role;

-- One posting helper for all new charge workflows. It computes no tax from
-- caller input; only selected tax identities cross the API boundary.
create or replace function app.post_taxed_line_item(
  p_organization_id uuid,
  p_rental_id uuid,
  p_kind public.rental_charge_kind,
  p_distance_role public.rental_distance_role,
  p_description text,
  p_quantity numeric,
  p_unit_amount_minor bigint,
  p_amount_minor bigint,
  p_currency public.currency_code,
  p_is_taxable boolean,
  p_sort_order integer,
  p_tax_ids uuid[]
)
returns public.rental_line_items
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_line public.rental_line_items;
  v_expected bigint;
begin
  if current_setting('role', true) = 'authenticated' then
    if not app.is_org_member(p_organization_id)
       or not app.has_min_role(p_organization_id, 'staff'::public.org_role) then
      raise exception 'Rental not found.' using errcode = 'P0002';
    end if;
    perform app.billing_require_write(p_organization_id);
  end if;

  if p_quantity <= 0 or p_unit_amount_minor < 0 then
    raise exception 'Charge quantity and unit amount must be valid.' using errcode = '23514';
  end if;
  v_expected := round(abs(p_unit_amount_minor)::numeric * p_quantity)::bigint;
  if abs(p_amount_minor) <> v_expected then
    raise exception 'The charge amount does not match its quantity and unit amount.' using errcode = '23514';
  end if;
  if not p_is_taxable and cardinality(coalesce(p_tax_ids, '{}'::uuid[])) > 0 then
    raise exception 'Untaxed charges cannot carry selected tax components.' using errcode = '23514';
  end if;
  perform app.assert_tax_selection(p_organization_id, p_tax_ids);

  insert into public.rental_line_items (
    organization_id, rental_id, kind, distance_role, description,
    quantity, unit_amount_minor, amount_minor, currency, is_taxable,
    sort_order, created_by, tax_selection_recorded
  ) values (
    p_organization_id, p_rental_id, p_kind, p_distance_role, btrim(p_description),
    p_quantity, p_unit_amount_minor, p_amount_minor, p_currency, p_is_taxable,
    p_sort_order, auth.uid(), true
  ) returning * into v_line;

  perform app.rebuild_line_tax_snapshots(v_line.id, p_tax_ids, p_amount_minor);
  perform app.recalculate_rental_totals(p_rental_id);
  select * into v_line from public.rental_line_items where id = v_line.id;
  return v_line;
end;
$$;

revoke all on function app.post_taxed_line_item(uuid, uuid, public.rental_charge_kind, public.rental_distance_role, text, numeric, bigint, bigint, public.currency_code, boolean, integer, uuid[]) from public, anon, authenticated;
grant execute on function app.post_taxed_line_item(uuid, uuid, public.rental_charge_kind, public.rental_distance_role, text, numeric, bigint, bigint, public.currency_code, boolean, integer, uuid[]) to service_role;

-- Recalculate legacy lines with their legacy rate and B2 lines from their
-- immutable components. Mixed historical/B2 rentals remain deterministic.
create or replace function app.recalculate_rental_totals(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base bigint;
  v_extras bigint;
  v_discount bigint;
  v_taxable bigint;
  v_legacy_taxable bigint;
  v_snapshot_tax bigint;
  v_tax bigint;
  v_rate integer;
  v_has_b2 boolean;
begin
  select r.tax_rate_bps into v_rate from public.rentals r where r.id = p_rental_id;
  if v_rate is null then return; end if;

  select
    coalesce(sum(l.amount_minor) filter (where l.reverses_line_item_id is null and l.kind = 'base_rental' and l.amount_minor > 0), 0)
      + coalesce(sum(l.amount_minor) filter (where o.kind = 'base_rental'), 0),
    coalesce(sum(l.amount_minor) filter (where l.reverses_line_item_id is null and l.kind <> 'base_rental' and (l.amount_minor > 0 or l.distance_role in ('reconciliation', 'correction'))), 0)
      + coalesce(sum(l.amount_minor) filter (where o.id is not null and o.kind <> 'base_rental' and o.amount_minor > 0), 0),
    coalesce(-sum(l.amount_minor) filter (where l.reverses_line_item_id is null and l.amount_minor < 0 and l.distance_role is distinct from 'reconciliation' and l.distance_role is distinct from 'correction'), 0)
      - coalesce(sum(l.amount_minor) filter (where o.amount_minor < 0), 0),
    coalesce(sum(l.amount_minor) filter (where l.is_taxable), 0),
    coalesce(sum(l.amount_minor) filter (where not l.tax_selection_recorded and l.is_taxable), 0),
    coalesce(bool_or(l.tax_selection_recorded), false)
  into v_base, v_extras, v_discount, v_taxable, v_legacy_taxable, v_has_b2
  from public.rental_line_items l
  left join public.rental_line_items o on o.id = l.reverses_line_item_id
  where l.rental_id = p_rental_id;

  select coalesce(sum(s.tax_minor), 0)
    into v_snapshot_tax
    from public.rental_line_item_tax_snapshots s
    join public.rental_line_items l on l.id = s.rental_line_item_id
   where l.rental_id = p_rental_id and l.tax_selection_recorded;

  if v_has_b2 then
    v_tax := v_snapshot_tax
      + round(greatest(v_legacy_taxable, 0)::numeric * v_rate / 10000.0)::bigint;
  else
    v_tax := round(greatest(v_taxable, 0)::numeric * v_rate / 10000.0)::bigint;
  end if;

  if v_base + v_extras - v_discount + v_tax < 0 then
    raise exception 'The discount on this contract exceeds its charges.' using errcode = '23514';
  end if;

  perform set_config('app.rental_totals_sync', 'on', true);
  update public.rentals r
     set subtotal_minor = v_base,
         extras_minor = v_extras,
         discount_minor = v_discount,
         tax_minor = v_tax,
         total_minor = v_base + v_extras - v_discount + v_tax
   where r.id = p_rental_id;
  perform set_config('app.rental_totals_sync', 'off', true);
end;
$$;

-- B2 system-generated lines (distance, amendment-created base lines) inherit
-- the rental's explicit default selection. Existing legacy rentals remain
-- unmarked and continue to use their frozen legacy rate.
create or replace function app.prepare_b2_line_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_b2 boolean;
begin
  select tax_contract_v2 into v_b2 from public.rentals where id = new.rental_id;
  if coalesce(v_b2, false) and new.reverses_line_item_id is null then
    new.tax_selection_recorded := true;
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_items_prepare_b2 on public.rental_line_items;
create trigger rental_line_items_prepare_b2
  before insert on public.rental_line_items
  for each row execute function app.prepare_b2_line_insert();

create or replace function app.auto_snapshot_b2_line()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
begin
  if new.tax_selection_recorded
     and new.reverses_line_item_id is null
     and not exists (select 1 from public.rental_line_item_tax_snapshots s where s.rental_line_item_id = new.id) then
    select tax_default_ids into v_ids from public.rentals where id = new.rental_id;
    perform app.rebuild_line_tax_snapshots(new.id, coalesce(v_ids, '{}'::uuid[]), new.amount_minor);
    perform app.recalculate_rental_totals(new.rental_id);
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_items_auto_b2_snapshot on public.rental_line_items;
create trigger rental_line_items_auto_b2_snapshot
  after insert on public.rental_line_items
  for each row execute function app.auto_snapshot_b2_line();

create or replace function app.rebuild_b2_line_after_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
begin
  if new.tax_selection_recorded
     and (new.amount_minor is distinct from old.amount_minor
          or new.quantity is distinct from old.quantity
          or new.unit_amount_minor is distinct from old.unit_amount_minor
          or new.is_taxable is distinct from old.is_taxable) then
    select app.line_tax_ids(old.id) into v_ids;
    perform app.rebuild_line_tax_snapshots(new.id, coalesce(v_ids, '{}'::uuid[]), new.amount_minor);
    perform app.recalculate_rental_totals(new.rental_id);
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_items_rebuild_b2_snapshot on public.rental_line_items;
create trigger rental_line_items_rebuild_b2_snapshot
  after update of amount_minor, quantity, unit_amount_minor, is_taxable on public.rental_line_items
  for each row execute function app.rebuild_b2_line_after_update();

-- The existing reversal copier now also re-evaluates totals after the copied
-- immutable components are present. The line-item integrity trigger sets the
-- reversal marker's tax_selection_recorded flag from its original.
create or replace function app.copy_tax_snapshot_for_reversal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reverses_line_item_id is not null then
    insert into public.rental_line_item_tax_snapshots (
      rental_line_item_id, component_order, tax_id, tax_version_id,
      tax_code, display_name, rate_ppm, registration_identifier,
      taxable_base_minor, tax_minor
    )
    select new.id, component_order, tax_id, tax_version_id,
           tax_code, display_name, rate_ppm, registration_identifier,
           -taxable_base_minor, -tax_minor
      from public.rental_line_item_tax_snapshots
     where rental_line_item_id = new.reverses_line_item_id;
    perform app.recalculate_rental_totals(new.rental_id);
  end if;
  return new;
end;
$$;

-- The line integrity function is extended with the tax-fact inheritance rule.
create or replace function app.inherit_reversal_tax_marker()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reverses_line_item_id is not null then
    select tax_selection_recorded into new.tax_selection_recorded
      from public.rental_line_items where id = new.reverses_line_item_id;
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_items_inherit_reversal_tax_marker on public.rental_line_items;
create trigger rental_line_items_inherit_reversal_tax_marker
  before insert on public.rental_line_items
  for each row execute function app.inherit_reversal_tax_marker();

-- One controlled ordinary Add Charge entry point. Existing direct inserts are
-- retained only for legacy compatibility and cannot mark a B2 selection.
create or replace function public.rental_add_charge(
  p_rental_id uuid,
  p_kind public.rental_charge_kind,
  p_description text,
  p_quantity numeric,
  p_unit_amount_minor bigint,
  p_is_taxable boolean,
  p_tax_ids uuid[] default '{}',
  p_sort_order integer default 0
)
returns public.rental_line_items
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental public.rentals;
  v_amount bigint;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null or not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.status in ('completed', 'cancelled') then
    raise exception 'This rental is closed; post no more charges.' using errcode = '42501';
  end if;
  if p_kind in ('base_rental', 'distance') then
    raise exception 'This charge kind is posted by the rental workflow.' using errcode = '42501';
  end if;
  v_amount := round(abs(p_unit_amount_minor)::numeric * p_quantity)::bigint;
  if p_kind = 'discount' then v_amount := -v_amount; end if;
  return app.post_taxed_line_item(
    v_rental.organization_id, p_rental_id, p_kind, null,
    p_description, p_quantity, p_unit_amount_minor, v_amount,
    v_rental.currency, p_is_taxable, p_sort_order, p_tax_ids
  );
end;
$$;

revoke all on function public.rental_add_charge(uuid, public.rental_charge_kind, text, numeric, bigint, boolean, uuid[], integer) from public, anon;
grant execute on function public.rental_add_charge(uuid, public.rental_charge_kind, text, numeric, bigint, boolean, uuid[], integer) to authenticated, service_role;

-- New-rental transaction path. The old rental_create signature remains as the
-- fail-closed compatibility path for booking conversion and legacy callers.
create or replace function public.rental_create_taxed(
  p_vehicle_id uuid,
  p_customer_id uuid,
  p_primary_driver_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_billable_days integer,
  p_base_tax_ids uuid[] default '{}',
  p_additional_driver_ids uuid[] default '{}',
  p_pickup_location text default null,
  p_return_location text default null,
  p_notes text default null,
  p_deposit_minor bigint default 0,
  p_pricing_model public.rental_pricing_model default 'daily',
  p_daily_rate_minor bigint default 0,
  p_base_charge_minor bigint default 0,
  p_distance_rate_minor bigint default 0,
  p_included_distance integer default 0,
  p_estimated_distance integer default null,
  p_extras jsonb default '[]'::jsonb,
  p_confirm boolean default false,
  p_idempotency_key uuid default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_org uuid;
  v_rental public.rentals;
  v_vehicle public.vehicles;
  v_extra jsonb;
  v_kind public.rental_charge_kind;
  v_amount bigint;
  v_order integer := 1;
  v_tax_ids uuid[];
  v_rate bigint;
  v_label text;
  v_bps integer := 0;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id;
  v_org := v_vehicle.organization_id;
  if v_vehicle.id is null or not app.is_org_member(v_org)
     or not app.has_min_role(v_org, 'staff'::public.org_role) then
    raise exception 'That vehicle is not in your fleet.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);
  perform app.billing_require_write(v_org);
  if not exists (select 1 from public.customers c where c.id = p_customer_id and c.organization_id = v_org)
     or not exists (select 1 from public.customers c where c.id = p_primary_driver_id and c.organization_id = v_org) then
    raise exception 'The customer or primary driver is not in this agency.' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_additional_driver_ids, '{}'::uuid[])) d
     where not exists (select 1 from public.customers c where c.id = d and c.organization_id = v_org)
  ) then
    raise exception 'An additional driver is not in this agency.' using errcode = '42501';
  end if;
  perform app.assert_tax_selection(v_org, p_base_tax_ids);

  if p_idempotency_key is not null then
    select * into v_rental from public.rentals
     where organization_id = v_org and creation_idempotency_key = p_idempotency_key;
    if v_rental.id is not null then return v_rental; end if;
  end if;

  if cardinality(coalesce(p_base_tax_ids, '{}'::uuid[])) = 1 then
    select rate_ppm, display_name into v_rate, v_label
      from app.tax_selection_rows(v_org, p_base_tax_ids);
    if mod(v_rate, 100) = 0 then v_bps := (v_rate / 100)::integer; end if;
  end if;

  insert into public.rentals (
    organization_id, vehicle_id, customer_id, starts_at, ends_at,
    pickup_location, return_location, currency, daily_rate_minor, billable_days,
    deposit_minor, tax_rate_bps, tax_label, notes, pricing_model,
    base_charge_minor, distance_rate_minor, included_distance, estimated_distance,
    status, creation_idempotency_key, tax_contract_v2, tax_default_ids
  ) values (
    v_org, p_vehicle_id, p_customer_id, p_starts_at, p_ends_at,
    nullif(btrim(coalesce(p_pickup_location, '')), ''),
    nullif(btrim(coalesce(p_return_location, '')), ''), v_vehicle.currency,
    p_daily_rate_minor, p_billable_days, greatest(coalesce(p_deposit_minor, 0), 0),
    v_bps, case when v_bps > 0 then v_label else null end,
    nullif(btrim(coalesce(p_notes, '')), ''), p_pricing_model, p_base_charge_minor,
    p_distance_rate_minor, p_included_distance, p_estimated_distance, 'draft',
    p_idempotency_key, true, coalesce(p_base_tax_ids, '{}'::uuid[])
  ) returning * into v_rental;

  insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
  values (v_org, v_rental.id, p_primary_driver_id, 'primary'::public.rental_driver_role);
  insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
  select distinct v_org, v_rental.id, d, 'additional'::public.rental_driver_role
    from unnest(coalesce(p_additional_driver_ids, '{}'::uuid[])) d
   where d is distinct from p_primary_driver_id;

  if p_pricing_model in ('base_distance', 'base_included') then
    v_amount := p_base_charge_minor;
    if v_amount > 0 then
      perform app.post_taxed_line_item(v_org, v_rental.id, 'base_rental', null,
        'Starting charge', 1, v_amount, v_amount, v_rental.currency, true, 0, p_base_tax_ids);
    end if;
  else
    v_amount := p_daily_rate_minor * greatest(coalesce(p_billable_days, 0), 0);
    if v_amount > 0 then
      perform app.post_taxed_line_item(v_org, v_rental.id, 'base_rental', null,
        p_billable_days || ' ' || case when p_billable_days = 1 then 'day' else 'days' end || ' of hire',
        p_billable_days, p_daily_rate_minor, v_amount, v_rental.currency, true, 0, p_base_tax_ids);
    end if;
  end if;

  for v_extra in select * from jsonb_array_elements(coalesce(p_extras, '[]'::jsonb)) loop
    v_kind := (v_extra ->> 'kind')::public.rental_charge_kind;
    if v_kind in ('base_rental', 'distance') then
      raise exception 'The hire and distance charges are posted by Pevvy.' using errcode = '42501';
    end if;
    if v_extra ? 'tax_ids' then
      select coalesce(array_agg(value::uuid), '{}'::uuid[]) into v_tax_ids
        from jsonb_array_elements_text(coalesce(v_extra -> 'tax_ids', '[]'::jsonb));
    else
      v_tax_ids := coalesce(p_base_tax_ids, '{}'::uuid[]);
    end if;
    if not coalesce((v_extra ->> 'is_taxable')::boolean, true) then v_tax_ids := '{}'; end if;
    v_amount := (v_extra ->> 'amount_minor')::bigint;
    perform app.post_taxed_line_item(
      v_org, v_rental.id, v_kind, null,
      coalesce(nullif(btrim(v_extra ->> 'description'), ''), 'Charge'),
      coalesce((v_extra ->> 'quantity')::numeric, 1),
      coalesce((v_extra ->> 'unit_amount_minor')::bigint, abs(v_amount)),
      v_amount, v_rental.currency, coalesce((v_extra ->> 'is_taxable')::boolean, true),
      v_order, v_tax_ids
    );
    v_order := v_order + 1;
  end loop;

  if coalesce(p_confirm, false) then v_rental := public.rental_confirm(v_rental.id); end if;
  select * into v_rental from public.rentals where id = v_rental.id;
  return v_rental;
end;
$$;

revoke all on function public.rental_create_taxed(uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid[], uuid[], text, text, text, bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb, boolean, uuid) from public, anon;
grant execute on function public.rental_create_taxed(uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid[], uuid[], text, text, text, bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb, boolean, uuid) to authenticated, service_role;

-- Taxed cancellation/no-show wrappers use the existing cancellation settlement
-- and preserve every original line and its exact reversal components.
create or replace function app.settle_cancelled_rental(
  p_rental_id uuid,
  p_fee_minor bigint,
  p_tax_ids uuid[]
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_rental public.rentals;
  v_line public.rental_line_items;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if v_rental.id is null then raise exception 'Rental not found.' using errcode = 'P0002'; end if;
  for v_line in
    select l.* from public.rental_line_items l
     where l.rental_id = p_rental_id and l.reverses_line_item_id is null
       and l.amount_minor < 0
       and not exists (select 1 from public.rental_line_items x where x.reverses_line_item_id = l.id)
     order by l.id
  loop perform app.post_settlement_reversal(v_line); end loop;
  for v_line in
    select l.* from public.rental_line_items l
     where l.rental_id = p_rental_id and l.reverses_line_item_id is null
       and l.amount_minor > 0
       and not exists (select 1 from public.rental_line_items x where x.reverses_line_item_id = l.id)
     order by l.id
  loop perform app.post_settlement_reversal(v_line); end loop;
  if coalesce(p_fee_minor, 0) > 0 then
    perform app.post_taxed_line_item(
      v_rental.organization_id, p_rental_id, 'cancellation_fee', null,
      'Cancellation fee', 1, p_fee_minor, p_fee_minor, v_rental.currency,
      cardinality(coalesce(p_tax_ids, '{}'::uuid[])) > 0, 1000, p_tax_ids
    );
  end if;
end;
$$;

create or replace function public.rental_cancel_taxed(
  p_rental_id uuid,
  p_reason text default null,
  p_fee_minor bigint default 0,
  p_tax_ids uuid[] default '{}'
)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_rental public.rentals;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null then raise exception 'Rental not found.' using errcode = 'P0002'; end if;
  if not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.status not in ('draft', 'reserved') then raise exception 'Only a draft or a reservation can be cancelled.' using errcode = '23514'; end if;
  if coalesce(p_fee_minor, 0) < 0 then raise exception 'A cancellation fee cannot be negative.' using errcode = '23514'; end if;
  perform app.assert_tax_selection(v_rental.organization_id, p_tax_ids);
  update public.rentals set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancellation_reason = p_reason where id = p_rental_id returning * into v_rental;
  perform app.settle_cancelled_rental(p_rental_id, coalesce(p_fee_minor, 0), p_tax_ids);
  select * into v_rental from public.rentals where id = p_rental_id;
  return v_rental;
end;
$$;

create or replace function public.rental_set_cancellation_fee_taxed(
  p_rental_id uuid,
  p_fee_minor bigint,
  p_tax_ids uuid[] default '{}'
)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_rental public.rentals;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null then raise exception 'Rental not found.' using errcode = 'P0002'; end if;
  if not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.status <> 'cancelled' then raise exception 'Only a cancelled booking can carry a cancellation fee.' using errcode = '23514'; end if;
  if coalesce(p_fee_minor, 0) < 0 then raise exception 'A cancellation fee cannot be negative.' using errcode = '23514'; end if;
  perform app.assert_tax_selection(v_rental.organization_id, p_tax_ids);
  perform app.settle_cancelled_rental(p_rental_id, coalesce(p_fee_minor, 0), p_tax_ids);
  select * into v_rental from public.rentals where id = p_rental_id;
  return v_rental;
end;
$$;

create or replace function public.rental_record_no_show_taxed(
  p_rental_id uuid,
  p_fee_minor bigint default 0,
  p_reason text default null,
  p_tax_ids uuid[] default '{}'
)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_rental public.rentals;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if not found or not app.is_org_member(v_rental.organization_id) then raise exception 'That rental does not exist.' using errcode = 'P0002'; end if;
  if not app.has_min_role(v_rental.organization_id, 'manager') then raise exception 'Recording a no-show is a manager''s decision.' using errcode = '42501'; end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.no_show_at is not null then return v_rental; end if;
  if v_rental.status <> 'reserved' then raise exception 'Only a reservation can be recorded as a no-show.' using errcode = '23514'; end if;
  if coalesce(p_fee_minor, 0) < 0 then raise exception 'A no-show fee cannot be negative.' using errcode = '23514'; end if;
  perform app.assert_tax_selection(v_rental.organization_id, p_tax_ids);
  update public.rentals set no_show_at = now() where id = p_rental_id;
  v_rental := public.rental_cancel_taxed(p_rental_id, 'No-show. ' || coalesce(nullif(btrim(p_reason), ''), 'The customer did not collect the vehicle.'), p_fee_minor, p_tax_ids);
  return v_rental;
end;
$$;

revoke all on function public.rental_add_charge(uuid, public.rental_charge_kind, text, numeric, bigint, boolean, uuid[], integer) from public, anon;
revoke all on function public.rental_create_taxed(uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid[], uuid[], text, text, text, bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb, boolean, uuid) from public, anon;
revoke all on function public.rental_cancel_taxed(uuid, text, bigint, uuid[]) from public, anon;
revoke all on function public.rental_set_cancellation_fee_taxed(uuid, bigint, uuid[]) from public, anon;
revoke all on function public.rental_record_no_show_taxed(uuid, bigint, text, uuid[]) from public, anon;
grant execute on function public.rental_add_charge(uuid, public.rental_charge_kind, text, numeric, bigint, boolean, uuid[], integer) to authenticated, service_role;
grant execute on function public.rental_create_taxed(uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid[], uuid[], text, text, text, bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb, boolean, uuid) to authenticated, service_role;
grant execute on function public.rental_cancel_taxed(uuid, text, bigint, uuid[]) to authenticated, service_role;
grant execute on function public.rental_set_cancellation_fee_taxed(uuid, bigint, uuid[]) to authenticated, service_role;
grant execute on function public.rental_record_no_show_taxed(uuid, bigint, text, uuid[]) to authenticated, service_role;

-- The immutable snapshot table has no authenticated write grants. Keep its
-- existing tenant-scoped read policy and explicitly deny direct write policy
-- creation if a future migration grants table privileges accidentally.
revoke insert, update, delete on public.rental_line_item_tax_snapshots from anon, authenticated;

-- The B2 table is part of the same account-closure purge boundary.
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
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. DR-B2 purges immutable tax snapshots before rental lines.';

revoke all on function app.organization_purge_tables() from public, anon, authenticated;
grant execute on function app.organization_purge_tables() to service_role;

revoke all on function app.auto_snapshot_b2_line() from public, anon, authenticated;
revoke all on function app.guard_tax_contract_columns() from public, anon, authenticated;
revoke all on function app.inherit_reversal_tax_marker() from public, anon, authenticated;
revoke all on function app.prepare_b2_line_insert() from public, anon, authenticated;
revoke all on function app.rebuild_b2_line_after_update() from public, anon, authenticated;
revoke all on function app.settle_cancelled_rental(uuid, bigint, uuid[]) from public, anon, authenticated;
