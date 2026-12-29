-- =============================================================================
-- Retire the agency-level mileage defaults
-- =============================================================================
--
-- THE OWNER'S DECISION. The Mileage section is removed from
-- Settings -> Rental policies. Vehicle-level pricing is the authoritative
-- starting point for mileage configuration, and a second place to state an
-- allowance and a rate is a second place for them to disagree.
--
-- THE AUDIT THAT PRECEDED THIS, which the directive asked for. Every consumer
-- of `default_included_distance` and `default_distance_rate_minor` in the
-- repository, at `b658e4e`, re-verified before this amendment:
--
--   * `RentalChargePoliciesSection.tsx` -- the settings form that writes them.
--     Removed in this change.
--   * `types/database.ts` -- the generated row type. Removed in this change.
--   * `20270126100000` -- the migration that added them, and an apply-time
--     assertion inside that same file that they were not set at the moment it
--     ran. Neither is edited, and that assertion does not run again.
--   * three test files that assert they are null. Updated in this change.
--
-- AND NOTHING ELSE. No function, trigger, view, policy or rental-creation path
-- ever READ them. They were written by the settings form and consumed by
-- nobody: a new rental's `included_distance` and `distance_rate_minor` have
-- always come from the vehicle and the desk. So no rental's agreed terms
-- depend on these columns, no historical figure is derived from them, and
-- retiring them changes no calculation anywhere. That is also why a ZERO in
-- either column is inert: nothing reads it, so it cannot have priced anything.
--
-- WHY THE COLUMNS GO RATHER THAN JUST THE FORM. `organization_settings` is
-- written through PostgREST under RLS, not through an RPC. Removing the
-- fields from the form would leave both columns writable by any manager with
-- an HTTP client, which is a configuration surface that no longer has a
-- meaning. A retired setting that can still be set is not retired.
--
-- ZERO, NULL, AND WHY THIS FILE WAS AMENDED. An earlier draft refused to run
-- whenever either column was NOT NULL. That was wrong in a way that would have
-- stopped the deployment over nothing: the owner states they have since set
-- both fields to zero through Rental policies, and the deployed form persists
-- a typed `0` as the number zero, not as NULL --
-- `readWhole('0', 0, 10_000_000)` returns 0 and `readOptionalMoney('0')`
-- returns 0; only an EMPTY field becomes NULL. Zero and NULL therefore mean
-- the same thing here -- no agency-level default, and nothing reading either
-- one -- and both are safe to drop.
--
-- A value that is neither still stops the deployment. Owner UAT previously
-- showed 400 and $2.00 in these fields; if anything like that survives in any
-- agency, this migration refuses and names the agencies rather than discarding
-- a number somebody chose.
--
-- WHAT IS PRESERVED, EXPLICITLY. Regional distance units; vehicle-specific
-- mileage pricing and allowances; rental-specific overrides; the agreed terms
-- on every existing rental; and the automatic excess-distance calculation and
-- posting, which is `app.post_rental_distance_charge` and is not touched by
-- this file or by anything in this release.
--
-- THE AUDIT RECORD. The question the owner asked -- were these stored as zero
-- or as NULL? -- can only be answered against real data, and dropping the
-- columns would destroy the answer. So the retirement writes what it found
-- into `public.retired_setting_audit` before it drops anything: a row per
-- agency per column that held a value, zeros included, rendered as inert text.
-- No row means the column was NULL for that agency. The record is never read
-- back into pricing by anything; it exists so that nobody has to guess.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. Where a retired setting's last value goes
-- -----------------------------------------------------------------------------

create table if not exists public.retired_setting_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,

  /** Which setting, as a stable dotted code the product chooses. */
  setting_key text not null check (setting_key ~ '^[a-z][a-z0-9_.]{0,79}$'),

  /**
   * The value it held, rendered as text on purpose. Text cannot be summed,
   * joined to a price or mistaken for live configuration: this is a record of
   * something that no longer exists, not a setting that moved house.
   */
  retired_value text check (retired_value is null or char_length(retired_value) <= 200),

  /** The migration that retired it, so the record dates itself. */
  retired_in_migration text not null check (retired_in_migration ~ '^[0-9]{14}$'),
  retired_at timestamptz not null default now(),

  note text check (note is null or char_length(note) <= 500)
);

create index if not exists retired_setting_audit_org_idx
  on public.retired_setting_audit (organization_id, retired_at desc);

comment on table public.retired_setting_audit is
  'The last value of a configuration setting that was removed from the product, kept so that retiring it is not the same as forgetting it. Written only by migrations; inert by construction, because the value is text and nothing reads this table back into pricing.';

alter table public.retired_setting_audit enable row level security;

drop policy if exists retired_setting_audit_select on public.retired_setting_audit;
create policy retired_setting_audit_select
  on public.retired_setting_audit for select
  to authenticated
  using (app.has_min_role(organization_id, 'admin'::public.org_role));

-- No insert, update or delete policy, and no write grant: a migration is the
-- only thing that may retire a setting.
revoke all on public.retired_setting_audit from anon, authenticated;
grant select on public.retired_setting_audit to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Refuse on a real value; record what was actually there
-- -----------------------------------------------------------------------------

