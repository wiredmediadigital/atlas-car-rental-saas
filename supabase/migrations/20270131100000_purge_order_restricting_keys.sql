-- =============================================================================
-- Three agencies that could not have been closed
-- =============================================================================
--
-- THE DEFECT. `app.organization_purge_tables()` returns the order the final
-- agency purge deletes in, and three of its entries sat AFTER a table they
-- point at through a foreign key declared `on delete restrict`:
--
--   * `rental_condition_photos.assignment_id` -> `rental_vehicle_assignments`
--   * `rental_condition_photos.inspection_id` -> `rental_vehicle_inspections`
--   * `payments.settles_line_item_id`         -> `rental_line_items`
--
-- All three columns are nullable and all three are populated only by a real
-- operation: linking a condition photo to a vehicle inspection, and deducting
-- a security deposit from a specific charge. An agency that had never done
-- either purged cleanly, which is why this survived -- the closure fixture did
-- neither, so the ordering was never exercised.
--
-- An agency that had done either could not be closed at all. The purge runs in
-- one transaction: the delete from `rental_vehicle_inspections` or
-- `rental_line_items` would raise a foreign-key violation, the transaction
-- would roll back, and the agency would stay in the claimed state with every
-- row still present. A deletion request that fails is not a deletion request
-- that is pending; it is one that quietly never completes.
--
-- HOW IT WAS FOUND. The account-closure suite compared the purge list against
-- the catalog for identity and length. It did not compare it against the
-- catalog for ORDER. It does now: every `restrict` and `no action` key between
-- two purged tables is read from `pg_constraint` and the child must come
-- first. Cascading keys are left out deliberately -- they clean up after
-- themselves whatever the order, so including them would assert a property
-- the schema does not actually need.
--
-- THE FIX is the order, and only the order. The list names exactly the same 64
-- tables; nothing is added, nothing is removed, and the identity assertion
-- below says so in both directions.
-- =============================================================================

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
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- MOVED. A condition photo linked to an inspection holds that inspection
    -- and its assignment with `on delete restrict`, so it has to go before
    -- both. It used to sit twenty entries later, beside the customer
    -- documents, which is where it reads naturally and where it does not work.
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
    -- MOVED. Half of a deposit deduction is a payment that points at the
    -- charge it settles, again with `on delete restrict`. Payments therefore
    -- go before the charges, not after them.
    'payments',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- The boundaries, asserted. Identity first, then order.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_tables text[];
  v_expected text[] := array[
    'booking_leads', 'customer_documents', 'customer_eligibility_commitment_approvals',
    'customer_eligibility_events', 'customer_identity_decisions', 'customer_import_sessions',
    'customer_messages', 'customers', 'expense_attachments', 'expense_categories',
    'expense_change_events', 'expense_vendors', 'expenses', 'financing_agreements',
    'financing_change_events', 'financing_documents', 'financing_installments',
    'financing_payments', 'gps_positions', 'gps_provider_connections',
    'gps_provider_credentials', 'gps_sync_runs', 'gps_unit_assignments', 'gps_units',
    'incident_attachments', 'incidents', 'lenders', 'maintenance_documents',
    'maintenance_records', 'notification_events', 'notification_preferences',
    'notification_states', 'optional_product_taxes', 'optional_product_vehicles',
    'optional_products', 'organization_invitations', 'organization_members',
    'organization_settings', 'organization_tax_versions', 'organization_taxes',
    'organization_team_events', 'payment_allocations', 'payments',
    'rental_assignment_backfill_anomalies', 'rental_assignment_corrections',
    'rental_condition_photos', 'rental_contracts', 'rental_deposit_releases',
    'rental_deposit_requirement_adjustments', 'rental_drivers', 'rental_invoices',
    'rental_line_item_optional_products', 'rental_line_items',
    'rental_odometer_corrections', 'rental_pricing_amendments',
    'rental_proposed_charges', 'rental_protection_decision_events',
    'rental_vehicle_assignments', 'rental_vehicle_inspections', 'rentals',
    'security_events', 'vehicle_documents', 'vehicle_images', 'vehicles'
  ];
  v_violation text;
begin
  v_tables := app.organization_purge_tables();

  if array_length(v_tables, 1) <> array_length(v_expected, 1) then
    raise exception 'The purge list is % entries; % were expected.',
      array_length(v_tables, 1), array_length(v_expected, 1);
  end if;

  /*
   * Identity in both directions, as SET MEMBERSHIP. A count alone would let
   * one table be swapped for another and still pass, which is why this is
   * spelled out rather than counted.
   *
   * It is deliberately NOT a comparison of two sorted arrays. That is what
   * this block did first, and it passed on PGlite and failed on real
   * PostgreSQL: `order by` uses the database's collation, and under
   * `en_US.UTF-8` the underscore is ignored at the primary level, so
   * `optional_products` sorts BEFORE `optional_product_taxes` while under C
   * collation it sorts after. The assertion then reported "Added: none.
   * Missing: none" and refused the migration anyway -- a failure that would
   * have stopped `supabase db push` halfway through a staging apply.
   *
   * Membership asks the question the assertion is actually about, and asks it
   * the same way whatever the database is collating with.
   */
  if exists (select 1 from unnest(v_tables) x where not (x = any(v_expected)))
     or exists (select 1 from unnest(v_expected) x where not (x = any(v_tables)))
  then
    raise exception 'The purge list no longer names the same tables. Added: %. Missing: %.',
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_tables) x where not (x = any(v_expected))),
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_expected) x where not (x = any(v_tables)));
  end if;

  -- And no name appears twice, which a membership check on its own would miss.
  if array_length(v_tables, 1) <> (select count(distinct t) from unnest(v_tables) as t) then
    raise exception 'The purge list names the same table more than once.';
  end if;

  -- Order, against the catalog rather than against anybody's memory. Only the
  -- keys that would actually refuse the delete.
  select cc.relname || ' is purged after ' || pc.relname || ', which refuses the delete'
    into v_violation
    from pg_constraint c
    join pg_class cc on cc.oid = c.conrelid
    join pg_class pc on pc.oid = c.confrelid
    join pg_namespace cn on cn.oid = cc.relnamespace
    join pg_namespace pn on pn.oid = pc.relnamespace
   where c.contype = 'f'
     and c.confdeltype in ('a', 'r')
     and cn.nspname = 'public' and pn.nspname = 'public'
     and cc.relname <> pc.relname
     and cc.relname = any(v_tables)
     and pc.relname = any(v_tables)
     and array_position(v_tables, cc.relname) > array_position(v_tables, pc.relname)
   limit 1;

  if v_violation is not null then
    raise exception 'The purge order would fail: %', v_violation;
  end if;
end;
$verify$;
