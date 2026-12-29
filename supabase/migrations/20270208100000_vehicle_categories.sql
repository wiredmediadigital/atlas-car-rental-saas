-- =============================================================================
-- Vehicle categories: the agency's commercial class, structured
-- =============================================================================
--
-- WHAT ALREADY EXISTED, because this extends it rather than replacing it.
--
-- `public.vehicles.category` has been free text (<= 60 characters) since
-- `20260813090300_fleet.sql`. `20261227100000` then made the separation
-- explicit when it added `body_type`, and said so in its own words: body type
-- is the structured half, `category` keeps the commercial half, and neither is
-- derived from the other. That decision is correct and is kept. What was
-- missing is that the commercial half had no structure of its own: no list, no
-- ordering, no description, no image, no way to rename one without editing
-- every vehicle, and no referential integrity -- two vehicles could be
-- "SUV" and "Suv" and the fleet would report them as different classes.
--
-- So the category becomes a record, and `vehicles.category_id` points at it.
--
-- WHAT IS DELIBERATELY *NOT* MOVED. `fuel_type`, `transmission`, `seats`,
-- `doors`, `body_type` and `drivetrain` stay exactly where they are. They are
-- attributes of a vehicle; a category is a commercial class an agency sells.
-- A category carries no attribute columns at all, and the assertions at the
-- foot of this file refuse the migration if one ever appears.
--
-- `vehicles.category` SURVIVES AS A DERIVED MIRROR, and here is why.
-- The free-text column is read by five things today: `public.vehicle_fleet`,
-- `public.vehicle_fleet_public_booking`, the vehicle specifications view,
-- `app.public_booking_vehicles` and its public wrapper -- which is to say, the
-- public booking page an agency has linked from its own website. Rewriting all
-- five in the same change that introduces the table would put a customer-facing
-- surface and a new schema in one blast radius.
--
-- Instead `category_id` is the ONE source of truth and `category` is a
-- projection of it, maintained by a trigger and not independently writable: a
-- write that states a category text is discarded and the name of the assigned
-- category is written instead. The two therefore cannot disagree, every
-- existing reader keeps working untouched, and retiring the mirror is a
-- separate, boring migration once the readers move to `category_id`. That
-- follow-up is recorded as an outstanding item, not quietly forgotten.
--
-- PRICING IS NOT TOUCHED, AND CANNOT BE. A category has no rate, no allowance,
-- no deposit and no protection. Assigning one writes `category_id` and the
-- mirror, and nothing else -- `app.vehicle_set_category` names the two columns
-- it updates, and the test suite asserts that a vehicle's daily rate, distance
-- rate, included distance and deposit are byte-identical across an assignment.
-- Category-level pricing templates are explicitly a later, separately
-- authorized feature.
--
-- NO BOOKING COMMITMENT IS INTRODUCED. The model is shaped so that a future
-- "Toyota Corolla or similar" reservation can be built on it -- a category is
-- a stable, tenant-owned, orderable record with an id a reservation could one
-- day name. Nothing in this migration lets a rental or a booking lead reference
-- a category, because inventory allocation, substitution, availability and
-- concurrent-booking safeguards have not been designed or tested. The existing
-- specific-vehicle reservation workflow is untouched.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The category
-- -----------------------------------------------------------------------------

create table if not exists public.vehicle_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,

  name text not null check (length(btrim(name)) between 1 and 60),
  -- A short code an agency uses on a rate sheet. Optional, because plenty of
  -- agencies have never needed one.
  code text check (code is null or length(btrim(code)) between 1 and 12),
  description text check (description is null or length(description) <= 2000),

  -- An optional representative image. The path lives in the bucket vehicle
  -- photos already use, under the organization id, so the storage policies
  -- that read the first path segment apply unchanged and no new bucket and no
  -- new policy is introduced by this migration.
  image_path text check (image_path is null or length(image_path) <= 400),

  display_order integer not null default 0 check (display_order >= 0),

  -- Archived rather than deleted. A category a vehicle has ever carried is
  -- part of how that fleet is reported.
  archived_at timestamptz,
  archived_by uuid references auth.users(id) on delete set null,

  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),

  constraint vehicle_categories_tenant_key unique (id, organization_id),
  constraint vehicle_categories_archive_shape check (
    (archived_at is null and archived_by is null)
    or (archived_at is not null)
  )
);

