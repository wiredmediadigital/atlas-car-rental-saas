-- =============================================================================
-- Vehicle specifications and equipment
--
-- Four facts about a car that an agency has always known and this product has
-- never been able to record: what shape of body it is, which wheels it drives,
-- how many bags fit in it, and what is fitted to it.
--
-- WHAT THIS IS NOT. None of this is priced, charged or invoiced. Equipment is
-- what is BOLTED TO THE CAR -- built-in navigation, installed parking sensors --
-- and it travels with the vehicle at no charge because it cannot be removed
-- from it. A portable satnav or a child seat handed over at the counter is an
-- optional product with a price, lives in the DR-D tables, and is deliberately
-- untouched here. Nothing in this migration adds a charge, a rate, a tax
-- identity or a line item, and nothing reads one.
--
-- `category` IS LEFT EXACTLY AS IT IS. It is free text an agency uses for its
-- commercial class -- "Economy", "Premium" -- and the hint beside it has always
-- also suggested body types, which is how one column came to mean two things.
-- `body_type` is the structured half; `category` keeps the commercial half, its
-- column, its constraint and its place in the public projection unchanged. No
-- value is migrated, parsed or guessed out of it: a body type nobody recorded
-- stays unrecorded, because a plausible guess from "SUV-ish" is the kind of
-- thing that gets quoted to a customer.
--
-- NOTHING IS INFERRED FROM MAKE OR MODEL, anywhere, ever. A Clio is not
-- assumed to be a hatchback.
--
-- WHY AN ENUM ARRAY FOR EQUIPMENT. Seventeen fixed features with stable
-- identifiers, chosen from a list nobody types into. An enum array is
-- constrained by the type system rather than by a check constraint, filters
-- with `@>` and `&&` against a GIN index, and is one `alter type ... add value`
-- away from an eighteenth feature. A junction table would buy per-row
-- provenance nobody asked for and cost a join on every fleet read; a
-- definitions table would make an agency administer a vocabulary the product
-- ships. Neither is built.
--
-- THE THREE SCALARS ARE NULLABLE and an absent one means UNRECORDED. The
-- equipment array cannot express that distinction -- see the comment on the
-- column -- and the interface says "No equipment recorded" rather than
-- claiming a car has none.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- ---------------------------------------------------------------- the types --

/*
 * Guarded exactly as 20260813090000 guards `fuel_type` and `transmission_type`:
 * `create type` has no `if not exists`, and these migrations are replayed from
 * nothing on every database test run.
 */
do $types$
begin
  if not exists (select 1 from pg_type where typname = 'body_type' and typnamespace = 'public'::regnamespace) then
    create type public.body_type as enum (
      'hatchback', 'saloon', 'estate', 'suv', 'coupe',
      'convertible', 'mpv', 'van', 'pickup'
    );
  end if;

  /*
   * Four values and no more, because these four are what a drivetrain IS.
   * `4wd` and `awd` are kept apart on purpose: a selectable part-time system
   * and a permanent one are different vehicles to hire out in snow, and an
   * agency that distinguishes them on its own forms should not have to stop.
   */
  if not exists (select 1 from pg_type where typname = 'drivetrain' and typnamespace = 'public'::regnamespace) then
    create type public.drivetrain as enum ('fwd', 'rwd', 'awd', '4wd');
  end if;

  /*
   * The seventeen, in their three groups. The grouping is presentation and
   * lives in `src/features/vehicles/equipment.ts`; the order here is simply
   * the order they were introduced in, and nothing reads it.
   */
  if not exists (select 1 from pg_type where typname = 'vehicle_equipment' and typnamespace = 'public'::regnamespace) then
    create type public.vehicle_equipment as enum (
      'air_conditioning',
      'climate_control',
      'heated_seats',
      'keyless_entry',
      'push_button_start',
      'sunroof',
      'bluetooth',
      'apple_carplay',
      'android_auto',
      'usb_charging',
      'built_in_navigation',
      'cruise_control',
      'adaptive_cruise_control',
      'reversing_camera',
      'parking_sensors',
      'blind_spot_monitoring',
      'lane_departure_warning'
    );
  end if;
end
$types$;

-- -------------------------------------------------------------- the columns --

alter table public.vehicles
  add column if not exists body_type public.body_type,
  add column if not exists drivetrain public.drivetrain,
  add column if not exists luggage_capacity smallint,
  add column if not exists vehicle_equipment public.vehicle_equipment[] not null default '{}';

/*
 * A number of bags, and nought is a real answer: a two-seater with no boot is
 * a vehicle an agency hires out and should be able to describe. The ceiling
 * matches the one `seats` carries, which is a sanity bound rather than a claim
 * about minibuses.
 */
do $checks$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'vehicles_luggage_capacity_sane'
  ) then
    alter table public.vehicles
      add constraint vehicles_luggage_capacity_sane
      check (luggage_capacity is null or luggage_capacity between 0 and 99);
  end if;
end
$checks$;

comment on column public.vehicles.body_type is
  'The structured body shape. `category` remains the agency''s own commercial class and is not derived from this, nor this from it.';

