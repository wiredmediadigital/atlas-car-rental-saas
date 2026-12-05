-- =============================================================================
-- 20261205100200_published_vehicle_needs_a_price.sql
--
-- A vehicle on the public booking page must have a price.
--
-- WHY NOW. `app.public_booking_vehicles` quotes a figure for every published
-- vehicle: the starting charge where the vehicle is priced on one, and
-- `daily_rate_minor * days` where it is not. A vehicle published with nothing
-- in the field its own arrangement quotes from is therefore advertised to
-- strangers, on the agency's own domain, at nought — and a request arriving
-- against that quote is a lead the agency has to disappoint.
--
-- THE FIELD DEPENDS ON THE ARRANGEMENT, and the first draft of this constraint
-- got that wrong. It required `daily_rate_minor > 0` of every published
-- vehicle, which would have silently taken every historical starting-charge
-- vehicle off the booking page — a capability `20261203100600` had just
-- granted them. A rule written to stop a false price must not remove a true
-- one. It now asks for a price in whichever field the page would quote.
--
-- A rate of nought remains PERFECTLY VALID otherwise. A car being prepared,
-- one kept for the agency's own use, one between price lists: all real things
-- to record, and refusing them outright would be the product telling an agency
-- how to run its fleet. The rule is narrow on purpose — it binds only where a
-- figure becomes a public price.
--
-- NOT VALID, DELIBERATELY. The constraint is checked for every insert and
-- every update from here on, and existing rows are left exactly as they are.
-- Two reasons, and the second is the one that matters:
--
--   * A migration that refuses to apply because an agency published a car at
--     nought months ago is a deployment failure caused by someone else's data.
--   * The owner asked that incompatible records be REPORTED rather than
--     rewritten. So this counts them and says so, and changes none of them.
--
-- At the time of writing that count is nought, in both QA tenants and in
-- production. The reporting branch exists because correctness should not
-- depend on that staying true.
-- =============================================================================

set search_path = public, extensions, pg_temp;

alter table public.vehicles
  drop constraint if exists vehicles_published_needs_a_price;

alter table public.vehicles
  add constraint vehicles_published_needs_a_price
  check (
    not public_booking_enabled
    or case
         when pricing_model in ('base_distance', 'base_included') then base_charge_minor
         else daily_rate_minor
       end > 0
  )
  not valid;

comment on constraint vehicles_published_needs_a_price on public.vehicles is
  'A vehicle shown on the public booking page must carry a price above nought in the field its own arrangement quotes from: the starting charge where it has one, the daily rate otherwise. A price of nought is otherwise allowed: it means the vehicle is not for hire, not that it is free.';

-- -----------------------------------------------------------------------------
-- What is already there, counted and reported
-- -----------------------------------------------------------------------------

do $report$
declare
  v_count bigint;
begin
  select count(*) into v_count
    from public.vehicles
   where public_booking_enabled
     and archived_at is null
     and case
           when pricing_model in ('base_distance', 'base_included') then base_charge_minor
           else daily_rate_minor
         end <= 0;

  if v_count > 0 then
    raise warning
      'Pricing contract: % vehicle(s) are on a public booking page with no price. They are unchanged and will keep quoting nothing until an agency gives them one or takes them off the page.',
      v_count;
  end if;
end
$report$;

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The constraint has to bind on the way in, and has to leave an unpublished
-- vehicle at nought alone. A rule that refused both, or neither, would only be
-- discovered by an agency.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org uuid;
  v_vehicle uuid;
  v_refused boolean := false;
begin
  insert into public.organizations (name, slug, default_currency)
  values ('Published Price Check', 'published-price-20261205', 'USD')
  returning id into v_org;

  -- A vehicle not for hire, kept at nought and not published: allowed.
  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, public_booking_enabled)
  values (v_org, 'Check', 'Idle', 'PRICE-0', 'USD', 0, 0, 'daily', false)
  returning id into v_vehicle;

  -- Publishing it is refused.
  begin
    update public.vehicles set public_booking_enabled = true where id = v_vehicle;
    raise exception 'Published price: a vehicle with no rate reached the booking page.';
  exception
    when check_violation then
      v_refused := true;
  end;

  if not v_refused then
    raise exception 'Published price: the refusal did not arrive as a check violation.';
  end if;

  -- With a rate, it publishes.
  update public.vehicles
     set daily_rate_minor = 3000, public_booking_enabled = true
   where id = v_vehicle;

  if not (select public_booking_enabled from public.vehicles where id = v_vehicle) then
    raise exception 'Published price: a priced vehicle could not be published.';
  end if;

  /*
   * A historical starting-charge vehicle has no daily rate and never did. The
   * page quotes its starting charge, so it must still be publishable — this is
   * the case the first draft of the constraint would have broken.
   */
  alter table public.vehicles disable trigger vehicles_guard_withdrawn_pricing;
  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, base_charge_minor, distance_rate_minor,
     public_booking_enabled)
  values (v_org, 'Check', 'Historic', 'PRICE-1', 'USD', 0, 0, 'base_distance', 12000, 109, true)
  returning id into v_vehicle;
  alter table public.vehicles enable trigger vehicles_guard_withdrawn_pricing;

  if not (select public_booking_enabled from public.vehicles where id = v_vehicle) then
    raise exception 'Published price: a starting-charge vehicle lost its page.';
  end if;

  delete from public.vehicles where organization_id = v_org;
  delete from public.organizations where id = v_org;
end
$verify$;
