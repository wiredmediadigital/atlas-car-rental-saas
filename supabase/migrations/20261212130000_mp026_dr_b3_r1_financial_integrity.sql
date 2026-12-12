-- MP026-DR-B3-R1: close the security and financial-integrity gaps found during
-- the independent whole-branch review. This remains a forward-only migration.

-- These are server-side implementation helpers. Browser callers use the public
-- posting and configuration RPCs; they must not be able to invoke a SECURITY
-- DEFINER helper against an arbitrary line or agency.
-- This resolver is a read-only tenant projection. Run it as the invoker so
-- organization_taxes and organization_tax_versions RLS remains the boundary
-- even when a browser supplies an arbitrary organization id.
alter function app.tax_selection_rows(uuid, uuid[]) security invoker;
revoke all on function app.tax_selection_rows(uuid, uuid[]) from public, anon;
grant execute on function app.tax_selection_rows(uuid, uuid[]) to authenticated, service_role;
-- This validator returns no tax data and is called by the authenticated,
-- staff-only booking-conversion path. Keep that call path intact while the
-- resolving and snapshot-building helpers above remain service-only.
revoke all on function app.assert_tax_selection(uuid, uuid[]) from public, anon;
grant execute on function app.assert_tax_selection(uuid, uuid[]) to authenticated, service_role;
revoke all on function app.line_tax_ids(uuid) from public, anon, authenticated;
grant execute on function app.line_tax_ids(uuid) to service_role;
revoke all on function app.rebuild_line_tax_snapshots(uuid, uuid[], bigint) from public, anon, authenticated;
grant execute on function app.rebuild_line_tax_snapshots(uuid, uuid[], bigint) to service_role;

-- Ordinary reversals inherit the immutable tax marker and components. The
-- existing insert policy must allow that marker only for the controlled
-- reversal path; ordinary direct inserts remain fail-closed.
drop policy if exists rental_line_items_insert on public.rental_line_items;
create policy rental_line_items_insert on public.rental_line_items
  for insert to authenticated
  with check (
    app.has_min_role(organization_id, 'staff'::public.org_role)
    and app.billing_may_write(organization_id)
    and (reverses_line_item_id is null
         or app.has_min_role(organization_id, 'manager'::public.org_role)
         or exists (select 1 from public.rentals r
                    where r.id = rental_id and r.status = 'cancelled'))
    and (reverses_line_item_id is not null
         or coalesce(tax_selection_recorded, false) = false)
  );

-- A credit note may only retain tax facts from the invoice on the same rental
-- and agency. The trigger is deliberately separate and sorts before the
-- existing enrichment trigger.
create or replace function app.rental_credit_note_validate_source_boundary()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_source public.rental_invoices;
begin
  if new.kind = 'credit_note'::public.invoice_kind and new.credits_invoice_id is not null then
    select * into v_source
      from public.rental_invoices
     where id = new.credits_invoice_id;
    if not found
       or v_source.kind <> 'invoice'::public.invoice_kind
       or v_source.organization_id <> new.organization_id
       or v_source.rental_id <> new.rental_id then
      raise exception 'A credit note must reference an invoice from the same agency and rental.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists rental_credit_notes_00_validate_source_boundary on public.rental_invoices;
create trigger rental_credit_notes_00_validate_source_boundary
before insert on public.rental_invoices
for each row execute function app.rental_credit_note_validate_source_boundary();

revoke all on function app.rental_credit_note_validate_source_boundary() from public, anon, authenticated;

-- Replace the DR-B3 enrichment function so the fail-closed rule applies only
-- when the source document actually has multiple independent tax components.
create or replace function app.rental_credit_note_enrich_tax_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.rental_invoices;
  v_existing bigint;
  v_remaining bigint;
  v_document jsonb;
  v_exact_full boolean;
  v_multiple_tax boolean;
