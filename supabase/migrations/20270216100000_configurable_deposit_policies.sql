-- RD-2: configurable security deposit policies.
--
-- The agency default already exists as `organization_settings.default_deposit_minor`
-- and `app.freeze_rental_deposit_default()` already snapshots it onto a rental
-- at the moment it becomes reserved. This migration adds two optional override
-- levels above that default and a single resolver that every caller uses.
--
--   1. the individual vehicle
--   2. the vehicle's category
--   3. the agency default
--
-- NULL and 0 ARE DIFFERENT AND THE DIFFERENCE IS THE WHOLE POINT.
--   NULL  -> no override here, ask the next level up.
--   0     -> this level says explicitly that no deposit is required.
-- Every column below is nullable for exactly that reason, and the resolver
-- uses `is not null` rather than `coalesce`, which would silently turn an
-- explicit zero into "inherit".
--
-- NOTHING HERE MOVES MONEY. A policy is a prospective statement about what a
-- future reservation will require. It does not collect, refund, authorize,
-- capture, apply or invoice, and it cannot: the only write it influences is
-- `rentals.deposit_minor` at the single moment a rental becomes reserved, and
-- that path is unchanged apart from which number it reads.
--
-- EXISTING CONFIRMED REQUIREMENTS ARE NOT TOUCHED. The freeze trigger fires
-- only on the transition into `reserved`; `app.guard_frozen_rental_deposit_requirement`
-- continues to refuse every other write to `deposit_minor`. Changing a policy
-- after a reservation is confirmed therefore cannot reach it.

-- ---------------------------------------------------------------- 1. category override
alter table public.vehicle_categories
  add column if not exists deposit_minor bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'vehicle_categories_deposit_minor_range'
  ) then
    alter table public.vehicle_categories
      add constraint vehicle_categories_deposit_minor_range
      check (deposit_minor is null or deposit_minor between 0 and 9007199254740991);
  end if;
end $$;

comment on column public.vehicle_categories.deposit_minor is
  'Optional category security deposit override, in minor units. NULL inherits the agency default; 0 explicitly requires no deposit. This is the single authoritative category policy record - there is deliberately no second table that could disagree with it. It never affects daily rates, mileage allowances or any other pricing.';

-- ---------------------------------------------------------------- 2. vehicle override
alter table public.vehicles
  add column if not exists deposit_minor bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'vehicles_deposit_minor_range'
  ) then
    alter table public.vehicles
      add constraint vehicles_deposit_minor_range
      check (deposit_minor is null or deposit_minor between 0 and 9007199254740991);
  end if;
end $$;

comment on column public.vehicles.deposit_minor is
  'Optional per-vehicle security deposit override, in minor units. NULL inherits the vehicle category, then the agency default; 0 explicitly requires no deposit.';

-- ---------------------------------------------------------------- 3. the snapshot's provenance
alter table public.rentals
  add column if not exists deposit_policy_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rentals_deposit_policy_source_known'
  ) then
    alter table public.rentals
      add constraint rentals_deposit_policy_source_known
      check (deposit_policy_source is null
             or deposit_policy_source in ('vehicle', 'category', 'agency', 'none', 'legacy'));
  end if;
end $$;

comment on column public.rentals.deposit_policy_source is
  'Which level resolved this rental''s frozen deposit requirement: vehicle, category, agency, none (no vehicle to resolve from), or legacy. "legacy" means the requirement predates configurable policies and its source is genuinely unknown - it is an honest admission, not a reconstruction.';

-- Existing rentals: mark the requirement as legacy rather than inventing a
-- source for it. Deliberately does NOT touch deposit_minor.
update public.rentals
   set deposit_policy_source = 'legacy'
 where deposit_policy_source is null
   and status <> 'draft'::public.rental_status;

-- ---------------------------------------------------------------- 4. the resolver
--
-- One function, used by the freeze trigger, by internal reservation screens
-- and by public booking, so those three cannot drift apart.
--
-- SECURITY INVOKER, deliberately. Staff already hold SELECT on all three
-- tables this reads, so running as the caller lets ROW LEVEL SECURITY perform
-- the tenant isolation instead of a hand-written organization check: a caller
-- asking about another agency's vehicle simply sees no rows. The freeze
-- trigger is itself SECURITY DEFINER, so when IT calls this, the resolution
-- runs with the privileges it needs.
--
-- A SECURITY DEFINER version was written first and rejected: it would have
-- added a definer function to `public`, which analytics-security.test.ts
-- enumerates and refuses by default, and it would have made a hand-written
-- check the only thing standing between one agency and another's policy.
create or replace function app.resolve_deposit_requirement(
  p_organization_id uuid,
  p_vehicle_id uuid
)
returns table (amount_minor bigint, source text)
language plpgsql
stable
security invoker
set search_path = ''
as $fn$
declare
  v_vehicle_deposit bigint;
  v_category_deposit bigint;
  v_agency_deposit bigint;
