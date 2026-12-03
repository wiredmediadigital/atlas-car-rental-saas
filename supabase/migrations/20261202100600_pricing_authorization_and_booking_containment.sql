-- =============================================================================
-- WP5A - pricing authorization and public booking containment
--
-- Written in response to the section 5 and section 6 gates of the staging
-- deployment authorization, after testing rather than reasoning. Three things
-- were found and none of them is theoretical.
--
-- 1. THE AGREED SNAPSHOT HAD NO SHAPE RULE.
--
--    `vehicles_pricing_model_shape` stops a VEHICLE being configured as a
--    contradiction. The rental carried no equivalent, and the rental is
--    written by the browser through PostgREST -- there is no create RPC in
--    Pevvy. A staff member could therefore agree a contract that says `daily`
--    while carrying a distance rate, or `base_distance` while also carrying a
--    daily rate. Neither would charge wrongly today, because the posting
--    trigger reads the model first; both would be a contract that means two
--    things at once, and the second is what `rental_reprice` then reads.
--
--    This does NOT narrow the negotiated rate. Staff may still agree any
--    figure they are permitted to agree. What they may no longer do is agree
--    a set of figures that contradict each other.
--
-- 2. REPRICING A STARTING-CHARGE RENTAL ZEROED ITS HIRE.
--
--    `rental_reprice` restates the hire as `daily_rate_minor * days`. A
--    vehicle priced on a starting charge has a daily rate of zero, because the
--    shape constraint requires it. So repricing one of its rentals wrote a
--    hire of NOTHING and relabelled it "2 day hire": a 2500 contract became
--    free, silently, through an ordinary supported action.
--
--    Measured, not inferred: 2500 before, 0 after.
--
-- 3. A USAGE-PRICED VEHICLE COULD BE PUBLISHED TO THE BOOKING PAGE.
--
--    The public-booking Edge Function has not been updated and renders a
--    per-day rate and a total. A van hired on a starting charge has a daily
--    rate of zero, so the page advertised a zero day rate and a total that is
--    only the starting charge -- a free van, and a price that is not the
--    price. A frontend block would not have held: a manager holds UPDATE on
--    `public.vehicles` and can set the flag through PostgREST directly, which
--    was confirmed by doing it.
--
--    The containment is a constraint, so there is no bypass. It is scoped to
--    exactly the incompatible path: a usage-priced vehicle may not be
--    published, and a published vehicle may not switch to a usage model.
--    Daily-priced vehicles are untouched and keep their existing behaviour.
--
--    LIFTING THIS IS THE WP5A PUBLIC BOOKING DEPENDENCY. When the
--    public-booking Edge Function is updated and deployed under its own
--    authorization, this constraint is what gets dropped.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. An agreed contract may not contradict itself
-- -----------------------------------------------------------------------------

alter table public.rentals
  drop constraint if exists rentals_pricing_model_shape;

alter table public.rentals
  add constraint rentals_pricing_model_shape check (
    case pricing_model
      when 'daily' then
        base_charge_minor = 0 and distance_rate_minor = 0 and included_distance = 0
      when 'base_distance' then
        daily_rate_minor = 0 and included_distance = 0
      when 'daily_distance' then
        base_charge_minor = 0 and included_distance = 0
      when 'daily_included' then
        base_charge_minor = 0
      when 'base_included' then
        daily_rate_minor = 0
    end
  );

comment on constraint rentals_pricing_model_shape on public.rentals is
  'The agreed terms must mean one thing. Mirrors vehicles_pricing_model_shape, and matters more here because the rental is written by the browser through PostgREST rather than by a function.';

-- -----------------------------------------------------------------------------
-- 2. The unit belongs to the agency, not to the caller
--
-- `distance_unit` was accepted from whatever the client sent, so a contract
-- could claim miles in an agency that works in kilometres. Nothing converts
-- between them anywhere in Pevvy -- deliberately -- so a wrong unit is not a
-- wrong number, it is a wrong sentence on a contract and on an agreement.
--
-- Set rather than refused: the client has no business stating it at all, and
-- an agency that changes its unit later must not retro-label signed contracts,
-- which is why the rental keeps a snapshot of it.
-- -----------------------------------------------------------------------------