-- One name per agency, and one code per agency, both case-insensitively: an
-- agency that has "SUV" must not be able to add "Suv" and split its own fleet
-- report in two. Archived rows are excluded so a name can be reused after it
-- has been retired.
create unique index if not exists vehicle_categories_name_key
  on public.vehicle_categories (organization_id, lower(btrim(name)))
  where archived_at is null;
create unique index if not exists vehicle_categories_code_key
  on public.vehicle_categories (organization_id, lower(btrim(code)))
  where archived_at is null and code is not null;

create index if not exists vehicle_categories_org_order_idx
  on public.vehicle_categories (organization_id, display_order, name);

comment on table public.vehicle_categories is
  'An agency''s own commercial vehicle class -- Economy, SUV, Passenger Van. Separate from a vehicle''s attributes (body type, fuel, transmission, seats, drivetrain), which describe the vehicle rather than what it is sold as. Carries no pricing of any kind: vehicle-level pricing is authoritative.';
comment on column public.vehicle_categories.display_order is
  'The order the agency wants its categories listed in. Ties break on name, so a fleet that never sets an order still lists predictably.';
comment on column public.vehicle_categories.archived_at is
  'Set instead of deleting. A category that vehicles have carried is part of the fleet record, so it is retired rather than removed.';

alter table public.vehicle_categories enable row level security;

drop policy if exists vehicle_categories_select on public.vehicle_categories;
create policy vehicle_categories_select
  on public.vehicle_categories for select
  to authenticated
  using (app.is_org_member(organization_id));

-- Writes go through functions that check the role and the billing state. A
-- category a member of staff could rename is a fleet report they could rewrite.
revoke all on public.vehicle_categories from anon, authenticated;
grant select on public.vehicle_categories to authenticated;

drop trigger if exists vehicle_categories_set_updated_at on public.vehicle_categories;
create trigger vehicle_categories_set_updated_at
  before update on public.vehicle_categories
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. The vehicle's assignment, and its optional ACRISS code
-- -----------------------------------------------------------------------------

alter table public.vehicles
  add column if not exists category_id uuid,
  -- ACRISS is the four-letter industry code (category, type, transmission and
  -- drive, fuel and air conditioning). Optional, stated per vehicle because it
  -- describes the vehicle, and never derived from anything: a code Pevvy
  -- guessed would be a code an agency could be held to.
  add column if not exists acriss_code text;

alter table public.vehicles
  drop constraint if exists vehicles_acriss_code_check;
alter table public.vehicles
  add constraint vehicles_acriss_code_check
  check (acriss_code is null or acriss_code ~ '^[A-Z]{4}$');

/*
 * `on delete restrict` is half of "prevent destructive deletion of categories
 * referenced by vehicles". The composite key is the tenant half: a vehicle
 * cannot be given a category belonging to another agency, because the pair has
 * to match.
 */
alter table public.vehicles
  drop constraint if exists vehicles_category_fkey;
alter table public.vehicles
  add constraint vehicles_category_fkey
  foreign key (category_id, organization_id)
  references public.vehicle_categories(id, organization_id)
  on delete restrict;

create index if not exists vehicles_org_category_idx
  on public.vehicles (organization_id, category_id);

comment on column public.vehicles.category_id is
  'The one commercial category this vehicle is sold as. NULL is Uncategorized, which is a real and supported state: no existing vehicle was given a category it had not been given.';
comment on column public.vehicles.acriss_code is
  'Optional ACRISS code. Stated by the agency, never derived from the category or from the vehicle attributes.';

-- -----------------------------------------------------------------------------
-- 3. Backfill, from what agencies have already typed
--
--    Every distinct category an agency has actually used becomes a category
--    record, and the vehicles carrying that text are pointed at it. Nothing is
--    invented: an agency that never typed a category gets no categories, and a
--    vehicle with no category stays Uncategorized.
-- -----------------------------------------------------------------------------

