-- =============================================================================
-- WP5A — the public booking page learns the other four pricing models
--
-- THE CONTAINMENT THIS LIFTS. `vehicles_public_booking_daily_only` has kept
-- every vehicle hired on anything but a daily rate off the public page since
-- 20261202100600, and its own comment says why: the page rendered a per-day
-- rate and a total, which is a false statement about a vehicle hired on a
-- starting charge or by distance. It was the right containment and it is
-- removed here only because the three things that made it necessary are fixed.
--
-- WHAT WAS WRONG BENEATH IT, and is the reason this is a migration rather than
-- a one-line drop:
--
--   * `app.public_booking_create_lead` quoted `daily_rate_minor * days` for
--     every vehicle. For a van on a $25 starting charge that is $0 for a free
--     hire; for a truck at $1.09 a kilometre it is $0 as well.
--
--   * `public.convert_booking_lead` built the rental the same way, and never
--     set `pricing_model` at all -- so converting a request for a
--     distance-priced vehicle produced a `daily` contract with no distance
--     rate, quietly throwing the agency's usage revenue away.
--
--   * A request for a daily-rate-plus-distance hire carried no estimate, and
--     that model now bills one with the contract. A conversion would have been
--     refused at confirmation, with nothing on the lead to supply.
--
-- A LEAD NOW SNAPSHOTS THE WHOLE PRICE LIST, not just the day rate. The
-- existing snapshot exists so staff can see what the visitor was quoted and
-- be warned when it no longer matches; that argument does not hold for one
-- figure out of five.
--
-- WHAT IS STILL REFUSED. The visitor states no price and never has: every
-- figure is read from the vehicle inside the function. The estimate is the one
-- number they supply, it is a distance rather than an amount, and it is
-- bounded.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The price list the visitor was shown
-- -----------------------------------------------------------------------------

alter table public.booking_leads
  add column if not exists pricing_model public.rental_pricing_model not null default 'daily',
  add column if not exists base_charge_minor bigint not null default 0,
  add column if not exists distance_rate_minor bigint not null default 0,
  add column if not exists included_distance integer not null default 0,
  add column if not exists distance_unit text not null default 'km',
  add column if not exists estimated_distance integer;

alter table public.booking_leads
  drop constraint if exists booking_leads_pricing_shape;

/*
 * The same contract the rental carries, stated for the lead. A request that
 * could not become a rental is a request nobody can act on.
 */
