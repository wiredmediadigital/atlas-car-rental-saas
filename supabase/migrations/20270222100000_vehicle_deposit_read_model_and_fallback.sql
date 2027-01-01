-- =============================================================================
-- The fleet read model must return the deposit override, and the form must be
-- able to name what it would fall back to
-- =============================================================================
--
-- TWO OWNER-UAT DEFECTS, ONE SHAPE. RD-UAT-005, staging, 2027-01-01.
--
--   RD-UAT-005-03. A $750 vehicle deposit override saved correctly, took
--   effect, and was GONE after the next unrelated save. `public.vehicles`
--   gained `deposit_minor` in 20270216100000; `public.vehicle_fleet` was last
--   rebuilt in 20270210100000, six days EARLIER, and therefore never projected
--   it. `fetchVehicle` selects `*` from that view, so the row handed to the
--   edit form carried no `deposit_minor` at all. `vehicleToFormInput` reads
--   `undefined`, seeds the box empty, the schema reads empty as "inherit",
--   and the save writes null over the configured override. The owner cleared
--   nothing. The read model could not tell the form what was there.
--
--   RD-UAT-005-01. The box's help text said "Leave empty to inherit $750.00
--   from this vehicle." A vehicle cannot inherit from itself. The screen was
--   handed `rental_resolve_deposit_requirement`, which resolves the EFFECTIVE
--   requirement -- the vehicle's own override first -- and the form labelled
--   that as the inherited figure. The question the field actually raises is a
--   different one: what would apply if this override were removed.
--
-- THIS IS THE SAME DEFECT CLASS AS 20261205100000 (`pricing_model` missing
-- from the view priced a $30 vehicle at nought), 20261226100000 (`doors`) and
-- 20270210100000 (`category_id`). A column the application writes and the read
-- model does not return is indistinguishable, in the browser, from a column
-- nobody has set -- and the next save persists that misreading.
--
-- WHY A MIGRATION AND NOT A FRONTEND CORRECTION. The persisted value lives in
-- `public.vehicles.deposit_minor` and the editor is initialized from
-- `public.vehicle_fleet`. Nothing the browser can do makes a column the view
-- does not return appear in the row; reading it from a second place would put
-- a vehicle's deposit in two sources at once, which is what section 4.2 of the
-- remediation directive refuses. Resolving the fallback in the browser would
-- do the same to the policy hierarchy. Both belong in the database, which is
-- where the hierarchy already lives.
--
-- WHAT DELIBERATELY DOES NOT CHANGE.
--
--   * NO DATA STATEMENT. There is no insert, update or delete in this file.
--     No vehicle is reclassified, no override is reconstructed, no category
--     is created, renamed or archived, and the two vehicles owner UAT found
--     are not touched. Restoring them is a separate, owner-approved step.
--   * THE HIERARCHY IS UNCHANGED: vehicle override, then category override,
--     then agency default, then nothing. `app.resolve_deposit_requirement`
--     keeps answering exactly what it answered before -- it is restated here
--     so that the one implementation of that order can also answer the
--     fallback question, rather than a second copy of it being written.
--   * NO FROZEN REQUIREMENT MOVES. `app.freeze_rental_deposit_default` is not
--     redefined and still reads the two-argument resolver, whose behaviour is
--     identical. A confirmed rental keeps the figure it was signed with.
--   * NO BOUNDARY MOVES. The view stays `security_invoker`, `anon` stays
--     without privilege, the new function is `security invoker` with a
--     membership check for the message only, and `app` stays unexposed.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- ---------------------------------------------------------------- 1. the read model returns it
--
-- Restated verbatim from 20270210100000 with ONE column appended. The whole
-- definition is repeated because a view is not a patchable object, and the
-- column goes LAST because `create or replace view` may only add to the end
-- of a projection -- inserting it beside the other commercial terms renames
-- `current_rental_returned_at` and is refused. Every other line is
-- byte-identical to the definition this replaces.
create or replace view public.vehicle_fleet
with (security_invoker = true) as
 SELECT v.id AS vehicle_id,
    v.organization_id,
    v.make,
    v.model,
    v.model_year,
    v.registration_plate,
    v.vin,
    v.color,
    v.category,
    v.fuel_type,
    v.transmission,
    v.seats,
    v.odometer,
    v.daily_rate_minor,
    v.currency,
    v.insurance_expires_on,
    v.inspection_expires_on,
    v.registration_expires_on,
    v.next_service_on,
    v.notes,
    v.created_at,
    v.updated_at,
    v.archived_at,
    v.status AS operational_status,
    current_rental.id AS current_rental_id,
    current_rental.reference AS current_rental_reference,
    current_rental.customer_id AS current_customer_id,
    current_rental.ends_at AS current_rental_ends_at,
    next_rental.id AS next_rental_id,
    next_rental.reference AS next_rental_reference,
    next_rental.customer_id AS next_customer_id,
    next_rental.starts_at AS next_rental_starts_at,
        CASE
            WHEN v.archived_at IS NOT NULL THEN 'unavailable'::vehicle_status
            WHEN v.status <> 'available'::vehicle_status THEN v.status
            WHEN maintenance.active_id IS NOT NULL THEN 'maintenance'::vehicle_status
            WHEN current_rental.id IS NOT NULL THEN 'rented'::vehicle_status
            WHEN next_rental.id IS NOT NULL AND next_rental.starts_at <= now() THEN 'reserved'::vehicle_status
            ELSE 'available'::vehicle_status
        END AS effective_status,
    v.archived_at IS NULL AND v.status = 'available'::vehicle_status AND maintenance.active_id IS NULL AND current_rental.id IS NULL AND (next_rental.id IS NULL OR next_rental.starts_at > now()) AS is_available_now,
    v.acquisition_method,
    v.acquired_on,
    v.acquisition_price_minor,
    v.acquisition_currency,
    v.acquisition_supplier,
    v.acquisition_notes,
    v.public_booking_enabled,
    maintenance.active_id AS maintenance_id,
    maintenance.active_reference AS maintenance_reference,
    maintenance.active_title AS maintenance_title,
    maintenance.active_start AS maintenance_scheduled_start,
    maintenance.active_expected_completion AS maintenance_expected_completion,
    maintenance.active_actual_start AS maintenance_actual_start,
    maintenance.active_overdue AS maintenance_overdue,
    maintenance.upcoming_id AS upcoming_maintenance_id,
    maintenance.upcoming_reference AS upcoming_maintenance_reference,
    maintenance.upcoming_start AS upcoming_maintenance_start,
    maintenance.upcoming_expected_completion AS upcoming_maintenance_expected_completion,
    v.off_road_reason,
    v.off_road_at,
    v.status = 'maintenance'::vehicle_status AS legacy_maintenance_restriction,
    v.status = 'unavailable'::vehicle_status AS off_road_restriction,
    maintenance.open_count AS open_maintenance_count,
    v.pricing_model,
    v.base_charge_minor,
    v.distance_rate_minor,
    v.included_distance,
    v.doors,
    v.body_type,
    v.drivetrain,
    v.luggage_capacity,
    v.vehicle_equipment,
    v.category_id,
    category.name AS category_name,
    category.code AS category_code,
    category.display_order AS category_display_order,
    v.acriss_code,
    current_rental.returned_at AS current_rental_returned_at,
    -- RD-UAT-005-03. The per-vehicle deposit override, added to
    -- `public.vehicles` by 20270216100000 and never projected here.
    -- NULL means the vehicle inherits; 0 is an explicit no-deposit.
    --
    -- LAST IN THE LIST, and that is a constraint rather than a preference:
    -- `create or replace view` may only APPEND columns, so putting this
    -- beside the other commercial terms would rename an existing one.
    v.deposit_minor
   FROM vehicles v
     LEFT JOIN vehicle_categories category
       ON category.id = v.category_id AND category.organization_id = v.organization_id
     LEFT JOIN LATERAL ( SELECT r.id,
            r.reference,
            r.customer_id,
            r.ends_at,
            r.returned_at
           FROM rentals r
          WHERE r.vehicle_id = v.id AND r.status = 'active'::rental_status
          ORDER BY (r.returned_at IS NOT NULL), r.starts_at
         LIMIT 1) current_rental ON true
     LEFT JOIN LATERAL ( SELECT r.id,
            r.reference,
            r.customer_id,
            r.starts_at
           FROM rentals r
          WHERE r.vehicle_id = v.id AND r.status = 'reserved'::rental_status AND r.ends_at > now()
          ORDER BY r.starts_at
         LIMIT 1) next_rental ON true
     LEFT JOIN LATERAL ( SELECT (array_agg(m.id ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_id,
            (array_agg(m.reference ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_reference,
            (array_agg(m.title ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_title,
            (array_agg(m.scheduled_start ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_start,
            (array_agg(m.expected_completion ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_expected_completion,
            (array_agg(m.actual_start ORDER BY (m.status = 'in_progress'::maintenance_status) DESC, m.scheduled_start NULLS FIRST) FILTER (WHERE m.status = 'in_progress'::maintenance_status OR m.status = 'scheduled'::maintenance_status AND m.scheduled_start <= now() AND (m.expected_completion IS NULL OR m.expected_completion > now())))[1] AS active_actual_start,
            bool_or(m.status = 'in_progress'::maintenance_status AND m.expected_completion IS NOT NULL AND m.expected_completion < now()) AS active_overdue,
            (array_agg(m.id ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_id,
            (array_agg(m.reference ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_reference,
            (array_agg(m.scheduled_start ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_start,
            (array_agg(m.expected_completion ORDER BY m.scheduled_start) FILTER (WHERE m.status = 'scheduled'::maintenance_status AND m.scheduled_start > now()))[1] AS upcoming_expected_completion,
            count(*) FILTER (WHERE m.status = ANY (ARRAY['scheduled'::maintenance_status, 'in_progress'::maintenance_status])) AS open_count
           FROM maintenance_records m
          WHERE m.organization_id = v.organization_id AND m.vehicle_id = v.id) maintenance ON true;

comment on view public.vehicle_fleet is
  'One row per vehicle with its occupancy, maintenance, category and commercial terms, filtered by the reader''s own policies. Carries public.vehicles.deposit_minor since 20270222100000: a vehicle''s own deposit override, NULL when it inherits and 0 when it explicitly requires none. A column the vehicle form writes and this view does not return reopens the form blank and is saved blank; see supabase/tests/view-contract.test.ts.';

-- ---------------------------------------------------------------- 2. one implementation of the order
--
-- The three-argument form IS the resolver now. `p_ignore_vehicle_override`
-- answers the only other question the hierarchy is ever asked -- "what would
-- this vehicle require if it set nothing of its own" -- without a second copy
-- of the precedence existing anywhere. Everything else is the body
-- 20270216100000 installed, unchanged, including `is not null` rather than a
-- coalesce, because an explicit zero is an answer.
create or replace function app.resolve_deposit_requirement(
  p_organization_id uuid,
  p_vehicle_id uuid,
  p_ignore_vehicle_override boolean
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

  -- The only new line in this body. Asking what a vehicle would require with
  -- no override of its own is the same question in the same order, one level
  -- down -- not a different hierarchy.
  if coalesce(p_ignore_vehicle_override, false) then
    v_vehicle_deposit := null;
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

revoke all on function app.resolve_deposit_requirement(uuid, uuid, boolean) from public, anon;
grant execute on function app.resolve_deposit_requirement(uuid, uuid, boolean) to authenticated;

-- The two-argument resolver every existing caller uses -- the staff wrapper,
-- and `app.freeze_rental_deposit_default`, which decides what a rental is
-- signed with. Same name, same signature, same answer; it now delegates
-- rather than holding its own copy of the order.
create or replace function app.resolve_deposit_requirement(
  p_organization_id uuid,
  p_vehicle_id uuid
)
returns table (amount_minor bigint, source text)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select r.amount_minor, r.source
    from app.resolve_deposit_requirement(p_organization_id, p_vehicle_id, false) r;
$fn$;

revoke all on function app.resolve_deposit_requirement(uuid, uuid) from public, anon;
grant execute on function app.resolve_deposit_requirement(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- 3. what the editor has to say
--
-- RD-UAT-005-01. The vehicle editor needs four distinct things and had one.
-- The override itself comes off the vehicle row -- that is the persisted
-- value the box edits, and section 4.1 is explicit that it must be. The other
-- two are a question only the hierarchy can answer, so they are answered
-- here:
--
--   effective  -- what this vehicle requires today, its own override
--                 included. The same figure
--                 `rental_resolve_deposit_requirement` returns, out of the
--                 same function, so the editor and the reservation cannot
--                 disagree.
--   fallback   -- what it would require if that override were cleared. This
--                 is what "Clear the vehicle override to inherit ..." names,
--                 and it is the sentence the old text had backwards.
--
-- SECURITY INVOKER, like its sibling. The membership check produces the
-- message; RLS provides the isolation, so another agency's vehicle is
-- invisible to the lookup and the caller is told it does not exist.
create or replace function public.vehicle_deposit_policy(p_vehicle_id uuid)
returns table (
  effective_minor bigint,
  effective_source text,
  fallback_minor bigint,
  fallback_source text
)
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

  return query
    select e.amount_minor, e.source, f.amount_minor, f.source
      from app.resolve_deposit_requirement(v_org, p_vehicle_id, false) e
     cross join app.resolve_deposit_requirement(v_org, p_vehicle_id, true) f;
end
$fn$;

comment on function public.vehicle_deposit_policy(uuid) is
  'What one vehicle requires as a security deposit today and which level decided it, beside what it would require if its own override were cleared. The second pair is what the vehicle editor names when it offers to clear an override; a vehicle cannot inherit from itself, which is the text RD-UAT-005-01 found. Both come from app.resolve_deposit_requirement, so this can never disagree with the figure a reservation is frozen with.';

revoke all on function public.vehicle_deposit_policy(uuid) from public, anon;
grant execute on function public.vehicle_deposit_policy(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_missing text;
begin
  -- The whole column list 20270210100000 guaranteed is still there, under the
  -- same names, plus the one this migration exists for.
  select string_agg(needed, ', ') into v_missing
    from unnest(array[
      'vehicle_id','organization_id','make','model','registration_plate','category',
      'effective_status','operational_status','is_available_now','current_rental_id',
      'current_rental_reference','current_rental_ends_at','next_rental_id',
      'pricing_model','base_charge_minor','distance_rate_minor','included_distance',
      'body_type','fuel_type','transmission','seats','drivetrain','doors',
      'public_booking_enabled','archived_at','category_id','category_name',
      'category_code','category_display_order','acriss_code',
      'current_rental_returned_at','luggage_capacity','vehicle_equipment',
      'deposit_minor'
    ]) as needed
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'vehicle_fleet'
        and column_name = needed
   );
  if v_missing is not null then
    raise exception 'The fleet read model is missing: %', v_missing;
  end if;

  -- Every column the vehicle write payload names must be readable back off a
  -- fleet row. This is the defect class stated as a rule, rather than as the
  -- list of four columns it has caught so far.
  select string_agg(needed, ', ') into v_missing
    from unnest(array[
      'make','model','model_year','registration_plate','vin','color',
      'category_id','category','deposit_minor','fuel_type','transmission',
      'seats','doors','body_type','drivetrain','luggage_capacity',
      'vehicle_equipment','odometer','daily_rate_minor','pricing_model',
      'base_charge_minor','distance_rate_minor','included_distance',
      'public_booking_enabled','currency','insurance_expires_on',
      'inspection_expires_on','registration_expires_on','notes'
    ]) as needed
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'vehicle_fleet'
        and column_name = needed
   );
  if v_missing is not null then
    raise exception 'The vehicle form writes columns the fleet read model cannot return: %', v_missing;
  end if;

  -- Still one projection of a vehicle, still filtered by the reader.
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicle_fleet'
       and array_to_string(c.reloptions, ',') like '%security_invoker=true%'
  ) then
    raise exception 'The fleet read model is no longer security_invoker.';
  end if;
  if has_table_privilege('anon', 'public.vehicle_fleet', 'select') then
    raise exception 'anon can read the fleet.';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and c.relname like 'vehicle_fleet%') <> 1 then
    raise exception 'A second projection of a vehicle appeared.';
  end if;

  -- The occupancy rule is untouched: a returned-but-open rental still holds
  -- its vehicle. This migration is about a deposit column and must not have
  -- changed what "rented" means.
  if not exists (
    select 1 from pg_views
     where schemaname = 'public' and viewname = 'vehicle_fleet'
       and definition like '%rented%'
       and definition like '%current_rental.id IS NOT NULL%'
  ) then
    raise exception 'The occupancy rule changed.';
  end if;

  -- A CATEGORY still carries no pricing in the read model. The `deposit_minor`
  -- added above is the VEHICLE's, projected unprefixed from `v`; this still
  -- refuses a `category_deposit_minor`, which is how a category's policy
  -- would have leaked into the fleet row and become a second source of it.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vehicle_fleet'
       and column_name like 'category%'
       and (column_name like '%rate%' or column_name like '%_minor'
            or column_name like '%deposit%' or column_name like '%distance%'
            or column_name like '%price%')
  ) then
    raise exception 'A category acquired pricing in the fleet read model.';
  end if;

  -- The hierarchy still answers what it answered before, and the new question
  -- is answered by the same function rather than by a second copy of the
  -- order.
  --
  -- Matched on `regprocedure`, which prints the TYPES -- `app.f(uuid,uuid)`.
  -- `pg_get_function_identity_arguments` prints the parameter NAMES as well,
  -- so an assertion written against it fails for a reason that has nothing to
  -- do with the contract it is guarding.
  if not exists (
    select 1 from pg_proc p
     where p.oid::regprocedure::text = 'app.resolve_deposit_requirement(uuid,uuid,boolean)'
  ) or not exists (
    select 1 from pg_proc p
     where p.oid::regprocedure::text = 'app.resolve_deposit_requirement(uuid,uuid)'
  ) then
    raise exception 'The deposit resolver lost one of its two forms.';
  end if;

  -- Neither resolver may be SECURITY DEFINER: a hand-written check must not
  -- become the only thing standing between one agency and another's policy.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('app', 'public')
       and p.proname in ('resolve_deposit_requirement', 'vehicle_deposit_policy')
       and p.prosecdef
  ) then
    raise exception 'A deposit resolver became SECURITY DEFINER.';
  end if;

  -- And the new staff-facing function is closed to anon, like its sibling.
  if has_function_privilege('anon', 'public.vehicle_deposit_policy(uuid)', 'execute') then
    raise exception 'anon can resolve a deposit policy.';
  end if;
  if not has_function_privilege('authenticated', 'public.vehicle_deposit_policy(uuid)', 'execute') then
    raise exception 'A signed-in member cannot resolve a deposit policy.';
  end if;

  -- The freeze trigger is untouched and still reads the two-argument form, so
  -- a confirmed rental keeps the figure it was signed with.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'freeze_rental_deposit_default'
       and pg_get_functiondef(p.oid) like '%app.resolve_deposit_requirement(new.organization_id, new.vehicle_id)%'
  ) then
    raise exception 'The deposit freeze no longer reads the resolver.';
  end if;
end;
$assertions$;