begin
  if p_vehicle_id is not null then
    select v.deposit_minor, c.deposit_minor
      into v_vehicle_deposit, v_category_deposit
      from public.vehicles v
      left join public.vehicle_categories c
        on c.id = v.category_id
       and c.organization_id = v.organization_id
     where v.id = p_vehicle_id
       and v.organization_id = p_organization_id;
  end if;

  -- `is not null`, never coalesce: an explicit zero is an answer.
  if v_vehicle_deposit is not null then
    return query select v_vehicle_deposit, 'vehicle'::text;
    return;
  end if;

  if v_category_deposit is not null then
    return query select v_category_deposit, 'category'::text;
    return;
  end if;

  select s.default_deposit_minor into v_agency_deposit
    from public.organization_settings s
   where s.organization_id = p_organization_id;

  if v_agency_deposit is not null then
    return query select v_agency_deposit, 'agency'::text;
    return;
  end if;

  -- No agency setting row at all. Matches the pre-existing behaviour of the
  -- freeze trigger, which fell back to zero in that case.
  return query select 0::bigint, 'none'::text;
end
$fn$;

revoke all on function app.resolve_deposit_requirement(uuid, uuid) from public, anon;
grant execute on function app.resolve_deposit_requirement(uuid, uuid) to authenticated;

-- The staff-facing wrapper. Invoker rights, membership checked, so a signed-in
-- user can only resolve a policy inside their own agency.
-- SECURITY INVOKER. The membership check below produces the error MESSAGE; it
-- is not what provides the isolation. RLS has already decided what this caller
-- can see, so a vehicle in another agency is invisible to the lookup, `v_org`
-- comes back null, and the caller is told the vehicle does not exist.
create or replace function public.rental_resolve_deposit_requirement(p_vehicle_id uuid)
returns table (amount_minor bigint, source text)
language plpgsql
stable
security invoker
set search_path = ''
as $fn$
declare
  v_org uuid;
begin
  select v.organization_id into v_org
    from public.vehicles v where v.id = p_vehicle_id;

  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;

  return query select r.amount_minor, r.source
    from app.resolve_deposit_requirement(v_org, p_vehicle_id) r;
end
$fn$;

revoke all on function public.rental_resolve_deposit_requirement(uuid) from public, anon;
grant execute on function public.rental_resolve_deposit_requirement(uuid) to authenticated;

-- ---------------------------------------------------------------- 5. the freeze trigger uses it
--
-- The ONLY behavioural change to an existing object. It previously read the
-- agency default directly; it now asks the resolver, which returns that same
-- agency default whenever no override is configured. An agency that configures
-- nothing therefore behaves exactly as it did before this migration.
create or replace function app.freeze_rental_deposit_default()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount bigint;
  v_source text;
begin
  if new.status = 'reserved'::public.rental_status
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then

    select r.amount_minor, r.source
      into v_amount, v_source
      from app.resolve_deposit_requirement(new.organization_id, new.vehicle_id) r;

    new.deposit_minor := coalesce(v_amount, 0);
    new.deposit_policy_source := coalesce(v_source, 'none');
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- 5a. setting the overrides
--
-- Deliberately separate from `vehicle_category_update`. That function takes
-- the descriptive fields and a caller that omitted an argument would clear a
-- deposit policy by accident; a deposit is money and deserves its own verb.
-- `p_deposit_minor => null` CLEARS the override and restores inheritance,
-- which is the documented way to undo one.
create or replace function public.vehicle_category_set_deposit(
  p_category_id uuid,
  p_deposit_minor bigint
)
returns public.vehicle_categories
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_row public.vehicle_categories;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id;
  if not found or not app.is_org_member(v_row.organization_id) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can set a category deposit policy.'
      using errcode = '42501';
  end if;
  if p_deposit_minor is not null and p_deposit_minor < 0 then
    raise exception 'A deposit policy cannot be negative.' using errcode = '23514';
  end if;

  update public.vehicle_categories
     set deposit_minor = p_deposit_minor,
         updated_at = now()
   where id = p_category_id
  returning * into v_row;

  return v_row;
end
$fn$;

revoke all on function public.vehicle_category_set_deposit(uuid, bigint) from public, anon;
grant execute on function public.vehicle_category_set_deposit(uuid, bigint) to authenticated;

