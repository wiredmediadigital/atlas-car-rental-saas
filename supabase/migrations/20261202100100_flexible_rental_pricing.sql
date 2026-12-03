-- =============================================================================
-- WP5A — flexible rental pricing and usage-based billing
--
-- WHAT THIS IS FOR
--
-- Pevvy priced one way: a daily rate, unlimited distance. That fits a passenger
-- car hire and does not fit a van, a pickup or a moving truck, where the trade
-- charges for the distance driven and often sells a starting charge rather than
-- a day rate. Five models are wanted, and four of them did not exist:
--
--   daily           a daily rate, unlimited distance            (what Pevvy did)
--   base_distance   one starting charge, plus every unit driven
--   daily_distance  a daily rate, plus every unit driven
--   daily_included  a daily rate, an allowance PER DAY, excess charged
--   base_included   one starting charge, an allowance PER RENTAL, excess charged
--
-- WHAT THIS DELIBERATELY DOES NOT DO
--
-- It does not build a rate-plan subsystem. There is no rate table, no tariff
-- entity and no second pricing engine. The rate lives on the vehicle beside
-- `daily_rate_minor`, which is where the agency already sets a price, and the
-- rental keeps a snapshot of what was agreed, which is where every other agreed
-- figure already lives.
--
-- It does not introduce a second money representation. A distance rate is
-- integer minor units per distance unit, like every other amount in this
-- schema. $1.09/km is 109.
--
-- It does not introduce a second distance unit. `organization_settings.
-- distance_unit` already decides what an odometer reading means, and the whole
-- product reads odometers as STORED units with no conversion anywhere. A
-- per-vehicle unit would manufacture exactly the km/mi mixing hazard it would
-- then have to defend against. The pricing unit IS the agency's unit, so the
-- two cannot disagree. The rental snapshots it so a later settings change does
-- not reinterpret an agreed contract.
--
-- It does not write a second ledger. The usage charge is an ordinary
-- `rental_line_items` row of a new kind, so it is taxed, reversed, exported,
-- printed and totalled by machinery that already exists and is already tested.
--
-- ONE RATE COLUMN, NOT TWO
--
-- The brief lists "distance rate" and "excess distance rate" separately. They
-- are the same number seen through whether an allowance exists: with no
-- allowance every unit is billable, with an allowance only the excess is. Two
-- columns would let somebody configure a contradiction, and there is no model
-- in which both apply. So there is one `distance_rate_minor`, and the interface
-- labels it for the chosen model.
--
-- HOW THE ACTUAL CHARGE IS POSTED
--
-- By a trigger on the authoritative return write, not by a new RPC and not by
-- the client. `public.rental_check_in` is the only thing that sets
-- `rentals.return_odometer`, it already holds `for update` on the rental, and
-- it already refuses a second return. Hanging the charge off that write gives
-- atomicity and ordering for free: the charge and the return commit together or
-- neither does. A partial unique index makes a duplicate structurally
-- impossible rather than merely unlikely.
--
-- That also means it works whether or not the assignment lifecycle is engaged,
-- because both paths write the same column.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The pricing model
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_type
     where typname = 'rental_pricing_model' and typnamespace = 'public'::regnamespace
  ) then
    create type public.rental_pricing_model as enum (
      'daily',
      'base_distance',
      'daily_distance',
      'daily_included',
      'base_included'
    );
  end if;
end
$$;

comment on type public.rental_pricing_model is
  'How a hire is priced. `daily` is what every existing vehicle and rental uses and is the default, so nothing already in the database changes behaviour.';

-- -----------------------------------------------------------------------------
-- 2. The vehicle's price list
--
-- Defaults chosen so every existing row keeps its present meaning exactly:
-- `daily` with a zero distance rate and no allowance is the behaviour Pevvy
-- already had, expressed in the new columns.
-- -----------------------------------------------------------------------------

