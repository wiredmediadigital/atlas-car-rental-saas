-- =============================================================================
-- The fleet read model learns the category, and whether the car is back
-- =============================================================================
--
-- TWO THINGS, one view, because `create or replace view` rewrites the whole
-- definition either way and two migrations would mean restating every column
-- twice.
--
-- 1. THE CATEGORY, AS A DIMENSION RATHER THAN A WORD. `20270208100000` gave
--    vehicles a `category_id` and left `vehicle_fleet` projecting only the
--    free text it mirrors. Filtering, grouping and every fleet report were
--    therefore still matching on a string. The view now carries the
--    identifier, the canonical name, the code, the display order and the
--    optional ACRISS classification, so a filter is a key comparison and a
--    grouping has a stable order. The text column stays exactly where it is,
--    for the readers that have not moved yet.
--
-- 2. WHETHER THE CAR IS ACTUALLY BACK. From owner UAT: a returned vehicle was
--    still presented as currently rented. It is: `rental_check_in` records the
--    return without closing the rental, and the rental holds the vehicle until
--    `rental_complete`. That occupancy rule is correct and is NOT changed here
--    -- `effective_status`, `is_available_now` and both laterals keep exactly
--    the conditions they had. What was missing was the fact itself: the view
--    said which rental the car is out on but never that the car had come back,
--    so no screen could tell the difference. It now can, and the interface
--    distinguishes "with the customer" from "back, waiting to be completed" --
--    the distinction the rental badge has drawn since W2-F09.
--
-- WHAT DOES NOT MOVE. No existing column changes name, position or type. No
-- availability rule, no reservation, no price and no row. `security_invoker`
-- stays true, so every reader is still filtered by the policies on the tables
-- underneath.
-- =============================================================================

set search_path = public, extensions, pg_temp;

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
    current_rental.returned_at AS current_rental_returned_at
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


-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_missing text;
begin
  -- Every column a reader already had is still there, under the same name.
  select string_agg(needed, ', ') into v_missing
    from unnest(array[
      'vehicle_id','organization_id','make','model','registration_plate','category',
      'effective_status','operational_status','is_available_now','current_rental_id',
      'current_rental_reference','current_rental_ends_at','next_rental_id',
      'pricing_model','base_charge_minor','distance_rate_minor','included_distance',
      'body_type','fuel_type','transmission','seats','drivetrain','doors',
      'public_booking_enabled','archived_at'
    ]) as needed
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'vehicle_fleet'
        and column_name = needed
   );
  if v_missing is not null then
    raise exception 'The fleet read model lost: %', v_missing;
  end if;

  -- And the new ones are there.
  select string_agg(needed, ', ') into v_missing
    from unnest(array[
      'category_id','category_name','category_code','category_display_order',
      'acriss_code','current_rental_returned_at'
    ]) as needed
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'vehicle_fleet'
        and column_name = needed
   );
  if v_missing is not null then
    raise exception 'The fleet read model is missing: %', v_missing;
  end if;

  -- The occupancy rule is untouched: a returned-but-open rental still holds
  -- its vehicle. If that stops being true it is a change to availability, and
  -- it does not belong in a presentation fix.
  if not exists (
    select 1 from pg_views
     where schemaname = 'public' and viewname = 'vehicle_fleet'
       and definition like '%rented%'
       and definition like '%current_rental.id IS NOT NULL%'
  ) then
    raise exception 'The occupancy rule changed. A returned rental must still hold its vehicle.';
  end if;

  -- The caller is still filtered by their own policies.
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicle_fleet'
       and array_to_string(c.reloptions, ',') like '%security_invoker=true%'
  ) then
    raise exception 'The fleet read model is no longer security_invoker.';
  end if;

  -- A category still carries no pricing, and the view must not invent one.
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
end;
$assertions$;