insert into public.vehicle_categories (organization_id, name, display_order)
select v.organization_id,
       min(btrim(v.category)) as name,
       (row_number() over (
          partition by v.organization_id order by lower(btrim(v.category))
        ))::integer * 10 as display_order
  from public.vehicles v
 where v.category is not null
   and btrim(v.category) <> ''
 group by v.organization_id, lower(btrim(v.category))
on conflict do nothing;

update public.vehicles v
   set category_id = c.id,
       -- AND the canonical name. A fleet that typed "SUV", "suv" and
       -- "  SUV  " now points all three rows at one record, and the text has
       -- to agree with it or the mirror is a lie from the first day. The
       -- trigger below does this for every later write -- but it does not
       -- exist yet when this runs, which is precisely the case a replay onto
       -- an empty database cannot show you.
       category = c.name
  from public.vehicle_categories c
 where c.organization_id = v.organization_id
   and lower(btrim(c.name)) = lower(btrim(v.category))
   and v.category is not null
   and btrim(v.category) <> ''
   and v.category_id is null;

-- A category of nothing but spaces was never a class, and no record will ever
-- match it. It becomes Uncategorized, which is what it always meant.
update public.vehicles
   set category = null
 where category is not null
   and btrim(category) = '';

-- -----------------------------------------------------------------------------
-- 4. The mirror
--
--    `vehicles.category` is now a projection of the assigned category's name,
--    for the five readers that still select it. It is not independently
--    writable: whatever a caller states is replaced by the name the assignment
--    implies, so the two can never disagree and no reader has to be changed in
--    this migration.
-- -----------------------------------------------------------------------------

create or replace function app.set_vehicle_category_mirror()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  /*
   * An assignment wins outright: the mirror becomes that category's name.
   */
  if new.category_id is not null then
    select c.name into new.category
      from public.vehicle_categories c
     where c.id = new.category_id;
    return new;
  end if;

  /*
   * The assignment was CLEARED -- the vehicle has been moved to Uncategorized.
   * The old name is still sitting in `new.category`, because the mirror is
   * only ever written by this trigger, so without this branch the resolution
   * below would read that stale text and put the vehicle straight back where
   * it came from.
   */
  if tg_op = 'UPDATE' and old.category_id is not null then
    new.category := null;
    return new;
  end if;

  /*
   * No assignment, but text was stated. This is the CSV import, which has
   * always carried a `category` column (aliased from `segment` and `class`),
   * and any older caller that submits a whole vehicle row.
   *
   * The text is RESOLVED rather than kept or discarded. A case-insensitive
   * match against the agency's existing categories is used first -- which is
   * what stops an import creating "SUV" beside "Suv" and splitting the fleet
   * report in two -- and a name the agency has never used creates the
   * category, exactly as the backfill above did for the fleet that was
   * already there. Importing a fleet therefore still works, unchanged, and
   * still ends with one record per class rather than free text.
   */
  if btrim(coalesce(new.category, '')) <> '' then
    select c.id into v_id
      from public.vehicle_categories c
     where c.organization_id = new.organization_id
       and c.archived_at is null
       and lower(btrim(c.name)) = lower(btrim(new.category))
     limit 1;

    if v_id is null then
      insert into public.vehicle_categories (organization_id, name, display_order)
      values (
        new.organization_id,
        btrim(new.category),
        (select coalesce(max(display_order), 0) + 10
           from public.vehicle_categories
          where organization_id = new.organization_id)
      )
      returning id into v_id;
    end if;

    new.category_id := v_id;
    select c.name into new.category from public.vehicle_categories c where c.id = v_id;
    return new;
  end if;

  new.category := null;
  return new;
end;
$fn$;

comment on function app.set_vehicle_category_mirror() is
  'Keeps public.vehicles.category equal to the name of the assigned category, and resolves stated category text to a category record -- matching one the agency already has, case-insensitively, or creating it. The text column is a projection for existing readers, never a second source of truth.';

