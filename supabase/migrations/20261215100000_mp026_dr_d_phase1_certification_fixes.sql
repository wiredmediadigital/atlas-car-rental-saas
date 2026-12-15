-- Focused DR-D certification fixes. Keep earlier posted facts immutable: a
-- pre-service schedule amendment uses exact whole-line reversals and records
-- a new line with the original frozen price and tax versions.

create or replace function public.rental_correct_optional_product_charge(
  p_line_item_id uuid,
  p_correction_code text,
  p_reason text
)
returns public.rental_line_items
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_fact public.rental_line_item_optional_products;
  v_reversal public.rental_line_items;
begin
  select * into v_fact from public.rental_line_item_optional_products where line_item_id = p_line_item_id;
  if v_fact.line_item_id is null or not app.has_min_role(v_fact.organization_id, 'manager') then
    raise exception 'Optional Product correction not found.' using errcode = 'P0002';
  end if;
  if p_correction_code is null
     or p_correction_code not in ('duplicate_post', 'wrong_configured_price', 'wrong_tax_selection', 'wrong_quantity')
     or char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then
    raise exception 'Choose a supported billing correction and explain the evidence.' using errcode = '23514';
  end if;
  perform app.billing_require_write(v_fact.organization_id);
  perform set_config('app.optional_product_correction', 'true', true);
  v_reversal := public.rental_reverse_charge(
    p_line_item_id, 'Billing correction (' || p_correction_code || '): ' || btrim(p_reason));
  perform set_config('app.optional_product_correction', 'false', true);
  return v_reversal;
end;
$$;

revoke all on function public.rental_correct_optional_product_charge(uuid,text,text) from public, anon;
grant execute on function public.rental_correct_optional_product_charge(uuid,text,text) to authenticated;

drop trigger if exists rentals_extend_optional_products on public.rentals;
create trigger rentals_extend_optional_products
  after update of ends_at on public.rentals
  for each row when (new.ends_at > old.ends_at and new.starts_at = old.starts_at)
  execute function app.extend_selected_optional_products();

create or replace function app.reprice_optional_products_before_commencement()
returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_root public.rental_line_item_optional_products;
  v_item public.rental_line_items;
  v_rental_line public.rental_line_items;
  v_new_days integer;
  v_amount numeric;
  v_order integer;
  v_taxable boolean;
begin
  if old.status not in ('draft', 'reserved') or old.starts_at <= clock_timestamp() then
    return new;
  end if;
  if new.starts_at is not distinct from old.starts_at and new.ends_at >= old.ends_at then
    return new;
  end if;

  if new.starts_at <= clock_timestamp() and exists (
    select 1 from public.rental_line_item_optional_products f
     where f.rental_id = new.id and f.pricing_basis = 'per_day'
  ) then
    raise exception 'A rental with per-day products cannot be rescheduled into a period that has already begun.'
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.rental_line_items l
     where l.rental_id = new.id and l.kind = 'insurance' and l.amount_minor > 0
       and not exists (select 1 from public.rental_line_item_optional_products f where f.line_item_id = l.id)
       and not exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = l.id)
  ) then
    raise exception 'An existing protection charge has no frozen duration and tax attribution. It cannot be amended safely; ask a manager to review the original contract.'
      using errcode = '23514';
  end if;

  v_new_days := public.rental_billable_days(new.starts_at, new.ends_at);
  for v_root in
    select f.*
      from public.rental_line_item_optional_products f
     where f.rental_id = new.id and f.line_item_id = f.selection_id
       and not f.is_extension and f.pricing_basis = 'per_day'
       and not exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = f.line_item_id)
     order by f.selection_id
     for update
  loop
    for v_item in
      select l.*
        from public.rental_line_item_optional_products f
        join public.rental_line_items l on l.id = f.line_item_id
       where f.rental_id = new.id and f.selection_id = v_root.selection_id
         and not exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = l.id)
       order by l.id
       for update of l
    loop
      perform public.rental_reverse_charge(
        v_item.id,
        'Pre-service rental duration amendment to ' || v_new_days || ' billable day(s)'
      );
    end loop;

    v_amount := v_root.unit_price_minor::numeric * v_new_days;
    if v_amount > 9223372036854775807 then
      raise exception 'The revised product duration exceeds the supported amount.' using errcode = '22003';
    end if;
    select coalesce(max(sort_order), 0) + 1 into v_order
      from public.rental_line_items where rental_id = new.id;
    select exists (
      select 1 from public.rental_line_item_tax_snapshots where rental_line_item_id = v_root.line_item_id
    ) into v_taxable;

    perform set_config('app.optional_product_frozen_snapshot', 'true', true);
    perform set_config('app.optional_product_id', coalesce(v_root.product_id::text, ''), true);
    perform set_config('app.optional_product_selection_id', v_root.selection_id::text, true);
    perform set_config('app.optional_product_lifecycle', v_root.lifecycle_class, true);
    perform set_config('app.optional_product_basis', v_root.pricing_basis, true);
    perform set_config('app.optional_product_service_start', new.starts_at::text, true);
    perform set_config('app.optional_product_service_end', new.ends_at::text, true);
    perform set_config('app.optional_product_billable_days', v_new_days::text, true);
    perform set_config('app.optional_product_selection_at', v_root.selection_at::text, true);
    perform set_config('app.optional_product_is_extension', 'false', true);
    perform set_config('app.optional_product_request_id', '', true);
    perform set_config('app.optional_product_name', v_root.product_name, true);
    perform set_config('app.optional_product_description', coalesce(v_root.product_description, ''), true);

    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity, unit_amount_minor,
      amount_minor, currency, is_taxable, sort_order, created_by, tax_selection_recorded
    ) values (
      new.organization_id, new.id, v_root.charge_kind,
      left(v_root.product_name || ' — revised duration', 200), v_new_days,
      v_root.unit_price_minor, v_amount::bigint, v_root.currency, v_taxable,
      v_order, auth.uid(), true
    ) returning * into v_rental_line;

    insert into public.rental_line_item_tax_snapshots (
      rental_line_item_id, component_order, tax_id, tax_version_id, tax_code,
      display_name, rate_ppm, registration_identifier, taxable_base_minor, tax_minor
    )
    select v_rental_line.id, s.component_order, s.tax_id, s.tax_version_id, s.tax_code,
           s.display_name, s.rate_ppm, s.registration_identifier, v_amount::bigint,
           app.tax_component_minor(v_amount::bigint, s.rate_ppm)
      from public.rental_line_item_tax_snapshots s
     where s.rental_line_item_id = v_root.line_item_id;
  end loop;

  perform set_config('app.optional_product_frozen_snapshot', 'false', true);
  perform set_config('app.optional_product_id', '', true);
  perform set_config('app.optional_product_selection_id', '', true);
  perform set_config('app.optional_product_request_id', '', true);
  perform app.recalculate_rental_totals(new.id);
  return new;
end;
$$;

drop trigger if exists rentals_reprice_optional_products_before_commencement on public.rentals;
create trigger rentals_reprice_optional_products_before_commencement
  after update of starts_at, ends_at on public.rentals
  for each row when (new.starts_at is distinct from old.starts_at or new.ends_at < old.ends_at)
  execute function app.reprice_optional_products_before_commencement();

revoke all on function app.reprice_optional_products_before_commencement() from public, anon, authenticated;
