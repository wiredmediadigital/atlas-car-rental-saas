-- MP-026 DR-B3: immutable tax facts in financial document snapshots.
--
-- This migration extends the existing document snapshots. It does not add a
-- second ledger, recalculate historical documents, or change settlement
-- attribution. Legacy lines remain explicitly unallocated where the old data
-- never recorded line-level tax facts.

-- -----------------------------------------------------------------------------
-- Booking-lead conversion compatibility
-- -----------------------------------------------------------------------------
-- Existing lead conversion remains staff-only. When an agency has more than
-- one active tax, the operator must carry the explicit tax identity into the
-- same transaction that creates the rental. The two-argument wrapper is kept
-- for legacy callers and fails closed when that selection is required.

create or replace function public.convert_booking_lead(
  p_lead_id            uuid,
  p_customer_overrides jsonb,
  p_base_tax_ids       uuid[]
)
returns table (customer_id uuid, rental_id uuid)
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_lead      public.booking_leads;
  v_vehicle   public.vehicles;
  v_overrides jsonb := coalesce(p_customer_overrides, '{}'::jsonb);
  v_first     text;
  v_last      text;
  v_space     integer;
  v_days      integer;
  v_tax_bps   integer := 0;
  v_tax_label text;
  v_customer  uuid;
  v_rental    uuid;
  v_tax_ids   uuid[] := coalesce(p_base_tax_ids, '{}'::uuid[]);
  v_active_tax_count integer;
  v_status    record;
begin
  select * into v_lead from public.booking_leads l where l.id = p_lead_id;
  if not found or not app.has_min_role(v_lead.organization_id, 'staff') then
    raise exception 'That booking request could not be found.' using errcode = '42501';
  end if;
  if not app.billing_may_write(v_lead.organization_id) then
    raise exception 'This agency has no active subscription, so its records are read-only.'
      using errcode = '42501';
  end if;

  select * into v_lead from public.booking_leads l where l.id = p_lead_id for update;
  if not found then
    raise exception 'That booking request could not be found.' using errcode = '42501';
  end if;
  if v_lead.status = 'converted' then
    raise exception 'That booking request has already been converted.' using errcode = '23505';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = v_lead.vehicle_id
    and v.organization_id = v_lead.organization_id
    and v.archived_at is null;
  if not found then
    raise exception 'That vehicle is no longer in the fleet.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.rental_period_conflicts(v_lead.vehicle_id, v_lead.starts_at, v_lead.ends_at)
  ) then
    raise exception 'That vehicle is no longer free for those dates.' using errcode = '23P01';
  end if;

  select active_tax_count into v_active_tax_count
  from app.organization_tax_status(v_lead.organization_id);
  if v_active_tax_count > 1 and p_base_tax_ids is null then
    raise exception 'This agency has multiple active taxes; select the applicable taxes before converting this booking request.'
      using errcode = '23514';
  end if;

  if p_base_tax_ids is not null then
    perform app.assert_tax_selection(v_lead.organization_id, v_tax_ids);
    if cardinality(v_tax_ids) = 1 then
      select rate_ppm, display_name into v_status
      from app.tax_selection_rows(v_lead.organization_id, v_tax_ids);
      if mod(v_status.rate_ppm, 100) = 0 then
        v_tax_bps := (v_status.rate_ppm / 100)::integer;
      end if;
      v_tax_label := v_status.display_name;
    end if;
  else
    select s.tax_rate_bps, s.tax_label into v_tax_bps, v_tax_label
    from public.organization_settings s
    where s.organization_id = v_lead.organization_id;
  end if;

  v_space := length(v_lead.full_name) - position(' ' in reverse(v_lead.full_name));
  if position(' ' in v_lead.full_name) = 0 then
    v_first := v_lead.full_name;
    v_last  := null;
  else
    v_first := btrim(substr(v_lead.full_name, 1, v_space));
    v_last  := btrim(substr(v_lead.full_name, v_space + 2));
  end if;

  insert into public.customers (
    organization_id, customer_type, first_name, last_name, email, phone
  ) values (
    v_lead.organization_id,
    coalesce((v_overrides ->> 'customer_type')::public.customer_type, 'individual'),
    coalesce(nullif(btrim(v_overrides ->> 'first_name'), ''), v_first),
    coalesce(nullif(btrim(v_overrides ->> 'last_name'), ''), v_last),
    coalesce(nullif(btrim(v_overrides ->> 'email'), ''), v_lead.email)::public.email_address,
    coalesce(nullif(btrim(v_overrides ->> 'phone'), ''), v_lead.phone)
  ) returning id into v_customer;

  v_days := public.rental_billable_days(v_lead.starts_at, v_lead.ends_at);

  if p_base_tax_ids is not null then
    -- The approved B2 creation function owns the SECURITY DEFINER insert so
    -- the tax-contract trigger sees the selected contract rather than the
    -- legacy compatibility guard.
    select id into v_rental
    from public.rental_create_taxed(
      v_vehicle.id, v_customer, v_customer, v_lead.starts_at, v_lead.ends_at,
      v_days, v_tax_ids, '{}', null, null,
      case when v_lead.note is null then null
           else 'From booking request ' || v_lead.reference || ': ' || v_lead.note end,
       0, v_vehicle.pricing_model, v_vehicle.daily_rate_minor, v_vehicle.base_charge_minor,
       v_vehicle.distance_rate_minor, v_vehicle.included_distance,
       case when v_vehicle.pricing_model = 'daily_distance' then v_lead.estimated_distance else null end,
      '[]'::jsonb, true, gen_random_uuid()
    );
  else
    insert into public.rentals (
    organization_id, vehicle_id, customer_id, status,
     starts_at, ends_at, currency, daily_rate_minor, billable_days,
     pricing_model, base_charge_minor, distance_rate_minor, included_distance, estimated_distance,
     tax_rate_bps, tax_label, notes, tax_contract_v2, tax_default_ids
  ) values (
    v_lead.organization_id, v_vehicle.id, v_customer, 'reserved',
     v_lead.starts_at, v_lead.ends_at, v_vehicle.currency, v_vehicle.daily_rate_minor, v_days,
     v_vehicle.pricing_model, v_vehicle.base_charge_minor, v_vehicle.distance_rate_minor,
     v_vehicle.included_distance, case when v_vehicle.pricing_model = 'daily_distance' then v_lead.estimated_distance else null end,
    coalesce(v_tax_bps, 0), v_tax_label,
    case when v_lead.note is null then null
         else 'From booking request ' || v_lead.reference || ': ' || v_lead.note end,
    p_base_tax_ids is not null,
    case when p_base_tax_ids is null then '{}'::uuid[] else v_tax_ids end
    ) returning id into v_rental;
  end if;

  if p_base_tax_ids is null then
    insert into public.rental_line_items (
       organization_id, rental_id, kind, description, quantity, unit_amount_minor,
       amount_minor, currency
    ) values (
       v_lead.organization_id, v_rental, 'base_rental',
       case when v_vehicle.pricing_model in ('base_distance', 'base_included')
            then 'Starting charge' else v_days || ' day hire' end,
       case when v_vehicle.pricing_model in ('base_distance', 'base_included')
            then 1 else v_days end,
       case when v_vehicle.pricing_model in ('base_distance', 'base_included')
            then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor end,
       case when v_vehicle.pricing_model in ('base_distance', 'base_included')
            then v_vehicle.base_charge_minor else v_vehicle.daily_rate_minor * v_days end,
      v_vehicle.currency
    );
    insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
    values (v_lead.organization_id, v_rental, v_customer, 'primary');
  end if;
  update public.booking_leads l
     set status = 'converted', converted_customer_id = v_customer, converted_rental_id = v_rental
   where l.id = v_lead.id;
  return query select v_customer, v_rental;