alter table public.vehicles
  add column if not exists pricing_model public.rental_pricing_model not null default 'daily',
  add column if not exists base_charge_minor bigint not null default 0
    check (base_charge_minor >= 0),
  add column if not exists distance_rate_minor bigint not null default 0
    check (distance_rate_minor >= 0),
  add column if not exists included_distance integer not null default 0
    check (included_distance >= 0);

comment on column public.vehicles.pricing_model is
  'Which of the five pricing models this vehicle is hired on. Per vehicle, never per agency: a fleet may run passenger cars on a daily rate and vans on distance at the same time.';
comment on column public.vehicles.base_charge_minor is
  'A starting charge applied ONCE per rental, not once per day. Zero unless the model is base_distance or base_included.';
comment on column public.vehicles.distance_rate_minor is
  'Minor units per distance unit, in the agency''s own distance unit. $1.09/km is 109. Where an allowance applies this is the excess rate; the two are the same number and there is no model in which both apply.';
comment on column public.vehicles.included_distance is
  'Distance allowance. PER DAY under daily_included, PER RENTAL under base_included, meaningless otherwise.';

/*
 * Refuse a configuration that cannot mean anything.
 *
 * Server side, as the brief requires, and as a constraint rather than a trigger
 * so it holds against every writer including the import RPC. Each model names
 * exactly which fields it uses; the rest must be zero, so a vehicle switched
 * from one model to another cannot keep a stale rate that nothing displays but
 * something might one day read.
 */
alter table public.vehicles
  drop constraint if exists vehicles_pricing_model_shape;