begin
  if new.kind <> 'credit_note'::public.invoice_kind or new.credits_invoice_id is null then
    return new;
  end if;

  select i.* into v_invoice
    from public.rental_invoices i
   where i.id = new.credits_invoice_id;
  if not found then
    return new;
  end if;

  select coalesce(sum(c.total_minor), 0)::bigint into v_existing
    from public.rental_invoices c
   where c.credits_invoice_id = v_invoice.id
     and c.status = 'issued';

  v_remaining := greatest(v_invoice.total_minor - v_existing, 0);
  v_document := v_invoice.snapshot -> 'tax_document';
  v_multiple_tax := coalesce(v_document ->> 'tax_treatment', '') in ('multiple', 'mixed')
    or jsonb_array_length(coalesce(v_document -> 'components', '[]'::jsonb)) > 1;
  v_exact_full := v_existing = 0 and new.total_minor = v_invoice.total_minor;

  if v_multiple_tax and new.total_minor < v_remaining then
    raise exception 'A partial multi-tax credit requires an approved tax allocation policy.'
      using errcode = '23514';
  end if;

  new.snapshot := new.snapshot || jsonb_build_object(
    'credit_tax_document', jsonb_build_object(
      'scope', case when v_exact_full then 'full' else 'partial' end,
      'tax_attribution', case
        when v_exact_full and v_document is not null then 'full_document_snapshot'
        else 'unavailable_without_line_allocation'
      end,
      'tax_document', case when v_exact_full then v_document else null end
    )
  );

  if v_exact_full and v_document is not null then
    new.subtotal_minor := v_invoice.subtotal_minor;
    new.discount_minor := v_invoice.discount_minor;
    new.tax_minor := v_invoice.tax_minor;
    new.tax_rate_bps := v_invoice.tax_rate_bps;
    new.tax_label := v_invoice.tax_label;
  end if;

  return new;
end;
$$;

revoke all on function app.rental_credit_note_enrich_tax_snapshot() from public, anon, authenticated;

-- Keep the documented deletion order honest: snapshots reference line items
-- with ON DELETE RESTRICT and must be removed first.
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
    'rental_deposit_releases', 'rental_odometer_corrections',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. Tax snapshots are dependent rows removed by the rental-line delete trigger before lines are deleted.';

revoke all on function app.organization_purge_tables() from public, anon, authenticated;
grant execute on function app.organization_purge_tables() to service_role;

-- Tax snapshots do not carry organization_id and therefore cannot be a member
-- of the catalogue-driven tenant table list. The dependent rows are removed
-- declaratively with their rental line, preserving the required order without
-- introducing an ungated SECURITY DEFINER write path.
alter table public.rental_line_item_tax_snapshots
  drop constraint if exists rental_line_item_tax_snapshots_rental_line_item_id_fkey;
alter table public.rental_line_item_tax_snapshots
  add constraint rental_line_item_tax_snapshots_rental_line_item_id_fkey
  foreign key (rental_line_item_id) references public.rental_line_items(id) on delete cascade;

-- Amendments change the amount of an existing posted line, not the tax
-- definition that was recorded against it. Recompute the amount from the
-- frozen component rates instead of resolving currently active versions.
create or replace function app.rebuild_b2_line_after_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.tax_selection_recorded
     and (new.amount_minor is distinct from old.amount_minor
          or new.quantity is distinct from old.quantity
          or new.unit_amount_minor is distinct from old.unit_amount_minor
          or new.is_taxable is distinct from old.is_taxable) then
    if new.is_taxable then
      update public.rental_line_item_tax_snapshots
         set taxable_base_minor = new.amount_minor,
             tax_minor = app.tax_component_minor(new.amount_minor, rate_ppm)
       where rental_line_item_id = new.id;
    else
      delete from public.rental_line_item_tax_snapshots
       where rental_line_item_id = new.id;
    end if;
    perform app.recalculate_rental_totals(new.rental_id);
  end if;
  return new;
end;
$$;

