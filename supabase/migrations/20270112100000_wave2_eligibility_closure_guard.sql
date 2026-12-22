-- E5: delete agency-scoped eligibility and identity decision records only as
-- part of the explicitly authorized final agency purge. Current closure
-- architecture has no legal-hold or retention-hold clearance source. Until
-- such an authorized capability exists, refuse any affected purge before it
-- is claimed or before Storage objects are inventoried for sweeping.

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
    'incident_attachments', 'incidents',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_item_optional_products', 'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

create or replace function app.wave2_eligibility_records_block_purge(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.customer_eligibility_commitment_approvals
     where organization_id = p_organization_id
  ) or exists (
    select 1 from public.customer_eligibility_events
     where organization_id = p_organization_id
  ) or exists (
    select 1 from public.customer_identity_decisions
     where organization_id = p_organization_id
  );
$$;

comment on function app.wave2_eligibility_records_block_purge(uuid) is
  'Conservatively blocks final purge when E5 records exist because this schema has no authorized legal-hold/retention-clearance source. It does not assign a retention period or infer that no hold applies.';
revoke all on function app.wave2_eligibility_records_block_purge(uuid) from public, anon, authenticated, service_role;

create or replace function app.organization_claim_purge(p_organization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_org public.organizations;
begin
  select * into v_org from public.organizations where id = p_organization_id for update;

  if not found then
    return false;
  end if;

  if v_org.purge_started_at is not null or v_org.closed_at is not null then
    return false;
  end if;

  if v_org.closure_requested_at is null
     or v_org.closure_purge_after is null
     or v_org.closure_purge_after > now()
  then
    return false;
  end if;

  if not app.organization_purge_lists_agree() then
    raise exception
      'The purge lists and the schema disagree, so nothing was claimed or deleted. %',
      app.organization_purge_list_disagreement();
  end if;

  if app.wave2_eligibility_records_block_purge(p_organization_id) then
    raise exception
      'This agency has eligibility or identity records. Purge is blocked because legal-retention and hold clearance cannot be verified.';
  end if;

  if app.organization_has_live_subscription(p_organization_id) then
    raise exception
      'This agency still has a live subscription. Cancel it in Stripe before purging.'
      using errcode = '55000';
  end if;

  update public.organizations
     set purge_started_at = now()
   where id = p_organization_id;

  return true;
end;
$fn$;

comment on function app.organization_claim_purge(uuid) is
  'Claims a due agency purge only after schema inventory, E5 hold-clearance fail-closed check and live-subscription checks pass. The organization row lock remains the first statement; service role only.';

create or replace function app.organization_collect_objects(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text := p_organization_id::text || '/';
begin
  if app.closure_state_of(p_organization_id) not in ('purging', 'closed') then
    raise exception 'Objects are only collected for an agency that is being purged (state: %).',
      app.closure_state_of(p_organization_id)
      using errcode = '55000';
  end if;

  -- organization_purge_data calls this before it starts the Storage sweep.
  -- Recheck here so direct service-role calls cannot bypass the claim guard.
  if app.wave2_eligibility_records_block_purge(p_organization_id) then
    raise exception
      'This agency has eligibility or identity records. Purge is blocked because legal-retention and hold clearance cannot be verified.';
  end if;

  insert into public.account_closure_objects (organization_id, bucket, storage_key)
  select p_organization_id, found.bucket, found.storage_key
    from (
      select 'customer-documents' as bucket, d.file_path as storage_key
        from public.customer_documents d where d.organization_id = p_organization_id
      union all
      select 'vehicle-documents', d.file_path
        from public.vehicle_documents d where d.organization_id = p_organization_id
      union all
      select 'vehicle-photos', i.storage_path
        from public.vehicle_images i where i.organization_id = p_organization_id
      union all
      select 'vehicle-photos', i.thumbnail_path
        from public.vehicle_images i where i.organization_id = p_organization_id
      union all
      select 'rental-documents', p.storage_path
        from public.rental_condition_photos p where p.organization_id = p_organization_id
      union all
      select 'rental-documents', c.renter_signature_path
        from public.rental_contracts c where c.organization_id = p_organization_id
      union all
      select 'rental-documents', c.agency_signature_path
        from public.rental_contracts c where c.organization_id = p_organization_id
      union all
      select 'rental-documents', c.pdf_path
        from public.rental_contracts c where c.organization_id = p_organization_id
      union all
      select 'expense-receipts', a.storage_path
        from public.expense_attachments a where a.organization_id = p_organization_id
      union all
      select 'financing-documents', f.storage_path
        from public.financing_documents f where f.organization_id = p_organization_id
      union all
      select 'maintenance-documents', m.storage_path
        from public.maintenance_documents m where m.organization_id = p_organization_id
      union all
      select case when a.kind = 'photo' then 'incident-photos' else 'incident-documents' end,
             a.storage_path
        from public.incident_attachments a where a.organization_id = p_organization_id
      union all
      select 'organization-logos', o.logo_path
        from public.organizations o where o.id = p_organization_id
      union all
      select o.bucket_id, o.name
        from storage.objects o
       where o.bucket_id in (
               'customer-documents', 'rental-documents', 'vehicle-documents',
               'vehicle-photos', 'expense-receipts', 'financing-documents',
               'organization-logos', 'maintenance-documents',
               'incident-photos', 'incident-documents'
             )
         and left(o.name, char_length(v_prefix)) = v_prefix
    ) as found
   where found.storage_key is not null
     and left(found.storage_key, char_length(v_prefix)) = v_prefix
  on conflict (bucket, storage_key) do nothing;

  return (select count(*)::integer
            from public.account_closure_objects x
           where x.organization_id = p_organization_id);
end;
$$;

comment on function app.organization_collect_objects(uuid) is
  'Collects tenant object keys for the existing final-purge runner only after closure state and E5 hold-clearance gates pass. E5 records are never swept when legal-hold/retention clearance is unavailable.';

comment on table public.customer_eligibility_commitment_approvals is
  'Tenant-scoped restricted-commitment approval audit. E5 classifies it for final agency purge; purge remains blocked while such records exist because legal-hold/retention clearance is not modeled.';
comment on table public.customer_eligibility_events is
  'Tenant-scoped eligibility transition history. E5 classifies it for final agency purge; purge remains blocked while such records exist because legal-hold/retention clearance is not modeled.';
comment on table public.customer_identity_decisions is
  'Tenant-scoped staff identity-resolution decisions. E5 classifies it for final agency purge; purge remains blocked while such records exist because legal-hold/retention clearance is not modeled.';

do $assert$
begin
  if not app.organization_purge_lists_agree() then
    raise exception 'E5 eligibility tables do not reconcile with the explicit closure inventory: %',
      app.organization_purge_list_disagreement();
  end if;
  if not (
    'customer_identity_decisions' = any(app.organization_purge_tables()) and
    'customer_eligibility_commitment_approvals' = any(app.organization_purge_tables()) and
    'customer_eligibility_events' = any(app.organization_purge_tables())
  ) then
    raise exception 'E5 eligibility tables are missing from the approved purge classification.';
  end if;
  if has_function_privilege('anon', 'app.wave2_eligibility_records_block_purge(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.wave2_eligibility_records_block_purge(uuid)', 'EXECUTE')
     or has_function_privilege('service_role', 'app.wave2_eligibility_records_block_purge(uuid)', 'EXECUTE') then
    raise exception 'The E5 internal hold-clearance gate has an unexpected direct caller.';
  end if;
  if position('wave2_eligibility_records_block_purge' in
       pg_get_functiondef('app.organization_claim_purge(uuid)'::regprocedure)) = 0
     or position('wave2_eligibility_records_block_purge' in
       pg_get_functiondef('app.organization_collect_objects(uuid)'::regprocedure)) = 0 then
    raise exception 'The E5 hold-clearance gate is not installed at both claim and Storage collection.';
  end if;
end;
$assert$;
