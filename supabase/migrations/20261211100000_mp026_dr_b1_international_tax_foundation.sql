-- MP-026 DR-B1: international tax foundation.
--
-- This migration adds configuration and immutable tax-version primitives only.
-- Existing rental, invoice and settlement calculations remain the authoritative
-- compatibility path until DR-B2 adds tax selection to each charge workflow.

create table if not exists public.organization_taxes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  tax_code text not null check (tax_code ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (organization_id, tax_code),
  unique (id, organization_id)
);

create table if not exists public.organization_tax_versions (
  id uuid primary key default gen_random_uuid(),
  tax_id uuid not null references public.organization_taxes(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version integer not null check (version > 0),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  rate_ppm bigint not null check (rate_ppm between 0 and 10000000),
  registration_identifier text check (registration_identifier is null or char_length(btrim(registration_identifier)) between 1 and 120),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (tax_id, version),
  unique (id, organization_id),
  check (effective_to is null or effective_to > effective_from)
);

alter table public.organization_tax_versions
  add constraint organization_tax_versions_tenant_tax_fkey
  foreign key (tax_id, organization_id)
  references public.organization_taxes (id, organization_id)
  on delete restrict;

create index if not exists organization_taxes_org_idx
  on public.organization_taxes (organization_id, archived_at, tax_code);
create index if not exists organization_tax_versions_current_idx
  on public.organization_tax_versions (tax_id, effective_to, effective_from desc);

comment on table public.organization_taxes is
  'Stable agency-owned tax identities. Archive instead of deleting; versions carry the historical rate and registration snapshot.';
comment on column public.organization_tax_versions.rate_ppm is
  'Exact percentage rate in parts per million of a unit fraction: 9.975 percent is 99750. Avoids binary floating point and preserves at least three decimal percentage places.';

-- A nullable snapshot is intentionally separate from the existing rental line
-- row. NULL means that a legacy line did not record component attribution;
-- future B2 lines can record one or more immutable components without inventing
-- historical tax facts or creating a second financial ledger.
create table if not exists public.rental_line_item_tax_snapshots (
  rental_line_item_id uuid not null references public.rental_line_items(id) on delete restrict,
  component_order integer not null check (component_order >= 0),
  tax_id uuid,
  tax_version_id uuid,
  tax_code text not null,
  display_name text not null,
  rate_ppm bigint not null check (rate_ppm between 0 and 10000000),
  registration_identifier text,
  taxable_base_minor bigint not null,
  tax_minor bigint not null,
  created_at timestamptz not null default now(),
  primary key (rental_line_item_id, component_order)
);

comment on table public.rental_line_item_tax_snapshots is
  'Immutable, document-ready tax component attribution for a charge. Stores the applied definition rather than relying on mutable current configuration.';

alter table public.organization_taxes enable row level security;
alter table public.organization_tax_versions enable row level security;
alter table public.rental_line_item_tax_snapshots enable row level security;
revoke all on public.organization_taxes from anon, authenticated;
revoke all on public.organization_tax_versions from anon, authenticated;
revoke all on public.rental_line_item_tax_snapshots from anon, authenticated;
grant select on public.organization_taxes, public.organization_tax_versions,
  public.rental_line_item_tax_snapshots to authenticated;

drop policy if exists organization_taxes_select on public.organization_taxes;
create policy organization_taxes_select on public.organization_taxes
  for select to authenticated
  using (app.is_org_member(organization_id));

drop policy if exists organization_tax_versions_select on public.organization_tax_versions;
create policy organization_tax_versions_select on public.organization_tax_versions
  for select to authenticated
  using (app.is_org_member(organization_id));

drop policy if exists rental_line_item_tax_snapshots_select on public.rental_line_item_tax_snapshots;
create policy rental_line_item_tax_snapshots_select on public.rental_line_item_tax_snapshots
  for select to authenticated
  using (exists (
    select 1 from public.rental_line_items l
     where l.id = rental_line_item_id
       and app.is_org_member(l.organization_id)
  ));

-- New agencies receive the same explicit zero/legacy compatibility definition
-- as agencies present during the metadata backfill below. This is configuration
-- initialization only; it does not create a financial charge or tax component.
create or replace function app.initialize_legacy_tax_definition()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tax_id uuid;
begin
  insert into public.organization_taxes (organization_id, tax_code, created_at)
  values (new.organization_id, 'legacy', coalesce(new.created_at, clock_timestamp()))
  on conflict (organization_id, tax_code) do nothing
  returning id into v_tax_id;
  if v_tax_id is null then
    select id into v_tax_id from public.organization_taxes
     where organization_id = new.organization_id and tax_code = 'legacy';
  end if;
  insert into public.organization_tax_versions (
    tax_id, organization_id, version, display_name, rate_ppm,
    effective_from, created_at
  )
  select v_tax_id, new.organization_id, 1,
         coalesce(nullif(btrim(new.tax_label), ''), 'Legacy tax'),
         coalesce(new.tax_rate_bps, 0)::bigint * 100,
         coalesce(new.created_at, clock_timestamp()),
         coalesce(new.created_at, clock_timestamp())
   where not exists (
     select 1 from public.organization_tax_versions v where v.tax_id = v_tax_id
   );
  return new;
end;
$$;

drop trigger if exists organization_settings_legacy_tax_definition on public.organization_settings;
create trigger organization_settings_legacy_tax_definition
after insert on public.organization_settings
for each row execute function app.initialize_legacy_tax_definition();

revoke all on function app.initialize_legacy_tax_definition() from public, anon;

-- Internal exact arithmetic primitive. PostgreSQL numeric round is decimal and
-- rounds half away from zero, so negative reversal amounts are deterministic.
create or replace function app.tax_component_minor(p_base_minor bigint, p_rate_ppm bigint)
returns bigint
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_base_minor::numeric * p_rate_ppm::numeric / 1000000)::bigint;
$$;