drop trigger if exists vehicles_category_mirror on public.vehicles;
create trigger vehicles_category_mirror
  before insert or update of category_id, category on public.vehicles
  for each row execute function app.set_vehicle_category_mirror();

/*
 * Renaming a category has to carry to the mirror, or a fleet list would show
 * the old name until each vehicle happened to be saved again.
 */
create or replace function app.sync_vehicle_category_rename()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.name is distinct from old.name then
    update public.vehicles
       set category = new.name
     where category_id = new.id
       and category is distinct from new.name;
  end if;
  return new;
end;
$fn$;

drop trigger if exists vehicle_categories_rename_sync on public.vehicle_categories;
create trigger vehicle_categories_rename_sync
  after update on public.vehicle_categories
  for each row execute function app.sync_vehicle_category_rename();

-- -----------------------------------------------------------------------------
-- 5. Managing them
-- -----------------------------------------------------------------------------

create or replace function public.vehicle_category_create(
  p_organization_id uuid,
  p_name text,
  p_code text default null,
  p_description text default null,
  p_display_order integer default null,
  p_image_path text default null
)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid := p_organization_id;
  v_row public.vehicle_categories;
begin
  if v_org is null
     or not app.is_org_member(v_org)
     or not app.has_min_role(v_org, 'manager'::public.org_role) then
    raise exception 'Agency not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);

  if length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the category a name.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.vehicle_categories c
     where c.organization_id = v_org
       and c.archived_at is null
       and lower(btrim(c.name)) = lower(btrim(p_name))
  ) then
    raise exception 'This agency already has a category called %.', btrim(p_name)
      using errcode = '23505';
  end if;

  insert into public.vehicle_categories (
    organization_id, name, code, description, display_order, image_path, created_by
  ) values (
    v_org, btrim(p_name), nullif(btrim(coalesce(p_code, '')), ''),
    nullif(btrim(coalesce(p_description, '')), ''),
    coalesce(p_display_order, (
      select coalesce(max(display_order), 0) + 10
        from public.vehicle_categories where organization_id = v_org
    )),
    nullif(btrim(coalesce(p_image_path, '')), ''),
    (select auth.uid())
  )
  returning * into v_row;

  return v_row;
end;
$fn$;

create or replace function public.vehicle_category_update(
  p_category_id uuid,
  p_name text,
  p_code text default null,
  p_description text default null,
  p_display_order integer default null,
  p_image_path text default null
)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.vehicle_categories;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id for update;
  if v_row.id is null
     or not app.is_org_member(v_row.organization_id)
     or not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the category a name.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.vehicle_categories c
     where c.organization_id = v_row.organization_id
       and c.id <> p_category_id
       and c.archived_at is null
       and lower(btrim(c.name)) = lower(btrim(p_name))
  ) then
    raise exception 'This agency already has a category called %.', btrim(p_name)
      using errcode = '23505';
  end if;

  update public.vehicle_categories
     set name = btrim(p_name),
         code = nullif(btrim(coalesce(p_code, '')), ''),
         description = nullif(btrim(coalesce(p_description, '')), ''),
         display_order = coalesce(p_display_order, display_order),
         image_path = nullif(btrim(coalesce(p_image_path, '')), '')
   where id = p_category_id
  returning * into v_row;

  return v_row;
end;
$fn$;

/*
 * Archive, not delete. A category vehicles still carry cannot be retired out
 * from under them: the agency is told how many to move first, by number, so it
 * knows the size of the job rather than being told "no".
 */
create or replace function public.vehicle_category_archive(p_category_id uuid)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.vehicle_categories;
  v_assigned bigint;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id for update;
  if v_row.id is null
     or not app.is_org_member(v_row.organization_id)
     or not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  select count(*) into v_assigned from public.vehicles where category_id = p_category_id;
  if v_assigned > 0 then
    raise exception
      'This category is still on % vehicle(s), so it cannot be archived yet.', v_assigned
      using errcode = '23514',
            hint = 'Move those vehicles to another category, or set them to Uncategorized, and archive it then.';
  end if;

  update public.vehicle_categories
     set archived_at = now(), archived_by = (select auth.uid())
   where id = p_category_id
  returning * into v_row;

  return v_row;
