-- =============================================================================
-- 20261205100100_withdraw_starting_charge_pricing.sql
--
-- The owner withdrew starting-charge pricing. This is where that becomes true.
--
-- WHAT IS WITHDRAWN. `base_distance` and `base_included` — the two pricing
-- models where the hire is priced by a single charge for taking the vehicle
-- rather than by the day. From now on a vehicle is hired per day, and what
-- varies is distance: unlimited, charged per unit, or charged beyond a daily
-- allowance. Those three are `daily`, `daily_distance` and `daily_included`.
--
-- WHAT IS NOT WITHDRAWN, and this is the whole care of this migration:
--
--   * The enum values stay. A type cannot lose a value in PostgreSQL without
--     rewriting every column that uses it, and more importantly a contract
--     signed on those terms is still a contract.
--   * The columns stay, the arithmetic stays, the reports stay. An agreement
--     already written in a starting charge can be read, serviced, extended,
--     returned, invoiced, reconciled and closed exactly as before.
--   * Nothing is rewritten. No vehicle's configuration and no rental's agreed
--     terms are altered by this migration. A withdrawal is not a migration of
--     existing records, and the owner asked for a withdrawal.
--
-- So the guard is about CREATION, not existence. It refuses a NEW vehicle on a
-- withdrawn model, refuses MOVING an existing record onto one, and refuses a
-- booking that invents a starting charge on a vehicle hired by the day. It
-- permits every update to a record already on one, including changing its
-- figures, and it permits HIRING OUT a vehicle that still carries these terms
-- — including converting a public booking request into a contract. A contract
-- being serviced, and a vehicle still on the page, must not be frozen by a
-- product decision taken after they existed.
--
-- SCOPE, measured rather than assumed. At the time of writing: zero vehicles
-- and zero rentals, in either QA tenant or in production, have ever been on
-- either model. The guard therefore refuses nothing that exists; the branch
-- for existing records is there because correctness should not depend on that
-- census staying true.
--
-- WHERE THE REAL BOUNDARY IS. The vehicle form can no longer assemble one of
-- these shapes at all — the model is derived from the distance policy, not
-- chosen (`termsFromConfiguration`). This trigger is what makes that a
-- property of the product rather than of one screen, for an import, a
-- PostgREST call, or any path written later.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- The guard
--
-- One function for both tables. They disagree about almost everything else,
-- but the column is named `pricing_model` on each and the rule is the same
-- sentence, and two copies of one sentence is how the two drift apart.
--
-- The message is deliberately the one the agency reads: `toAppError` matches
-- "starting-charge pricing has been withdrawn" and puts it on the daily rate
-- field, so somebody who reaches this through an import or an API call is
-- told what to do instead of being shown a constraint name.
-- -----------------------------------------------------------------------------

create or replace function app.guard_withdrawn_pricing_model()
returns trigger
language plpgsql
security invoker
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_withdrawn constant public.rental_pricing_model[] :=
    array['base_distance', 'base_included']::public.rental_pricing_model[];
begin
  if new.pricing_model is null or not (new.pricing_model = any (v_withdrawn)) then
    return new;
  end if;

  /*
   * An existing record staying where it is. Permitted: servicing a contract
   * agreed under the old architecture is exactly what "historical
   * compatibility" means, and that includes correcting its figures.
   */
  if tg_op = 'UPDATE' and old.pricing_model = new.pricing_model then
    return new;
  end if;

  /*
   * A HIRE OF A VEHICLE THAT STILL HAS THESE TERMS. Permitted, and this is
   * the branch the first draft of this guard was missing.
   *
   * A vehicle on a withdrawn arrangement may still be published, is still
   * quoted by the public booking page, and may still be hired at the counter.
   * A rental inheriting those terms is not a new pricing CONFIGURATION — it is
   * an application of one that already exists. Refusing it would leave an
   * agency with a vehicle strangers can request and nobody can convert, which
   * is a withdrawal turning into a breakage.
   *
   * The test is exact: the booking must match what the vehicle actually says
   * today. A starting charge cannot be invented on a vehicle hired by the day.
   */
  if tg_table_name = 'rentals' and exists (
    -- `new.vehicle_id` cannot be written literally: one function serves two
    -- tables, and plpgsql resolves a record's fields when it compiles the
    -- branch rather than when it runs it, so the vehicles trigger would fail
    -- to compile over a column vehicles does not have.
    select 1 from public.vehicles v
     where v.id = (to_jsonb(new) ->> 'vehicle_id')::uuid
       and v.pricing_model = new.pricing_model
  ) then
    return new;
  end if;

  raise exception
    'Starting-charge pricing has been withdrawn. Price this per day, with distance either unlimited or charged beyond its allowance.'
    using errcode = '23514';
