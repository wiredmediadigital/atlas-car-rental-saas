-- DR-D R4.3. Two corrections, both of them boundary errors rather than
-- policy changes.
--
-- 1. Optional Product commitment followed the scheduled collection timestamp
--    instead of actual handover. R4.1 moved the add side for Reserved rentals
--    and left the removal guard, the manual insurance pathway and the timeline
--    commitment flag behind, so protection became unremovable the moment it
--    was sold on a historical Reserved rental -- before anyone had handed the
--    vehicle over. The owner has confirmed the commercial policy: while a
--    rental has not actually been handed over, every eligible product,
--    protection included, may be added and removed on any pricing basis. A
--    scheduled timestamp passing proves nothing, and neither does the
--    prospective service start we assign when a product is sold onto a rental
--    whose scheduled start is already past.
--
--    Actual handover is `status = 'active'`. That column and `picked_up_at`
--    are written in the same statement at handover, but historical backfill
--    can leave `picked_up_at` null on genuinely active rentals, so status is
--    the safe test.
--
--    Nothing is relaxed after handover: protection stays locked, a commenced
--    standard service stays committed, backdating stays refused, and the
--    audited correction pathway keeps its existing bypass.
--
-- 2. Historical tax attribution for an invoice replacement was established
--    only when the replacement was confirmed. The preview therefore returned
--    a complete, confirmable-looking quote -- and persisted a quote row -- for
--    an invoice that could never be replaced. The eligibility decision moves
--    into the preview by calling the same authoritative planner the confirm
--    path reaches through the credit-note trigger. The confirm-time gate is
--    left exactly as it is: this adds a gate, it does not move one.

do $migration$
declare
  v_definition text;
  v_before text;
begin
  ---------------------------------------------------------------------------
  -- Optional Product posting: protection follows actual handover.
  ---------------------------------------------------------------------------
  v_definition := pg_get_functiondef(
    'public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid)'::regprocedure
  );
  v_before := v_definition;

  v_definition := replace(
    v_definition,
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and v_at >= v_rental.starts_at)) then',
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and v_rental.status = ''active'' then'
  );

  -- Only a draft could still reach this guard once Reserved is exempt, and a
  -- draft has not been handed over either. Closed rentals are refused earlier.
  v_definition := replace(
    v_definition,
    'if v_rental.status not in (''active'', ''reserved'') and v_at >= v_rental.starts_at then',
    'if v_rental.status not in (''active'', ''reserved'', ''draft'') and v_at >= v_rental.starts_at then'
  );

  if v_definition = v_before
     or position('and v_rental.status = ''active'' then' in v_definition) = 0
     or position('not in (''active'', ''reserved'', ''draft'')' in v_definition) = 0 then
    raise exception 'Optional Product posting handover correction was incomplete; refusing partial migration.';
  end if;

  -- The prospective service start for a past-scheduled Reserved rental is
  -- deliberately untouched. Removing a product is governed by the reversal
  -- guard, not by rewriting the service fact we recorded when it was sold.
  if position('v_rental.status = ''reserved'' and v_rental.starts_at <= v_at' in v_definition) = 0 then
    raise exception 'Prospective service start was lost; refusing partial migration.';
  end if;
  execute v_definition;

  ---------------------------------------------------------------------------
  -- Frozen fact capture. One replacement covers both the product path and the
  -- manual insurance-charge path, which share the same patched expression.
  ---------------------------------------------------------------------------
  v_definition := pg_get_functiondef('app.capture_optional_product_line()'::regprocedure);
  v_before := v_definition;

  v_definition := replace(
    v_definition,
    'v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and clock_timestamp() >= v_rental.starts_at)',
    'v_rental.status = ''active'''
  );

  if v_definition = v_before
     or position('v_rental.status <> ''reserved''' in v_definition) > 0 then
    raise exception 'Optional Product capture handover correction was incomplete; refusing partial migration.';
  end if;
  -- The active-rental backdating refusal must survive untouched.
  if position('An active-rental product cannot be backdated.' in v_definition) = 0 then
    raise exception 'Backdating guard was lost; refusing partial migration.';
  end if;
  execute v_definition;

  ---------------------------------------------------------------------------
  -- Optional Product preview mirrors posting exactly.
  ---------------------------------------------------------------------------
  v_definition := pg_get_functiondef(
    'public.rental_optional_product_preview(uuid,uuid,integer)'::regprocedure
  );
  v_before := v_definition;

  v_definition := replace(
    v_definition,
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and clock_timestamp() >= v_rental.starts_at)) then',
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and v_rental.status = ''active'' then'
  );
  v_definition := replace(
    v_definition,
    'if v_rental.status not in (''active'', ''reserved'') and clock_timestamp() >= v_rental.starts_at then',
    'if v_rental.status not in (''active'', ''reserved'', ''draft'') and clock_timestamp() >= v_rental.starts_at then'
  );

  if v_definition = v_before
     or position('and v_rental.status = ''active'' then' in v_definition) = 0
     or position('not in (''active'', ''reserved'', ''draft'')' in v_definition) = 0
     or position('Optional Products cannot be added until a supported invoice correction is available.' in v_definition) = 0 then
    raise exception 'Optional Product preview handover correction was incomplete; refusing partial migration.';
  end if;
  execute v_definition;
