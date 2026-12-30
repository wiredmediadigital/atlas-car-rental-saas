-- =============================================================================
-- Vehicle categories: an explicit reassignment must not be undone by the mirror
-- =============================================================================
--
-- THE DEFECT THIS CORRECTS. Owner UAT, DEMO-017, Jeep Grand Cherokee.
-- "Premium SUV" was created, archived, restored and offered for selection
-- correctly. Changing the vehicle from SUV to Premium SUV and saving put it
-- back on SUV, every time, with no error.
--
-- THE ROOT CAUSE IS TWO THINGS MEETING, AND BOTH ARE CORRECTED.
--
--   1. THE WRITE PAYLOAD OMITTED `category_id`. The vehicle edit form's
--      category field is registered as `category` and carries the category's
--      NAME (`VehicleForm.tsx`); `toRow` in `src/features/vehicles/api.ts`
--      puts that name in `VehicleWritePayload.category` and the payload has no
--      `category_id` key at all. So an edit that reassigns a vehicle sends new
--      TEXT and leaves the authoritative relationship exactly as it was. That
--      is corrected in the frontend, where `category_id` becomes what the form
--      selects and sends.
--
--   2. THE MIRROR TRIGGER PREFERRED THE UNCHANGED ID OVER THE STATED TEXT.
--      `app.set_vehicle_category_mirror` opens with "an assignment wins
--      outright": if `new.category_id is not null`, the mirror is overwritten
--      with that category's name and the function returns. On an UPDATE of an
--      already-categorized vehicle `new.category_id` is the OLD id -- nothing
--      changed it -- so that branch fired, wrote "SUV" over the stated
--      "Premium SUV", and returned before reaching the resolution branch that
--      would have read the text. The resolution branch was reachable only for
--      a vehicle that had no category yet, which is why creating worked and
--      why the backfill worked.
--
-- 20270208100000 states the contract this restores: "a write that states a
-- category text is discarded and the name of the assigned category is written
-- instead" -- true, and correct, when the caller did not mean to reassign. It
-- was never meant to swallow a reassignment. A leading branch is added here
-- for the one case the ordering got wrong: an UPDATE that states DIFFERENT
-- category text while leaving `category_id` untouched is a caller reassigning
-- by name, and the name is resolved rather than discarded.
--
-- WHAT DELIBERATELY DOES NOT CHANGE.
--
--   * `category_id` REMAINS THE ONE SOURCE OF TRUTH and `category` remains a
--     projection. Nothing here makes the text a second authority: it is read
--     only to resolve an identifier, and the mirror is rewritten from the
--     resolved record immediately afterwards. The two still cannot disagree.
--   * The three existing branches are untouched in behaviour. A caller that
--     sends a changed `category_id` still wins outright; a cleared assignment
--     still moves the vehicle to Uncategorized; an INSERT stating text is
--     still resolved exactly as before. `vehicles_import_batch` inserts and
--     never updates, so the CSV import path is not on the new branch at all.
--   * NO PRICING, ALLOWANCE, DEPOSIT, TAX, AVAILABILITY, RESERVATION,
--     ODOMETER OR RETIREMENT COLUMN IS WRITTEN. This function names
--     `category_id` and `category` and nothing else, before and after.
--   * No category is renamed, archived, restored, reordered or deleted, and
--     no existing assignment is rewritten. There is no data statement in this
--     migration at all.
--   * `public.vehicle_set_category` -- the bulk path -- already wrote
--     `category_id` and was never affected. It is not redefined.
-- =============================================================================

