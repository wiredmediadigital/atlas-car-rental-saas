-- =============================================================================
-- 20261205100000_one_vehicle_pricing_contract.sql
--
-- UAT-001, UAT-003 and UAT-004: one root cause, and it is this view.
--
-- WHAT WAS WRONG
--
-- `public.vehicle_fleet` is the read model every vehicle screen, the rental
-- wizard's picker and the calendar read. It carried `daily_rate_minor` and
-- **not** `pricing_model`, `base_charge_minor`, `distance_rate_minor` or
-- `included_distance`.
--
-- `20261202100100` added those four columns to `public.vehicles` and exposed
-- them through a SECOND view, `public.vehicle_fleet_pricing`, which **nothing
-- has ever read**. The application went on reading `vehicle_fleet`, which did
-- not have them.
--
-- WHAT THAT PRODUCED, precisely
--
-- `inheritedPricingTerms()` reads `vehicle.pricing_model`, which arrived
-- `undefined`. `pricingModelUses(undefined).dailyRate` is **false**, so
-- `normalisePricingTerms` cleared the day rate it had just been given. A
-- vehicle at $30 a day produced a rental at nought, with no hire line at all.
-- That is the owner's draft RNT-2026-00010: `daily_rate_minor = 0`,
-- `billable_days = 3`, `total_minor = 0`, no line items, against a vehicle
-- whose `daily_rate_minor` is 3000.
--
-- The same gap made editing a vehicle destructive. `fetchVehicle` reads this
-- view, so the form reopened with the model defaulted and the distance fields
-- blank; saving then wrote those blanks back over a real configuration. A
-- configuration that cannot be read back looks like one that did not save.
--
-- ONE CONTRACT, NOT TWO
--
-- The four columns are appended here to the view the application actually
-- reads, and `vehicle_fleet_pricing` is dropped. Two projections of the same
-- table with different pricing fields is the defect, not the cure: whichever
-- one a caller picked, it could be the one without the figures.
--
-- Appending is all `create or replace view` permits and all that is wanted:
-- every existing consumer keeps the shape it reads today. The body below is
-- `pg_get_viewdef()` of the DEPLOYED view with four lines added and nothing
-- else changed, diffed against it rather than retyped — the rule this
-- programme adopted after three rebuilds silently dropped behaviour.
-- `security_invoker` is restated rather than assumed, because losing it would
-- turn a tenant-scoped read model into a leak.
--
-- NOTHING IS BACKFILLED OR REWRITTEN. Vehicles whose configuration was
-- overwritten before this fix keep what they now hold; what they should have
-- said is the owner's decision. The evidence is in the remediation report.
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
    v.included_distance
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
          WHERE m.organization_id = v.organization_id AND m.vehicle_id = v.id) maintenance ON true;;

comment on view public.vehicle_fleet is
  'The fleet read model: one row per vehicle with its status, next rental, maintenance position and its complete pricing configuration. The pricing columns are here rather than in a second view because two projections of the same table with different pricing fields is how a $30 vehicle produced a rental at nought.';

revoke all on public.vehicle_fleet from anon, authenticated;
grant select on public.vehicle_fleet to authenticated;

-- -----------------------------------------------------------------------------
-- The competing projection goes
--
-- `vehicle_fleet_pricing` was added by 20261202100100 and read by nothing, in
-- any migration, Edge Function or screen. Keeping it would leave two answers
-- to "what does this vehicle cost", which is the defect this migration exists
-- to close.
--
-- Safe to drop rather than deprecate: no view, function, policy or client
-- selects from it, so nothing historical depends on it. `restrict` rather
-- than `cascade`, so if that is wrong the migration fails loudly instead of
-- taking something else with it.
-- -----------------------------------------------------------------------------

drop view if exists public.vehicle_fleet_pricing restrict;

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The four columns, the invoker flag, the grants, and the absence of the
-- second projection. A view that silently failed to gain a column would
-- surface as a zero-dollar rental rather than as an error, which is exactly
-- the failure this is for.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_name text;
begin
  foreach v_name in array array['pricing_model', 'base_charge_minor',
                                'distance_rate_minor', 'included_distance',
                                'daily_rate_minor']
  loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'vehicle_fleet'
         and column_name = v_name
    ) then
      raise exception 'Pricing contract: vehicle_fleet is missing %.', v_name;
    end if;
  end loop;

  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicle_fleet_pricing'
  ) then
    raise exception 'Pricing contract: the competing projection is still here.';
  end if;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'vehicle_fleet'
       and c.reloptions @> array['security_invoker=true']
  ) then
    raise exception 'Pricing contract: vehicle_fleet is no longer security_invoker.';
  end if;

  if has_table_privilege('anon', 'public.vehicle_fleet', 'select') then
    raise exception 'Pricing contract: anon can read the fleet.';
  end if;
  if not has_table_privilege('authenticated', 'public.vehicle_fleet', 'select') then
    raise exception 'Pricing contract: the agency cannot read its own fleet.';
  end if;
end
$verify$;
