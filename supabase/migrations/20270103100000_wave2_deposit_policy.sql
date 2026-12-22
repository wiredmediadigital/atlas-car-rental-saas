-- W2-D: freeze the agency's deposit requirement when a rental becomes reserved,
-- require it before handover when positive, and preserve manager adjustments.
-- Existing rentals are intentionally not backfilled.

-- `organization_settings.default_deposit_minor` is the existing agency
-- preference (introduced in the tenancy model). Reuse it rather than adding a
-- parallel deposit setting. It remains prospective; existing rentals are not
-- backfilled.

create table if not exists public.rental_deposit_requirement_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rental_id uuid not null,
  previous_minor bigint not null check (previous_minor between 0 and 9007199254740991),
  required_minor bigint not null check (required_minor between 0 and 9007199254740991),
  adjustment_kind text not null check (adjustment_kind in ('adjust', 'waive')),
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  -- Keep the historical actor UUID even if that login is later removed. This
  -- is provenance, not a live membership relationship.
  actor_id uuid not null,
  created_at timestamptz not null default now(),
  consumed_at timestamptz,
  constraint rental_deposit_adjustment_matches_rental
    check ((adjustment_kind = 'waive' and required_minor = 0)
        or (adjustment_kind = 'adjust' and required_minor > 0)),
  constraint rental_deposit_adjustment_rental_tenant_fk
    foreign key (rental_id, organization_id)
    references public.rentals(id, organization_id) on delete cascade
);

create index if not exists rental_deposit_requirement_adjustments_rental_created_idx
  on public.rental_deposit_requirement_adjustments (rental_id, created_at desc);

alter table public.rental_deposit_requirement_adjustments enable row level security;
revoke all on public.rental_deposit_requirement_adjustments from public, anon, authenticated, service_role;

-- A newly created reservation or draft-to-reserved transition snapshots the
-- agency amount. Drafts and all existing rentals retain their current facts.
create or replace function app.freeze_rental_deposit_default()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'reserved'::public.rental_status
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select coalesce(s.default_deposit_minor, 0)
      into new.deposit_minor
      from public.organization_settings s
     where s.organization_id = new.organization_id
     for share;
    if not found then
      new.deposit_minor := 0;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app.freeze_rental_deposit_default() from public, anon, authenticated, service_role;

drop trigger if exists rentals_freeze_deposit_default on public.rentals;
create trigger rentals_freeze_deposit_default
before insert or update of status on public.rentals
for each row execute function app.freeze_rental_deposit_default();

-- Once reserved, direct changes to deposit_minor are refused. The one supported
-- manager operation writes a matching single-use provenance row and updates the
-- rental in the same transaction.
create or replace function app.guard_frozen_rental_deposit_requirement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment_id uuid;
begin
  if new.deposit_minor is not distinct from old.deposit_minor then
    return new;
  end if;

  if old.status = 'draft'::public.rental_status
     and new.status = 'reserved'::public.rental_status then
    return new;
  end if;

  if old.status <> 'reserved'::public.rental_status
     or new.status <> 'reserved'::public.rental_status then
    raise exception 'The deposit requirement cannot be changed after handover or outside a confirmed reservation.'
      using errcode = '23514';
  end if;

  select a.id
    into v_adjustment_id
    from public.rental_deposit_requirement_adjustments a
   where a.rental_id = old.id
     and a.organization_id = old.organization_id
     and a.previous_minor = old.deposit_minor
     and a.required_minor = new.deposit_minor
     and a.actor_id = (select auth.uid())
     and a.consumed_at is null
   order by a.created_at desc
   limit 1
   for update;

  if v_adjustment_id is null then
    raise exception 'Use the authorized deposit adjustment action and provide a reason.'
      using errcode = '42501';
  end if;

  update public.rental_deposit_requirement_adjustments
     set consumed_at = statement_timestamp()
   where id = v_adjustment_id;
  return new;
end;
$$;

revoke all on function app.guard_frozen_rental_deposit_requirement() from public, anon, authenticated, service_role;

drop trigger if exists rentals_guard_frozen_deposit_requirement on public.rentals;
create trigger rentals_guard_frozen_deposit_requirement
before update of deposit_minor on public.rentals
for each row execute function app.guard_frozen_rental_deposit_requirement();