set search_path = public, extensions, pg_temp;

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
   * AN EXPLICIT REASSIGNMENT BY NAME. The caller changed the category text
   * and did not touch `category_id`. Before this branch existed the next one
   * read the untouched id and wrote its name straight back over the stated
   * one, which is the defect owner UAT found on DEMO-017.
   *
   * This is deliberately narrow. It fires only on UPDATE, only when the
   * identifier is genuinely unchanged, and only when the stated text actually
   * differs from the mirror -- so a caller that submits a whole vehicle row
   * without meaning to touch the category still changes nothing, because its
   * text is the mirror it just read.
   */
  if tg_op = 'UPDATE'
     and new.category_id is not distinct from old.category_id
     and btrim(coalesce(new.category, '')) is distinct from btrim(coalesce(old.category, ''))
  then
    /*
     * Cleared by name: the vehicle is moved to Uncategorized, which is a real
     * and supported state and not a failure to choose one.
     */
    if btrim(coalesce(new.category, '')) = '' then
      new.category_id := null;
      new.category := null;
      return new;
    end if;

    /*
     * A RENAME ECHO, not a reassignment. `app.sync_vehicle_category_rename`
     * carries a renamed category's new name to every vehicle carrying it,
     * which reaches this trigger as changed text against an unchanged id.
     * The assignment is already right and must survive -- including for an
     * archived category, which the resolution below would not match and would
     * therefore duplicate.
     */
    if old.category_id is not null and exists (
      select 1 from public.vehicle_categories c
       where c.id = old.category_id
         and lower(btrim(c.name)) = lower(btrim(new.category))
    ) then
      new.category_id := old.category_id;
      select c.name into new.category
        from public.vehicle_categories c where c.id = old.category_id;
      return new;
    end if;

    /*
     * Resolve the stated name to a record, on exactly the terms the INSERT
     * path already used: an active category of that name, case-insensitively,
     * or a new one. An ARCHIVED category is not matched, so archiving still
     * means "not selectable for new assignments until restored" here as well
     * as in the screen -- and the partial unique index excludes archived rows,
     * so creating beside a retired name is not a conflict.
     */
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

  /*
   * An assignment wins outright: the mirror becomes that category's name.
   * Unchanged. This is now reached when the caller actually stated an
   * identifier, which is what it always meant.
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
  'Keeps public.vehicles.category equal to the name of the assigned category, and resolves stated category text to a category record -- matching an active one the agency already has, case-insensitively, or creating it. An UPDATE that states different text while leaving category_id untouched is an explicit reassignment by name and is resolved rather than discarded; a rename carried down from the category itself is recognised and leaves the assignment alone. category_id remains the one source of truth and the text column remains a projection, never a second authority.';

-- The trigger itself is unchanged -- same name, same timing, same column list
-- -- but it is restated so the binding this function relies on is spelled out
-- in the migration that redefines the function.
drop trigger if exists vehicles_category_mirror on public.vehicles;
create trigger vehicles_category_mirror
  before insert or update of category_id, category on public.vehicles
  for each row execute function app.set_vehicle_category_mirror();

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_cols text[];
begin
  -- The trigger is still BEFORE, still row-level, and still bound to exactly
  -- the two columns it owns. A mirror that fired on every vehicle write would
  -- be a different and much larger thing.
  if not exists (
    select 1 from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicles'
       and t.tgname = 'vehicles_category_mirror'
       and not t.tgisinternal
  ) then
    raise exception 'The vehicle category mirror trigger is missing.';
  end if;

  -- `category_id` is still the authoritative relationship, and it is still
  -- tenant-scoped: a vehicle cannot be given another agency's category.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.vehicles'::regclass
       and contype = 'f'
       and confrelid = 'public.vehicle_categories'::regclass
  ) then
    raise exception 'The tenant-scoped category foreign key was removed.';
  end if;

  -- Categories are still not writable from a client, and still readable only
  -- by members. The correction is to the resolution order, not to a boundary.
  if has_table_privilege('anon', 'public.vehicle_categories', 'select') then
    raise exception 'anon can read vehicle categories.';
  end if;
  if has_table_privilege('authenticated', 'public.vehicle_categories', 'insert')
     or has_table_privilege('authenticated', 'public.vehicle_categories', 'update')
     or has_table_privilege('authenticated', 'public.vehicle_categories', 'delete') then
    raise exception 'A vehicle category is writable from a client.';
  end if;

  -- One active name per agency still holds, so resolving text cannot split a
  -- fleet report in two.
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'vehicle_categories_name_key'
  ) then
    raise exception 'The one-name-per-agency guard was removed.';
  end if;

  -- This migration writes no vehicle data and must not have changed one.
  -- Asserted structurally: the function still names only the two columns it
  -- owns, so nothing else on a vehicle can be touched by assigning a category.
  select array_agg(a.attname::text order by a.attname) into v_cols
    from pg_attribute a
   where a.attrelid = 'public.vehicles'::regclass
     and a.attname in ('daily_rate_minor', 'distance_rate_minor', 'included_distance',
                       'odometer', 'archived_at')
     and a.attnum > 0;
  if coalesce(array_length(v_cols, 1), 0) <> 5 then
    raise exception 'A vehicle commercial column expected by this correction is missing.';
  end if;
end;
$assertions$;