revoke all on function app.tax_component_minor(bigint, bigint) from public, anon;
grant execute on function app.tax_component_minor(bigint, bigint) to authenticated, service_role;

-- Backfill only configuration metadata. No rental, payment, invoice or credit
-- record is changed. A missing old label is named explicitly as a legacy
-- management label, not presented as a legal tax classification.
insert into public.organization_taxes (organization_id, tax_code, created_at)
select s.organization_id, 'legacy', coalesce(s.created_at, now())
  from public.organization_settings s
 where not exists (
     select 1 from public.organization_taxes t
      where t.organization_id = s.organization_id and t.tax_code = 'legacy'
   );

insert into public.organization_tax_versions (
  tax_id, organization_id, version, display_name, rate_ppm,
  registration_identifier, effective_from, created_at
)
select t.id,
       t.organization_id,
       1,
       coalesce(nullif(btrim(s.tax_label), ''), 'Legacy tax'),
       coalesce(s.tax_rate_bps, 0)::bigint * 100,
       null,
       coalesce(s.created_at, t.created_at),
       coalesce(s.created_at, t.created_at)
  from public.organization_taxes t
  join public.organization_settings s on s.organization_id = t.organization_id
 where t.tax_code = 'legacy'
   and not exists (select 1 from public.organization_tax_versions v where v.tax_id = t.id);