end;
$migration$;

-- Ordinary whole-line reversal. Before actual handover every eligible product
-- comes off; after it, protection is locked and a commenced standard service
-- is committed. The audited correction pathway and cancelled rentals keep the
-- bypasses they already had.
create or replace function app.guard_optional_product_reversal()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
declare v_fact public.rental_line_item_optional_products; v_rental public.rentals;
begin
  if new.reverses_line_item_id is null then return new; end if;
  select * into v_fact from public.rental_line_item_optional_products
   where line_item_id = new.reverses_line_item_id;
  if v_fact.line_item_id is null then return new; end if;
  select * into v_rental from public.rentals where id = v_fact.rental_id;
  if v_rental.status = 'cancelled' then return new; end if;
  if coalesce(nullif(current_setting('app.optional_product_correction', true), '')::boolean, false) then
    return new;
  end if;
  if v_fact.lifecycle_class = 'full_duration_protection'
     and v_rental.status = 'active' then
    raise exception 'Full-duration protection is locked after the vehicle has been handed over.' using errcode = '23514';
  end if;
  if v_fact.lifecycle_class = 'standard'
     and v_rental.status = 'active'
     and clock_timestamp() >= v_fact.service_starts_at then
    raise exception 'This Optional Product is committed because its service has begun.' using errcode = '23514';
  end if;
  return new;
end;
$fn$;

-- `rental_is_commenced` now means what it says: the vehicle has actually been
-- handed over. Per-line commitment is that fact combined with the line's own
-- frozen service start, which this function already returns.
create or replace function public.rental_optional_product_timeline(p_rental_id uuid)
returns table (
  line_item_id uuid, selection_id uuid, product_id uuid, product_name text,
  lifecycle_class text, pricing_basis text, unit_price_minor bigint,
  currency public.currency_code, quantity integer, service_starts_at timestamptz,
  service_ends_at timestamptz, billable_days integer, is_extension boolean,
  amount_minor bigint, tax_components jsonb, rental_status public.rental_status,
  is_reversed boolean, rental_is_commenced boolean
)
language sql stable security definer set search_path = public, pg_temp as $fn$
  select f.line_item_id, f.selection_id, f.product_id, f.product_name, f.lifecycle_class,
         f.pricing_basis, f.unit_price_minor, f.currency, f.quantity,
         f.service_starts_at, f.service_ends_at, f.billable_days,
         f.is_extension, l.amount_minor,
         coalesce((select jsonb_agg(jsonb_build_object(
           'tax_id', s.tax_id, 'tax_version_id', s.tax_version_id,
           'display_name', s.display_name, 'rate_ppm', s.rate_ppm,
           'taxable_base_minor', s.taxable_base_minor, 'tax_minor', s.tax_minor
         ) order by s.component_order) from public.rental_line_item_tax_snapshots s
             where s.rental_line_item_id = f.line_item_id), '[]'::jsonb), r.status,
         exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.line_item_id),
         (r.status = 'active')
    from public.rental_line_item_optional_products f
    join public.rental_line_items l on l.id = f.line_item_id
    join public.rentals r on r.id = f.rental_id and r.organization_id = f.organization_id
   where r.id = p_rental_id and app.is_org_member(r.organization_id)
   order by f.selection_at, f.is_extension, f.service_starts_at;
$fn$;
revoke all on function public.rental_optional_product_timeline(uuid) from public, anon;
grant execute on function public.rental_optional_product_timeline(uuid) to authenticated;

-- Invoice replacement eligibility is settled before a quote exists. The probe
-- is the same authoritative planner the confirm path reaches through the
-- credit-note trigger, so preview and confirm cannot disagree; it performs no
-- writes, and it runs before the quote insert, so a refusal leaves nothing
-- behind. The confirm-time gate is unchanged and still applies.
create or replace function public.rental_invoice_reissue_preview(p_rental_id uuid)
returns jsonb language plpgsql security definer set search_path = public, app, pg_temp as $fn$
declare
  r public.rentals; i public.rental_invoices; q uuid; v_preview jsonb;
  v_credited bigint; v_tax_facts jsonb; v_remaining bigint;
