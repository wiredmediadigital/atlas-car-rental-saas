-- =============================================================================
-- The fleet read model returns `doors`
--
-- `public.vehicles.doors` has existed since 20260813090300_fleet.sql, with the
-- same `between 1 and 9` check `seats` carries. The public booking RPCs return
-- it and the public vehicle card prints it. `public.vehicle_fleet` -- the read
-- model every staff screen reads a vehicle from -- does not.
--
-- That is not merely a missing field on a page. `fetchVehicle` selects from
-- `vehicle_fleet` and hands the row to `vehicleToFormInput`, which builds the
-- staff edit form. A form field fed from a column the view does not return
-- opens BLANK on a vehicle that has a real value, and saving the untouched
-- form writes that blank back as null. That is UAT-001 exactly: a configured
-- vehicle reopened without its configuration, and the next unrelated edit
-- destroyed it. The view had to return `pricing_model` before the form could
-- read it (20261205100000); `doors` is the same shape of defect, caught before
-- rather than after, and this migration must land with -- or before -- the UI
-- change that adds the field.
--
-- WHAT THIS CHANGES: one column, appended. The body below is the view as
-- 20261205100000 left it, copied rather than retyped, with `v.doors` added
-- after `v.included_distance` and nothing else touched. Appending is all
-- `create or replace view` permits and all that is wanted: every existing
-- consumer keeps the shape it reads today.
--
-- `security_invoker` and the grants are restated rather than assumed. Losing
-- either would turn a tenant-scoped read model into a leak, and a replace that
-- quietly dropped them would look like success.
--
-- NOTHING IS BACKFILLED. `vehicles.doors` already holds whatever it holds;
-- this migration only lets the fleet read it.
--
-- NOT IN SCOPE: `public.vehicles_import_batch` still drops `doors` -- its
-- `jsonb_to_recordset` column list does not name the column, so a CSV import
-- cannot set it. That is a separate, later migration and a separate decision.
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
    v.doors
   FROM vehicles v
     LEFT JOIN LATERAL ( SELECT r.id,
            r.reference,
            r.customer_id,
            r.ends_at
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
  'The fleet read model: one row per vehicle with its status, next rental, maintenance position and its complete pricing configuration. The pricing columns are here rather than in a second view because two projections of the same table with different pricing fields is how a $30 vehicle produced a rental at nought.';

revoke all on public.vehicle_fleet from anon, authenticated;
grant select on public.vehicle_fleet to authenticated;
