-- =============================================================================
-- Structured rental policies: fuel, mileage, late return and damage
-- =============================================================================
--
-- WHAT EXISTS ALREADY, AND IS NOT REBUILT HERE.
--
--   * `organization_settings.fuel_policy`, `.mileage_policy`,
--     `.late_return_policy` and `.damage_policy` are free text, up to 2000
--     characters, copied onto every contract. They are the agency's
--     CONTRACTUAL WORDING and they are the operative terms. Nothing in this
--     migration reads them, writes them, replaces them or competes with them.
--     A structured policy says what Pevvy should calculate; the clause says
--     what the customer agreed. Those are different jobs.
--
--   * `public.rental_charge_kind` has carried `fuel`, `late_return` and
--     `damage` since 20260815100000. No new charge kind is invented.
--
--   * The distance engine is complete and automatic:
--     `rental_distance_allowance`, `rental_billable_distance`,
--     `rental_distance_charge_minor` and the
--     `app.post_rental_distance_charge` trigger, which posts on the single
--     transition that records a return and is idempotent against a second
--     write. E-2 is NOT a pricing engine; it is the agency-level DEFAULT that
--     flows into a new rental's `included_distance` and `distance_rate_minor`.
--     The engine is untouched.
--
-- WHAT THE MEASUREMENTS CAN ACTUALLY SUBSTANTIATE.
--
-- Fuel is recorded as `rentals.pickup_fuel_percent` and `.return_fuel_percent`
-- -- two smallints, 0 to 100. There is no tank capacity anywhere in this
-- schema, on the vehicle or on the rental. So a charge expressed in litres or
-- gallons cannot be derived from what Pevvy knows; it would have to invent a
-- capacity, and an invented capacity becomes a real number on a real invoice.
--
-- The one method the data supports is therefore a price per percentage point
-- of shortfall, which is exactly what is offered. An agency that works in
-- litres can express its price per point and say so in its clause. That is an
-- honest limit rather than a hidden assumption, and it is named in the column
-- itself: `fuel_charge_per_percent_minor`.
--
-- EVERYTHING HERE IS INERT UNTIL AN AGENCY CONFIGURES IT.
--
-- Every method column defaults to `not_configured`, every rate to 0 and the
-- two mileage defaults to NULL. On the day this lands, no agency has a
-- structured policy, no rental acquires a term it did not have, and no charge
-- is proposed anywhere. A policy begins to apply to an agency at the moment
-- that agency sets it, and only to rentals committed after that.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Fuel.
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  add column if not exists fuel_charge_method text not null default 'not_configured',
  add column if not exists fuel_return_rule text not null default 'full_to_full',
  add column if not exists fuel_tolerance_percent smallint not null default 0,
  add column if not exists fuel_charge_per_percent_minor bigint not null default 0,
  add column if not exists fuel_service_fee_minor bigint not null default 0,
  add column if not exists fuel_charge_taxable boolean not null default true;

alter table public.organization_settings
  drop constraint if exists organization_settings_fuel_charge_method_check;
alter table public.organization_settings
  add constraint organization_settings_fuel_charge_method_check
  check (fuel_charge_method in ('not_configured', 'per_percentage_point'));

alter table public.organization_settings
  drop constraint if exists organization_settings_fuel_return_rule_check;
alter table public.organization_settings
  add constraint organization_settings_fuel_return_rule_check
  check (fuel_return_rule in ('full_to_full', 'same_as_pickup'));

alter table public.organization_settings
  drop constraint if exists organization_settings_fuel_tolerance_check;
alter table public.organization_settings
  add constraint organization_settings_fuel_tolerance_check
  check (fuel_tolerance_percent between 0 and 100);

alter table public.organization_settings
  drop constraint if exists organization_settings_fuel_amounts_check;
alter table public.organization_settings
  add constraint organization_settings_fuel_amounts_check
  check (fuel_charge_per_percent_minor >= 0 and fuel_service_fee_minor >= 0);