create or replace function app.set_rental_distance_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  select coalesce(s.distance_unit, 'km') into new.distance_unit
    from public.organization_settings s
   where s.organization_id = new.organization_id;

  if new.distance_unit is null then
    new.distance_unit := 'km';
  end if;

  return new;
end;
$fn$;

revoke all on function app.set_rental_distance_unit() from public, anon, authenticated;

comment on function app.set_rental_distance_unit() is
  'Stamps a new rental with the agency own distance unit. The caller does not get to say what a kilometre is.';

drop trigger if exists rentals_set_distance_unit on public.rentals;
create trigger rentals_set_distance_unit
  before insert on public.rentals
  for each row execute function app.set_rental_distance_unit();

-- -----------------------------------------------------------------------------
-- 3. A usage-priced vehicle cannot reach the public booking page
-- -----------------------------------------------------------------------------

alter table public.vehicles
  drop constraint if exists vehicles_public_booking_daily_only;

alter table public.vehicles
  add constraint vehicles_public_booking_daily_only check (
    not public_booking_enabled or pricing_model = 'daily'
  );

comment on constraint vehicles_public_booking_daily_only on public.vehicles is
  'Containment, not a rule about pricing: the public booking page renders a per-day rate and a total, which is a false statement for a vehicle hired on a starting charge or by distance. Drop this constraint when the public-booking Edge Function is updated and deployed.';

-- -----------------------------------------------------------------------------
-- 4. Repricing reads the model, like everything else does
--
-- Reconstructed from the live definition rather than from a migration file.
-- Everything outside the two marked blocks is byte-identical to the deployed
-- body.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.rental_reprice(p_rental_id uuid)
 RETURNS rentals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_rental     public.rentals;
  v_before     public.rentals;
  v_vehicle    public.vehicles;
  v_total_days integer;
  v_extra_days integer;
  v_days       integer;
  v_amount     bigint;
  v_line       public.rental_line_items;
  v_after      public.rental_line_items;
  v_finalized  boolean;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  perform app.billing_require_write(v_rental.organization_id);

  if v_rental.status not in ('draft', 'reserved') then
    raise exception 'Only a draft or a confirmed reservation can be repriced.'
      using errcode = '23514';
  end if;

  select * into v_vehicle from public.vehicles where id = v_rental.vehicle_id;
  if v_vehicle.id is null then
    raise exception 'That vehicle is no longer in the fleet.' using errcode = 'P0002';
  end if;
  if v_vehicle.currency <> v_rental.currency then
    raise exception 'That vehicle is priced in %, and this rental is in %.',
      v_vehicle.currency, v_rental.currency using errcode = '23514';
  end if;

  -- Asked before the hire moves, because afterwards a draft that was confirmed
  -- in the same transaction would answer differently.
  v_before    := v_rental;
  v_finalized := app.rental_is_finalized(p_rental_id);

  v_total_days := coalesce(
    nullif(v_rental.billable_days, 0),
    public.rental_billable_days(v_rental.starts_at, v_rental.ends_at));

  select * into v_line from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'base_rental'
   order by l.sort_order, l.created_at limit 1;

  select coalesce(sum(l.quantity), 0)::integer into v_extra_days
    from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'base_rental'
     and (v_line.id is null or l.id <> v_line.id);

  v_days := v_total_days - v_extra_days;

  if v_days <= 0 then
    raise exception
      'The extensions on this booking already cover % of its % days. Adjust the charges by hand.',
      v_extra_days, v_total_days using errcode = '23514';
  end if;

  /*
   * WP5A. Repricing restates the hire from the vehicle's CURRENT price list,
   * and until now it did so as `daily_rate_minor * days` whatever the vehicle
   * was hired on. A vehicle priced on a starting charge has a daily rate of
   * zero -- the shape constraint requires it -- so repricing one of its
   * rentals multiplied zero by the days and wrote a hire of NOTHING, relabelled
   * "2 day hire". The customer's $25 contract silently became free.
   *
   * The model decides the arithmetic, exactly as it does everywhere else.
   */
  if v_vehicle.pricing_model in ('base_distance', 'base_included') then
    v_amount := v_vehicle.base_charge_minor;
  else
    v_amount := v_vehicle.daily_rate_minor * v_days;
  end if;

  if v_line.id is not null then
    if v_vehicle.pricing_model in ('base_distance', 'base_included') then
      update public.rental_line_items
         set description = 'Starting charge',
             quantity = 1,
             unit_amount_minor = v_amount,
             amount_minor = v_amount
       where id = v_line.id
      returning * into v_after;
    else
      update public.rental_line_items
         set description = v_days || ' day hire',
             quantity = v_days,
             unit_amount_minor = v_vehicle.daily_rate_minor,
             amount_minor = v_amount
       where id = v_line.id
      returning * into v_after;
    end if;
  else
    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity,
      unit_amount_minor, amount_minor, currency, sort_order, created_by)
    values (
      v_rental.organization_id, p_rental_id, 'base_rental',
      case when v_vehicle.pricing_model in ('base_distance', 'base_included')
        then 'Starting charge' else v_days || ' day hire' end,
      case when v_vehicle.pricing_model in ('base_distance', 'base_included')
        then 1 else v_days end,
      case when v_vehicle.pricing_model in ('base_distance', 'base_included')
        then v_amount else v_vehicle.daily_rate_minor end,
      v_amount, v_rental.currency, 0, (select auth.uid()))
    returning * into v_after;
  end if;

  /*
   * Repricing is the one place an agreed snapshot is deliberately restated,
   * and it records an amendment for it. Restating the hire without restating
   * the terms it was derived from would leave a contract whose distance rate
   * belongs to a vehicle it is no longer priced on.
   */
  update public.rentals
     set daily_rate_minor   = v_vehicle.daily_rate_minor,
         pricing_model      = v_vehicle.pricing_model,
         base_charge_minor  = v_vehicle.base_charge_minor,
         distance_rate_minor = v_vehicle.distance_rate_minor,
         included_distance  = v_vehicle.included_distance
   where id = p_rental_id;

  select * into v_rental from public.rentals where id = p_rental_id;

  /*
   * A draft is still being written and records no amendment history, which is
   * the existing business rule and is left alone. A confirmed reservation is
   * past the finalization boundary, and this is precisely the case that had no
   * history before: no contract need exist for the previous hire to survive.
   */
  if v_finalized and v_after.id is not null then
    perform app.record_rental_pricing_amendment(
      v_before, v_line, v_rental, v_after, 'reprice'::public.rental_amendment_kind, null);
  end if;

  return v_rental;
