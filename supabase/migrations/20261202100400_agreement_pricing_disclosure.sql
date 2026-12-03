-- WP5A: the agreement discloses how the hire is priced
--
-- The contract snapshot carried a daily rate, a set of line items and a
-- free-text mileage policy nobody parses. For a hire charged by distance that
-- is not a disclosure: it states a total that is not yet the total, and says
-- nothing about the rate, the allowance or the unit the customer is being
-- charged in.
--
-- The snapshot is immutable once issued and every issued version is kept, so
-- this changes nothing about contracts already signed -- they keep the terms
-- they were signed on, without the new keys, and the document renders them
-- exactly as it does today.
--
-- Reconstructed from the live definition rather than from a migration file.
-- Everything outside the added block is byte-identical to the deployed body.

CREATE OR REPLACE FUNCTION public.rental_issue_contract(p_rental_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS rental_contracts
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rental       public.rentals;
  v_organization public.organizations;
  v_settings     public.organization_settings;
  v_vehicle      public.vehicles;
  v_customer     public.customers;
  v_version      integer;
  v_contract     public.rental_contracts;
  v_snapshot     jsonb;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  if v_rental.status = 'draft' then
    raise exception 'Confirm the reservation before issuing a contract.' using errcode = '23514';
  end if;
  if v_rental.status = 'cancelled' then
    raise exception 'A cancelled reservation has no contract to issue.' using errcode = '23514';
  end if;

  select * into v_organization from public.organizations where id = v_rental.organization_id;
  select * into v_settings from public.organization_settings where organization_id = v_rental.organization_id;
  select * into v_vehicle from public.vehicles where id = v_rental.vehicle_id;
  select * into v_customer from public.customers where id = v_rental.customer_id;

  select coalesce(max(version), 0) + 1 into v_version
  from public.rental_contracts where rental_id = p_rental_id;

  v_snapshot := jsonb_build_object(
    'issued_at', now(),
    'version', v_version,
    'contract_number', v_rental.reference,

    'agency', jsonb_build_object(
      'name', v_organization.name,
      'legal_name', v_organization.legal_name,
      'tax_identifier', v_organization.tax_identifier,
      'email', v_organization.email,
      'phone', v_organization.phone,
      'website', v_organization.website,
      'address_line1', v_organization.address_line1,
      'address_line2', v_organization.address_line2,
      'city', v_organization.city,
      'region', v_organization.region,
      'postal_code', v_organization.postal_code,
      'country_code', v_organization.country_code,
      'logo_path', v_organization.logo_path,
      'time_zone', v_organization.time_zone,
      'locale', v_organization.locale
    ),

    'vehicle', jsonb_build_object(
      'id', v_vehicle.id,
      'make', v_vehicle.make,
      'model', v_vehicle.model,
      'model_year', v_vehicle.model_year,
      'registration_plate', v_vehicle.registration_plate,
      'vin', v_vehicle.vin,
      'color', v_vehicle.color,
      'fuel_type', v_vehicle.fuel_type,
      'transmission', v_vehicle.transmission,
      'seats', v_vehicle.seats
    ),

    'renter', jsonb_build_object(
      'id', v_customer.id,
      'display_name', v_customer.display_name,
      'customer_type', v_customer.customer_type,
      'email', v_customer.email,
      'phone', v_customer.phone,
      'date_of_birth', v_customer.date_of_birth,
      'nationality_country_code', v_customer.nationality_country_code,
      'address_line1', v_customer.address_line1,
      'address_line2', v_customer.address_line2,
      'city', v_customer.city,
      'region', v_customer.region,
      'postal_code', v_customer.postal_code,
      'country_code', v_customer.country_code,
      'identity_documents', coalesce((
        select jsonb_agg(jsonb_build_object(
          'document_type', d.document_type,
          'document_number', d.document_number,
          'issuing_country', d.issuing_country,
          'expires_on', d.expires_on
        ) order by d.document_type)
        from public.customer_documents d
        where d.customer_id = v_customer.id
          and d.document_type <> 'driver_license'
      ), '[]'::jsonb)
    ),

    'drivers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'customer_id', c.id,
        'display_name', c.display_name,
        'role', rd.driver_role,
        'license_number', coalesce(rd.license_number, licence.document_number),
        'license_country', coalesce(rd.license_country, licence.issuing_country),
        'license_expires_on', coalesce(rd.license_expires_on, licence.expires_on),
        'license_classes', licence.license_classes
      ) order by rd.driver_role, c.display_name)
      from public.rental_drivers rd
      join public.customers c on c.id = rd.customer_id
      left join lateral (
        select d.document_number, d.issuing_country, d.expires_on, d.license_classes
        from public.customer_documents d
        where d.customer_id = c.id and d.document_type = 'driver_license'
        order by d.expires_on desc nulls last
        limit 1
      ) licence on true
      where rd.rental_id = p_rental_id
    ), '[]'::jsonb),

    'rental', jsonb_build_object(
      'starts_at', v_rental.starts_at,
      'ends_at', v_rental.ends_at,
      'original_ends_at', v_rental.original_ends_at,
      'pickup_location', v_rental.pickup_location,
      'return_location', v_rental.return_location,
      'billable_days', v_rental.billable_days,
      'daily_rate_minor', v_rental.daily_rate_minor,
      'notes', v_rental.notes
    ),

    /*
     * WP5A. What the customer actually agreed to pay, in terms, not just in
     * totals. A usage-based hire has no final total at the moment it is
     * signed, so an agreement that printed only a total would be stating a
     * price that is not the price. These five keys are what makes the
     * disclosure possible; `usage_based` lets the document decide whether to
     * print the caveat at all, so a plain daily hire is not cluttered with a
     * paragraph about mileage it does not have.
     */
    'terms_pricing', jsonb_build_object(
      'pricing_model', v_rental.pricing_model,
      'base_charge_minor', v_rental.base_charge_minor,
      'distance_rate_minor', v_rental.distance_rate_minor,
      'included_distance', v_rental.included_distance,
      'distance_unit', v_rental.distance_unit,
      'estimated_distance', v_rental.estimated_distance,
      'usage_based', v_rental.pricing_model <> 'daily'
    ),

    'pricing', jsonb_build_object(
      'currency', v_rental.currency,
      'subtotal_minor', v_rental.subtotal_minor,
      'discount_minor', v_rental.discount_minor,
      'tax_minor', v_rental.tax_minor,
      'tax_rate_bps', v_rental.tax_rate_bps,
      'tax_label', v_rental.tax_label,
      'total_minor', v_rental.total_minor,
      'deposit_minor', v_rental.deposit_minor,
      'line_items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'kind', l.kind,
          'description', l.description,
          'quantity', l.quantity,
          'unit_amount_minor', l.unit_amount_minor,
          'amount_minor', l.amount_minor,
          'is_taxable', l.is_taxable
        ) order by l.sort_order, l.created_at)
        from public.rental_line_items l
        where l.rental_id = p_rental_id
      ), '[]'::jsonb)
    ),

    'handover', jsonb_build_object(
      'picked_up_at', v_rental.picked_up_at,
      'pickup_odometer', v_rental.pickup_odometer,
      'pickup_fuel_percent', v_rental.pickup_fuel_percent,
      'pickup_condition_notes', v_rental.pickup_condition_notes,
      'returned_at', v_rental.returned_at,
      'return_odometer', v_rental.return_odometer,
      'return_fuel_percent', v_rental.return_fuel_percent,
      'return_condition_notes', v_rental.return_condition_notes
    ),

    'terms', jsonb_build_object(
      'version', coalesce(v_settings.terms_version, 1),
      'contract_terms', v_settings.contract_terms,
      'fuel_policy', v_settings.fuel_policy,
      'mileage_policy', v_settings.mileage_policy,
      'late_return_policy', v_settings.late_return_policy,
      'damage_policy', v_settings.damage_policy,
      'deposit_policy', v_settings.deposit_policy,
      'footer', v_settings.contract_footer
    ),

    'units', jsonb_build_object(
      'distance', coalesce(v_settings.distance_unit, 'km'),
      'volume', coalesce(v_settings.volume_unit, 'litre')
    )
  );

  update public.rental_contracts
     set status = 'superseded',
         superseded_at = now(),
         supersede_reason = coalesce(p_reason, 'Replaced by a later version')
   where rental_id = p_rental_id
     and status in ('issued', 'signed');

  insert into public.rental_contracts (
    organization_id, rental_id, version, contract_number, snapshot, terms_version, issued_by
  )
  values (
    v_rental.organization_id, p_rental_id, v_version, v_rental.reference, v_snapshot,
    coalesce(v_settings.terms_version, 1), (select auth.uid())
  )
  returning * into v_contract;

  return v_contract;
end;
$function$
;