comment on column public.organization_settings.fuel_charge_method is
  'not_configured, or per_percentage_point. Fuel is measured as a percentage and this schema holds no tank capacity, so a price per point is the only method the measurements can substantiate without inventing a volume.';
comment on column public.organization_settings.fuel_return_rule is
  'What counts as returning the vehicle fuelled: full_to_full, or same_as_pickup. Decides the expected return level a shortfall is measured against.';
comment on column public.organization_settings.fuel_tolerance_percent is
  'Percentage points of shortfall ignored before anything is charged. A gauge is not an instrument.';
comment on column public.organization_settings.fuel_service_fee_minor is
  'A flat refuelling service fee, proposed alongside the shortfall and only when there is a chargeable shortfall. Configured separately because refuelling is labour, not fuel.';

-- -----------------------------------------------------------------------------
-- 2. Mileage. Agency defaults only -- the engine already exists.
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  add column if not exists default_included_distance integer,
  add column if not exists default_distance_rate_minor bigint;

alter table public.organization_settings
  drop constraint if exists organization_settings_distance_defaults_check;
alter table public.organization_settings
  add constraint organization_settings_distance_defaults_check
  check (
    (default_included_distance is null or default_included_distance >= 0)
    and (default_distance_rate_minor is null or default_distance_rate_minor >= 0)
  );

comment on column public.organization_settings.default_included_distance is
  'Distance included per rental by default, in the agency distance unit, pre-filling a new rental. NULL means the agency has set no default and the desk states it per rental, which is the behaviour before this release. Never applied to a rental that already exists.';
comment on column public.organization_settings.default_distance_rate_minor is
  'Default price per unit of distance beyond the allowance, pre-filling a new rental. The charge itself is still calculated and posted by the existing distance engine, which this does not touch.';

-- -----------------------------------------------------------------------------
-- 3. Late return.
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  add column if not exists late_return_charge_method text not null default 'not_configured',
  add column if not exists late_return_grace_minutes integer not null default 0,
  add column if not exists late_return_hourly_minor bigint not null default 0,
  add column if not exists late_return_daily_minor bigint not null default 0,
  add column if not exists late_return_cap_minor bigint,
  add column if not exists late_return_charge_taxable boolean not null default true;

alter table public.organization_settings
  drop constraint if exists organization_settings_late_return_method_check;
alter table public.organization_settings
  add constraint organization_settings_late_return_method_check
  check (late_return_charge_method in ('not_configured', 'hourly', 'daily', 'hourly_then_daily'));

alter table public.organization_settings
  drop constraint if exists organization_settings_late_return_amounts_check;
alter table public.organization_settings
  add constraint organization_settings_late_return_amounts_check
  check (
    late_return_grace_minutes between 0 and 10080
    and late_return_hourly_minor >= 0
    and late_return_daily_minor >= 0
    and (late_return_cap_minor is null or late_return_cap_minor >= 0)
  );

comment on column public.organization_settings.late_return_charge_method is
  'not_configured, hourly, daily, or hourly_then_daily. hourly_then_daily charges whole extra days at the daily rate and the remaining hours hourly, never letting the remainder exceed one more day.';
comment on column public.organization_settings.late_return_grace_minutes is
  'Minutes past the agreed return before lateness begins. Up to one week, because an agency may deliberately run a generous grace.';
comment on column public.organization_settings.late_return_cap_minor is
  'Optional ceiling on the whole late-return charge. NULL means uncapped.';

-- -----------------------------------------------------------------------------
-- 4. Damage.
--
--    There is no rate here and there deliberately never will be. A repair cost
--    is a fact about a specific vehicle and a specific estimate; a structured
--    policy that carried one would be inventing it. What is structured is
--    whether an assessment is required, whether evidence is required, and
--    whether an accepted protection package caps what the customer owes.
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  add column if not exists damage_charge_method text not null default 'not_configured',
  add column if not exists damage_excess_caps_liability boolean not null default true,
  add column if not exists damage_requires_evidence boolean not null default true,
  add column if not exists damage_charge_taxable boolean not null default true;

