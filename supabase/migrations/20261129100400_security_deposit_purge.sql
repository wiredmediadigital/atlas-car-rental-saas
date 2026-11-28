-- =============================================================================
-- WP5 — a closing agency takes its deposit authorizations with it
--
-- app.organization_purge_tables() is explicit on purpose, and its own comment
-- warns that a table nobody adds to it stops the purge. public.
-- rental_deposit_releases is new, so it has to be listed or an agency that
-- closes leaves rows behind and the closure tests fail -- which is exactly what
-- they did, and what they are for.
--
-- Ordering matters. The table references public.payments (settled_payment_id,
-- on delete set null) and public.rentals (on delete cascade), so it is emptied
-- BEFORE both: cascading through rentals would work, but relying on a cascade
-- for a row the purge is supposed to account for would make the evidence
-- counts wrong.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    -- GPS
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    -- notifications
    'notification_preferences', 'notification_states', 'notification_events',
    -- team
    'organization_team_events', 'organization_invitations', 'organization_members',
    -- expenses (expenses.maintenance_id points at a record emptied below)
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    -- financing
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    -- public booking (references vehicles, customers and rentals)
    'booking_leads',
    -- maintenance and incidents: both reference vehicles with on delete
    -- restrict, so they are emptied before the fleet
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    -- assignment children and assignment-scoped evidence
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies',
    'rental_vehicle_assignments',
    -- rentals and customers; pricing amendments reference the charge lines,
    -- and deposit release authorizations reference both payments and rentals
    'rental_pricing_amendments',
    'rental_deposit_releases',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_items', 'rental_drivers', 'payments', 'rentals', 'customers',
    -- fleet
    'vehicle_documents', 'vehicle_images', 'vehicles',
    -- settings
    'organization_settings',
    -- security
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. Explicit on purpose: a table missing from this list is a table the purge silently leaves behind. Add new tenant tables here in the same change that creates them.';