comment on column public.vehicles.drivetrain is
  'Which wheels are driven. Null means unrecorded; it is never inferred from the make or the model.';

comment on column public.vehicles.luggage_capacity is
  'How many bags fit, as a count. Null is unrecorded; 0 is a vehicle with no luggage space, which is a different and equally real answer.';

comment on column public.vehicles.vehicle_equipment is
  'What is fitted to this vehicle, from a fixed list. NOT CHARGEABLE: equipment is installed on the car and travels with it; a rented satnav or child seat is an optional product and lives elsewhere. An empty array cannot be told apart from "nobody has recorded any", and no screen presents it as a confirmed absence.';

/*
 * The index the equipment filter runs on. `array_ops` is the default GIN
 * opclass for any array whose element type has btree equality, which an enum
 * does, so `vehicle_equipment @> '{bluetooth}'` is an index scan rather than a
 * sequential read of the fleet.
 */
create index if not exists vehicles_equipment_idx
  on public.vehicles using gin (vehicle_equipment);

-- ----------------------------------------------------- the fleet read model --

/*
 * `public.vehicle_fleet`, with four columns appended after `v.doors` and
 * NOTHING else touched. The body below is the view as 20261226100000 left it,
 * copied rather than retyped.
 *
 * Appending is all `create or replace view` permits and all that is wanted:
 * `public.gps_fleet` joins this view and `public.fleet_status_counts` reads it,
 * and both keep the shape they were written against.
 *
 * The staff form reads a vehicle from this view and saves the whole row back.
 * A specification column the view does not project opens its field BLANK on a
 * vehicle that has a value and writes the blank back on the next unrelated
 * save -- which is UAT-001, and is why these four columns land here in the same
 * migration that creates them rather than in a later one.
 *
 * `security_invoker` and the grants are restated rather than assumed. Losing
 * either turns a tenant-scoped read model into a leak, and a replace that
 * quietly dropped them would look like success.
 */