end;
$fn$;

create or replace function public.vehicle_category_restore(p_category_id uuid)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.vehicle_categories;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id for update;
  if v_row.id is null
     or not app.is_org_member(v_row.organization_id)
     or not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if exists (
    select 1 from public.vehicle_categories c
     where c.organization_id = v_row.organization_id
       and c.id <> p_category_id
       and c.archived_at is null
       and lower(btrim(c.name)) = lower(btrim(v_row.name))
  ) then
    raise exception 'This agency already has an active category called %.', v_row.name
      using errcode = '23505';
  end if;

  update public.vehicle_categories
     set archived_at = null, archived_by = null
   where id = p_category_id
  returning * into v_row;

  return v_row;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 6. Assigning vehicles, one or many
--
--    THE ONLY COLUMNS THIS WRITES are `category_id` and, through the mirror
--    trigger, `category`. Not the daily rate, not the distance rate, not the
--    included distance, not the deposit, not a protection charge, and nothing
--    on any rental that already exists.
-- -----------------------------------------------------------------------------

create or replace function public.vehicle_set_category(
  p_vehicle_ids uuid[],
  p_category_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid;
  v_count integer;
begin
  if p_vehicle_ids is null or array_length(p_vehicle_ids, 1) is null then
    raise exception 'Choose at least one vehicle.' using errcode = '23514';
  end if;

  select distinct v.organization_id into v_org
    from public.vehicles v where v.id = any (p_vehicle_ids);
  if v_org is null then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  if (select count(distinct v.organization_id) from public.vehicles v
       where v.id = any (p_vehicle_ids)) <> 1 then
    raise exception 'Those vehicles do not all belong to one agency.' using errcode = '23514';
  end if;
  if (select count(*) from public.vehicles v where v.id = any (p_vehicle_ids))
     <> array_length(p_vehicle_ids, 1) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;

  if not app.is_org_member(v_org)
     or not app.has_min_role(v_org, 'manager'::public.org_role) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);

  -- NULL is Uncategorized, and is a legitimate destination.
  if p_category_id is not null then
    if not exists (
      select 1 from public.vehicle_categories c
       where c.id = p_category_id and c.organization_id = v_org
    ) then
      raise exception 'Category not found.' using errcode = 'P0002';
    end if;
    if exists (
      select 1 from public.vehicle_categories c
       where c.id = p_category_id and c.archived_at is not null
    ) then
      raise exception 'That category has been archived, so vehicles cannot be moved into it.'
        using errcode = '23514';
    end if;
  end if;

  update public.vehicles
     set category_id = p_category_id
   where id = any (p_vehicle_ids)
     and organization_id = v_org
     and category_id is distinct from p_category_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$fn$;

comment on function public.vehicle_set_category(uuid[], uuid) is
  'Assigns one commercial category to one or many vehicles, or NULL for Uncategorized. Writes the assignment and nothing else: no rate, no allowance, no deposit and no existing rental is altered.';

-- -----------------------------------------------------------------------------
-- 7. Reading them, with the number of vehicles in each
-- -----------------------------------------------------------------------------