create or replace function app.organization_tax_status(p_organization_id uuid)
returns table (
  active_tax_count bigint,
  legacy_compatible boolean,
  reason text,
  legacy_rate_bps integer,
  legacy_label text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_count bigint;
  v_rate bigint;
  v_label text;
begin
  select count(*)::bigint, max(v.rate_ppm), max(v.display_name)
    into v_count, v_rate, v_label
    from public.organization_taxes t
    join public.organization_tax_versions v on v.tax_id = t.id and v.effective_to is null
   where t.organization_id = p_organization_id and t.archived_at is null;

  return query select
    v_count,
    (v_count <= 1 and (v_count = 0 or mod(v_rate, 100) = 0)),
    case
      when v_count > 1 then 'Multiple taxes require DR-B2 charge selection.'
      when v_count = 1 and mod(v_rate, 100) <> 0 then 'This exact rate cannot be represented by the legacy basis-point path; DR-B2 is required.'
      else null
    end,
    case when v_count = 1 then (v_rate / 100)::integer else 0 end,
    case when v_count = 1 then v_label else null end;
end;
$$;

revoke all on function app.organization_tax_status(uuid) from public, anon;
grant execute on function app.organization_tax_status(uuid) to authenticated, service_role;

create or replace function public.organization_tax_list(p_organization_id uuid)
returns table (
  tax_id uuid,
  organization_id uuid,
  tax_code text,
  display_name text,
  rate_ppm bigint,
  registration_identifier text,
  version integer,
  effective_from timestamptz,
  effective_to timestamptz,
  archived_at timestamptz,
  active_tax_count bigint,
  legacy_compatible boolean,
  transaction_block_reason text
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if not app.is_org_member(p_organization_id) then
    raise exception 'Not a member of this agency.' using errcode = '42501';
  end if;
  return query
    with status as (select * from app.organization_tax_status(p_organization_id))
    select t.id, t.organization_id, t.tax_code,
           v.display_name, v.rate_ppm, v.registration_identifier, v.version,
           v.effective_from, v.effective_to, t.archived_at,
           status.active_tax_count, status.legacy_compatible, status.reason
      from public.organization_taxes t
      left join lateral (
        select x.* from public.organization_tax_versions x
         where x.tax_id = t.id
         order by x.version desc limit 1
      ) v on true
      cross join status
     where t.organization_id = p_organization_id
     order by t.archived_at nulls first, t.tax_code;
end;
$$;

create or replace function public.organization_tax_create(
  p_organization_id uuid,
  p_tax_code text,
  p_display_name text,
  p_rate_ppm bigint,
  p_registration_identifier text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tax_id uuid;
  v_now timestamptz := clock_timestamp();
begin
  if not app.has_min_role(p_organization_id, 'admin') then
    raise exception 'Only an agency administrator can manage taxes.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);
  perform 1 from public.organizations where id = p_organization_id for update;
  insert into public.organization_taxes (organization_id, tax_code, created_by)
  values (p_organization_id, lower(btrim(p_tax_code)), auth.uid())
  returning id into v_tax_id;
  insert into public.organization_tax_versions (
    tax_id, organization_id, version, display_name, rate_ppm,
    registration_identifier, effective_from, created_by
  ) values (
    v_tax_id, p_organization_id, 1, btrim(p_display_name), p_rate_ppm,
    nullif(btrim(p_registration_identifier), ''), v_now, auth.uid()
  );
  return v_tax_id;
end;
$$;

create or replace function public.organization_tax_update(
  p_tax_id uuid,
  p_display_name text,
  p_rate_ppm bigint,
  p_registration_identifier text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tax public.organization_taxes;
  v_version integer;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_tax from public.organization_taxes where id = p_tax_id for update;
  if v_tax.id is null or not app.has_min_role(v_tax.organization_id, 'admin') then
    raise exception 'Only an agency administrator can manage taxes.' using errcode = '42501';
  end if;
  perform app.billing_require_write(v_tax.organization_id);
  if v_tax.archived_at is not null then
    raise exception 'Archived taxes cannot be edited.' using errcode = 'P0001';
  end if;
  select coalesce(max(version), 0) + 1 into v_version
    from public.organization_tax_versions where tax_id = p_tax_id;
  update public.organization_tax_versions
     set effective_to = v_now
   where tax_id = p_tax_id and effective_to is null;
  insert into public.organization_tax_versions (
    tax_id, organization_id, version, display_name, rate_ppm,
    registration_identifier, effective_from, created_by
  ) values (
    p_tax_id, v_tax.organization_id, v_version, btrim(p_display_name), p_rate_ppm,
    nullif(btrim(p_registration_identifier), ''), v_now, auth.uid()
  );
end;
$$;

create or replace function public.organization_tax_archive(p_tax_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.organization_taxes where id = p_tax_id for update;
  if v_org is null or not app.has_min_role(v_org, 'admin') then
    raise exception 'Only an agency administrator can manage taxes.' using errcode = '42501';
  end if;
  perform app.billing_require_write(v_org);
  update public.organization_taxes set archived_at = coalesce(archived_at, clock_timestamp()) where id = p_tax_id;
end;
$$;

revoke all on function public.organization_tax_list(uuid) from public, anon;
revoke all on function public.organization_tax_create(uuid, text, text, bigint, text) from public, anon;
revoke all on function public.organization_tax_update(uuid, text, bigint, text) from public, anon;
revoke all on function public.organization_tax_archive(uuid) from public, anon;
grant execute on function public.organization_tax_list(uuid) to authenticated, service_role;
grant execute on function public.organization_tax_create(uuid, text, text, bigint, text) to authenticated, service_role;
grant execute on function public.organization_tax_update(uuid, text, bigint, text) to authenticated, service_role;
grant execute on function public.organization_tax_archive(uuid) to authenticated, service_role;

-- The legacy one-rate paths must not silently choose one tax or round an exact
-- rate. New rentals are blocked when their configuration needs DR-B2. Existing
-- rentals remain untouched and retain their frozen financial semantics.
create or replace function app.guard_legacy_tax_configuration()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status record;
begin
  select * into v_status from app.organization_tax_status(new.organization_id);
  if not v_status.legacy_compatible then
    raise exception '%', v_status.reason using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists rental_legacy_tax_configuration_guard on public.rentals;
create trigger rental_legacy_tax_configuration_guard
before insert on public.rentals
for each row execute function app.guard_legacy_tax_configuration();

-- If a future B2 reversal carries components, copy the immutable attribution
-- with the mirrored sign. Legacy lines have no rows and are unaffected.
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
  end if;
  return new;
end;
$$;

drop trigger if exists rental_line_item_tax_snapshot_reversal on public.rental_line_items;
create trigger rental_line_item_tax_snapshot_reversal
after insert on public.rental_line_items
for each row execute function app.copy_tax_snapshot_for_reversal();

revoke all on function app.guard_legacy_tax_configuration() from public, anon;
revoke all on function app.copy_tax_snapshot_for_reversal() from public, anon;

-- Account closure uses an explicit, ordered purge list. New tenant tables must
-- join that list in the same migration or closure correctly refuses to proceed.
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
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. MP026-DR-B1 adds tax snapshots before rental lines and tax versions before tax identities.';

revoke all on function app.organization_purge_tables() from public, anon, authenticated;
grant execute on function app.organization_purge_tables() to service_role;