create or replace view public.vehicle_fleet
with (security_invoker = true) as
 SELECT v.id AS vehicle_id,
    v.organization_id,
    v.make,
    v.model,
    v.model_year,
    v.registration_plate,
    v.vin,
    v.color,
    v.category,
    v.fuel_type,
    v.transmission,
    v.seats,
    v.odometer,
    v.daily_rate_minor,
    v.currency,
    v.insurance_expires_on,
    v.inspection_expires_on,
    v.registration_expires_on,
    v.next_service_on,
    v.notes,
    v.created_at,
    v.updated_at,
    v.archived_at,
    v.status AS operational_status,
    current_rental.id AS current_rental_id,
    current_rental.reference AS current_rental_reference,
    current_rental.customer_id AS current_customer_id,
    current_rental.ends_at AS current_rental_ends_at,
    next_rental.id AS next_rental_id,
    next_rental.reference AS next_rental_reference,
    next_rental.customer_id AS next_customer_id,
    next_rental.starts_at AS next_rental_starts_at,
        CASE
            WHEN v.archived_at IS NOT NULL THEN 'unavailable'::vehicle_status
            WHEN v.status <> 'available'::vehicle_status THEN v.status
            WHEN maintenance.active_id IS NOT NULL THEN 'maintenance'::vehicle_status
            WHEN current_rental.id IS NOT NULL THEN 'rented'::vehicle_status
            WHEN next_rental.id IS NOT NULL AND next_rental.starts_at <= now() THEN 'reserved'::vehicle_status
            ELSE 'available'::vehicle_status
        END AS effective_status,
    v.archived_at IS NULL AND v.status = 'available'::vehicle_status AND maintenance.active_id IS NULL AND current_rental.id IS NULL AND (next_rental.id IS NULL OR next_rental.starts_at > now()) AS is_available_now,
    v.acquisition_method,
    v.acquired_on,
    v.acquisition_price_minor,
    v.acquisition_currency,
    v.acquisition_supplier,
    v.acquisition_notes,
    v.public_booking_enabled,
    maintenance.active_id AS maintenance_id,
    maintenance.active_reference AS maintenance_reference,
    maintenance.active_title AS maintenance_title,
    maintenance.active_start AS maintenance_scheduled_start,
    maintenance.active_expected_completion AS maintenance_expected_completion,
    maintenance.active_actual_start AS maintenance_actual_start,
    maintenance.active_overdue AS maintenance_overdue,
    maintenance.upcoming_id AS upcoming_maintenance_id,
    maintenance.upcoming_reference AS upcoming_maintenance_reference,
    maintenance.upcoming_start AS upcoming_maintenance_start,
    maintenance.upcoming_expected_completion AS upcoming_maintenance_expected_completion,
    v.off_road_reason,
    v.off_road_at,
    v.status = 'maintenance'::vehicle_status AS legacy_maintenance_restriction,
    v.status = 'unavailable'::vehicle_status AS off_road_restriction,
    maintenance.open_count AS open_maintenance_count,
    v.pricing_model,
    v.base_charge_minor,
    v.distance_rate_minor,
    v.included_distance,
    v.doors,
    v.body_type,
    v.drivetrain,
    v.luggage_capacity,
    v.vehicle_equipment
   FROM vehicles v
     LEFT JOIN LATERAL ( SELECT r.id,
            r.reference,
            r.customer_id,
            r.ends_at
           FROM rentals r
          WHERE r.vehicle_id = v.id AND r.status = 'active'::rental_status
          ORDER BY (r.returned_at IS NOT NULL), r.starts_at
         LIMIT 1) current_rental ON true
     LEFT JOIN LATERAL ( SELECT r.id,
            r.reference,
            r.customer_id,
            r.starts_at
           FROM rentals r
          WHERE r.vehicle_id = v.id AND r.status = 'reserved'::rental_status AND r.ends_at > now()
          ORDER BY r.starts_at
         LIMIT 1) next_rental ON true
     LEFT JOIN LATERAL ( SELECT (array_agg(m.id ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_id,
            (array_agg(m.reference ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_reference,
            (array_agg(m.title ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_title,
            (array_agg(m.scheduled_start ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_start,
            (array_agg(m.expected_completion ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_expected_completion,
            (array_agg(m.actual_start ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_actual_start,
            bool_or(m.status = 'in_progress'::maintenance_status AND m.expected_completion IS NOT NULL AND m.expected_completion < now()) AS active_overdue,
            (array_agg(m.id ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_id,
            (array_agg(m.reference ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_reference,
            (array_agg(m.scheduled_start ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_start,
            (array_agg(m.expected_completion ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_expected_completion,
            count(*) FILTER (WHERE m.status = ANY (ARRAY['scheduled'::maintenance_status, 'in_progress'::maintenance_status])) AS open_count
           FROM maintenance_records m
          WHERE m.organization_id = v.organization_id AND m.vehicle_id = v.id) maintenance ON true;

comment on view public.vehicle_fleet is
  'The fleet read model: one row per vehicle with its status, next rental, maintenance position, its complete pricing configuration and its complete specification. The pricing columns are here rather than in a second view because two projections of the same table with different pricing fields is how a $30 vehicle produced a rental at nought; the specification columns are here because a form fed from a view that drops one writes a blank back over a real value.';

revoke all on public.vehicle_fleet from anon, authenticated;
grant select on public.vehicle_fleet to authenticated;

-- ---------------------------------------------------- the public projection --

/*
 * `app.public_booking_vehicles` gains the four specifications and nothing else.
 *
 * WHAT IS STILL ABSENT, and must stay absent: vin, registration_plate,
 * odometer, notes, every acquisition and financing column, every maintenance
 * column, every compliance date, and anything at all about a customer or a
 * rental. The four added here are facts a renter chooses between cars on; none
 * of them identifies the car, its owner, or what the agency paid for it.
 *
 * Dropped and recreated, not replaced: the return type gains four columns and
 * `create or replace` refuses that. The revoke and the grant go back exactly as
 * 20261113100300 set them and 20261202100500 restored them -- service_role
 * only, nothing for anon or authenticated -- and the DO block at the end
 * asserts that they did. A drop-and-recreate that forgot them would hand the
 * public role execute on the projection and still look like a clean migration.
 *
 * Everything outside the four appended columns is copied from 20261202100500.
 */
drop function if exists app.public_booking_vehicles(uuid, timestamptz, timestamptz);

CREATE OR REPLACE FUNCTION app.public_booking_vehicles(p_organization_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(vehicle_id uuid, make text, model text, model_year smallint, category text, transmission transmission_type, fuel_type fuel_type, seats smallint, doors smallint, image_path text, currency currency_code, daily_rate_minor bigint, billable_days integer, quoted_total_minor bigint, is_available boolean, pricing_model public.rental_pricing_model, base_charge_minor bigint, distance_rate_minor bigint, included_distance integer, distance_unit text, body_type public.body_type, drivetrain public.drivetrain, luggage_capacity smallint, vehicle_equipment public.vehicle_equipment[])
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
     *
     * EQUIPMENT ADDS NOTHING TO THIS TOTAL and must never be made to. What is
     * fitted to a car is part of the car; a renter chooses between vehicles on
     * it and is not charged for it.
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
        where s.organization_id = p_organization_id), 'km'),
    -- The specifications a renter chooses on. Facts about the car, never about
    -- the agency, the owner or the contract.
    v.body_type,
    v.drivetrain,
    v.luggage_capacity,
    v.vehicle_equipment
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
    raise exception 'Specifications: anon can execute app.public_booking_vehicles.';
  end if;
  if has_function_privilege('authenticated',
       'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') then
    raise exception 'Specifications: authenticated can execute app.public_booking_vehicles.';
  end if;
  if not has_function_privilege('service_role',
       'app.public_booking_vehicles(uuid, timestamptz, timestamptz)', 'EXECUTE') then
    raise exception 'Specifications: service_role lost execute on app.public_booking_vehicles.';
  end if;

  -- It must still refuse to name anything the public may not see.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'public_booking_vehicles'
       and p.prosrc ~* '(registration_plate|vin|odometer|acquisition_price_minor)'
  ) then
    raise exception 'Specifications: the booking projection names a private column.';
  end if;
end
$verify$;
