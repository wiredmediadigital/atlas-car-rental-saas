-- WP5A: extending a hire priced on a starting charge
--
-- `rental_extend` amends the single base_rental line in place: it adds the
-- extra days to the line's quantity and renames it "N day hire". For a hire
-- priced on a one-time starting charge that description is false -- the
-- charge is not per day and never was -- and it is the description that
-- prints on the rental agreement, where advertising a starting charge as a
-- daily rate is exactly what must not happen.
--
-- The money was already correct and is unchanged: the amount grows only by
-- p_charge_minor, so the starting charge is never charged again, and a
-- one-time included allowance is not multiplied because it does not depend on
-- billable_days. Only the quantity and the description change here, and only
-- for the two starting-charge models.
--
-- Reconstructed from the live definition rather than from a migration file,
-- because 20261128140000 rewrote this function's body in place and no file
-- holds what is actually running. Everything outside the block below is
-- byte-identical to the deployed body.

CREATE OR REPLACE FUNCTION public.rental_extend(p_rental_id uuid, p_new_ends_at timestamp with time zone, p_charge_minor bigint DEFAULT 0, p_charge_description text DEFAULT NULL::text, p_additional_days integer DEFAULT NULL::integer)
 RETURNS rentals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_rental   public.rentals;
  v_before   public.rentals;
  v_added    integer;
  v_line     public.rental_line_items;
  v_after    public.rental_line_items;
  v_quantity numeric(10, 2);
  v_amount   bigint;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  -- Membership and role together, and a refusal that does not confirm the
  -- rental exists: telling another agency that an id is real is itself a leak.
  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  -- RLS used to apply this through rental_line_items_update. It does not any
  -- more, so it is asked for directly.
  perform app.billing_require_write(v_rental.organization_id);

  if v_rental.status not in ('reserved', 'active') then
    raise exception 'Only a reservation or an active rental can be extended.' using errcode = '23514';
  end if;
  if p_new_ends_at <= v_rental.ends_at then
    raise exception 'An extension must end after the current return date.' using errcode = '23514';
  end if;

  -- The rental as it stood, kept before anything moves it.
  v_before := v_rental;

  v_added := greatest(
    coalesce(p_additional_days, public.rental_billable_days(v_rental.ends_at, p_new_ends_at)), 0);

  /*
   * `app.assignment_lifecycle_active`, NOT the session GUC the original text
   * carried. 20261120100000 rewrites every function mentioning that GUC into
   * this per-organization check, in place, with a `do` block -- so a later
   * migration that re-states the old wording silently reverts the feature to a
   * session flag nobody sets, and the assignment row a reservation needs stops
   * being opened. The rewrite has already run by the time this migration does;
   * it will not run again.
   */
  if v_rental.status = 'reserved'
     and app.assignment_lifecycle_engaged(p_rental_id, v_rental.organization_id) then
    perform app.sync_rental_assignment_schedule(
      p_rental_id, v_rental.vehicle_id, v_rental.starts_at, p_new_ends_at);
  end if;

  update public.rentals
     set ends_at = p_new_ends_at,
         original_ends_at = coalesce(original_ends_at, v_rental.ends_at),
         extension_count = extension_count + 1,
         billable_days = coalesce(billable_days, 0) + v_added
   where id = p_rental_id
  returning * into v_rental;

  select * into v_line from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'base_rental'
   order by l.sort_order, l.created_at limit 1;

  if v_line.id is not null then
    /*
     * WP5A. A starting charge is not a day rate, so extending a hire priced
     * on one must not restate its line as "3 day hire". The MONEY was already
     * right -- the amount only ever grows by p_charge_minor, so the starting
     * charge is never charged a second time -- but the line described itself
     * as something it is not, and that description is what prints on the
     * agreement.
     */
    if v_rental.pricing_model in ('base_distance', 'base_included') then
      v_quantity := v_line.quantity;
      v_amount   := v_line.amount_minor + coalesce(p_charge_minor, 0);
      update public.rental_line_items
         set amount_minor = v_amount,
             unit_amount_minor = v_amount
       where id = v_line.id
      returning * into v_after;
    else
      v_quantity := v_line.quantity + v_added;
      v_amount   := v_line.amount_minor + coalesce(p_charge_minor, 0);
      update public.rental_line_items
         set quantity = v_quantity,
             amount_minor = v_amount,
             unit_amount_minor = case
               when v_quantity > 0 then round(v_amount / v_quantity)::bigint else v_amount end,
             description = round(v_quantity)::integer || ' day hire'
       where id = v_line.id
      returning * into v_after;
    end if;
  elsif coalesce(p_charge_minor, 0) > 0 or v_added > 0 then
    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity,
      unit_amount_minor, amount_minor, currency, sort_order, created_by)
    values (
      v_rental.organization_id, p_rental_id, 'base_rental',
      greatest(v_added, 1) || ' day hire', greatest(v_added, 1),
      case when v_added > 0
        then round(coalesce(p_charge_minor, 0)::numeric / v_added)::bigint
        else coalesce(p_charge_minor, 0) end,
      coalesce(p_charge_minor, 0), v_rental.currency, 0, (select auth.uid()))
    returning * into v_after;
  end if;

  select * into v_rental from public.rentals where id = p_rental_id;

  /*
   * An extension only ever runs on a reserved or active rental, both of which
   * are past the finalization boundary, so this is unconditional.
   *
   * p_charge_description was accepted and discarded by every previous version
   * of this function. It is the reason the desk already types, so it is the
   * reason the record keeps -- no signature change, nothing new to pass.
   */
  if v_after.id is not null then
    perform app.record_rental_pricing_amendment(
      v_before, v_line, v_rental, v_after, 'extension'::public.rental_amendment_kind,
      p_charge_description);
  end if;

  return v_rental;
end;
$function$
;
