-- WP5A: the vehicle import carries the pricing model
--
-- `jsonb_to_recordset` names the columns it will read and silently drops
-- everything else, so without this an imported fleet of vans would land on the
-- daily model with no distance rate — the import would appear to work and the
-- vehicles would quietly never bill for mileage. (The same mechanism already
-- drops `public_booking_enabled`, which `toRow` sends and this recordset has
-- never declared; that is a separate pre-existing gap and is deliberately not
-- changed here.)
--
-- 20261109100210 stays as reviewed; this redefines the function, identical in
-- every other respect but the four columns and their defaults. The defaults
-- matter: a CSV without the new columns imports exactly as it does today.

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
    category, fuel_type, transmission, seats, odometer, daily_rate_minor,
    pricing_model, base_charge_minor, distance_rate_minor, included_distance,
    currency, status, insurance_expires_on, inspection_expires_on,
    registration_expires_on, next_service_on, notes, created_by
  )
  select
    p_organization_id, r.make, r.model, r.model_year, r.registration_plate, r.vin, r.color,
    r.category, r.fuel_type, r.transmission, r.seats, coalesce(r.odometer, 0),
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
    transmission public.transmission_type, seats smallint, odometer integer,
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
  'Imports an array of vehicles in one transaction, including each vehicle''s pricing model and rates. Refuses the whole batch (errcode 55000, naming the free slots) when it does not fit the agency''s vehicle limit, before writing any row. A row that says nothing about pricing imports on the daily model, exactly as before. The vehicles_pricing_model_shape constraint still refuses a contradictory combination, so a bad file fails the batch rather than creating a vehicle nobody can price.';

revoke all on function public.vehicles_import_batch(uuid, jsonb) from public, anon;
grant execute on function public.vehicles_import_batch(uuid, jsonb) to authenticated;
