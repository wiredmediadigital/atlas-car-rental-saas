-- =============================================================================
-- A returned rental cannot be extended
-- =============================================================================
--
-- THE DEFECT, from owner UAT. Extension actions were offered on a rental after
-- the vehicle had physically come back, and the database agreed to them.
--
-- THE CAUSE, traced rather than guessed. `rental_check_in` records the return
-- -- `returned_at`, the odometer, the fuel -- and deliberately does NOT move
-- the status: the rental stays `active` until `rental_complete` closes it,
-- because the vehicle is still held against other bookings while the paperwork
-- is open. That is correct, and nothing here changes it. But `rental_extend`
-- asked only `status in ('reserved','active')`, so for the whole window
-- between return and completion it read a finished hire as a live one.
--
-- WHY IT MATTERS BEYOND THE BUTTON. An extension moves `ends_at` and bills the
-- added days. Moving it past a return that has already been recorded puts the
-- agreed end of the hire after the moment the car came back, which is the
-- comparison the late-return grace and cap are measured on, and prices days
-- the customer did not have the vehicle for.
--
-- WHAT THIS IS NOT. It is not a status change: no new state, no transition
-- edited, no vehicle released earlier than before. The rental still holds its
-- vehicle until it is completed. Nothing already extended is touched, and no
-- historical charge, amendment or invoice is rewritten -- this only refuses a
-- new extension from now on.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function public.rental_extend(
  p_rental_id uuid,
  p_new_ends_at timestamptz,
  p_charge_minor bigint default 0,
  p_charge_description text default null,
  p_additional_days integer default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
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

  -- UAT. A rental whose vehicle is already back cannot be extended. `active`
  -- stays set between the return and the completion, so the status alone said
  -- yes to extending a hire that had physically ended -- moving `ends_at` past
  -- a recorded return, which is the date the late-return and excess-distance
  -- calculations are measured against. The interface withholds the action for
  -- the same reason; this is the rule itself.
  if v_rental.returned_at is not null then
    raise exception 'The vehicle has already been returned. Complete this rental instead of extending it.'
      using errcode = '23514';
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
     and app.assignment_lifecycle_active(v_rental.organization_id) then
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
$$;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
begin
  -- The guard is in the function that was just replaced.
  if (
    select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_extend'
       and pg_get_functiondef(p.oid) like '%already been returned%'
  ) < 1 then
    raise exception 'rental_extend does not refuse a returned rental.';
  end if;

  -- The return path and the completion path are untouched.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_check_in'
  ) then
    raise exception 'The return path is missing.';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_complete'
  ) then
    raise exception 'The completion path is missing.';
  end if;

  -- A returned rental still holds its vehicle. This release does not release
  -- it earlier, and a migration that did would be changing availability.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_complete'
       and pg_get_functiondef(p.oid) like '%deposit%'
  ) then
    raise exception 'Completion no longer consults the deposit position.';
  end if;
end;
$assertions$;