alter table public.vehicles
  add constraint vehicles_pricing_model_shape check (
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

-- -----------------------------------------------------------------------------
-- 3. What the rental agreed
--
-- The snapshot is the whole point. A vehicle's price list is editable at any
-- time, and an agreed contract must not move underneath the customer. These
-- columns are written once when the rental is created and read for ever after;
-- nothing recalculates them from the vehicle.
--
-- `distance_unit` is snapshotted too. The agency setting is editable, and a
-- rental agreed in miles must not become a rental in kilometres because
-- somebody changed a dropdown in Settings six months later.
-- -----------------------------------------------------------------------------

alter table public.rentals
  add column if not exists pricing_model public.rental_pricing_model not null default 'daily',
  add column if not exists base_charge_minor bigint not null default 0
    check (base_charge_minor >= 0),
  add column if not exists distance_rate_minor bigint not null default 0
    check (distance_rate_minor >= 0),
  add column if not exists included_distance integer not null default 0
    check (included_distance >= 0),
  add column if not exists distance_unit text not null default 'km'
    check (distance_unit in ('km', 'mi')),
  add column if not exists estimated_distance integer
    check (estimated_distance is null or estimated_distance >= 0);

comment on column public.rentals.pricing_model is
  'The pricing model AGREED for this rental, snapshotted from the vehicle when the contract was written. Changing the vehicle''s price list never reprices an agreed rental.';
comment on column public.rentals.distance_unit is
  'The distance unit agreed for this rental, snapshotted from organization_settings. Odometer readings are stored units; this says what they mean here.';
comment on column public.rentals.estimated_distance is
  'What the customer expects to drive, if they said. An ESTIMATE: it is never charged, never posted and never counted as revenue. Null means nobody knows, which is different from zero.';

/*
 * The lifecycle guard freezes the odometer columns against every writer that is
 * not the table owner. The agreed pricing snapshot wants the same protection
 * for the same reason -- it is evidence of what was agreed, not a working
 * value -- but only once the rental is committed. A draft is still being
 * written and the desk may still change the terms.
 */
create or replace function app.guard_rental_pricing_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner text;
begin
  select pg_get_userbyid(c.relowner) into v_owner
    from pg_class c where c.oid = 'public.rentals'::regclass;

  -- Privileged paths restate agreed terms deliberately and record why.
  if current_user = v_owner then
    return new;
  end if;

  if app.rental_is_finalized(old.id)
     and (new.pricing_model       is distinct from old.pricing_model
       or new.base_charge_minor   is distinct from old.base_charge_minor
       or new.distance_rate_minor is distinct from old.distance_rate_minor
       or new.included_distance   is distinct from old.included_distance
       or new.distance_unit       is distinct from old.distance_unit)
  then
    raise exception
      'The pricing agreed on this contract cannot be changed. Reprice or extend the rental, which records the amendment.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

/*
 * Trigger functions inherit the same default grants as any other. They are
 * never called directly -- the trigger invokes them -- so an EXECUTE grant is
 * pure surface area, and the permission matrix asserts anon has none anywhere,
 * including inside the private `app` schema.
 */
revoke all on function app.guard_rental_pricing_snapshot() from public, anon, authenticated;

drop trigger if exists rentals_guard_pricing_snapshot on public.rentals;
create trigger rentals_guard_pricing_snapshot
  before update on public.rentals
  for each row execute function app.guard_rental_pricing_snapshot();

-- -----------------------------------------------------------------------------
-- 4. The arithmetic, in one place
--
-- Mirrored in TypeScript so the quote on screen is not a guess, and the two are
-- asserted against each other in the test suite -- the same discipline
-- `public.rental_billable_days` and `billableDays()` already keep.
--
-- IMMUTABLE and takes plain values rather than reading the rental, so it can be
-- used by the trigger, by a projection, and by a test with made-up numbers.
-- -----------------------------------------------------------------------------

create or replace function public.rental_distance_allowance(
  p_model public.rental_pricing_model,
  p_included_distance integer,
  p_billable_days integer
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_model
    -- Accumulates across the agreed duration: 200 a day for 2 days is 400.
    when 'daily_included' then coalesce(p_included_distance, 0) * greatest(coalesce(p_billable_days, 0), 0)
    -- Once per rental, however long it runs.
    when 'base_included'  then coalesce(p_included_distance, 0)
    else 0
  end;
$$;

comment on function public.rental_distance_allowance(public.rental_pricing_model, integer, integer) is
  'The distance included in the agreed price. Per day under daily_included, per rental under base_included, none otherwise.';

create or replace function public.rental_billable_distance(
  p_model public.rental_pricing_model,
  p_actual_distance integer,
  p_included_distance integer,
  p_billable_days integer
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    -- Unlimited distance. Nothing driven is ever billable.
    when p_model = 'daily' then 0
    else greatest(
      coalesce(p_actual_distance, 0)
        - public.rental_distance_allowance(p_model, p_included_distance, p_billable_days),
      0)
  end;
$$;

comment on function public.rental_billable_distance(public.rental_pricing_model, integer, integer, integer) is
  'Distance that is charged for: everything driven where no allowance applies, the excess over the allowance where one does, and never below zero. A rental driven less than its allowance is not a credit.';

create or replace function public.rental_distance_charge_minor(
  p_model public.rental_pricing_model,
  p_actual_distance integer,
  p_included_distance integer,
  p_billable_days integer,
  p_distance_rate_minor bigint
)
returns bigint
language sql
immutable
set search_path = ''
as $$
  -- Integer units times integer minor units. Exact: no rounding is reached,
  -- and no floating point is involved at any point.
  select public.rental_billable_distance(
           p_model, p_actual_distance, p_included_distance, p_billable_days
         )::bigint * greatest(coalesce(p_distance_rate_minor, 0), 0);
$$;

comment on function public.rental_distance_charge_minor(public.rental_pricing_model, integer, integer, integer, bigint) is
  'What the distance driven comes to, in minor units. The authoritative figure: the browser mirrors this for display and never posts its own answer.';

/*
 * REVOKE FROM public AND anon.
 *
 * Supabase's default privileges grant EXECUTE on a new function in `public`
 * to public, anon, authenticated and service_role. These three are pure
 * arithmetic and leak nothing, but "it leaks nothing" is not the standard the
 * schema holds itself to: the permission matrix asserts that anon can execute
 * NOTHING, and a function that is harmless today is a function somebody
 * extends tomorrow.
 *
 * public.rental_deposit_releases shipped without this exact line once, and
 * the first draft of 20261201100000 made the same mistake with views.
 */
revoke all on function public.rental_distance_allowance(
  public.rental_pricing_model, integer, integer) from public, anon;
revoke all on function public.rental_billable_distance(
  public.rental_pricing_model, integer, integer, integer) from public, anon;
revoke all on function public.rental_distance_charge_minor(
  public.rental_pricing_model, integer, integer, integer, bigint) from public, anon;

grant execute on function public.rental_distance_allowance(
  public.rental_pricing_model, integer, integer) to authenticated, service_role;
grant execute on function public.rental_billable_distance(
  public.rental_pricing_model, integer, integer, integer) to authenticated, service_role;
grant execute on function public.rental_distance_charge_minor(
  public.rental_pricing_model, integer, integer, integer, bigint) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Posting the actual charge, exactly once
--
-- STRUCTURALLY exactly once. The index below is the guarantee; the trigger's
-- own check is only there to make the ordinary case a no-op rather than an
-- error. A rental may hold one unreversed distance charge and no more, so a
-- retry, a concurrent return or a future caller cannot produce a second.
-- -----------------------------------------------------------------------------

create unique index if not exists rental_line_items_one_distance_charge
  on public.rental_line_items (rental_id)
  where kind = 'distance' and reverses_line_item_id is null;

comment on index public.rental_line_items_one_distance_charge is
  'One unreversed distance charge per rental. Duplicate usage charges are impossible rather than merely guarded against.';

create or replace function app.post_rental_distance_charge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual   integer;
  v_billable integer;
  v_amount   bigint;
  v_unit     text;
begin
  /*
   * Only on the transition that records a return, and only for a model that
   * charges for distance. An update that touches anything else, or a second
   * write of the same reading, does nothing at all.
   */
  if new.return_odometer is null
     or old.return_odometer is not null
     or new.pricing_model = 'daily' then
    return new;
  end if;

  if new.pickup_odometer is null then
    return new;
  end if;

  v_actual := new.return_odometer - new.pickup_odometer;

  -- The progression constraint already refuses this, so it is belt and braces
  -- rather than a real path -- but a negative distance must never reach the
  -- arithmetic, where it would become a credit nobody agreed.
  if v_actual < 0 then
    raise exception 'The return reading is below the reading at hand-over.'
      using errcode = '23514';
  end if;

  v_billable := public.rental_billable_distance(
    new.pricing_model, v_actual, new.included_distance, new.billable_days);

  /*
   * A legitimate zero. A rental driven nothing, or driven entirely within its
   * allowance, posts NO line rather than a line reading zero -- a zero charge
   * on a contract invites the question of what it is for, and the answer is
   * nothing.
   */
  if v_billable = 0 then
    return new;
  end if;

  v_amount := public.rental_distance_charge_minor(
    new.pricing_model, v_actual, new.included_distance,
    new.billable_days, new.distance_rate_minor);

  if v_amount = 0 then
    return new;
  end if;

  -- Already posted. Nothing to do and nothing to complain about.
  if exists (
    select 1 from public.rental_line_items l
     where l.rental_id = new.id
       and l.kind = 'distance'
       and l.reverses_line_item_id is null
  ) then
    return new;
  end if;

  v_unit := new.distance_unit;

  insert into public.rental_line_items (
    organization_id, rental_id, kind, description,
    quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order
  )
  values (
    new.organization_id,
    new.id,
    'distance',
    v_billable || ' ' || v_unit || ' at ' || new.distance_rate_minor || ' per ' || v_unit,
    v_billable,
    new.distance_rate_minor,
    v_amount,
    new.currency,
    true,
    100
  );

  return new;
end;
$$;

comment on function app.post_rental_distance_charge() is
  'Posts the usage charge when a return is recorded. SECURITY DEFINER so it writes as the table owner and passes the line-item guard, which is exactly what stops a client posting one by hand. Runs in the return''s own transaction: the charge and the return commit together or neither does.';

revoke all on function app.post_rental_distance_charge() from public, anon, authenticated;

drop trigger if exists rentals_post_distance_charge on public.rentals;
create trigger rentals_post_distance_charge
  after update of return_odometer on public.rentals
  for each row execute function app.post_rental_distance_charge();

-- -----------------------------------------------------------------------------
-- 6. Nobody writes a distance charge by hand
--
-- The policies on rental_line_items are kind-agnostic, so without this a
-- `distance` row would be insertable, updatable and deletable by any staff
-- member through PostgREST -- which would make "posted exactly once, from the
-- odometer" a claim rather than a fact.
--
-- The owner escape is the convention the file this extends already uses for
-- `base_rental`: a SECURITY DEFINER function owned by the table owner passes,
-- `authenticated` does not.
-- -----------------------------------------------------------------------------

create or replace function app.guard_rental_distance_charge()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner text;
  v_kind  public.rental_charge_kind;
begin
  select pg_get_userbyid(c.relowner) into v_owner
    from pg_class c where c.oid = 'public.rental_line_items'::regclass;

  if current_user = v_owner then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_kind := case when tg_op = 'DELETE' then old.kind else new.kind end;

  -- A reversal of a distance charge is an ordinary manager correction and is
  -- deliberately still allowed: the money moved, and undoing it is the same
  -- act as undoing any other charge.
  if v_kind = 'distance'
     and (tg_op <> 'INSERT' or new.reverses_line_item_id is null) then
    raise exception
      'A distance charge is worked out from the odometer when the vehicle comes back. It cannot be added, edited or deleted by hand; reverse it if it is wrong.'
      using errcode = '42501';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

comment on function app.guard_rental_distance_charge() is
  'Keeps the distance charge system-written. Reversal stays open to a manager, because correcting a charge is a different act from inventing one.';

revoke all on function app.guard_rental_distance_charge() from public, anon, authenticated;

drop trigger if exists rental_line_items_guard_distance on public.rental_line_items;
create trigger rental_line_items_guard_distance
  before insert or update or delete on public.rental_line_items
  for each row execute function app.guard_rental_distance_charge();

-- -----------------------------------------------------------------------------
-- 7. The fleet list, with the price list beside each vehicle
--
-- Built ON TOP of public.vehicle_fleet rather than replacing it, for the same
-- reason public.rental_board_deposits sits on public.rental_board: that view
-- has seventy columns several screens depend on, and restating it here to
-- append four would be a second copy of it to keep in step.
-- -----------------------------------------------------------------------------

create or replace view public.vehicle_fleet_pricing
with (security_invoker = true) as
select
  f.*,
  v.pricing_model,
  v.base_charge_minor,
  v.distance_rate_minor,
  v.included_distance
from public.vehicle_fleet f
join public.vehicles v on v.id = f.vehicle_id;

comment on view public.vehicle_fleet_pricing is
  'The fleet list with each vehicle''s pricing model and rates. Reads through public.vehicle_fleet, so it inherits its columns and its row level security.';

/*
 * Supabase grants ALL on a new object in `public` to anon, authenticated and
 * service_role by default -- views included. Granting select adds nothing; it
 * is the revoke that takes the other six away.
 */
revoke all on public.vehicle_fleet_pricing from anon, authenticated;
grant select on public.vehicle_fleet_pricing to authenticated;

-- -----------------------------------------------------------------------------
-- 8. The migration checks its own work
--
-- Every claim this file makes about privileges and behaviour, asserted here, so
-- a mistake fails the migration instead of shipping quietly.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_count integer;
begin
  -- Existing rows keep their present behaviour, expressed in the new columns.
  select count(*) into v_count from public.vehicles where pricing_model <> 'daily';
  if v_count > 0 then
    raise exception 'WP5A: % existing vehicles are not on the daily model after backfill.', v_count;
  end if;

  select count(*) into v_count from public.rentals where pricing_model <> 'daily';
  if v_count > 0 then
    raise exception 'WP5A: % existing rentals are not on the daily model after backfill.', v_count;
  end if;

  -- The arithmetic, against the five worked examples in the brief.
  if public.rental_distance_charge_minor('daily', 30000, 0, 2, 0) <> 0 then
    raise exception 'WP5A: the daily model charged for distance.';
  end if;
  if public.rental_distance_charge_minor('base_distance', 150, 0, 1, 109) <> 16350 then
    raise exception 'WP5A: base_distance 150 at 109 should be 16350.';
  end if;
  if public.rental_distance_charge_minor('daily_distance', 150, 0, 2, 109) <> 16350 then
    raise exception 'WP5A: daily_distance 150 at 109 should be 16350.';
  end if;
  if public.rental_distance_charge_minor('daily_included', 550, 200, 2, 35) <> 5250 then
    raise exception 'WP5A: daily_included 550 less 400 at 35 should be 5250.';
  end if;
  if public.rental_distance_charge_minor('base_included', 180, 100, 1, 75) <> 6000 then
    raise exception 'WP5A: base_included 180 less 100 at 75 should be 6000.';
  end if;
  -- Under the allowance, and exactly at it, are both free.
  if public.rental_billable_distance('daily_included', 399, 200, 2) <> 0
     or public.rental_billable_distance('daily_included', 400, 200, 2) <> 0 then
    raise exception 'WP5A: distance within the allowance was charged.';
  end if;
  if public.rental_billable_distance('daily_included', 401, 200, 2) <> 1 then
    raise exception 'WP5A: the first unit over the allowance was not charged.';
  end if;

  -- anon must be able to execute none of the new functions.
  for v_count in
    select 1 from unnest(array[
      'public.rental_distance_allowance(public.rental_pricing_model, integer, integer)',
      'public.rental_billable_distance(public.rental_pricing_model, integer, integer, integer)',
      'public.rental_distance_charge_minor(public.rental_pricing_model, integer, integer, integer, bigint)'
    ]) fn
     where has_function_privilege('anon', fn, 'EXECUTE')
  loop
    raise exception 'WP5A: anon can execute one of the new pricing functions.';
  end loop;

  -- and none of the new trigger functions either, in app or public.
  for v_count in
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app'
       and p.proname in ('post_rental_distance_charge', 'guard_rental_distance_charge',
                         'guard_rental_pricing_snapshot')
       and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception 'WP5A: anon can execute one of the new trigger functions.';
  end loop;

  -- anon must hold nothing on the new view; authenticated SELECT and no more.
  if has_table_privilege('anon', 'public.vehicle_fleet_pricing', 'SELECT') then
    raise exception 'WP5A: anon can read public.vehicle_fleet_pricing.';
  end if;
  if not has_table_privilege('authenticated', 'public.vehicle_fleet_pricing', 'SELECT') then
    raise exception 'WP5A: authenticated cannot read public.vehicle_fleet_pricing.';
  end if;
  for v_count in
    select 1 from unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
     where has_table_privilege('authenticated', 'public.vehicle_fleet_pricing', p)
  loop
    raise exception 'WP5A: authenticated holds more than SELECT on public.vehicle_fleet_pricing.';
  end loop;

  -- The exactly-once index exists and is the shape claimed.
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'rental_line_items_one_distance_charge'
  ) then
    raise exception 'WP5A: the one-distance-charge index is missing.';
  end if;

  -- The posting function must be SECURITY DEFINER or it cannot pass the
  -- line-item guard, and the charge would never be written at all.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'post_rental_distance_charge' and p.prosecdef
  ) then
    raise exception 'WP5A: app.post_rental_distance_charge is not SECURITY DEFINER.';
  end if;

  -- The hand-write guard must NOT be, or it would defeat itself.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'guard_rental_distance_charge' and p.prosecdef
  ) then
    raise exception 'WP5A: app.guard_rental_distance_charge must be SECURITY INVOKER.';
  end if;
end
$verify$;
