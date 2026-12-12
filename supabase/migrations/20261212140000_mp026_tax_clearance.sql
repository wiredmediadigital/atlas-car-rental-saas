-- Keep the caller's tenant visibility when these helpers are invoked directly.
alter function app.organization_tax_status(uuid) security invoker;
alter function app.assert_tax_selection(uuid, uuid[]) security invoker;

-- Preserve actual source identity even for lines created together with equal sort keys.
create or replace function app.rental_invoice_snapshot(p_rental_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_rental   public.rentals;
  v_snapshot jsonb;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'document_version', 1,
    'captured_at', now(),

    'agency', (
      select jsonb_build_object(
        'name', o.name,
        'legal_name', o.legal_name,
        'tax_identifier', o.tax_identifier,
        'email', o.email,
        'phone', o.phone,
        'website', o.website,
        -- Frozen with the rest: a document is dated in the zone the agency
        -- kept when it was issued, not the one it moved to afterwards.
        'time_zone', o.time_zone,
        'address', jsonb_build_object(
          'line1', o.address_line1, 'line2', o.address_line2,
          'city', o.city, 'region', o.region,
          'postal_code', o.postal_code, 'country_code', o.country_code
        ),
        'footer', s.contract_footer
      )
      from public.organizations o
      left join public.organization_settings s on s.organization_id = o.id
      where o.id = v_rental.organization_id
    ),

    'customer', (
      select jsonb_build_object(
        'customer_type', c.customer_type,
        'display_name', coalesce(c.display_name, c.company_name,
                                 btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, ''))),
        'email', c.email,
        'phone', c.phone,
        'address', jsonb_build_object(
          'line1', c.address_line1, 'line2', c.address_line2,
          'city', c.city, 'region', c.region,
          'postal_code', c.postal_code, 'country_code', c.country_code
        )
      )
      from public.customers c
      where c.id = v_rental.customer_id
    ),

    'vehicle', (
      select jsonb_build_object(
        'make', v.make, 'model', v.model, 'model_year', v.model_year,
        'registration_plate', v.registration_plate, 'category', v.category
      )
      from public.vehicles v
      where v.id = v_rental.vehicle_id
    ),

    'rental', jsonb_build_object(
      'reference', v_rental.reference,
      'starts_at', v_rental.starts_at,
      'ends_at', v_rental.ends_at,
      'picked_up_at', v_rental.picked_up_at,
      'returned_at', v_rental.returned_at,
      'pickup_location', v_rental.pickup_location,
      'return_location', v_rental.return_location,
      'billable_days', v_rental.billable_days,
      'pricing_model', v_rental.pricing_model,
      'daily_rate_minor', v_rental.daily_rate_minor,
      'base_charge_minor', v_rental.base_charge_minor,
      'distance_rate_minor', v_rental.distance_rate_minor,
      'included_distance', v_rental.included_distance,
      'distance_unit', v_rental.distance_unit,
      'pickup_odometer', v_rental.pickup_odometer,
      'return_odometer', v_rental.return_odometer
    ),

    -- The charge ledger, as it stands. Reversals are carried through rather
    -- than netted away: an invoice that quietly drops a reversed charge hides
    -- a correction somebody may need to see.
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'line_item_id', li.id,
        'kind', li.kind,
        'description', li.description,
        'quantity', li.quantity,
        'unit_amount_minor', li.unit_amount_minor,
        'amount_minor', li.amount_minor,
        'is_taxable', li.is_taxable,
        'reverses_line_item_id', li.reverses_line_item_id,
        'reversal_reason', li.reversal_reason
      ) order by li.sort_order, li.created_at, li.id)
      from public.rental_line_items li
      where li.rental_id = p_rental_id
    ), '[]'::jsonb),

    'totals', jsonb_build_object(
      'currency', v_rental.currency,
      'subtotal_minor', v_rental.subtotal_minor,
      'extras_minor', v_rental.extras_minor,
      'discount_minor', v_rental.discount_minor,
      'tax_rate_bps', v_rental.tax_rate_bps,
      'tax_label', v_rental.tax_label,
      'tax_minor', v_rental.tax_minor,
      'total_minor', v_rental.total_minor
    ),

    /*
     * Deposits are stated, not counted. `amount_paid_minor` on the rental is
     * already rental-charge money only; the deposit is shown beside it so the
     * document is honest about what the agency is holding without pretending
     * the customer has paid their bill with it.
     */
    'deposit', jsonb_build_object(
      'agreed_minor', v_rental.deposit_minor,
      'held_minor', v_rental.deposit_held_minor
    ),

    'payments_at_issue', jsonb_build_object(
      'amount_paid_minor', v_rental.amount_paid_minor,
      'balance_due_minor', v_rental.balance_due_minor,
      'payment_status', v_rental.payment_status
    )
  ) into v_snapshot;

  return v_snapshot;
end;
$$;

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
      -- Reconciliation creates a new line using the rental defaults.
      select sum(app.tax_component_minor(adjustment_minor, s.rate_ppm))::bigint
        from app.tax_selection_rows(v_rental.organization_id, v_rental.tax_default_ids) s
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