end;
$$;

create or replace function public.convert_booking_lead(
  p_lead_id uuid,
  p_customer_overrides jsonb default '{}'::jsonb
)
returns table (customer_id uuid, rental_id uuid)
language sql
volatile
set search_path = public, pg_temp
as $$
  select * from public.convert_booking_lead(p_lead_id, p_customer_overrides, null::uuid[])
$$;

comment on function public.convert_booking_lead(uuid, jsonb, uuid[]) is
  'Staff-only atomic booking-lead conversion. Multi-tax agencies require explicit tax identities; rates and versions are resolved server-side.';
comment on function public.convert_booking_lead(uuid, jsonb) is
  'Legacy booking-lead conversion wrapper. It remains compatible for legacy/single-tax agencies and fails closed when multi-tax selection is required.';

revoke all on function public.convert_booking_lead(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.convert_booking_lead(uuid, jsonb, uuid[]) to authenticated;
revoke all on function public.convert_booking_lead(uuid, jsonb) from public, anon;
grant execute on function public.convert_booking_lead(uuid, jsonb) to authenticated;

create or replace function app.rental_line_tax_document_facts(p_line_item_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
with line as (
  select l.id, l.is_taxable, l.tax_selection_recorded
    from public.rental_line_items l
   where l.id = p_line_item_id
), components as (
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'tax_id', s.tax_id,
      'tax_version_id', s.tax_version_id,
      'tax_code', s.tax_code,
      'display_name', s.display_name,
      'rate_ppm', s.rate_ppm,
      'registration_identifier', s.registration_identifier,
      'taxable_base_minor', s.taxable_base_minor,
      'tax_minor', s.tax_minor
    ) order by s.component_order), '[]'::jsonb) as rows,
    count(*)::integer as component_count,
    coalesce(sum(s.tax_minor), 0)::bigint as tax_minor,
    coalesce(bool_and(s.rate_ppm = 0), false) as all_zero_rate
  from public.rental_line_item_tax_snapshots s
  where s.rental_line_item_id = p_line_item_id
)
select jsonb_build_object(
  'tax_treatment', case
    when line.tax_selection_recorded and components.component_count = 0 then 'untaxed'
    when line.tax_selection_recorded and components.all_zero_rate then 'zero_rated'
    when line.tax_selection_recorded then 'taxable'
    when line.is_taxable then 'legacy_unallocated'
    else 'untaxed'
  end,
  'tax_selection_recorded', line.tax_selection_recorded,
  'components', components.rows,
  'total_tax_minor', components.tax_minor,
  'allocation_available', line.tax_selection_recorded
)
from line cross join components;
$$;