end;
$fn$;

revoke all on function app.guard_withdrawn_pricing_model() from public, anon, authenticated;

comment on function app.guard_withdrawn_pricing_model() is
  'Refuses a new vehicle or rental on a withdrawn starting-charge pricing model, and refuses moving an existing one onto it. Records already on one are untouched and remain fully editable.';

drop trigger if exists vehicles_guard_withdrawn_pricing on public.vehicles;
create trigger vehicles_guard_withdrawn_pricing
  before insert or update of pricing_model on public.vehicles
  for each row execute function app.guard_withdrawn_pricing_model();

/*
 * On rentals the trigger name sorts after `rentals_set_distance_unit` and
 * after the normalisation PostgreSQL runs for the same timing, which is what
 * is wanted: the model this judges is the one that would be stored, not the
 * one the caller happened to send.
 */
drop trigger if exists rentals_guard_withdrawn_pricing on public.rentals;
create trigger rentals_guard_withdrawn_pricing
  before insert or update of pricing_model on public.rentals
  for each row execute function app.guard_withdrawn_pricing_model();

-- -----------------------------------------------------------------------------
-- Self-check
--
-- Asserts the three behaviours that matter, on real rows, inside the
-- migration: a new vehicle on a withdrawn model is refused, an existing one is
-- left alone and stays editable, and the three daily configurations are
-- unaffected. A guard that refused everything, or nothing, would otherwise
-- only be discovered by an agency.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org uuid;
  v_vehicle uuid;
  v_refused boolean := false;
begin
  insert into public.organizations (name, slug, default_currency)
  values ('Withdrawal Check', 'withdrawal-check-20261205', 'USD')
  returning id into v_org;

  -- 1. A new vehicle on a withdrawn model is refused.
  begin
    insert into public.vehicles
      (organization_id, make, model, registration_plate, currency, odometer,
       daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor)
    values (v_org, 'Check', 'One', 'WDRW-1', 'USD', 0,
            0, 'base_distance', 5000, 100);
    raise exception 'Withdrawal guard: a new starting-charge vehicle was accepted.';
  exception
    when check_violation then
      v_refused := true;
  end;

  if not v_refused then
    raise exception 'Withdrawal guard: the refusal did not arrive as a check violation.';
  end if;

  -- 2. The three daily configurations are untouched.
  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, distance_rate_minor, included_distance)
  values (v_org, 'Check', 'Two', 'WDRW-2', 'USD', 0, 3000, 'daily_included', 195, 200)
  returning id into v_vehicle;

  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, distance_rate_minor)
  values (v_org, 'Check', 'Three', 'WDRW-3', 'USD', 0, 3000, 'daily_distance', 195);

  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model)
  values (v_org, 'Check', 'Four', 'WDRW-4', 'USD', 0, 3000, 'daily');

  -- 3. Moving an existing vehicle ONTO a withdrawn model is refused.
  v_refused := false;
  begin
    update public.vehicles
       set pricing_model = 'base_included', base_charge_minor = 5000, daily_rate_minor = 0
     where id = v_vehicle;
    raise exception 'Withdrawal guard: an existing vehicle was moved onto a withdrawn model.';
  exception
    when check_violation then
      v_refused := true;
  end;

  if not v_refused then
    raise exception 'Withdrawal guard: moving onto a withdrawn model was not refused.';
  end if;

  -- 4. A record already on a withdrawn model stays editable.
  --    Written past the guard the only way a pre-existing row could have been:
  --    by disabling the trigger, which is what an already-stored row amounts
  --    to. The row is then updated with its model unchanged, which must pass.
  alter table public.vehicles disable trigger vehicles_guard_withdrawn_pricing;
  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor)
  values (v_org, 'Check', 'Five', 'WDRW-5', 'USD', 0, 0, 'base_distance', 5000, 100)
  returning id into v_vehicle;
  alter table public.vehicles enable trigger vehicles_guard_withdrawn_pricing;

  update public.vehicles
     set base_charge_minor = 6000
   where id = v_vehicle;

  if (select base_charge_minor from public.vehicles where id = v_vehicle) <> 6000 then
    raise exception 'Withdrawal guard: an existing contract could not be serviced.';
  end if;

  delete from public.vehicles where organization_id = v_org;
  delete from public.organizations where id = v_org;
end
$verify$;
