-- DR-D R2: retain agreed hire pricing unless staff explicitly reprices, and
-- issue a replacement contract only after the final rental totals are committed.

create or replace function public.rental_substitute_vehicle(
  p_rental_id uuid,
  p_vehicle_id uuid
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental public.rentals;
  v_vehicle public.vehicles;
  v_old public.rental_vehicle_assignments;
  v_new public.rental_vehicle_assignments;
  v_state public.rental_assignment_state;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.status not in ('draft', 'reserved') then
    raise exception 'The vehicle can only be changed before the customer collects it.' using errcode = '23514';
  end if;
  select * into v_vehicle from public.vehicles where id = p_vehicle_id for update;
  if v_vehicle.id is null or v_vehicle.organization_id <> v_rental.organization_id then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  if v_vehicle.archived_at is not null then
    raise exception 'That vehicle has been retired from the fleet.' using errcode = '23514';
  end if;
  if v_vehicle.status <> 'available' then
    raise exception 'That vehicle is not in service.' using errcode = '23514';
  end if;
  if v_vehicle.currency <> v_rental.currency then
    raise exception 'That vehicle is priced in %, and this rental is in %.', v_vehicle.currency, v_rental.currency using errcode = '23514';
  end if;
  if app.assignment_lifecycle_engaged(p_rental_id, v_rental.organization_id) then
    v_state := case when v_rental.status = 'draft' then 'planned'::public.rental_assignment_state else 'reserved'::public.rental_assignment_state end;
    select * into v_old from public.rental_vehicle_assignments
      where rental_id = p_rental_id and organization_id = v_rental.organization_id and state = v_state
      order by sequence_no desc limit 1 for update;
    if v_old.id is not null and v_old.vehicle_id <> p_vehicle_id then
      perform app.transition_rental_assignment(v_old.id, 'superseded_before_pickup', now());
    end if;
    if v_old.id is null or v_old.vehicle_id <> p_vehicle_id then
      v_new := app.open_rental_assignment(p_rental_id, p_vehicle_id, v_state, 'pre_checkout_swap', 'Vehicle substituted');
      perform app.sync_rental_vehicle_pointer(p_rental_id, v_new.id);
    end if;
  end if;

  -- Vehicle substitution preserves the quoted rental rate. An explicit call
  -- to rental_reprice is the only operation that adopts the new catalogue rate.
  update public.rentals set vehicle_id = p_vehicle_id where id = p_rental_id
  returning * into v_rental;
  return v_rental;
end;
$$;

revoke all on function public.rental_substitute_vehicle(uuid, uuid) from public, anon;
grant execute on function public.rental_substitute_vehicle(uuid, uuid) to authenticated;

drop function public.rental_reschedule(uuid, timestamptz, timestamptz, uuid, boolean);

create function public.rental_reschedule(
  p_rental_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_vehicle_id uuid default null,
  p_amend_contract boolean default false,
  p_reprice boolean default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental public.rentals;
  v_before public.rentals;
  v_vehicle public.vehicles;
  v_target uuid;
  v_contract public.rental_contracts;
  v_next_days integer;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);
  if v_rental.status not in ('draft', 'reserved') then
    raise exception 'Only a draft or a confirmed reservation can be rescheduled. Extend or return this rental instead.' using errcode = '23514';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'The return must be after the collection.' using errcode = '23514';
  end if;

  v_target := coalesce(p_vehicle_id, v_rental.vehicle_id);
  if v_target <> v_rental.vehicle_id then
    select * into v_vehicle from public.vehicles where id = v_target for update;
    if v_vehicle.id is null or v_vehicle.organization_id <> v_rental.organization_id then
      raise exception 'Vehicle not found.' using errcode = 'P0002';
    end if;
    if v_vehicle.archived_at is not null then
      raise exception 'That vehicle has been retired from the fleet.' using errcode = '23514';
    end if;
    if v_vehicle.status <> 'available' then
      raise exception 'That vehicle is not in service.' using errcode = '23514';
    end if;
    if v_vehicle.currency <> v_rental.currency then
      raise exception 'That vehicle uses a different rental currency.' using errcode = '23514';
    end if;
  end if;

  select * into v_contract from public.rental_contracts
    where rental_id = p_rental_id and status in ('issued', 'signed')
    order by version desc limit 1;
  if v_contract.id is not null and not p_amend_contract then
    raise exception 'Contract % states this booking. Rescheduling it requires issuing a new version.', v_contract.contract_number using errcode = '23514';
  end if;
  v_next_days := public.rental_billable_days(p_starts_at, p_ends_at);
  if v_contract.id is not null and p_amend_contract and p_reprice is null
     and (v_next_days is distinct from v_rental.billable_days or v_target is distinct from v_rental.vehicle_id) then
    raise exception 'Choose whether to keep the agreed hire price or reprice before issuing the updated contract.' using errcode = '23514';
  end if;

  v_before := v_rental;
  if app.assignment_lifecycle_engaged(p_rental_id, v_rental.organization_id) then
    perform app.sync_rental_assignment_schedule(p_rental_id, v_target, p_starts_at, p_ends_at);
  end if;
  update public.rentals
     set starts_at = p_starts_at,
         ends_at = p_ends_at,
         vehicle_id = v_target,
         original_ends_at = p_ends_at,
         billable_days = v_next_days
   where id = p_rental_id
  returning * into v_rental;

  -- The schedule update's existing trigger reprices per-day Optional Products
  -- from their frozen facts. The agreed base hire changes only by explicit
  -- staff choice, and the contract snapshot is taken after that change.
  if p_reprice is true then
    perform public.rental_reprice(p_rental_id);
  end if;
  if v_contract.id is not null then
    perform public.rental_issue_contract(p_rental_id, 'Rescheduled');
  end if;
  select * into v_rental from public.rentals where id = p_rental_id;
  return v_rental;
end;
$$;

revoke all on function public.rental_reschedule(uuid, timestamptz, timestamptz, uuid, boolean, boolean) from public, anon;
grant execute on function public.rental_reschedule(uuid, timestamptz, timestamptz, uuid, boolean, boolean) to authenticated;