do $guard$
declare
  v_nonzero bigint;
  v_offenders text;
  v_recorded bigint;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name = 'default_included_distance'
  ) then
    -- Already retired. Nothing to check and nothing to do.
    return;
  end if;

  select count(*),
         string_agg(
           format('%s (included %s, rate %s)',
                  s.organization_id,
                  coalesce(s.default_included_distance::text, 'null'),
                  coalesce(s.default_distance_rate_minor::text, 'null')),
           '; ' order by s.organization_id)
    into v_nonzero, v_offenders
    from public.organization_settings s
   where coalesce(s.default_included_distance, 0) <> 0
      or coalesce(s.default_distance_rate_minor, 0) <> 0;

  if v_nonzero > 0 then
    raise exception
      'Cannot retire the agency mileage defaults: % agency/agencies still hold a non-zero value: %',
      v_nonzero, left(v_offenders, 800)
      using hint = 'These are being removed on an owner decision, and a number somebody chose is not discarded silently. Record each value against the vehicles it belongs to, set the agency fields to zero or clear them, then apply this migration again.';
  end if;

  -- Nothing but zeros and nulls survive, so nothing commercial is lost. Record
  -- what was there anyway, zeros included: a row says the column held that
  -- value, and the absence of a row says it was NULL.
  insert into public.retired_setting_audit (
    organization_id, setting_key, retired_value, retired_in_migration, note
  )
  select s.organization_id,
         k.setting_key,
         k.value::text,
         '20270207100000',
         'Agency-level mileage default, retired on the owner decision recorded in Release C. Nothing ever read it, and it was never applied to a vehicle or to a rental.'
    from public.organization_settings s
    cross join lateral (
      values
        ('rental_policies.default_included_distance', s.default_included_distance::bigint),
        ('rental_policies.default_distance_rate_minor', s.default_distance_rate_minor::bigint)
    ) as k(setting_key, value)
   where k.value is not null;

  get diagnostics v_recorded = row_count;
  raise notice
    'Agency mileage defaults retired. % stored value(s) recorded in public.retired_setting_audit; any agency with no row there held NULL.',
    v_recorded;
end;
$guard$;

-- -----------------------------------------------------------------------------
-- 3. The retirement itself
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  drop constraint if exists organization_settings_distance_defaults_check;

alter table public.organization_settings
  drop column if exists default_included_distance,
  drop column if exists default_distance_rate_minor;

-- -----------------------------------------------------------------------------
-- 4. The purge inventory, restated so a closed agency takes its record with it
--
--    `retired_setting_audit` carries an organization_id, so account closure
--    must empty it. It references nothing but `organizations`, so its position
--    is free; it sits beside the settings table whose history it holds.
-- -----------------------------------------------------------------------------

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
    'operational_events',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- An assessment points at the proposal it raised and at the incident it
    -- assessed, so it goes before both.
    'rental_damage_assessments',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- A condition photo holds its inspection and assignment with `on delete
    -- restrict`, so it goes before both.
    'rental_condition_photos',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    -- Half of a deposit deduction is a payment pointing at the charge it
    -- settles, with `on delete restrict`.
    'payments',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    -- A disposal holds its vehicle with `on delete restrict`.
    'vehicle_disposals',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes',
    -- The record of what a retired setting last held, beside the table it
    -- was retired from.
    'retired_setting_audit',
    'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 5. The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_tables text[];
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name in ('default_included_distance', 'default_distance_rate_minor')
  ) then
    raise exception 'The agency mileage defaults are still present.';
  end if;

  -- The distance ENGINE is untouched. These are the functions that calculate
  -- and post excess distance, and they must still exist exactly as they were.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'post_rental_distance_charge'
  ) then
    raise exception 'The excess-distance posting engine is missing.';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_billable_distance'
  ) then
    raise exception 'The billable-distance calculation is missing.';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_distance_charge_minor'
  ) then
    raise exception 'The distance charge calculation is missing.';
  end if;

  -- The per-rental agreed terms are untouched, and so is the regional unit.
  if (
    select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'rentals'
       and column_name in ('included_distance', 'distance_rate_minor', 'distance_unit')
  ) <> 3 then
    raise exception 'A rental lost its agreed mileage terms.';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name = 'distance_unit'
  ) then
    raise exception 'The agency distance unit was removed. It is a regional unit, not a mileage default.';
  end if;

  -- Vehicle-level mileage pricing is the authoritative source and stays.
  if (
    select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicles'
       and column_name in ('distance_rate_minor', 'included_distance')
  ) <> 2 then
    raise exception 'Vehicle-level mileage pricing was removed.';
  end if;

  -- The audit record is readable by an administrator and writable by nobody.
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'retired_setting_audit'
       and c.relrowsecurity
  ) then
    raise exception 'The retired-setting record has no row level security.';
  end if;
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'retired_setting_audit'
       and grantee in ('anon', 'authenticated')
       and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
  ) then
    raise exception 'A client can write the retired-setting record.';
  end if;
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'retired_setting_audit'
       and grantee = 'anon'
  ) then
    raise exception 'anon can read the retired-setting record.';
  end if;

  -- It must be purged with the agency, and exactly once.
  v_tables := app.organization_purge_tables();
  if not ('retired_setting_audit' = any (v_tables)) then
    raise exception 'The retired-setting record is not in the account-closure purge inventory.';
  end if;
  if (select count(*) from unnest(v_tables) t where t = 'retired_setting_audit') <> 1 then
    raise exception 'The retired-setting record appears more than once in the purge inventory.';
  end if;
  if (select count(*) from unnest(v_tables) t) <> (select count(distinct t) from unnest(v_tables) t) then
    raise exception 'The purge inventory has a duplicate.';
  end if;
end;
$assertions$;