end;
$function$
;


-- -----------------------------------------------------------------------------
-- 5. The migration checks its own work
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  if exists (select 1 from public.rentals
              where not (case pricing_model
                when 'daily' then base_charge_minor = 0 and distance_rate_minor = 0 and included_distance = 0
                when 'base_distance' then daily_rate_minor = 0 and included_distance = 0
                when 'daily_distance' then base_charge_minor = 0 and included_distance = 0
                when 'daily_included' then base_charge_minor = 0
                when 'base_included' then daily_rate_minor = 0 end)) then
    raise exception 'WP5A: an existing rental does not satisfy the agreed-terms shape.';
  end if;

  if exists (select 1 from public.vehicles
              where public_booking_enabled and pricing_model <> 'daily') then
    raise exception 'WP5A: a usage-priced vehicle is already published to public booking.';
  end if;

  select exists (
    select 1 from pg_constraint
     where conrelid = 'public.vehicles'::regclass
       and conname = 'vehicles_public_booking_daily_only'
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the public booking containment constraint is missing.';
  end if;

  select exists (
    select 1 from pg_constraint
     where conrelid = 'public.rentals'::regclass
       and conname = 'rentals_pricing_model_shape'
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the agreed-terms shape constraint is missing.';
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'set_rental_distance_unit'
       and has_function_privilege('anon', p.oid, 'EXECUTE')
  ) then
    raise exception 'WP5A: anon can execute app.set_rental_distance_unit.';
  end if;
end
$verify$;
