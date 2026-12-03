-- WP5A: the booking page says how a vehicle is priced
--
-- The public projection published a per-day rate and a total, computed as
-- `daily_rate_minor * days`. For a van hired on a starting charge that total
-- was zero and the per-day rate was zero; for one hired on a daily rate plus
-- distance it was a total that silently omitted the distance. Either way a
-- stranger was being shown a price that is not the price, which is the exact
-- thing the brief forbids.
--
-- What this adds is the TERMS, not a bigger number. The quoted total is still
-- only the time part of the hire — a starting charge, or days at a rate —
-- because nobody knows how far a stranger will drive and a guessed distance
-- would make the total a fiction. The rate, the allowance and the unit go
-- beside it so the page can say "$25 starting charge + $1.09/km" rather than
-- implying a fixed price.
--
-- NOTHING HERE IS PUBLIC BY ITSELF. The function stays SECURITY DEFINER,
-- granted to `service_role` only; the public-booking Edge Function is the one
-- caller. Deploying that function is a separate authorization and is NOT part
-- of this work package — until it happens the page keeps its current wording,
-- which is why the report lists publishing a usage-priced vehicle as
-- something to hold back.
--
-- Reconstructed from the live definition. Everything outside the marked block
-- and the four appended columns is byte-identical to the deployed body.

/*
 * Dropped and recreated, not replaced: the return type gains four columns and
 * `create or replace` refuses that. The grants go back exactly as
 * 20261113100300 set them -- service_role only, nothing for anon or
 * authenticated -- and the DO block at the end asserts that they did.
 */
drop function if exists app.public_booking_vehicles(uuid, timestamptz, timestamptz);

CREATE OR REPLACE FUNCTION app.public_booking_vehicles(p_organization_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(vehicle_id uuid, make text, model text, model_year smallint, category text, transmission transmission_type, fuel_type fuel_type, seats smallint, doors smallint, image_path text, currency currency_code, daily_rate_minor bigint, billable_days integer, quoted_total_minor bigint, is_available boolean, pricing_model public.rental_pricing_model, base_charge_minor bigint, distance_rate_minor bigint, included_distance integer, distance_unit text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_days integer;
begin
  if p_to <= p_from then
    raise exception 'The period must end after it starts.' using errcode = '22023';
  end if;

  if not app.public_booking_is_open(p_organization_id) then
    return;
  end if;

  v_days := public.rental_billable_days(p_from, p_to);

  return query
  select
    v.id,
    v.make,
    v.model,
    v.model_year,
    v.category,
    v.transmission,
    v.fuel_type,
    v.seats,
    v.doors,
    (
      select i.storage_path
        from public.vehicle_images i
       where i.vehicle_id = v.id
       order by i.is_primary desc, i.sort_order, i.created_at
       limit 1
    ),
    v.currency,
    v.daily_rate_minor,
    v_days,
    /*
     * WP5A. The quoted total is still the TIME part of the hire and nothing
     * else -- a starting charge where the vehicle is priced on one, days at a
     * rate where it is not. The distance is deliberately absent: nobody knows
     * how far a stranger will drive, and inventing a figure would publish a
     * total that is not the price. The caller discloses the rate and the
     * allowance beside it instead.
     */
    case when v.pricing_model in ('base_distance', 'base_included')
      then v.base_charge_minor
      else v.daily_rate_minor * v_days
    end,
    free.id is not null,
    v.pricing_model,
    v.base_charge_minor,
    v.distance_rate_minor,
    v.included_distance,
    -- The agency's own unit. Not sensitive, and without it the page would
    -- have to print a rate with no unit attached to it.
    coalesce(
      (select s.distance_unit from public.organization_settings s
        where s.organization_id = p_organization_id), 'km')
  from public.vehicles v
  left join app.vehicles_free_between(p_organization_id, p_from, p_to) as free(id)
    on free.id = v.id
  where v.organization_id = p_organization_id
    and v.public_booking_enabled
    and v.archived_at is null
  order by v.make, v.model, v.id;
end;
$function$
;

revoke all on function app.public_booking_vehicles(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function app.public_booking_vehicles(uuid, timestamptz, timestamptz)
  to service_role;

do $verify$
begin
  -- The whole point of the projection: nothing public may call it directly.
  if has_function_privilege('anon',
       'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') then
    raise exception 'WP5A: anon can execute app.public_booking_vehicles.';
  end if;
  if has_function_privilege('authenticated',
       'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') then
    raise exception 'WP5A: authenticated can execute app.public_booking_vehicles.';
  end if;
  if not has_function_privilege('service_role',
       'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') then
    raise exception 'WP5A: service_role lost execute on app.public_booking_vehicles.';
  end if;

  -- It must still refuse to name anything the public may not see.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'public_booking_vehicles'
       and p.prosrc ~* '(registration_plate|vin|odometer|acquisition_price_minor)'
  ) then
    raise exception 'WP5A: the booking projection names a private column.';
  end if;
end
$verify$;
