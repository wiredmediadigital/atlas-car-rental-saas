-- Public booking reaches its database functions through the exposed schema
--
-- THE DEFECT, measured on staging rather than guessed. Every request to the
-- deployed `public-booking` function answered HTTP 503, including a request
-- for a slug that does not exist, which should have been a 404. The 503 comes
-- from `serveBooking`'s handler when `findAgency` THROWS, and it throws before
-- any slug is resolved. PostgREST says why:
--
--     PGRST106  Invalid schema: app
--     hint:     Only the following schemas are exposed: public
--
-- The Edge Function calls `service.schema('app').rpc(...)` for all five of its
-- database operations. `app` is a PRIVATE schema and is deliberately NOT
-- exposed to PostgREST, so none of those calls can resolve.
--
-- WHY THE SCHEMA IS NOT SIMPLY EXPOSED. 68 functions in `app` are granted to
-- `authenticated` -- `assign_invoice_number`, `allocate_rental_assignment_
-- sequence`, `complete_rental_assignment` and the rest. They are internal
-- primitives meant to run inside a guarded transaction, not as endpoints.
-- Exposing the schema would turn every one of them into a directly callable
-- API route for any signed-in user. That is a security boundary, and it is not
-- moved to fix a booking page.
--
-- WHAT THIS DOES INSTEAD. Five thin wrappers in `public`, which is exposed,
-- each delegating to its `app` counterpart. This is the pattern the codebase
-- already uses: `public.fleet_status_counts` and `public.vehicles_import_batch`
-- are public entry points over `app` internals.
--
-- INVOKER RIGHTS, NOT DEFINER. The wrappers carry no privilege of their own.
-- `service_role` already holds EXECUTE on each `app` function, and the inner
-- functions are themselves SECURITY DEFINER where they need to be, so a plain
-- invoker-rights wrapper is enough. The existing grants stay the only gate:
-- anon and authenticated are refused here exactly as they are refused there,
-- and a wrapper cannot become a way around a boundary it does not hold.
--
-- NOTHING ABOUT THE `app` FUNCTIONS CHANGES. No signature, no body, no grant.
-- The projection's column list, its tenant isolation, its opt-in rules, its
-- availability and pricing and its exclusion of registration plates, VINs,
-- odometers, acquisition figures and notes are all exactly as 20261227100000
-- left them.

set search_path = public, extensions, pg_temp;

-- ------------------------------------------------------------- the agency --

create or replace function public.public_booking_agency(p_slug text)
returns table (
  organization_id uuid,
  name text,
  logo_path text,
  phone text,
  time_zone text,
  default_currency public.currency_code,
  accepts_requests boolean
)
language sql
stable
set search_path = ''
as $$
  select * from app.public_booking_agency(p_slug);
$$;

comment on function public.public_booking_agency(text) is
  'Public entry point for app.public_booking_agency. Exists because the Edge Function reaches PostgREST, which exposes only the public schema. Carries no privilege of its own: service_role holds execute here and on the function it calls, and anon and authenticated hold neither.';

-- ----------------------------------------------------------- the vehicles --

create or replace function public.public_booking_vehicles(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  vehicle_id uuid,
  make text,
  model text,
  model_year smallint,
  category text,
  transmission public.transmission_type,
  fuel_type public.fuel_type,
  seats smallint,
  doors smallint,
  image_path text,
  currency public.currency_code,
  daily_rate_minor bigint,
  billable_days integer,
  quoted_total_minor bigint,
  is_available boolean,
  pricing_model public.rental_pricing_model,
  base_charge_minor bigint,
  distance_rate_minor bigint,
  included_distance integer,
  distance_unit text,
  body_type public.body_type,
  drivetrain public.drivetrain,
  luggage_capacity smallint,
  vehicle_equipment public.vehicle_equipment[]
)
language sql
stable
set search_path = ''
as $$
  select * from app.public_booking_vehicles(p_organization_id, p_from, p_to);
$$;

