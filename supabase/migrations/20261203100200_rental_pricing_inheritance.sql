-- =============================================================================
-- WP5A — the agreed terms are the vehicle's, unless a manager says otherwise
--
-- TWO FAULTS, ONE CAUSE. Both were found while reproducing a reservation the
-- owner could not confirm.
--
-- 1. THE BOOKING THAT COULD NOT BE SAVED. The wizard held the five pricing
--    figures as five independent pieces of state. Changing the chosen vehicle
--    reloaded the ones that belong to the pricing model, and left the day rate
--    behind. Switching from a car hired by the day to a van hired on a starting
--    charge therefore submitted a starting-charge contract still carrying the
--    car's day rate -- and `rentals_pricing_model_shape` refused it, correctly,
--    with a message about figures that do not go together and no field on the
--    screen to correct. The desk could not get past it.
--
-- 2. THE BOOKING THAT SAVED AT THE WRONG PRICE. The same switch between two
--    vehicles on the SAME model reloaded nothing at all, because the reload
--    was conditioned on the model changing. The second vehicle was booked at
--    the first vehicle's rates, with no error anywhere, which is the worse of
--    the two by a distance.
--
-- The interface is corrected in the same change. This is the half that holds
-- whatever the interface does, because the rental is written straight to the
-- table through PostgREST: a client is one `fetch` away from either mistake,
-- and the next client to be written will not have read the first one's code.
--
-- WHAT THIS ADDS.
--
--   * NORMALISATION. The pricing model decides which figures mean anything; a
--     figure belonging to another model is set to zero on the way in. The
--     shape constraint has always refused those rows. Refusing is right when
--     somebody states a contradiction, but a client that simply forgot to
--     clear a field is not stating anything -- it is sending noise, and the
--     contract is what the model says it is.
--
--   * AUTHORIZATION, AT INSERT. `app.guard_rental_pricing_inputs` has always
--     governed changes to a committed rental's pricing. Nothing governed the
--     rates a rental was BORN with: any staff member could create a rental for
--     a $75-a-day vehicle at one cent a day, through PostgREST, in one request.
--     Negotiating a rate away from the vehicle's price list is now a manager's
--     decision, enforced where the row is written rather than by a disabled
--     button.
--
-- WHAT THIS DELIBERATELY DOES NOT DO. It does not touch the existing update
-- guards, the reprice function, the amendment history, or the roles of any
-- existing permission. Booking at the vehicle's own price list -- which is
-- what the desk does all day -- is unchanged and still staff work.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The pricing contract, as the database states it
--
-- Deliberately a function of its own rather than five lines inlined in a
-- trigger: the shape constraint, the normaliser and the browser all have to
-- agree about which fields a model uses, and three copies of that list is how
-- they stop agreeing.
-- -----------------------------------------------------------------------------

create or replace function app.normalised_rental_pricing(
  p_model public.rental_pricing_model,
  p_daily_rate_minor bigint,
  p_base_charge_minor bigint,
  p_distance_rate_minor bigint,
  p_included_distance integer
)
returns table (
  daily_rate_minor bigint,
  base_charge_minor bigint,
  distance_rate_minor bigint,
  included_distance integer
)
language sql
immutable
set search_path = ''
as $fn$
  select
    case when p_model in ('daily', 'daily_distance', 'daily_included')
         then greatest(coalesce(p_daily_rate_minor, 0), 0) else 0 end,
    case when p_model in ('base_distance', 'base_included')
         then greatest(coalesce(p_base_charge_minor, 0), 0) else 0 end,
    case when p_model <> 'daily'
         then greatest(coalesce(p_distance_rate_minor, 0), 0) else 0 end,
    case when p_model in ('daily_included', 'base_included')
         then greatest(coalesce(p_included_distance, 0), 0) else 0 end
$fn$;

comment on function app.normalised_rental_pricing(
  public.rental_pricing_model, bigint, bigint, bigint, integer) is
  'The pricing contract in one place: which of the five figures a model uses, and zero for the rest. The shape constraints, the insert normaliser and the browser all read this same list.';

/*
 * REVOKE FIRST. Supabase's default privileges grant EXECUTE on a new function
 * to public, which is anon as well -- and the permission matrix asserts that
 * anon can execute nothing in the private schema. Granting adds the two roles
 * that need it; it is the revoke that takes the rest away.
 */
revoke all on function app.normalised_rental_pricing(
  public.rental_pricing_model, bigint, bigint, bigint, integer) from public, anon;

