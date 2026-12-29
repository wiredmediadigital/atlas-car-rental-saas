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
-- repository, at `b658e4e`:
--
--   * `RentalChargePoliciesSection.tsx` -- the settings form that writes them.
--     Removed in this change.
--   * `types/database.ts` -- the generated row type. Removed in this change.
--   * `20270126100000` -- the migration that added them, and an assertion in
--     that same file that they were not set. Neither is edited.
--   * three test files that assert they are null. Updated in this change.
--
-- AND NOTHING ELSE. No function, trigger, view or rental-creation path ever
-- READ them. They were written by the settings form and consumed by nobody:
-- a new rental's `included_distance` and `distance_rate_minor` have always
-- come from the vehicle and the desk. So no rental's agreed terms depend on
-- these columns, no historical figure is derived from them, and retiring them
-- changes no calculation anywhere.
--
-- WHY THE COLUMNS GO RATHER THAN JUST THE FORM. `organization_settings` is
-- written through PostgREST under RLS, not through an RPC. Removing the
-- fields from the form would leave both columns writable by any manager with
-- an HTTP client, which is a configuration surface that no longer has a
-- meaning. A retired setting that can still be set is not retired.
--
-- WHY THIS CANNOT DESTROY A COMMERCIAL SETTING. The migration REFUSES to run
-- if any agency has a value in either column. On staging both are NULL for
-- all four agencies -- verified in the 2026-12-29 deployment baseline -- so
-- it applies cleanly and discards nothing. In any environment where an agency
-- had configured one, this stops the deployment and puts the decision in
-- front of a person, rather than dropping a number somebody chose.
--
-- WHAT IS PRESERVED, EXPLICITLY. Regional distance units; vehicle-specific
-- mileage pricing and allowances; rental-specific overrides; the agreed terms
-- on every existing rental; and the automatic excess-distance calculation and
-- posting, which is `app.post_rental_distance_charge` and is not touched by
-- this file or by anything in this release.
-- =============================================================================

set search_path = public, extensions, pg_temp;

do $guard$
declare
  v_configured bigint;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name = 'default_included_distance'
  ) then
    -- Already retired. Nothing to check and nothing to do.
    return;
  end if;

  select count(*) into v_configured
    from public.organization_settings
   where default_included_distance is not null
      or default_distance_rate_minor is not null;

  if v_configured > 0 then
    raise exception
      'Cannot retire the agency mileage defaults: % agency/agencies have one configured.', v_configured
      using hint = 'These are being removed on an owner decision. Record the configured values against the vehicles they belong to, clear them, then apply this migration. It will not discard them silently.';
  end if;
end;
$guard$;

alter table public.organization_settings
  drop constraint if exists organization_settings_distance_defaults_check;

alter table public.organization_settings
  drop column if exists default_included_distance,
  drop column if exists default_distance_rate_minor;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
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
end;
$assertions$;