create or replace function public.vehicle_set_deposit(
  p_vehicle_id uuid,
  p_deposit_minor bigint
)
returns public.vehicles
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_row public.vehicles;
begin
  select * into v_row from public.vehicles where id = p_vehicle_id;
  if not found or not app.is_org_member(v_row.organization_id) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can set a vehicle deposit policy.'
      using errcode = '42501';
  end if;
  if p_deposit_minor is not null and p_deposit_minor < 0 then
    raise exception 'A deposit policy cannot be negative.' using errcode = '23514';
  end if;

  update public.vehicles
     set deposit_minor = p_deposit_minor,
         updated_at = now()
   where id = p_vehicle_id
  returning * into v_row;

  return v_row;
end
$fn$;

revoke all on function public.vehicle_set_deposit(uuid, bigint) from public, anon;
grant execute on function public.vehicle_set_deposit(uuid, bigint) to authenticated;

-- ---------------------------------------------------------------- 5b. the list carries the policy
--
-- The settings screen and the category management screen must read the SAME
-- record, or they become two configurations that can disagree -- which the
-- directive rules out explicitly. Rather than add a second query, the existing
-- list function gains the column, and `effective_deposit_minor` alongside it
-- so a screen never has to re-implement the precedence in a browser.
--
-- `deposit_minor` null and `effective_deposit_minor` set is exactly how a
-- reader tells "inherited" from "configured here", so both are returned.
drop function if exists public.vehicle_category_list(uuid, boolean);