alter table public.organization_settings
  drop constraint if exists organization_settings_damage_method_check;
alter table public.organization_settings
  add constraint organization_settings_damage_method_check
  check (damage_charge_method in ('not_configured', 'assessed'));

comment on column public.organization_settings.damage_charge_method is
  'not_configured, or assessed. There is no third option and no rate: a damage charge always comes from an authorized assessment of a specific vehicle, never from a formula.';
comment on column public.organization_settings.damage_excess_caps_liability is
  'When the customer accepted a protection package carrying an excess, whether that excess is the ceiling on what they owe for damage. The excess is a CEILING, never an amount owed in itself.';

-- -----------------------------------------------------------------------------
-- 5. The snapshot.
--
--    `rentals.distance_unit` (20261202100100) is the precedent and the shape is
--    copied exactly: a column on the rental, written by a BEFORE INSERT trigger
--    from the agency's settings at the moment the rental is created, and never
--    moved again. A rental agreed under one policy keeps it when the agency
--    changes its mind, which is the whole point.
--
--    One jsonb rather than fifteen columns, like `protection_terms`: the
--    snapshot is read whole, by one function, and is never filtered on.
-- -----------------------------------------------------------------------------

alter table public.rentals
  add column if not exists rental_policy_terms jsonb;

comment on column public.rentals.rental_policy_terms is
  'The structured fuel, mileage, late-return and damage policy in force when this rental was created. Immutable. A later settings change never reaches a commitment that was already made.';

create or replace function app.rental_policy_snapshot(p_organization_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version', 1,
    'fuel', jsonb_build_object(
      'method', s.fuel_charge_method,
      'return_rule', s.fuel_return_rule,
      'tolerance_percent', s.fuel_tolerance_percent,
      'per_percent_minor', s.fuel_charge_per_percent_minor,
      'service_fee_minor', s.fuel_service_fee_minor,
      'taxable', s.fuel_charge_taxable
    ),
    'late_return', jsonb_build_object(
      'method', s.late_return_charge_method,
      'grace_minutes', s.late_return_grace_minutes,
      'hourly_minor', s.late_return_hourly_minor,
      'daily_minor', s.late_return_daily_minor,
      'cap_minor', s.late_return_cap_minor,
      'taxable', s.late_return_charge_taxable
    ),
    'damage', jsonb_build_object(
      'method', s.damage_charge_method,
      'excess_caps_liability', s.damage_excess_caps_liability,
      'requires_evidence', s.damage_requires_evidence,
      'taxable', s.damage_charge_taxable
    )
  )
  from public.organization_settings s
  where s.organization_id = p_organization_id;
$$;

comment on function app.rental_policy_snapshot(uuid) is
  'The structured policy an agency has configured, shaped for snapshotting onto a rental. Mileage is deliberately absent: its defaults land in rentals.included_distance and .distance_rate_minor, which are already the agreed terms and are already snapshotted by being columns on the rental.';

revoke all on function app.rental_policy_snapshot(uuid) from public, anon, authenticated;
grant execute on function app.rental_policy_snapshot(uuid) to service_role;

create or replace function app.set_rental_policy_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- INSERT is granted to `authenticated` at table level (20260813090600), and a
  -- table-level grant covers columns added afterwards. So a client could POST a
  -- rental carrying any policy it liked and be charged under it. Whatever
  -- arrives is discarded; the agency's own configuration is what is recorded.
  new.rental_policy_terms := app.rental_policy_snapshot(new.organization_id);
  return new;
end;
$$;

comment on function app.set_rental_policy_terms() is
  'Writes the agency policy snapshot onto a new rental, discarding anything the caller supplied. The client cannot state the terms it will be charged under.';

revoke all on function app.set_rental_policy_terms() from public, anon, authenticated;

drop trigger if exists rentals_set_policy_terms on public.rentals;
create trigger rentals_set_policy_terms
  before insert on public.rentals
  for each row execute function app.set_rental_policy_terms();

