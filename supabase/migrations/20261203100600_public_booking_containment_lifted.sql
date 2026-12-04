-- =============================================================================
-- WP5A — the public booking containment comes off
--
-- `vehicles_public_booking_daily_only` has kept every vehicle hired on
-- anything but a daily rate off the public booking page since
-- 20261202100600. Its own comment named the condition for removing it: "Drop
-- this constraint when the public-booking Edge Function is updated and
-- deployed."
--
-- WHY THIS IS ITS OWN MIGRATION. The schema that teaches the database the
-- other four models landed in 20261203100500. Dropping the constraint there
-- would have made a usage-priced vehicle publishable the instant the schema
-- did -- before the Edge Function that carries an estimated distance was
-- deployed, and before the page that asks for one was. An agency switching a
-- van on in that window would have published a page that quotes correctly and
-- then refuses every request it receives. A deploy order that depends on
-- nobody touching a switch for ten minutes is not an order.
--
-- So this migration is applied last, after the function and the frontend are
-- deployed and the hosted behaviour has been seen. It is deliberately trivial:
-- everything it depends on is already proved somewhere else.
--
-- WHAT IT ASSERTS BEFORE IT ACTS. The three things that made the containment
-- necessary, each checked in the database rather than taken on trust:
--
--   the quote is worked out by the model, not by multiplying a day rate;
--   the conversion builds a contract carrying the vehicle's own model;
--   a lead can carry the estimated distance a Model C hire bills.
--
-- If any of them is missing this refuses, and the containment stays on. That
-- is the right failure: a vehicle nobody can request is a smaller problem
-- than a page that quotes a hire it cannot honour.
-- =============================================================================

do $guard$
declare
  v_definition text;
begin
  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'public_booking_create_lead';

  if v_definition is null then
    raise exception 'WP5A: app.public_booking_create_lead is missing.';
  end if;
  if position('p_estimated_distance' in v_definition) = 0 then
    raise exception 'WP5A: the booking lead writer does not take an estimated distance.';
  end if;
  if position('v_vehicle.base_charge_minor' in v_definition) = 0 then
    raise exception 'WP5A: the booking quote still ignores a starting charge.';
  end if;

  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'convert_booking_lead';

  if v_definition is null then
    raise exception 'WP5A: public.convert_booking_lead is missing.';
  end if;
  if position('v_vehicle.pricing_model' in v_definition) = 0 then
    raise exception 'WP5A: the conversion still prices every vehicle by the day.';
  end if;
  if position('v_lead.estimated_distance' in v_definition) = 0 then
    raise exception 'WP5A: the conversion does not carry the estimate.';
  end if;

  if not exists (
    select 1 from pg_attribute
     where attrelid = 'public.booking_leads'::regclass and attname = 'estimated_distance'
  ) then
    raise exception 'WP5A: booking_leads cannot carry an estimated distance.';
  end if;
end;
$guard$;

alter table public.vehicles
  drop constraint if exists vehicles_public_booking_daily_only;

comment on column public.vehicles.public_booking_enabled is
  'Whether this vehicle may be requested from the agency''s public booking page. Off for every new vehicle, and no longer restricted to a daily rate: the page quotes each of the five pricing models, collects an estimated distance where the model bills one, and says what the distance policy is where it does not.';

do $verify$
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.vehicles'::regclass
       and conname = 'vehicles_public_booking_daily_only'
  ) then
    raise exception 'WP5A: the containment is still in force.';
  end if;
end;
$verify$;