begin
  select * into r from public.rentals where id=p_rental_id;
  if r.id is null or not app.is_org_member(r.organization_id)
     or not app.has_min_role(r.organization_id,'manager'::public.org_role)
     or not app.billing_may_write(r.organization_id) then
    raise exception 'Invoice correction access denied.' using errcode='42501';
  end if;
  perform app.billing_require_write(r.organization_id);
  select * into i from public.rental_invoices where rental_id=r.id and kind='invoice' and status='issued'
    order by version desc limit 1;
  if i.id is null then raise exception 'This rental has no issued invoice to replace.' using errcode='23514'; end if;
  select coalesce(sum(total_minor),0)::bigint into v_credited from public.rental_invoices
    where credits_invoice_id=i.id and status='issued';
  v_remaining := greatest(i.total_minor - v_credited, 0);

  -- Establish eligibility before offering the action, and before any quote
  -- row exists. Raises the planner's own actionable refusal when the original
  -- tax component attribution a replacement needs was never recorded.
  if v_remaining > 0 then
    perform app.invoice_credit_plan(i.id, null, v_remaining);
  end if;

  v_tax_facts:=app.rental_tax_document_facts(r.id);
  v_preview := jsonb_build_object(
    'invoice_id',i.id,'invoice_number',i.document_number,'invoice_total_minor',i.total_minor,
    'existing_credits_minor',v_credited,'carried_customer_credit_minor',r.customer_obligation_credit_minor,
    'invoice_snapshot_credit_minor',i.customer_credit_applied_minor,
    'remaining_amount_credit_minor',v_remaining,
    'current_rental_charges_minor',r.total_minor,
    'replacement_invoice_total_minor',r.total_minor,'replacement_subtotal_minor',r.subtotal_minor,
    'replacement_tax_minor',r.tax_minor,'replacement_tax_facts',v_tax_facts,
    'revised_collectible_minor',greatest(r.total_minor-r.customer_obligation_credit_minor,0),
    'customer_payments_minor',r.amount_paid_minor,
    'outstanding_minor',greatest(r.total_minor-r.customer_obligation_credit_minor-r.amount_paid_minor,0),
    'available_customer_credit_minor',greatest(r.amount_paid_minor-(r.total_minor-r.customer_obligation_credit_minor),0),
    'currency',r.currency);
  insert into app.rental_invoice_reissue_quotes(organization_id,rental_id,actor_id,fingerprint,preview)
  values(r.organization_id,r.id,auth.uid(),app.rental_invoice_reissue_fingerprint(r.id),v_preview) returning id into q;
  return v_preview || jsonb_build_object('quote_id',q);
end;
$fn$;
revoke all on function public.rental_invoice_reissue_preview(uuid) from public, anon;
grant execute on function public.rental_invoice_reissue_preview(uuid) to authenticated;

comment on function app.guard_optional_product_reversal() is
  'Refuses ordinary Optional Product reversal only after actual handover: protection once the rental is active, a standard product once the rental is active and its frozen service has begun. The audited correction pathway retains its bypass.';

-- Customer activity must not claim a vehicle is still out when the return has
-- been recorded and only administrative completion is outstanding. The
-- directory read model already prefers a not-yet-returned active rental when a
-- customer has several, so it names the right rental; it simply does not say
-- whether that rental has been returned. This reports exactly that one fact
-- for the same rental, using the same ordering, and follows the tenant and
-- role checks already certified for customer_last_returned_at. It discloses
-- nothing a member of staff cannot already read on the rental itself.
create or replace function public.customer_active_rental_returned_at(p_customer_id uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_organization_id uuid;
  v_returned_at timestamptz;
begin
  select c.organization_id into v_organization_id
    from public.customers c where c.id = p_customer_id;
  if v_organization_id is null or not app.is_org_member(v_organization_id)
     or not app.has_min_role(v_organization_id, 'staff'::public.org_role) then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;

  select (array_agg(r.returned_at order by (r.returned_at is not null), r.starts_at))[1]
    into v_returned_at
    from public.rentals r
   where r.organization_id = v_organization_id
     and r.customer_id = p_customer_id
     and r.status = 'active';
  return v_returned_at;
end;
$$;
revoke all on function public.customer_active_rental_returned_at(uuid) from public, anon;
grant execute on function public.customer_active_rental_returned_at(uuid) to authenticated;