grant execute on function app.normalised_rental_pricing(
  public.rental_pricing_model, bigint, bigint, bigint, integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Normalise, then authorize, on the way in
--
-- One trigger rather than two, and in this order deliberately. Authorizing
-- first would read a stale figure the client never meant to send -- the very
-- fault this fixes -- as a negotiated rate, and refuse an ordinary booking for
-- a staff member who had negotiated nothing.
-- -----------------------------------------------------------------------------

create or replace function app.set_rental_pricing_terms()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_owner    text;
  v_norm     record;
  v_vehicle  public.vehicles;
  v_offered  record;
begin
  select n.* into v_norm
    from app.normalised_rental_pricing(
           new.pricing_model, new.daily_rate_minor, new.base_charge_minor,
           new.distance_rate_minor, new.included_distance) n;

  new.daily_rate_minor    := v_norm.daily_rate_minor;
  new.base_charge_minor   := v_norm.base_charge_minor;
  new.distance_rate_minor := v_norm.distance_rate_minor;
  new.included_distance   := v_norm.included_distance;

  select pg_catalog.pg_get_userbyid(c.relowner) into v_owner
    from pg_catalog.pg_class c
   where c.oid = 'public.rentals'::regclass;

  /*
   * An authorized function, running as the table owner: converting a booking
   * request, restoring an agency, seeding a demo fleet. Each has already
   * decided what the terms are, and each is a function somebody reviewed.
   */
  if current_user = v_owner then
    return new;
  end if;

  select * into v_vehicle from public.vehicles v where v.id = new.vehicle_id;
  -- No vehicle is the foreign key's refusal to make, not this trigger's.
  if v_vehicle.id is null then
    return new;
  end if;

  select n.* into v_offered
    from app.normalised_rental_pricing(
           v_vehicle.pricing_model, v_vehicle.daily_rate_minor, v_vehicle.base_charge_minor,
           v_vehicle.distance_rate_minor, v_vehicle.included_distance) n;

  if new.pricing_model          is distinct from v_vehicle.pricing_model
     or new.daily_rate_minor    is distinct from v_offered.daily_rate_minor
     or new.base_charge_minor   is distinct from v_offered.base_charge_minor
     or new.distance_rate_minor is distinct from v_offered.distance_rate_minor
     or new.included_distance   is distinct from v_offered.included_distance then
    if not app.has_min_role(new.organization_id, 'manager'::public.org_role) then
      raise exception
        'This rental is priced differently from the vehicle, and only a manager may agree that.'
        using errcode = '42501',
              hint = 'Book at the vehicle''s own pricing, or ask a manager to agree the rate.';
    end if;
  end if;

  return new;
end;
$fn$;

revoke all on function app.set_rental_pricing_terms() from public, anon, authenticated;

comment on function app.set_rental_pricing_terms() is
  'Normalises a new rental''s pricing to the shape its model allows, then requires a manager when the agreed terms are not the vehicle''s own. Both halves exist because the rental is written straight to the table by the browser: before this, a stale day rate from a previously chosen vehicle made a booking unsaveable, and any staff member could book a vehicle at a rate they invented.';

drop trigger if exists rentals_set_pricing_terms on public.rentals;
create trigger rentals_set_pricing_terms
  before insert on public.rentals
  for each row execute function app.set_rental_pricing_terms();

-- -----------------------------------------------------------------------------
-- 3. The migration checks its own work
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  select exists (
    select 1 from pg_trigger
     where tgrelid = 'public.rentals'::regclass
       and tgname = 'rentals_set_pricing_terms'
       and not tgisinternal
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the pricing-terms trigger is not installed.';
  end if;

  -- The normaliser agrees with the shape constraint on every model.
  perform 1
    from (values
      ('daily'::public.rental_pricing_model, 2400::bigint, 2500::bigint, 195::bigint, 100),
      ('base_distance', 2400, 2500, 195, 100),
      ('daily_distance', 2400, 2500, 195, 100),
      ('daily_included', 2400, 2500, 195, 100),
      ('base_included', 2400, 2500, 195, 100)
    ) as t(model, daily, base, distance, included)
   cross join lateral app.normalised_rental_pricing(t.model, t.daily, t.base, t.distance, t.included) n
   where not (
     case t.model
       when 'daily' then
         n.base_charge_minor = 0 and n.distance_rate_minor = 0 and n.included_distance = 0
       when 'base_distance' then
         n.daily_rate_minor = 0 and n.included_distance = 0
       when 'daily_distance' then
         n.base_charge_minor = 0 and n.included_distance = 0
       when 'daily_included' then
         n.base_charge_minor = 0
       when 'base_included' then
         n.daily_rate_minor = 0
     end
   );

  if found then
    raise exception 'WP5A: the normaliser and the shape constraint disagree.';
  end if;
end;
$verify$;