comment on function public.public_booking_vehicles(uuid, timestamptz, timestamptz) is
  'Public entry point for app.public_booking_vehicles. The projection is unchanged: twenty-four customer-facing columns, and still no registration plate, VIN, odometer, acquisition figure, maintenance record or note.';

-- ------------------------------------------------------- taking requests --

create or replace function public.public_booking_is_open(p_organization_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.public_booking_is_open(p_organization_id);
$$;

comment on function public.public_booking_is_open(uuid) is
  'Public entry point for app.public_booking_is_open.';

-- -------------------------------------------------------------- the lead --

create or replace function public.public_booking_create_lead(
  p_organization_id uuid,
  p_vehicle_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_full_name text,
  p_email text,
  p_phone text default null,
  p_note text default null,
  p_estimated_distance integer default null
)
returns table (lead_id uuid, reference text, created boolean)
language sql
volatile
set search_path = ''
as $$
  select * from app.public_booking_create_lead(
    p_organization_id, p_vehicle_id, p_from, p_to,
    p_full_name, p_email, p_phone, p_note, p_estimated_distance
  );
$$;

comment on function public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer) is
  'Public entry point for app.public_booking_create_lead. The idempotency, rate limiting and validation all remain in the function it calls.';

-- ------------------------------------------------------------ the notice --

create or replace function public.public_booking_lead_notice(p_lead_id uuid)
returns table (
  reference text,
  vehicle_label text,
  starts_at timestamptz,
  ends_at timestamptz,
  currency public.currency_code,
  quoted_total_minor bigint,
  renter_name text,
  renter_email text,
  agency_name text,
  agency_phone text,
  agency_email text,
  time_zone text,
  recipients text[],
  recent_requests integer
)
language sql
stable
set search_path = ''
as $$
  select * from app.public_booking_lead_notice(p_lead_id);
$$;

comment on function public.public_booking_lead_notice(uuid) is
  'Public entry point for app.public_booking_lead_notice. Carries renter and recipient addresses, so it is service_role only, exactly like the function it calls.';

-- ------------------------------------------------------------ the boundary --

revoke all on function public.public_booking_agency(text) from public, anon, authenticated;
revoke all on function public.public_booking_vehicles(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.public_booking_is_open(uuid) from public, anon, authenticated;
revoke all on function public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.public_booking_lead_notice(uuid) from public, anon, authenticated;

grant execute on function public.public_booking_agency(text) to service_role;
grant execute on function public.public_booking_vehicles(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.public_booking_is_open(uuid) to service_role;
grant execute on function public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer) to service_role;
grant execute on function public.public_booking_lead_notice(uuid) to service_role;

/*
 * The assertion that matters.
 *
 * These five now sit in the schema PostgREST exposes. If any of them were
 * callable by anon or authenticated, the whole public surface would widen --
 * `public_booking_lead_notice` alone carries renter and recipient email
 * addresses. The migration refuses to apply unless every one of them is
 * service_role only, and unless none of them lost execute for service_role,
 * which would leave booking just as broken as it was.
 */
do $verify$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.public_booking_agency(text)',
    'public.public_booking_vehicles(uuid, timestamptz, timestamptz)',
    'public.public_booking_is_open(uuid)',
    'public.public_booking_create_lead(uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer)',
    'public.public_booking_lead_notice(uuid)'
  ]
  loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception 'Public booking wrapper: anon can execute %.', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception 'Public booking wrapper: authenticated can execute %.', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception 'Public booking wrapper: service_role cannot execute %.', v_fn;
    end if;
  end loop;

  -- The private schema stays private. If this ever fails, the wrappers are
  -- pointless and the boundary has moved without anybody deciding to move it.
  if exists (
    select 1 from pg_namespace n
     where n.nspname = 'app'
       and has_schema_privilege('anon', n.nspname, 'USAGE')
  ) then
    raise exception 'Public booking wrapper: anon has USAGE on the app schema.';
  end if;
end
$verify$;
