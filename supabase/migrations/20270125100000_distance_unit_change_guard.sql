-- =============================================================================
-- A distance unit cannot be changed under readings already recorded in it
-- =============================================================================
--
-- WHAT WAS WRONG. E-5 gave `organization_settings.distance_unit` a control, and
-- the control was honest about what it did: Pevvy converts between kilometres
-- and miles nowhere, so changing the setting RELABELS every stored reading. The
-- card said so before the save. But a warning is not a control. An agency with
-- 40,000 km on a car could switch to miles and that car would read 40,000 mi --
-- the same integer, now claiming the vehicle has travelled 1.6 times as far,
-- and a service due at 50,000 would arrive at a different moment in the car's
-- actual life.
--
-- WHAT IS ALREADY SAFE, AND IS NOT TOUCHED HERE. Rentals snapshot their own
-- unit: `rentals.distance_unit` is written by `rentals_set_distance_unit` from
-- the agency's setting at the moment the rental is created, and
-- `20261202100100` says exactly why -- "Odometer readings are stored units;
-- this says what they mean here." So a signed contract, its distance allowance,
-- its excess-distance charge and its invoice all keep the unit they were agreed
-- under, whatever the agency does later. Historical rental snapshots were never
-- the exposure and this migration leaves them completely alone.
--
-- WHAT IS NOT SNAPSHOTTED, and therefore is the exposure:
--
--   * `vehicles.odometer` and `vehicles.next_service_odometer` -- a vehicle's
--     running total and the threshold its next service is due at;
--   * `maintenance_records.start_odometer`, `completion_odometer`,
--     `service_interval_odometer` and `next_service_odometer` -- the readings a
--     service was performed at and the interval the plan advances by;
--   * `expenses.odometer` -- the reading a cost was recorded against.
--
-- None of those carries a unit of its own. They mean whatever the agency's
-- setting says they mean, which is exactly why the setting cannot move once
-- they exist.
--
-- THE SMALLEST SAFE SOLUTION, and deliberately not the general one. A complete
-- conversion would have to rewrite those columns, decide what rounding does to
-- a maintenance threshold, and leave every historical figure meaning what it
-- always meant while changing its number -- across vehicles, maintenance, a
-- service-plan advancement engine, expenses and the report read models. That is
-- a measurement-system redesign, and this release is not the place for it.
--
-- So: an agency that has recorded nothing in distance may still choose its
-- unit, which is the case that matters -- a new agency setting itself up. An
-- agency that has recorded something may not, and is told why rather than being
-- offered a control that quietly misstates its fleet.
--
-- WHY A TRIGGER AND NOT A DISABLED SELECT. `organization_settings` is written
-- through an ordinary PostgREST UPDATE that any administrator of the agency can
-- issue. A control the screen hides is not a control, and this release already
-- contains one defect of exactly that shape -- the booking entitlement that the
-- page enforced and the write path did not.
-- =============================================================================

create or replace function app.organization_has_distance_readings(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.vehicles v
       where v.organization_id = p_organization_id
         and (v.odometer > 0 or v.next_service_odometer is not null)
    )
    or exists (
      select 1 from public.maintenance_records m
       where m.organization_id = p_organization_id
         and (m.start_odometer is not null
           or m.completion_odometer is not null
           or m.service_interval_odometer is not null
           or m.next_service_odometer is not null)
    )
    or exists (
      select 1 from public.expenses e
       where e.organization_id = p_organization_id
         and e.odometer is not null
    );
$$;

comment on function app.organization_has_distance_readings(uuid) is
  'Whether this agency has recorded any distance figure that carries no unit of its own: a vehicle odometer or service threshold, a maintenance reading or interval, or an expense odometer. Rentals are excluded on purpose -- they snapshot rentals.distance_unit and keep the unit they were agreed under.';

revoke all on function app.organization_has_distance_readings(uuid) from public, anon, authenticated;
grant execute on function app.organization_has_distance_readings(uuid) to service_role;

create or replace function app.guard_distance_unit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.distance_unit is distinct from old.distance_unit
     and app.organization_has_distance_readings(new.organization_id) then
    raise exception
      'The distance unit cannot be changed once readings exist. This agency has odometer readings, service thresholds or costs recorded in %, and Pevvy stores them as plain numbers rather than converting between kilometres and miles, so changing the unit now would make every one of them mean something different.',
      old.distance_unit
      using errcode = '42501',
            hint = 'Rentals already agreed keep the unit they were agreed under and are unaffected.';
  end if;
  return new;
end;
$$;

comment on function app.guard_distance_unit_change() is
  'Refuses a change to organization_settings.distance_unit for an agency that has distance readings carrying no unit of their own. Relabelling them would silently restate the fleet.';

-- A new function is granted EXECUTE to PUBLIC by default, which for a trigger
-- function in the private schema is a surface nobody asked for. The permission
-- matrix suite caught this one; the revoke is what it was asking for.
revoke all on function app.guard_distance_unit_change() from public, anon, authenticated;

drop trigger if exists organization_settings_guard_distance_unit on public.organization_settings;
create trigger organization_settings_guard_distance_unit
  before update on public.organization_settings
  for each row
  execute function app.guard_distance_unit_change();

-- ---------------------------------------------------------------------------
-- The assertions that matter
-- ---------------------------------------------------------------------------

do $verify$
declare
  v_src text;
begin
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'organization_settings'
       and t.tgname = 'organization_settings_guard_distance_unit'
       and not t.tgisinternal
  ) then
    raise exception 'Distance unit: the guard trigger is not installed.';
  end if;

  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'organization_has_distance_readings';
  if v_src is null then
    raise exception 'Distance unit: the readings predicate is missing.';
  end if;

  -- Rentals must NOT appear in the predicate. They snapshot their own unit, and
  -- counting them would stop an agency choosing a unit because of a contract
  -- the change cannot affect.
  if position('public.rentals' in v_src) > 0 then
    raise exception 'Distance unit: the predicate counts rentals, which snapshot their own unit.';
  end if;

  -- The snapshot that makes that true has to still be there.
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'rentals' and t.tgname = 'rentals_set_distance_unit' and not t.tgisinternal
  ) then
    raise exception 'Distance unit: rentals no longer snapshot the unit they were agreed under.';
  end if;

  -- Neither function is a new client-callable surface. A function is granted to
  -- PUBLIC on creation unless somebody takes it away, so both are asserted.
  if has_function_privilege('anon', 'app.organization_has_distance_readings(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.organization_has_distance_readings(uuid)', 'EXECUTE') then
    raise exception 'Distance unit: the predicate became client-callable.';
  end if;
  if has_function_privilege('anon', 'app.guard_distance_unit_change()', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.guard_distance_unit_change()', 'EXECUTE') then
    raise exception 'Distance unit: the trigger function is callable by a browser role.';
  end if;
end
$verify$;