create or replace function public.rental_adjust_deposit_requirement(
  p_rental_id uuid,
  p_required_minor bigint,
  p_reason text,
  p_waive boolean default false
)
returns public.rentals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
  v_actor uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_rental
    from public.rentals r
   where r.id = p_rental_id
   for update;

  if v_rental.id is null
     or v_actor is null
     or not app.has_min_role(v_rental.organization_id, 'manager'::public.org_role) then
    raise exception 'Rental not found.' using errcode = '42501';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  if v_rental.status <> 'reserved'::public.rental_status then
    raise exception 'The deposit requirement can only be adjusted on a confirmed reservation before checkout.'
      using errcode = '23514';
  end if;
  if p_required_minor is null or p_required_minor < 0 or p_required_minor > 9007199254740991 then
    raise exception 'Enter a non-negative deposit amount within the supported monetary limit.'
      using errcode = '23514';
  end if;
  if p_waive is distinct from (p_required_minor = 0) then
    raise exception 'Select waive only when setting the requirement to zero.'
      using errcode = '23514';
  end if;
  if p_required_minor = v_rental.deposit_minor then
    raise exception 'The deposit requirement already has that amount.'
      using errcode = '23514';
  end if;
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 1000 then
    raise exception 'Provide a reason between 3 and 1000 characters.' using errcode = '23514';
  end if;

  insert into public.rental_deposit_requirement_adjustments (
    organization_id, rental_id, previous_minor, required_minor,
    adjustment_kind, reason, actor_id
  ) values (
    v_rental.organization_id, v_rental.id, v_rental.deposit_minor,
    p_required_minor, case when p_waive then 'waive' else 'adjust' end,
    v_reason, v_actor
  );

  update public.rentals
     set deposit_minor = p_required_minor
   where id = v_rental.id
  returning * into v_rental;

  return v_rental;
end;
$$;

revoke all on function public.rental_adjust_deposit_requirement(uuid, bigint, text, boolean)
  from public, anon, service_role;
grant execute on function public.rental_adjust_deposit_requirement(uuid, bigint, text, boolean)
  to authenticated;

-- Guard every reserved-to-active transition, including the ordinary checkout
-- RPC and the atomic early-handover confirmation path.
create or replace function app.require_deposit_before_rental_checkout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available bigint;
begin
  if old.status = 'reserved'::public.rental_status
     and new.status = 'active'::public.rental_status
     and new.deposit_minor > 0 then
    select p.available_minor into v_available
      from app.rental_deposit_position(old.id) p;
    if coalesce(v_available, 0) < new.deposit_minor then
      raise exception 'Collect the full required deposit before handing over the vehicle. % of % is currently available.',
        coalesce(v_available, 0), new.deposit_minor
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app.require_deposit_before_rental_checkout() from public, anon, authenticated, service_role;

drop trigger if exists rentals_require_deposit_before_checkout on public.rentals;
create trigger rentals_require_deposit_before_checkout
before update of status on public.rentals
for each row execute function app.require_deposit_before_rental_checkout();

comment on column public.organization_settings.default_deposit_minor is
  'Agency default deposit requirement for future reservations, in the agency currency minor unit. Zero is valid. Frozen into each rental when it becomes reserved; existing rentals are not backfilled.';

comment on function public.rental_adjust_deposit_requirement(uuid, bigint, text, boolean) is
  'Manager-only, reason-required adjustment or waiver of a frozen deposit requirement on a reserved rental before checkout. Writes immutable actor/reason provenance consumed by the rental guard.';

-- Account closure enumerates tenant-owned tables explicitly. The adjustment
-- history is tenant-scoped and must be purged with the rental/organization;
-- relying only on cascading foreign keys would leave the closure inventory
-- incomplete and could block a safe closure run.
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
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_item_optional_products', 'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by the manual account-closure purge. Includes deposit requirement adjustments so reasoned frozen-requirement changes leave with their rental and organization.';

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name = 'default_deposit_minor'
  ) then
    raise exception 'W2-D default deposit setting was not installed.';
  end if;
  if not ('rental_deposit_requirement_adjustments' = any(app.organization_purge_tables()))
     or not app.organization_purge_lists_agree() then
    raise exception 'W2-D deposit requirement history is missing from the account-closure purge inventory.';
  end if;
  if not exists (
    select 1
      from pg_catalog.pg_constraint c
     where c.conrelid = 'public.rental_deposit_requirement_adjustments'::regclass
       and c.conname = 'rental_deposit_adjustment_rental_tenant_fk'
       and c.contype = 'f'
       and c.convalidated
  ) then
    raise exception 'W2-D deposit requirement history must reference its rental in the same tenant.';
  end if;
  if not has_function_privilege('authenticated',
       'public.rental_adjust_deposit_requirement(uuid,bigint,text,boolean)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.rental_adjust_deposit_requirement(uuid,bigint,text,boolean)', 'EXECUTE') then
    raise exception 'W2-D deposit adjustment grants are not restricted to authenticated staff.';
  end if;
end;
$$;