create or replace function public.vehicle_category_list(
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
  active_vehicle_count bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid := p_organization_id;
begin
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Agency not found.' using errcode = 'P0002';
  end if;

  return query
  select c.id, c.name, c.code, c.description, c.image_path, c.display_order, c.archived_at,
         coalesce(counts.total, 0) as vehicle_count,
         coalesce(counts.active, 0) as active_vehicle_count
    from public.vehicle_categories c
    left join lateral (
      -- `archived_at` is how a vehicle leaves the fleet; there is no `retired`
      -- status. The two counts are "everything ever assigned" and "still on
      -- the books", because an agency reorganising its classes needs both.
      select count(*) as total,
             count(*) filter (where v.archived_at is null) as active
        from public.vehicles v where v.category_id = c.id
    ) counts on true
   where c.organization_id = v_org
     and (p_include_archived or c.archived_at is null)
   order by c.display_order, c.name;
end;
$fn$;

/*
 * Fleet composition. One row per category plus one for Uncategorized, which is
 * why this is not simply a group-by on the list above: an agency needs to see
 * how much of its fleet is unclassified, and a left join from the category
 * table can never show that.
 */
create or replace function public.fleet_composition_by_category(p_organization_id uuid)
returns table (
  category_id uuid,
  category_name text,
  display_order integer,
  vehicle_count bigint,
  available_count bigint,
  rented_count bigint,
  archived_count bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid := p_organization_id;
begin
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Agency not found.' using errcode = 'P0002';
  end if;

  return query
  select c.id,
         coalesce(c.name, 'Uncategorized'),
         -- Uncategorized sorts last, whatever orders the agency has chosen.
         coalesce(c.display_order, 2147483647),
         count(v.id),
         count(v.id) filter (
           where v.archived_at is null and v.status = 'available'::public.vehicle_status),
         count(v.id) filter (
           where v.archived_at is null and v.status = 'rented'::public.vehicle_status),
         count(v.id) filter (where v.archived_at is not null)
    from public.vehicles v
    left join public.vehicle_categories c on c.id = v.category_id
   where v.organization_id = v_org
   group by c.id, c.name, c.display_order
   order by 3, 2;
end;
$fn$;

comment on function public.fleet_composition_by_category(uuid) is
  'How the fleet divides across commercial categories, including an Uncategorized row. Counts vehicles only; it states no money and computes no rate.';

-- The trigger functions fire as the table owner and need no EXECUTE grant of
-- their own; the private schema grants nothing to anon, and these are no
-- exception.
revoke all on function app.set_vehicle_category_mirror() from public, anon, authenticated;
revoke all on function app.sync_vehicle_category_rename() from public, anon, authenticated;

revoke all on function public.vehicle_category_create(uuid, text, text, text, integer, text) from public, anon;
revoke all on function public.vehicle_category_update(uuid, text, text, text, integer, text) from public, anon;
revoke all on function public.vehicle_category_archive(uuid) from public, anon;
revoke all on function public.vehicle_category_restore(uuid) from public, anon;
revoke all on function public.vehicle_set_category(uuid[], uuid) from public, anon;
revoke all on function public.vehicle_category_list(uuid, boolean) from public, anon;
revoke all on function public.fleet_composition_by_category(uuid) from public, anon;

grant execute on function public.vehicle_category_create(uuid, text, text, text, integer, text) to authenticated;
grant execute on function public.vehicle_category_update(uuid, text, text, text, integer, text) to authenticated;
grant execute on function public.vehicle_category_archive(uuid) to authenticated;
grant execute on function public.vehicle_category_restore(uuid) to authenticated;
grant execute on function public.vehicle_set_category(uuid[], uuid) to authenticated;
grant execute on function public.vehicle_category_list(uuid, boolean) to authenticated;
grant execute on function public.fleet_composition_by_category(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Purge. A category is tenant-owned.
--
--    The WHOLE list is restated, in the order 20270206100000 left it, with one
--    entry added. `vehicles` holds its category with `on delete restrict`, so
--    the category has to go AFTER the vehicles and before the organization.
-- -----------------------------------------------------------------------------

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    'notification_preferences', 'notification_states', 'notification_events',
    'customer_messages',
    'operational_events',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- An assessment points at the proposal it raised and at the incident it
    -- assessed, so it goes before both.
    'rental_damage_assessments',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- A condition photo holds its inspection and assignment with `on delete
    -- restrict`, so it goes before both.
    'rental_condition_photos',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    -- Half of a deposit deduction is a payment pointing at the charge it
    -- settles, with `on delete restrict`.
    'payments',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    -- A disposal holds its vehicle with `on delete restrict`.
    'vehicle_disposals',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    -- A vehicle holds its category with `on delete restrict`, so the category
    -- goes after the vehicles.
    'vehicle_categories',
    'organization_tax_versions', 'organization_taxes',
    -- The record of what a retired setting last held (20270207100000), beside
    -- the table it was retired from.
    'retired_setting_audit',
    'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 9. The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_tables text[];
  v_bad bigint;
begin
  -- A CATEGORY CARRIES NO PRICING. This is the safeguard the directive asked
  -- for, enforced in the schema rather than promised in a comment: if anybody
  -- ever adds a rate, an allowance or a deposit to this table, the next
  -- migration to run this block refuses.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicle_categories'
       and (column_name like '%rate%' or column_name like '%_minor'
            or column_name like '%deposit%' or column_name like '%distance%'
            or column_name like '%price%' or column_name like '%currency%')
  ) then
    raise exception 'A vehicle category acquired pricing. Vehicle-level pricing is authoritative.';
  end if;

  -- NOR ANY VEHICLE ATTRIBUTE. Classification is separate from what the
  -- vehicle is.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicle_categories'
       and column_name in ('body_type', 'fuel_type', 'transmission', 'seats',
                           'doors', 'drivetrain')
  ) then
    raise exception 'A vehicle category acquired a vehicle attribute.';
  end if;

  -- The attributes are still on the vehicle, where they belong.
  if (
    select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicles'
       and column_name in ('body_type', 'fuel_type', 'transmission', 'seats',
                           'doors', 'drivetrain')
  ) <> 6 then
    raise exception 'A vehicle attribute went missing.';
  end if;

  -- NO RESERVATION CAN NAME A CATEGORY YET. Category-level booking waits for
  -- inventory allocation, substitution and concurrency safeguards.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name in ('rentals', 'booking_leads')
       and column_name like '%categor%'
  ) then
    raise exception 'A reservation acquired a category commitment before the safeguards exist.';
  end if;

  -- The backfill is complete: no vehicle carries category text without an
  -- assignment to match it.
  select count(*) into v_bad
    from public.vehicles
   where category is not null and btrim(category) <> '' and category_id is null;
  if v_bad > 0 then
    raise exception 'The category backfill missed % vehicle(s).', v_bad;
  end if;

  -- And the mirror agrees with the assignment everywhere.
  select count(*) into v_bad
    from public.vehicles v
    left join public.vehicle_categories c on c.id = v.category_id
   where coalesce(v.category, '') is distinct from coalesce(c.name, '');
  if v_bad > 0 then
    raise exception 'The category mirror disagrees with the assignment on % vehicle(s).', v_bad;
  end if;

  -- Purge inventory: present once, after the vehicles that hold it.
  v_tables := app.organization_purge_tables();
  if not ('vehicle_categories' = any (v_tables)) then
    raise exception 'Vehicle categories are not in the purge inventory.';
  end if;
  if (select count(*) from unnest(v_tables) t) <> (select count(distinct t) from unnest(v_tables) t) then
    raise exception 'The purge inventory contains a duplicate.';
  end if;
  if array_position(v_tables, 'vehicle_categories') < array_position(v_tables, 'vehicles') then
    raise exception 'A category would be purged while vehicles still hold it.';
  end if;

  -- Tenant isolation and write protection.
  if has_table_privilege('anon', 'public.vehicle_categories', 'select') then
    raise exception 'anon can read vehicle categories.';
  end if;
  if has_table_privilege('authenticated', 'public.vehicle_categories', 'insert')
     or has_table_privilege('authenticated', 'public.vehicle_categories', 'update')
     or has_table_privilege('authenticated', 'public.vehicle_categories', 'delete') then
    raise exception 'A vehicle category is writable straight from a client.';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicle_categories' and c.relrowsecurity
  ) then
    raise exception 'Row level security is not enabled on vehicle categories.';
  end if;

  -- Deletion of a referenced category is refused by the catalog, not by hope.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.vehicles'::regclass
       and conname = 'vehicles_category_fkey'
       and confdeltype = 'r'
  ) then
    raise exception 'A category referenced by vehicles could be deleted.';
  end if;
end;
$assertions$;