alter table public.booking_leads
  add constraint booking_leads_pricing_shape check (
    base_charge_minor >= 0
    and distance_rate_minor >= 0
    and included_distance >= 0
    and (estimated_distance is null or estimated_distance between 0 and 1000000)
    and distance_unit in ('km', 'mi')
    and case pricing_model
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

comment on column public.booking_leads.estimated_distance is
  'How far the visitor said they expect to drive, where the vehicle is hired on a daily rate plus distance. Null for every other model, and for every request recorded before the page asked.';

comment on constraint booking_leads_pricing_shape on public.booking_leads is
  'A quote means one thing, by the same rule a contract does. Mirrors rentals_pricing_model_shape so that a request can always become a rental.';

-- -----------------------------------------------------------------------------
-- 2. The quote, by the model the vehicle is actually hired on
-- -----------------------------------------------------------------------------

drop function if exists app.public_booking_create_lead(
  uuid, uuid, timestamptz, timestamptz, text, text, text, text);

/*
 * RECONSTRUCTED FROM THE LIVE DEFINITION, not from 20261113100400 -- which is
 * the file that first created this function and is NOT what the database is
 * running. 20261113100800 redefined it to add the advisory lock, the duplicate
 * suppression and the `created` flag the Edge Function reads to decide whether
 * to send an acknowledgement. Rebuilding from the original file would have
 * silently dropped all three: every double click would have produced a second
 * lead, a second email to the renter and a second notification to the agency.
 *
 * Everything outside the four marked blocks is byte-identical to the deployed
 * body.
 */
create or replace function app.public_booking_create_lead(
  p_organization_id uuid,
  p_vehicle_id      uuid,
  p_from            timestamptz,
  p_to              timestamptz,
  p_full_name       text,
  p_email           text,
  p_phone           text default null,
  p_note            text default null,
  p_estimated_distance integer default null
)
returns table (lead_id uuid, reference text, created boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- Longest hire this will record. Matches the booking_leads.billable_days
  -- check, so a request can never be accepted here and refused by the table.
  c_max_days constant integer := 370;
  -- A visitor whose clock, or whose time zone, puts "this morning" slightly in
  -- the past is asking for something reasonable. A year ago is not.
  c_past_grace constant interval := interval '1 day';

  v_name     text := btrim(coalesce(p_full_name, ''));
  v_email    text := btrim(coalesce(p_email, ''));
  v_phone    text := nullif(btrim(coalesce(p_phone, '')), '');
  v_note     text := nullif(btrim(coalesce(p_note, '')), '');
  -- How long an identical request counts as the same one. Long enough to
  -- cover a double click, a retried submission and a browser resubmitting on
  -- back; short enough that somebody genuinely asking again tomorrow is heard.
  c_duplicate_window constant interval := interval '1 hour';

  v_vehicle   public.vehicles;
  v_days      integer;
  v_duplicate public.booking_leads;

  -- WP5A (1 of 4): the figures the quote is now worked out from.
  c_max_distance constant integer := 1000000;
  v_estimate  integer;
  v_total     bigint;
  v_unit      text;
begin
  -- 1. Is this agency publishing a page at all? Same question the reads ask.
  if not app.public_booking_is_open(p_organization_id) then
    raise exception 'This agency is not accepting booking requests.' using errcode = '42501';
  end if;

  -- 2. Leads are not billing-exempt. An agency that has stopped paying is
  -- read-only, and a page still taking requests it cannot act on would be a
  -- promise nobody is keeping. Raises 42501.
  perform app.billing_require_write(p_organization_id);

  -- 3. The dates. The Edge Function says this better to the visitor; the
  -- database refuses the absurd regardless of who calls it.
  if p_from is null or p_to is null then
    raise exception 'A booking request needs a start and an end.' using errcode = '22023';
  end if;
  if p_to <= p_from then
    raise exception 'The period must end after it starts.' using errcode = '22023';
  end if;
  if p_from < now() - c_past_grace then
    raise exception 'A booking request cannot start in the past.' using errcode = '22023';
  end if;
  if public.rental_billable_days(p_from, p_to) > c_max_days then
    raise exception 'A booking request cannot run for more than % days.', c_max_days
      using errcode = '22023';
  end if;

  -- 4. The person. The email_address domain checks the shape of the address on
  -- insert; an empty name has to be refused here, because btrim made it empty.
  if v_name = '' then
    raise exception 'A booking request needs a name.' using errcode = '22023';
  end if;

  -- 5. The vehicle, as it is NOW: this agency's, opted in, not archived, and
  -- still existing. One lookup answers all four, and the single message covers
  -- them so that a refusal cannot be used to probe which one it was.
  select v.* into v_vehicle
  from public.vehicles v
  where v.id = p_vehicle_id
    and v.organization_id = p_organization_id
    and v.public_booking_enabled
    and v.archived_at is null;

  if not found then
    raise exception 'That vehicle is no longer available to request.' using errcode = '22023';
  end if;

  /*
   * DELIBERATELY NOT CHECKED: whether the vehicle is free for these dates.
   *
   * A request holds nothing. The page marks an unavailable car "not free for
   * these dates" and offers no form for it, but a request that arrives anyway
   * -- because someone else booked the car thirty seconds ago, or because the
   * car went into the workshop this morning -- is still a real person asking a
   * real question. Refusing it would throw their details away to protect an
   * invariant nothing depends on. Availability is decided once, at conversion
   * (20261113100500), where the rental either takes the car or does not.
   */

  /*
   * WP5A (2 of 4): the estimated distance.
   *
   * Required where the model bills it with the contract, and refused where it
   * would mean nothing -- a visitor cannot be asked to commit to a distance on
   * a hire that charges from the odometer, and a page that sent one anyway
   * would be describing a product Pevvy does not sell.
   *
   * A deliberate zero is an answer. The null that arrives from a page nobody
   * has updated is not one, and is refused rather than read as zero: reading
   * it as zero would bill nothing for distance and then present the customer
   * with the whole of it at return.
   *
   * Checked BEFORE the duplicate lock, because a request that cannot be
   * recorded should not take a lock out on anything.
   */
  v_estimate := null;
  if v_vehicle.pricing_model = 'daily_distance' then
    if p_estimated_distance is null then
      raise exception 'This vehicle is hired on a daily rate plus distance, so a request needs an estimated distance.'
        using errcode = '22023';
    end if;
    if p_estimated_distance < 0 or p_estimated_distance > c_max_distance then
      raise exception 'That estimated distance is not a distance anybody drives.'
        using errcode = '22023';
    end if;
    v_estimate := p_estimated_distance;
  end if;

  /*
   * One identical request at a time.
   *
   * The check below reads and then writes, and the double click it exists for
   * is precisely what slips between the two. This makes two requests that are
   * already each other's duplicate take turns; nothing else waits on anything,
   * and the lock is released when this transaction ends either way.
   *
   * The key is the five values that make two requests identical, so a second
   * caller arrives at the check with the first caller's row committed and
   * leaves down the path that was always there.
   */
  perform pg_advisory_xact_lock(
    hashtext('booking_lead_duplicate'),
    hashtext(
      p_organization_id::text || '|' || p_vehicle_id::text || '|' ||
      extract(epoch from p_from)::text || '|' ||
      extract(epoch from p_to)::text || '|' || lower(v_email)
    )
  );

  /*
   * 6. The same request again.
   *
   * A double click, a connection retried, a browser resubmitting on back: all
   * of them send the identical payload within seconds. The second one is
   * ANSWERED WITH THE FIRST ONE'S REFERENCE rather than refused, because the
   * person did nothing wrong -- an error here would show a failure to someone
   * whose request worked, and invite them to send a third.
   *
   * Identical means: same agency, same car, same two instants, same address
   * ignoring case, and still untouched. Once staff have contacted, declined or
   * converted it, the agency has acted, and the same person asking again is
   * saying something new rather than clicking twice.
   *
   * It is deliberately narrow. A blunt per-agency ceiling would be
   * weaponisable: flooding an agency past it would stop their real customers
   * getting through, which is a worse outcome than the duplicates it prevents.
   * This refuses nothing that was not already a repeat of itself.
   *
   * WP5A (3 of 4): and the estimated distance is part of what makes two
   * requests identical. A double click never changes it; somebody who sends
   * the form again with a corrected distance is saying something new, and
   * answering them with the old reference would quietly keep the old figure
   * on a quote they had just corrected. The advisory lock above is taken on
   * the five values rather than six, so it still covers both.
   */
  select l.* into v_duplicate
  from public.booking_leads l
  where l.organization_id = p_organization_id
    and l.vehicle_id = p_vehicle_id
    and l.starts_at = p_from
    and l.ends_at = p_to
    and lower(l.email) = lower(v_email)
    and l.estimated_distance is not distinct from v_estimate
    and l.status = 'new'
    and l.created_at > now() - c_duplicate_window
  order by l.created_at desc
  limit 1;

  if found then
    -- created = false, which is what stops a retry sending the renter a second
    -- acknowledgement and the agency a second notification.
    return query select v_duplicate.id, v_duplicate.reference, false;
    return;
  end if;

  -- 7. The price snapshot, taken here from the vehicle rather than accepted
  -- from the caller. rental_billable_days is the same function the rental will
  -- use, so the estimate and the eventual price are counted the same way.
  v_days := public.rental_billable_days(p_from, p_to);

  select coalesce(s.distance_unit, 'km') into v_unit
    from public.organization_settings s
   where s.organization_id = p_organization_id;
  v_unit := coalesce(v_unit, 'km');

  /*
   * WP5A (4 of 4): what the request comes to, before tax, BY THE MODEL.
   *
   * It was `daily_rate_minor * days` for every vehicle. A van hired on a
   * starting charge has a day rate of zero -- the shape constraint requires
   * it -- so that quoted a free hire, on a public page.
   *
   * Models B, D and E quote what is certain: the time charge. Their distance
   * is settled from the odometer at return and cannot be known now, and a
   * quote that guessed at it would be a figure the agency never agreed. The
   * page says so beside each one.
   */
  v_total := case v_vehicle.pricing_model
    when 'base_distance' then v_vehicle.base_charge_minor
    when 'base_included' then v_vehicle.base_charge_minor
    when 'daily_distance' then
      v_vehicle.daily_rate_minor * v_days
        + public.rental_distance_charge_minor(
            v_vehicle.pricing_model, coalesce(v_estimate, 0), v_vehicle.included_distance,
            v_days, v_vehicle.distance_rate_minor)
    else v_vehicle.daily_rate_minor * v_days
  end;

  return query
  insert into public.booking_leads (
    organization_id, vehicle_id, starts_at, ends_at,
    full_name, email, phone, note,
    currency, daily_rate_minor, billable_days, quoted_total_minor,
    pricing_model, base_charge_minor, distance_rate_minor, included_distance,
    distance_unit, estimated_distance
  )
  values (
    p_organization_id, p_vehicle_id, p_from, p_to,
    v_name, v_email, v_phone, v_note,
    v_vehicle.currency, v_vehicle.daily_rate_minor, v_days, v_total,
    v_vehicle.pricing_model, v_vehicle.base_charge_minor, v_vehicle.distance_rate_minor,
    v_vehicle.included_distance, v_unit, v_estimate
  )
  returning booking_leads.id, booking_leads.reference, true;
end;
$$;

comment on function app.public_booking_create_lead(
  uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer) is
  'Records a booking request from an agency''s public page and returns its id, its reference, and whether this call created it. Takes no price: the whole price list is read from the vehicle here, the quote is worked out by the model the vehicle is hired on, and every condition the page was built from is re-asked at the moment of the write. The one figure the visitor supplies is an estimated distance, required where the model bills one and refused where it would mean nothing. Granted to service_role alone; its error messages are for the log, not for the browser.';

revoke all on function app.public_booking_create_lead(
  uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function app.public_booking_create_lead(
  uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Converting one produces the contract the visitor asked for
--
-- Reconstructed around the two blocks that priced every vehicle by the day.
-- The rental is still priced from the vehicle AS IT IS TODAY rather than from
-- the snapshot, which is the existing rule and the right one: an estimate from
-- three weeks ago is not a price the agency is bound by. What changes is that
-- "priced from the vehicle" now means all five figures and the model, instead
-- of one figure and an assumption.
-- -----------------------------------------------------------------------------

do $convert$
declare
  v_oid        oid;
  v_definition text;
  v_old_rental text;
  v_new_rental text;
  v_old_line   text;
  v_new_line   text;
begin
  select p.oid into v_oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'convert_booking_lead';

  if v_oid is null then
    raise exception 'WP5A: public.convert_booking_lead does not exist.';
  end if;

  v_definition := pg_get_functiondef(v_oid);

  if position('v_lead.estimated_distance' in v_definition) > 0 then
    return;
  end if;

  v_old_rental :=
    '  insert into public.rentals (' || E'\n' ||
    '    organization_id, vehicle_id, customer_id, status,' || E'\n' ||
    '    starts_at, ends_at, currency, daily_rate_minor, billable_days,' || E'\n' ||
    '    tax_rate_bps, tax_label, notes' || E'\n' ||
    '  )' || E'\n' ||
    '  values (' || E'\n' ||
    '    v_lead.organization_id, v_vehicle.id, v_customer, ''reserved'',' || E'\n' ||
    '    v_lead.starts_at, v_lead.ends_at, v_vehicle.currency, v_vehicle.daily_rate_minor, v_days,';

  v_new_rental :=
    '  insert into public.rentals (' || E'\n' ||
    '    organization_id, vehicle_id, customer_id, status,' || E'\n' ||
    '    starts_at, ends_at, currency, daily_rate_minor, billable_days,' || E'\n' ||
    '    pricing_model, base_charge_minor, distance_rate_minor, included_distance,' || E'\n' ||
    '    estimated_distance,' || E'\n' ||
    '    tax_rate_bps, tax_label, notes' || E'\n' ||
    '  )' || E'\n' ||
    '  values (' || E'\n' ||
    '    v_lead.organization_id, v_vehicle.id, v_customer, ''reserved'',' || E'\n' ||
    '    v_lead.starts_at, v_lead.ends_at, v_vehicle.currency, v_vehicle.daily_rate_minor, v_days,' || E'\n' ||
    '    v_vehicle.pricing_model, v_vehicle.base_charge_minor, v_vehicle.distance_rate_minor,' || E'\n' ||
    '    v_vehicle.included_distance,' || E'\n' ||
    '    case when v_vehicle.pricing_model = ''daily_distance''' || E'\n' ||
    '      then v_lead.estimated_distance else null end,';

  if position(v_old_rental in v_definition) = 0 then
    raise exception 'WP5A: the rental insert in convert_booking_lead is not the shape this expects.';
  end if;
  v_definition := replace(v_definition, v_old_rental, v_new_rental);

  v_old_line :=
    '  values (' || E'\n' ||
    '    v_lead.organization_id, v_rental, ''base_rental'',' || E'\n' ||
    '    v_days || '' day hire'', v_days, v_vehicle.daily_rate_minor,' || E'\n' ||
    '    v_vehicle.daily_rate_minor * v_days, v_vehicle.currency' || E'\n' ||
    '  );';

  v_new_line :=
    '  values (' || E'\n' ||
    '    v_lead.organization_id, v_rental, ''base_rental'',' || E'\n' ||
    '    case when v_vehicle.pricing_model in (''base_distance'', ''base_included'')' || E'\n' ||
    '      then ''Starting charge'' else v_days || '' day hire'' end,' || E'\n' ||
    '    case when v_vehicle.pricing_model in (''base_distance'', ''base_included'')' || E'\n' ||
    '      then 1 else v_days end,' || E'\n' ||
    '    case when v_vehicle.pricing_model in (''base_distance'', ''base_included'')' || E'\n' ||
    '      then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor end,' || E'\n' ||
    '    case when v_vehicle.pricing_model in (''base_distance'', ''base_included'')' || E'\n' ||
    '      then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor * v_days end,' || E'\n' ||
    '    v_vehicle.currency' || E'\n' ||
    '  );';

  if position(v_old_line in v_definition) = 0 then
    raise exception 'WP5A: the hire line in convert_booking_lead is not the shape this expects.';
  end if;
  v_definition := replace(v_definition, v_old_line, v_new_line);

  execute v_definition;
end;
$convert$;

-- -----------------------------------------------------------------------------
-- 4. The containment stays on, deliberately
--
-- THIS MIGRATION PREPARES; IT DOES NOT PUBLISH. Dropping
-- `vehicles_public_booking_daily_only` in the same migration that teaches the
-- database the other four models would make a usage-priced vehicle publishable
-- the instant the schema landed -- before the Edge Function that collects an
-- estimated distance was deployed, and before the page that asks for one was.
-- An agency switching a van on in that window would publish a page that
-- quotes correctly and then refuses every request it receives.
--
-- The schema goes first and the containment comes off in
-- `20261203100600_public_booking_containment_lifted.sql`, after the function
-- and the frontend are deployed and the hosted behaviour has been seen.
-- Nothing is lost by the gap: the quote, the conversion and the estimate are
-- all in place, and the only thing missing is permission to opt a vehicle in.
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- 5. The migration checks its own work
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  select exists (
    select 1 from pg_constraint
     where conrelid = 'public.vehicles'::regclass
       and conname = 'vehicles_public_booking_daily_only'
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the containment was lifted by the preparation migration.';
  end if;

  select position('v_lead.estimated_distance' in pg_get_functiondef(p.oid)) > 0 into v_ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'convert_booking_lead';
  if not v_ok then
    raise exception 'WP5A: convert_booking_lead does not carry the estimate.';
  end if;

  select position('v_vehicle.pricing_model' in pg_get_functiondef(p.oid)) > 0 into v_ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'convert_booking_lead';
  if not v_ok then
    raise exception 'WP5A: convert_booking_lead still prices every vehicle by the day.';
  end if;

  select has_function_privilege('anon', p.oid, 'EXECUTE') into v_ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'public_booking_create_lead';
  if v_ok then
    raise exception 'WP5A: anon can execute the booking lead writer.';
  end if;

  select exists (
    select 1 from pg_attribute
     where attrelid = 'public.booking_leads'::regclass and attname = 'estimated_distance'
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: booking_leads has no estimated_distance.';
  end if;
end;
$verify$;