-- Stable line identity is frozen into new invoice snapshots. Legacy snapshots
-- without the field retain the ordinal fallback for backward readability.
create or replace function app.enrich_invoice_tax_snapshot(
  p_snapshot jsonb,
  p_rental_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
with snapshot_lines as (
  select value, ordinality::integer as ordinal
    from jsonb_array_elements(coalesce(p_snapshot -> 'lines', '[]'::jsonb)) with ordinality
), ledger_lines as (
  select l.id,
         row_number() over (order by l.sort_order, l.created_at, l.id)::integer as ordinal
    from public.rental_line_items l
   where l.rental_id = p_rental_id
), enriched_lines as (
  select
    sl.ordinal,
    sl.value || jsonb_build_object(
      'line_item_id', ll.id,
      'tax_treatment', coalesce(facts.facts ->> 'tax_treatment',
        case when (sl.value ->> 'is_taxable')::boolean then 'legacy_unallocated' else 'untaxed' end),
      'tax_selection_recorded', coalesce((facts.facts ->> 'tax_selection_recorded')::boolean, false),
      'tax_components', coalesce(facts.facts -> 'components', '[]'::jsonb)
    ) as value
  from snapshot_lines sl
  left join ledger_lines ll on
    (sl.value ->> 'line_item_id' is not null and sl.value ->> 'line_item_id' = ll.id::text)
    or (sl.value ->> 'line_item_id' is null and sl.ordinal = ll.ordinal)
  left join lateral (
    select app.rental_line_tax_document_facts(ll.id) as facts
  ) facts on true
)
select jsonb_set(
  jsonb_set(
    p_snapshot,
    '{tax_document}',
    app.rental_tax_document_facts(p_rental_id),
    true
  ),
  '{lines}',
  coalesce((select jsonb_agg(e.value order by e.ordinal) from enriched_lines e), '[]'::jsonb),
  true
);
$$;

revoke all on function app.rebuild_b2_line_after_update() from public, anon, authenticated;
revoke all on function app.enrich_invoice_tax_snapshot(jsonb, uuid) from public, anon, authenticated;

-- The compatibility tax label is not the authoritative document fact. Keep it
-- within the legacy forty-character column while the full display name remains
-- frozen in the component snapshot.
create or replace function app.truncate_tax_label_compatibility()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.tax_contract_v2, false) and new.tax_label is not null then
    new.tax_label := left(new.tax_label, 40);
  end if;
  return new;
end;
$$;

drop trigger if exists rentals_00_tax_label_compatibility on public.rentals;
create trigger rentals_00_tax_label_compatibility
before insert or update of tax_label on public.rentals
for each row execute function app.truncate_tax_label_compatibility();

revoke all on function app.truncate_tax_label_compatibility() from public, anon, authenticated;

