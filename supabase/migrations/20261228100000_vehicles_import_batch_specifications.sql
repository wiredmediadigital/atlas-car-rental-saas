-- The vehicle import carries the specifications and the equipment
--
-- WHY THIS MIGRATION EXISTS AT ALL. `jsonb_to_recordset` names the columns it
-- will read and SILENTLY DROPS EVERYTHING ELSE. `toRow` has been sending
-- `doors` since 20261226100000 and the four specification columns since
-- 20261227100000, and this function has never declared any of them, so an
-- import that carried them would report every row as imported and persist none
-- of the five. That is the exact failure 20261202100200 was written to fix for
-- the pricing columns, and the comment it left behind named this as the
-- outstanding case.
--
-- 20261109100200, 20261109100210, 20261202100200 and 20261227100000 all stay
-- as reviewed. This redefines the function, identical in every other respect
-- but the five columns, their recordset declarations and their defaults.
--
-- THE DEFAULTS ARE THE BACKWARD-COMPATIBILITY GUARANTEE. A CSV written before
-- any of this existed sends none of the five keys; `jsonb_to_recordset` returns
-- null for a key the object does not carry, the three scalars are nullable and
-- mean UNRECORDED, and the equipment array coalesces to the same `'{}'` the
-- column defaults to. Such a file therefore imports byte for byte as it does
-- today.
--
-- WHAT IS DELIBERATELY STILL ABSENT. `public_booking_enabled`, which `toRow`
-- sends and this recordset has never declared. 20261202100200 recorded it as a
-- pre-existing gap and deliberately left it; this migration does the same,
-- because publishing a vehicle to a public page is a decision somebody makes
-- per vehicle, not a column a bulk file should be able to flip on.
--
-- NOTHING ELSE CHANGES: the manager role check, the billing write check, the
-- vehicle-limit lock and its 55000 refusal, the transactional all-or-nothing
-- behaviour, the signature, the grants and the tenant boundary are all exactly
-- as they were.

set search_path = public, extensions, pg_temp;

create or replace function public.vehicles_import_batch(p_organization_id uuid, p_rows jsonb)
returns setof public.vehicles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count integer;
  v_free  integer;
  v_rows  integer;
begin
  if not app.has_min_role(p_organization_id, 'manager'::public.org_role) then
    raise exception 'You need the manager role to import vehicles.' using errcode = '42501';
  end if;

  perform app.billing_require_write(p_organization_id);

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array of vehicles.' using errcode = '22023';
  end if;

  v_rows := jsonb_array_length(p_rows);
  if v_rows = 0 then
    return;
  end if;

  v_limit := app.vehicle_limit_of(p_organization_id);
  if v_limit is not null then
    -- Same lock the trigger takes, held to the end of this transaction, so the
    -- count below cannot be raced by another session adding a vehicle.
    perform 1
      from public.organizations o
     where o.id = p_organization_id
       for update;

    v_count := app.vehicle_count_of(p_organization_id);
    v_free := greatest(v_limit - v_count, 0);
    if v_rows > v_free then
      raise exception
        'This import has % vehicles but your plan has room for % more (limit %, in use %). Nothing was imported.',
        v_rows, v_free, v_limit, v_count
        using errcode = '55000';
    end if;
  end if;

  return query
  insert into public.vehicles (
    organization_id, make, model, model_year, registration_plate, vin, color,
    category, fuel_type, transmission, seats, doors, body_type, drivetrain,
    luggage_capacity, vehicle_equipment, odometer, daily_rate_minor,
    pricing_model, base_charge_minor, distance_rate_minor, included_distance,
    currency, status, insurance_expires_on, inspection_expires_on,
    registration_expires_on, next_service_on, notes, created_by
  )
  select
    p_organization_id, r.make, r.model, r.model_year, r.registration_plate, r.vin, r.color,
    r.category, r.fuel_type, r.transmission, r.seats,
    -- The five. Each nullable scalar passes straight through, because null is
    -- the value that means "nobody recorded this" and a file that omits the
    -- column is saying exactly that. Nothing is inferred from make or model.
    r.doors, r.body_type, r.drivetrain, r.luggage_capacity,
    -- The one column that is NOT NULL. A file that says nothing about
    -- equipment gets the same empty array the column defaults to.
    coalesce(r.vehicle_equipment, '{}'::public.vehicle_equipment[]),
    coalesce(r.odometer, 0),
    coalesce(r.daily_rate_minor, 0),
    -- A file that says nothing about pricing imports exactly as it does today.
    coalesce(r.pricing_model, 'daily'),
    coalesce(r.base_charge_minor, 0),
    coalesce(r.distance_rate_minor, 0),
    coalesce(r.included_distance, 0),
    r.currency, coalesce(r.status, 'available'),
    r.insurance_expires_on, r.inspection_expires_on, r.registration_expires_on,
    r.next_service_on, r.notes, (select auth.uid())
  from jsonb_to_recordset(p_rows) as r(
    make text, model text, model_year smallint, registration_plate text, vin text,
    color text, category text, fuel_type public.fuel_type,
    transmission public.transmission_type, seats smallint,
    doors smallint, body_type public.body_type, drivetrain public.drivetrain,
    luggage_capacity smallint, vehicle_equipment public.vehicle_equipment[],
    odometer integer,
    daily_rate_minor bigint,
    pricing_model public.rental_pricing_model, base_charge_minor bigint,
    distance_rate_minor bigint, included_distance integer,
    currency public.currency_code,
    status public.vehicle_status, insurance_expires_on date,
    inspection_expires_on date, registration_expires_on date,
    next_service_on date, notes text
  )
  returning *;
end;
$$;

comment on function public.vehicles_import_batch(uuid, jsonb) is
  'Imports an array of vehicles in one transaction, including each vehicle''s pricing model and rates, its doors, body type, drivetrain and luggage capacity, and the equipment fitted to it. Refuses the whole batch (errcode 55000, naming the free slots) when it does not fit the agency''s vehicle limit, before writing any row. A row that says nothing about pricing imports on the daily model, and a row that says nothing about specifications or equipment imports with them unrecorded, exactly as before. The vehicles_pricing_model_shape constraint still refuses a contradictory combination, so a bad file fails the batch rather than creating a vehicle nobody can price.';

revoke all on function public.vehicles_import_batch(uuid, jsonb) from public, anon;
grant execute on function public.vehicles_import_batch(uuid, jsonb) to authenticated;

/*
 * The assertion this whole class of bug deserves.
 *
 * The failure mode is not an error: it is a successful import that quietly
 * loses a column, which looks identical to a working one until somebody opens
 * a vehicle. So the migration refuses to apply unless the function body names
 * every column the client sends, and unless the boundary is intact.
 */
do $verify$
declare
  v_column text;
begin
  foreach v_column in array array['doors', 'body_type', 'drivetrain', 'luggage_capacity', 'vehicle_equipment']
  loop
    if not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'vehicles_import_batch'
         and p.prosrc like '%' || v_column || '%'
    ) then
      raise exception 'Import batch: the recordset does not name %, so it would be silently dropped.', v_column;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.vehicles_import_batch(uuid, jsonb)', 'EXECUTE') then
    raise exception 'Import batch: anon can execute vehicles_import_batch.';
  end if;
  if not has_function_privilege('authenticated', 'public.vehicles_import_batch(uuid, jsonb)', 'EXECUTE') then
    raise exception 'Import batch: authenticated lost execute on vehicles_import_batch.';
  end if;
end
$verify$;