create function public.vehicle_category_list(
  p_organization_id uuid,
  p_include_archived boolean default false
)
returns table (
  id uuid,
  name text,
  code text,
  description text,
  image_path text,
  display_order integer,
  archived_at timestamptz,
  vehicle_count bigint,
  active_vehicle_count bigint,
  deposit_minor bigint,
  effective_deposit_minor bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid := p_organization_id;
  v_agency_default bigint;
begin
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Agency not found.' using errcode = 'P0002';
  end if;

  select coalesce(s.default_deposit_minor, 0) into v_agency_default
    from public.organization_settings s where s.organization_id = v_org;
  v_agency_default := coalesce(v_agency_default, 0);

  return query
  select c.id, c.name, c.code, c.description, c.image_path, c.display_order, c.archived_at,
         coalesce(counts.total, 0) as vehicle_count,
         coalesce(counts.active, 0) as active_vehicle_count,
         c.deposit_minor,
         -- Again `is not null`, not coalesce: an explicit zero is an answer.
         case when c.deposit_minor is not null then c.deposit_minor
              else v_agency_default end as effective_deposit_minor
    from public.vehicle_categories c
    left join lateral (
      select count(*) as total,
             count(*) filter (where v.archived_at is null) as active
        from public.vehicles v where v.category_id = c.id
    ) counts on true
   where c.organization_id = v_org
     and (p_include_archived or c.archived_at is null)
   order by c.display_order, c.name;
end;
$fn$;

revoke all on function public.vehicle_category_list(uuid, boolean) from public, anon;
grant execute on function public.vehicle_category_list(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- 5c. public booking
--
-- Section 6.7: public booking must use the SAME authoritative resolution as
-- an internal reservation, and must not grow a calculation of its own.
--
-- Deliberately a separate entry point rather than another column on
-- `app.public_booking_vehicles`. That function projects twenty-four
-- customer-facing columns for a whole list, and a deposit is only meaningful
-- once a specific vehicle is chosen -- which is also what section 6.7 says
-- about not promising an exact figure before then. One vehicle, one answer.
--
-- SECURITY DEFINER because the caller is the public booking Edge Function
-- holding the service role, and because this one DOES have to answer for an
-- organization the caller is not a member of. It is therefore granted to
-- service_role alone and refuses to answer at all unless that agency's public
-- booking is switched on and the vehicle has opted in -- the same two gates
-- the rest of the public surface applies.
create or replace function app.public_booking_deposits(
  p_organization_id uuid,
  p_vehicle_ids uuid[]
)
returns table (vehicle_id uuid, amount_minor bigint, source text)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not public.public_booking_is_open(p_organization_id) then
    raise exception 'Public booking is not open for this agency.' using errcode = 'P0002';
  end if;

  -- Takes a set because the booking page resolves a whole listing at once.
  -- A vehicle that is not this agency's, is archived, or has not opted in is
  -- simply absent from the result: the page then shows no deposit for it
  -- rather than a figure it was never entitled to.
  return query
  select v.id, r.amount_minor, r.source
    from public.vehicles v
    cross join lateral app.resolve_deposit_requirement(p_organization_id, v.id) r
   where v.id = any(p_vehicle_ids)
     and v.organization_id = p_organization_id
     and v.archived_at is null
     and v.public_booking_enabled;
end
$fn$;

revoke all on function app.public_booking_deposits(uuid, uuid[]) from public, anon, authenticated;
grant execute on function app.public_booking_deposits(uuid, uuid[]) to service_role;

-- The thin public wrapper, matching the pattern the rest of the public
-- booking surface uses: invoker rights, service_role only, anon nothing.
create or replace function public.public_booking_deposits(
  p_organization_id uuid,
  p_vehicle_ids uuid[]
)
returns table (vehicle_id uuid, amount_minor bigint, source text)
language sql
stable
set search_path = ''
as $$
  select * from app.public_booking_deposits(p_organization_id, p_vehicle_ids);
$$;

revoke all on function public.public_booking_deposits(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.public_booking_deposits(uuid, uuid[]) to service_role;

comment on function public.public_booking_deposits(uuid, uuid[]) is
  'The security deposit a public booking visitor would be asked for on each opted-in vehicle, resolved through the SAME app.resolve_deposit_requirement the internal reservation flow and the confirmation trigger use. Public booking has no deposit calculation of its own. A vehicle that has not opted in is absent from the result rather than answered for.';

-- ---------------------------------------------------------------- 6. assertions
do $verify$
declare
  v_count int;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicle_categories'
       and column_name = 'deposit_minor' and is_nullable = 'YES'
  ) then
    raise exception 'vehicle_categories.deposit_minor must exist and be nullable: NULL is how a category inherits.';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicles'
       and column_name = 'deposit_minor' and is_nullable = 'YES'
  ) then
    raise exception 'vehicles.deposit_minor must exist and be nullable.';
  end if;

  -- The resolver runs as the caller, so staff need EXECUTE and ROW LEVEL
  -- SECURITY does the isolating. anon must still never reach it.
  if not has_function_privilege('authenticated', 'app.resolve_deposit_requirement(uuid, uuid)', 'execute') then
    raise exception 'authenticated needs execute on app.resolve_deposit_requirement.';
  end if;
  if has_function_privilege('anon', 'app.resolve_deposit_requirement(uuid, uuid)', 'execute') then
    raise exception 'anon must not resolve deposit policy.';
  end if;

  -- Nothing this migration adds may be SECURITY DEFINER in public, which
  -- supabase/tests/analytics-security.test.ts enumerates and refuses.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and p.proname in ('rental_resolve_deposit_requirement',
                         'vehicle_category_set_deposit', 'vehicle_set_deposit')
  ) then
    raise exception 'RD-2 added a SECURITY DEFINER function to public, which is reserved.';
  end if;
  if not has_function_privilege('authenticated', 'public.rental_resolve_deposit_requirement(uuid)', 'execute') then
    raise exception 'public.rental_resolve_deposit_requirement must be executable by authenticated.';
  end if;
  if has_function_privilege('anon', 'public.rental_resolve_deposit_requirement(uuid)', 'execute') then
    raise exception 'anon must not resolve deposit policy.';
  end if;

  -- The freeze trigger must still be attached, or confirmed reservations stop
  -- getting a requirement at all.
  select count(*) into v_count from pg_trigger
   where tgrelid = 'public.rentals'::regclass and not tgisinternal
     and tgfoid = 'app.freeze_rental_deposit_default()'::regprocedure;
  if v_count < 1 then
    raise exception 'app.freeze_rental_deposit_default is no longer attached to public.rentals.';
  end if;

  -- The frozen-requirement guard must survive, or a policy change could reach
  -- a confirmed reservation.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'guard_frozen_rental_deposit_requirement'
  ) then
    raise exception 'app.guard_frozen_rental_deposit_requirement has gone missing.';
  end if;

  -- The list must expose the policy, or the settings screen would need a
  -- second query and the two could disagree.
  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'vehicle_category_list'
       and pg_get_function_result(p.oid) like '%effective_deposit_minor%'
  ) then
    raise exception 'public.vehicle_category_list must return effective_deposit_minor.';
  end if;
  if not has_function_privilege('authenticated', 'public.vehicle_category_list(uuid, boolean)', 'execute') then
    raise exception 'authenticated lost execute on public.vehicle_category_list.';
  end if;

  -- Public booking must reach the deposit only through service_role.
  if has_function_privilege('anon', 'public.public_booking_deposits(uuid, uuid[])', 'execute')
     or has_function_privilege('authenticated', 'public.public_booking_deposits(uuid, uuid[])', 'execute') then
    raise exception 'public.public_booking_deposits must be service_role only.';
  end if;
  if not has_function_privilege('service_role', 'public.public_booking_deposits(uuid, uuid[])', 'execute') then
    raise exception 'service_role needs execute on public.public_booking_deposits.';
  end if;

  -- No rental may be left claiming a source that is not one of the known ones.
  select count(*) into v_count from public.rentals
   where deposit_policy_source is not null
     and deposit_policy_source not in ('vehicle','category','agency','none','legacy');
  if v_count > 0 then
    raise exception 'rentals.deposit_policy_source holds % unknown value(s).', v_count;
  end if;
end
$verify$;