-- Distance reconciliation is an authenticated, read-only preview. It must use
-- the component rates already frozen on the estimate line rather than the
-- legacy rental tax_rate_bps field, which cannot represent a multi-tax rental.
create or replace function public.rental_distance_reconciliation(
  p_rental_id uuid,
  p_return_odometer integer default null
)
returns table (
  pricing_model public.rental_pricing_model,
  distance_billing public.rental_distance_billing,
  distance_unit text,
  currency text,
  tax_rate_bps integer,
  pickup_odometer integer,
  return_odometer integer,
  estimated_distance integer,
  actual_distance integer,
  distance_difference integer,
  allowance integer,
  billable_distance integer,
  distance_rate_minor bigint,
  estimated_charge_minor bigint,
  actual_charge_minor bigint,
  adjustment_minor bigint,
  tax_adjustment_minor bigint,
  total_adjustment_minor bigint,
  total_before_minor bigint,
  total_after_minor bigint,
  payments_minor bigint,
  balance_after_minor bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $fn$
declare
  v_rental  public.rentals;
  v_reading integer;
  v_actual  integer;
  v_billed  bigint;
  v_taxable bigint;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id;
  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  v_reading := coalesce(p_return_odometer, v_rental.return_odometer);

  if v_rental.pickup_odometer is null or v_reading is null then
    v_actual := null;
  else
    v_actual := greatest(v_reading - v_rental.pickup_odometer, 0);
  end if;

  select coalesce(sum(l.amount_minor), 0) into v_billed
    from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'distance'
     and l.distance_role = 'estimate' and l.reverses_line_item_id is null;

  select coalesce(sum(l.amount_minor) filter (where l.is_taxable), 0) into v_taxable
    from public.rental_line_items l where l.rental_id = p_rental_id;

  pricing_model        := v_rental.pricing_model;
  distance_billing     := v_rental.distance_billing;
  distance_unit        := v_rental.distance_unit;
  currency             := v_rental.currency;
  tax_rate_bps         := v_rental.tax_rate_bps;
  pickup_odometer      := v_rental.pickup_odometer;
  return_odometer      := v_reading;
  estimated_distance   := v_rental.estimated_distance;
  actual_distance      := v_actual;
  distance_difference  := case
                            when v_actual is null then null
                            else v_actual - coalesce(v_rental.estimated_distance, 0)
                          end;
  allowance            := public.rental_distance_allowance(
                            v_rental.pricing_model, v_rental.included_distance,
                            v_rental.billable_days);
  billable_distance    := case
                            when v_actual is null then null
                            else public.rental_billable_distance(
                                   v_rental.pricing_model, v_actual,
                                   v_rental.included_distance, v_rental.billable_days)
                          end;
  distance_rate_minor  := v_rental.distance_rate_minor;
  estimated_charge_minor := v_billed;
  actual_charge_minor  := case
                            when v_actual is null then null
                            else public.rental_distance_charge_minor(
                                   v_rental.pricing_model, v_actual,
                                   v_rental.included_distance, v_rental.billable_days,
                                   v_rental.distance_rate_minor)
                          end;

  adjustment_minor := case
    when actual_charge_minor is null then null
    when v_rental.distance_billing = 'upfront_estimate' then actual_charge_minor - v_billed
    else actual_charge_minor
  end;

  tax_adjustment_minor := case
    when adjustment_minor is null then null
    when v_rental.tax_contract_v2 then coalesce((
      select sum(app.tax_component_minor(adjustment_minor, s.rate_ppm))::bigint
        from public.rental_line_item_tax_snapshots s
        join public.rental_line_items estimate_line
          on estimate_line.id = s.rental_line_item_id
       where estimate_line.rental_id = p_rental_id
         and estimate_line.kind = 'distance'
         and estimate_line.distance_role = 'estimate'
         and estimate_line.reverses_line_item_id is null
    ), 0)
    else round(greatest(v_taxable + adjustment_minor, 0)::numeric
               * coalesce(v_rental.tax_rate_bps, 0) / 10000.0)::bigint
         - coalesce(v_rental.tax_minor, 0)
  end;

  total_adjustment_minor := case
    when adjustment_minor is null then null
    else adjustment_minor + tax_adjustment_minor
  end;

  total_before_minor := coalesce(v_rental.total_minor, 0);
  total_after_minor  := case
    when total_adjustment_minor is null then total_before_minor
    else total_before_minor + total_adjustment_minor
  end;
  payments_minor      := coalesce(v_rental.amount_paid_minor, 0);
  balance_after_minor := total_after_minor - payments_minor;

  return next;
end;
$fn$;

revoke all on function public.rental_distance_reconciliation(uuid, integer) from public, anon;
grant execute on function public.rental_distance_reconciliation(uuid, integer)
  to authenticated, service_role;

-- The legacy two-argument booking wrapper remains available to old callers,
-- but a single active versioned tax must not silently fall back to the stale
-- organization_settings rate. Multiple active taxes still fail closed in the
-- three-argument implementation; zero active taxes retain true legacy mode.
create or replace function public.convert_booking_lead(
  p_lead_id uuid,
  p_customer_overrides jsonb default '{}'::jsonb
)
returns table (customer_id uuid, rental_id uuid)
language plpgsql
volatile
set search_path = public, pg_temp
as $fn$
declare
  v_organization_id uuid;
  v_active_tax_count integer;
  v_tax_ids uuid[];
begin
  select l.organization_id into v_organization_id
    from public.booking_leads l
   where l.id = p_lead_id;

  select s.active_tax_count into v_active_tax_count
    from app.organization_tax_status(v_organization_id) s;

  if v_active_tax_count = 1 then
    select array_agg(t.id order by t.created_at, t.id)
      into v_tax_ids
      from public.organization_taxes t
     where t.organization_id = v_organization_id
       and t.archived_at is null;
  end if;

  return query
    select * from public.convert_booking_lead(
      p_lead_id,
      p_customer_overrides,
      case when v_active_tax_count = 1 then v_tax_ids else null::uuid[] end
    );
end;
$fn$;

comment on function public.convert_booking_lead(uuid, jsonb) is
  'Legacy booking conversion wrapper. It adopts the sole active versioned tax, fails closed when multiple taxes require selection, and uses legacy settings only when no active versioned tax exists.';

revoke all on function public.convert_booking_lead(uuid, jsonb) from public, anon;
grant execute on function public.convert_booking_lead(uuid, jsonb) to authenticated;

alter function public.convert_booking_lead(uuid, jsonb, uuid[]) security invoker;