revoke all on function app.rental_line_tax_document_facts(uuid) from public, anon, authenticated;
grant execute on function app.rental_line_tax_document_facts(uuid) to service_role;

create or replace function app.rental_tax_document_facts(p_rental_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
with rental as (
  select r.id, r.tax_contract_v2, r.tax_rate_bps, r.tax_label, r.tax_minor
    from public.rentals r
   where r.id = p_rental_id
), lines as (
  select
    l.id,
    l.amount_minor,
    l.is_taxable,
    l.tax_selection_recorded,
    app.rental_line_tax_document_facts(l.id) as facts
  from public.rental_line_items l
  where l.rental_id = p_rental_id
), legacy as (
  select
    count(*) filter (where not l.tax_selection_recorded and l.is_taxable)::integer as line_count,
    coalesce(sum(l.amount_minor) filter (where not l.tax_selection_recorded and l.is_taxable), 0)::bigint as taxable_base_minor,
    coalesce(sum((l.facts ->> 'total_tax_minor')::bigint) filter (where l.tax_selection_recorded), 0)::bigint as recorded_tax_minor
  from lines l
), components as (
  select
    s.tax_id,
    s.tax_version_id,
    s.tax_code,
    s.display_name,
    s.rate_ppm,
    s.registration_identifier,
    min(s.component_order) as first_order,
    sum(s.taxable_base_minor)::bigint as taxable_base_minor,
    sum(s.tax_minor)::bigint as tax_minor
  from public.rental_line_item_tax_snapshots s
  join public.rental_line_items l on l.id = s.rental_line_item_id
  where l.rental_id = p_rental_id and l.tax_selection_recorded
  group by s.tax_id, s.tax_version_id, s.tax_code, s.display_name,
           s.rate_ppm, s.registration_identifier
), component_stats as (
  select
    count(*)::integer as component_count,
    coalesce(bool_and(c.rate_ppm = 0), false) as all_zero_rate
  from components c
)
select jsonb_build_object(
  'document_version', 1,
  'contract', case when rental.tax_contract_v2 then 'charge_level_v2' else 'legacy' end,
  'tax_treatment', case
    when legacy.line_count > 0 and component_stats.component_count > 0 then 'mixed'
    when legacy.line_count > 0 then 'legacy_unallocated'
    when component_stats.component_count = 0 then 'untaxed'
    when component_stats.all_zero_rate then 'zero_rated'
    when component_stats.component_count > 1 then 'multiple'
    else 'taxable'
  end,
  'allocation_available', legacy.line_count = 0,
  'legacy', case when legacy.line_count > 0 then jsonb_build_object(
    'tax_code', 'legacy',
    'display_name', coalesce(nullif(btrim(rental.tax_label), ''), 'Legacy tax'),
    'rate_ppm', coalesce(rental.tax_rate_bps, 0)::bigint * 100,
    'registration_identifier', null,
    'taxable_base_minor', greatest(legacy.taxable_base_minor, 0),
    'tax_minor', rental.tax_minor - legacy.recorded_tax_minor
  ) else null end,
  'components', coalesce((
    select jsonb_agg(jsonb_build_object(
      'tax_id', c.tax_id,
      'tax_version_id', c.tax_version_id,
      'tax_code', c.tax_code,
      'display_name', c.display_name,
      'rate_ppm', c.rate_ppm,
      'registration_identifier', c.registration_identifier,
      'taxable_base_minor', c.taxable_base_minor,
      'tax_minor', c.tax_minor
    ) order by c.first_order, c.display_name)
    from components c
  ), '[]'::jsonb),
  'total_tax_minor', rental.tax_minor
)
from rental cross join legacy cross join component_stats;
$$;

revoke all on function app.rental_tax_document_facts(uuid) from public, anon, authenticated;
grant execute on function app.rental_tax_document_facts(uuid) to service_role;

-- Authenticated readers get a tenant-scoped projection. The app helper above
-- is intentionally not executable by the browser; document triggers use it as
-- an internal server primitive.
create or replace function public.rental_tax_document_facts(p_rental_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_organization_id uuid;
begin
  select r.organization_id into v_organization_id
    from public.rentals r
   where r.id = p_rental_id;
  if v_organization_id is null or not app.is_org_member(v_organization_id) then
    return null;
  end if;
  return app.rental_tax_document_facts(p_rental_id);
end;
$$;

revoke all on function public.rental_tax_document_facts(uuid) from public, anon;
grant execute on function public.rental_tax_document_facts(uuid) to authenticated;

-- Add line-level facts and the document summary to every new or refreshed
-- invoice snapshot. Issued snapshots remain frozen by the existing immutable
-- trigger; this trigger only enriches drafts and new documents.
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
         row_number() over (order by l.sort_order, l.created_at)::integer as ordinal
    from public.rental_line_items l
   where l.rental_id = p_rental_id
), enriched_lines as (
  select
    sl.ordinal,
    sl.value || jsonb_build_object(
      'tax_treatment', coalesce(facts.facts ->> 'tax_treatment',
        case when (sl.value ->> 'is_taxable')::boolean then 'legacy_unallocated' else 'untaxed' end),
      'tax_selection_recorded', coalesce((facts.facts ->> 'tax_selection_recorded')::boolean, false),
      'tax_components', coalesce(facts.facts -> 'components', '[]'::jsonb)
    ) as value
  from snapshot_lines sl
  left join ledger_lines ll on ll.ordinal = sl.ordinal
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

revoke all on function app.enrich_invoice_tax_snapshot(jsonb, uuid) from public, anon, authenticated;
grant execute on function app.enrich_invoice_tax_snapshot(jsonb, uuid) to service_role;

create or replace function app.rental_invoices_enrich_tax_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.kind = 'invoice'::public.invoice_kind and new.snapshot ? 'lines' then
    new.snapshot := app.enrich_invoice_tax_snapshot(new.snapshot, new.rental_id);
  end if;
  return new;
end;
$$;

drop trigger if exists rental_invoices_enrich_tax_snapshot on public.rental_invoices;
create trigger rental_invoices_enrich_tax_snapshot
before insert or update of snapshot on public.rental_invoices
for each row execute function app.rental_invoices_enrich_tax_snapshot();

revoke all on function app.rental_invoices_enrich_tax_snapshot() from public, anon, authenticated;

-- Credit notes retain the original invoice snapshot. A full credit can repeat
-- its document tax facts exactly; a partial multi-tax credit cannot be safely
-- allocated without a separately approved DR-C policy, so it fails closed.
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
  v_allocation_available boolean;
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
  v_allocation_available := coalesce((v_document ->> 'allocation_available')::boolean, false);
  v_exact_full := v_existing = 0 and new.total_minor = v_invoice.total_minor;

  if v_allocation_available and new.total_minor < v_remaining then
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

drop trigger if exists rental_credit_notes_enrich_tax_snapshot on public.rental_invoices;
create trigger rental_credit_notes_enrich_tax_snapshot
before insert on public.rental_invoices
for each row execute function app.rental_credit_note_enrich_tax_snapshot();

revoke all on function app.rental_credit_note_enrich_tax_snapshot() from public, anon, authenticated;

-- Contracts use the existing immutable snapshot builder. This insert trigger
-- adds the same authoritative tax document facts without rewriting the older
-- contract function or changing any existing contract wording.
create or replace function app.rental_contracts_enrich_tax_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.snapshot ? 'pricing' then
    new.snapshot := jsonb_set(
      new.snapshot,
      '{pricing,tax_document}',
      app.rental_tax_document_facts(new.rental_id),
      true
    );
  end if;
  return new;
end;
$$;

drop trigger if exists rental_contracts_enrich_tax_snapshot on public.rental_contracts;
create trigger rental_contracts_enrich_tax_snapshot
before insert on public.rental_contracts
for each row execute function app.rental_contracts_enrich_tax_snapshot();

revoke all on function app.rental_contracts_enrich_tax_snapshot() from public, anon, authenticated;

comment on function public.rental_tax_document_facts(uuid) is
  'Tenant-scoped authoritative tax facts for rental financial presentation. Legacy line allocation remains explicitly unavailable.';