create or replace function app.guard_rental_policy_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.rental_policy_terms is distinct from old.rental_policy_terms then
    raise exception 'The rental policy agreed at the start of this rental cannot be changed.'
      using errcode = '42501',
            hint = 'A settings change applies to rentals committed after it, never to one already agreed.';
  end if;
  return new;
end;
$$;

comment on function app.guard_rental_policy_terms() is
  'Refuses any change to a rental policy snapshot. There is no privileged exception: nothing in Pevvy has a reason to restate terms that were already agreed.';

-- Why not app.freeze_columns, which this schema already uses for exactly this
-- shape: it RESTORES the old value and lets the statement succeed. That is the
-- right behaviour for a column a legacy caller submits by accident in a whole-row
-- update. It is the wrong behaviour here, because nothing in Pevvy has any reason
-- to write this column at all, so an attempt is a defect and should say so rather
-- than disappear.

revoke all on function app.guard_rental_policy_terms() from public, anon, authenticated;

drop trigger if exists rentals_guard_policy_terms on public.rentals;
create trigger rentals_guard_policy_terms
  before update of rental_policy_terms on public.rentals
  for each row execute function app.guard_rental_policy_terms();

-- -----------------------------------------------------------------------------
-- 6. Backfill: existing rentals get the snapshot they were ACTUALLY agreed
--    under, which is nothing.
--
--    Every agency's structured policy is `not_configured` at this moment, so
--    the honest snapshot for a rental created before this migration is a null
--    one. Writing today's settings onto yesterday's rental would be inventing
--    a term, and writing a configured policy onto it later would be worse. The
--    column therefore stays NULL for every existing rental, and the proposal
--    engine reads NULL as "this rental has no structured policy", which is
--    true.
-- -----------------------------------------------------------------------------

do $assertions$
begin
  if exists (select 1 from public.rentals where rental_policy_terms is not null) then
    raise exception 'A pre-existing rental acquired a policy snapshot it was never agreed under.';
  end if;

  if exists (
    select 1 from public.organization_settings
     where fuel_charge_method <> 'not_configured'
        or late_return_charge_method <> 'not_configured'
        or damage_charge_method <> 'not_configured'
        or default_included_distance is not null
        or default_distance_rate_minor is not null
  ) then
    raise exception 'An agency acquired a configured policy it did not set.';
  end if;

  if exists (
    select 1 from public.organization_settings
     where fuel_charge_per_percent_minor <> 0
        or fuel_service_fee_minor <> 0
        or late_return_hourly_minor <> 0
        or late_return_daily_minor <> 0
        or late_return_cap_minor is not null
  ) then
    raise exception 'An agency acquired a monetary rate it did not set.';
  end if;

  -- The clauses are the operative terms and this migration does not touch them.
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'organization_settings'
       and column_name in ('fuel_policy', 'mileage_policy', 'late_return_policy', 'damage_policy')
    having count(*) = 4
  ) then
    raise exception 'A free-text contractual clause column is missing.';
  end if;

  -- The distance engine must still be the thing that posts distance.
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'rentals' and t.tgname = 'rentals_post_distance_charge'
       and not t.tgisinternal
  ) and not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'rentals' and not t.tgisinternal
       and pg_get_triggerdef(t.oid) like '%post_rental_distance_charge%'
  ) then
    raise exception 'The automatic distance charge trigger is no longer installed.';
  end if;

  -- Neither new function became a client surface. A function is granted to
  -- PUBLIC on creation unless somebody takes it away.
  if has_function_privilege('anon', 'app.rental_policy_snapshot(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.rental_policy_snapshot(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'app.set_rental_policy_terms()', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.set_rental_policy_terms()', 'EXECUTE')
     or has_function_privilege('anon', 'app.guard_rental_policy_terms()', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.guard_rental_policy_terms()', 'EXECUTE') then
    raise exception 'A rental policy function became client-callable.';
  end if;
end
$assertions$;
