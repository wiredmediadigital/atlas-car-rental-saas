-- =============================================================================
-- WP5 Security Deposit Management — the operations
--
-- A LIMITATION, STATED UP FRONT
--
-- Pevvy has no per-charge payment allocation. A payment settles the rental, not
-- a particular line. Establishing "the outstanding amount of THIS charge" is
-- therefore impossible today, and building it would be the general allocation
-- subsystem that belongs to WP7.
--
-- So a deduction is held to the rental's outstanding balance, and the charge it
-- names is recorded as a durable association for audit rather than used as a
-- per-line ledger. That is the minimum association WP5 needs, and the
-- limitation is reported rather than papered over.
--
-- AUTHORIZATION
--
-- Recording a collection stays where it is: ordinary staff, through
-- rental_record_payment. Applying held funds to a charge, authorizing a
-- release, cancelling one and reversing a deduction all move customer money
-- against the customer's interest, so they ask for MANAGER. That matches the
-- proposed baseline and the existing convention -- maintenance_create and the
-- pricing functions already ask for manager.
--
-- Every function here is SECURITY DEFINER with a fixed search_path, takes the
-- rental `for update` before it reads a balance it is about to spend, and
-- carries the billing entitlement check, exactly as the hardened lifecycle
-- functions do.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. Apply held deposit to a charge
-- -----------------------------------------------------------------------------

create or replace function public.rental_apply_deposit(
  p_rental_id uuid,
  p_amount_minor bigint,
  p_line_item_id uuid,
  p_reason text default null,
  p_idempotency_key uuid default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental   public.rentals;
  v_line     public.rental_line_items;
  v_position record;
  v_transfer uuid;
  v_existing uuid;
  v_actor    uuid := (select auth.uid());
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'manager'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  -- The same request twice is the same deduction, not two.
  if p_idempotency_key is not null then
    select p.deposit_transfer_id into v_existing
      from public.payments p
     where p.organization_id = v_rental.organization_id
       and p.idempotency_key = p_idempotency_key
     limit 1;
    if v_existing is not null then
      return v_rental;
    end if;
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A deposit deduction must be for a positive amount.' using errcode = '23514';
  end if;

  select * into v_line
    from public.rental_line_items
   where id = p_line_item_id
     and rental_id = p_rental_id
     and organization_id = v_rental.organization_id;

  if v_line.id is null then
    raise exception 'That charge is not on this rental.' using errcode = 'P0002';
  end if;
  if v_line.reverses_line_item_id is not null or v_line.amount_minor <= 0 then
    raise exception 'A deposit can only be applied to a charge, not to a discount or a reversal.'
      using errcode = '23514';
  end if;

  /*
   * A charge is not voided in Pevvy -- it is reversed by a counter-line. A
   * reversed charge is owed nothing, so a deposit cannot be applied to it, and
   * a deduction already made against one is caught by the reversal guard
   * below rather than left silently inconsistent.
   */
  if exists (
    select 1 from public.rental_line_items rev
     where rev.reverses_line_item_id = v_line.id
       and rev.organization_id = v_line.organization_id
  ) then
    raise exception 'That charge has been reversed, so nothing is owed on it.'
      using errcode = '23514';
  end if;

  select * into v_position from app.rental_deposit_position(p_rental_id);

  -- Funds already committed to an open release authorization are not available.
  if p_amount_minor > v_position.available_minor then
    raise exception
      'Only % is available from the deposit on this contract.', v_position.available_minor
      using errcode = '23514',
            hint = 'An authorized release that has not been paid still reserves funds.';
  end if;

  -- Held to the rental's outstanding balance, because per-charge allocation
  -- does not exist. See the note at the top of this file.
  if p_amount_minor > greatest(v_rental.balance_due_minor, 0) then
    raise exception
      'Only % is outstanding on this contract.', greatest(v_rental.balance_due_minor, 0)
      using errcode = '23514';
  end if;

  /*
   * method is 'other' deliberately. No new payment_method value is added: the
   * enum would have to be extended in one migration and used in another to be
   * safe, and deposit_transfer_id already identifies an internal transfer
   * precisely. Method totals exclude transfers by that marker, not by method.
   */
  v_transfer := gen_random_uuid();

  -- Both legs, one transaction. The payment triggers recompute
  -- deposit_held_minor and amount_paid_minor from the full aggregate, so the
  -- held deposit falls and the charge is settled without either number being
  -- adjusted by hand.
  insert into public.payments (
    organization_id, rental_id, customer_id, direction, method, amount_minor,
    currency, paid_at, reference, notes, recorded_by,
    purpose, deposit_transfer_id, settles_line_item_id, idempotency_key)
  values (
    v_rental.organization_id, p_rental_id, v_rental.customer_id, 'outbound', 'other',
    p_amount_minor, v_rental.currency, now(), null,
    nullif(btrim(coalesce(p_reason, '')), ''), v_actor,
    'deposit', v_transfer, v_line.id, p_idempotency_key);

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, method, amount_minor,
    currency, paid_at, reference, notes, recorded_by,
    purpose, deposit_transfer_id, settles_line_item_id, idempotency_key)
  values (
    v_rental.organization_id, p_rental_id, v_rental.customer_id, 'inbound', 'other',
    p_amount_minor, v_rental.currency, now(), null,
    nullif(btrim(coalesce(p_reason, '')), ''), v_actor,
    'rental_charge', v_transfer, v_line.id, null);

  select * into v_rental from public.rentals where id = p_rental_id;
  return v_rental;
end;
$$;

comment on function public.rental_apply_deposit(uuid, bigint, uuid, text, uuid) is
  'Applies held deposit money to a charge as one atomic internal transfer: an outbound deposit leg and an inbound rental_charge leg sharing a deposit_transfer_id. No external cash moves and the charge line, including its tax, is untouched.';

revoke all on function public.rental_apply_deposit(uuid, bigint, uuid, text, uuid) from public, anon;
grant execute on function public.rental_apply_deposit(uuid, bigint, uuid, text, uuid)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Reverse a deduction — both sides, or neither
-- -----------------------------------------------------------------------------

create or replace function public.rental_reverse_deposit_application(
  p_transfer_id uuid,
  p_reason text default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental public.rentals;
  v_org    uuid;
  v_rental_id uuid;
  v_open   integer;
begin
  select p.organization_id, p.rental_id into v_org, v_rental_id
    from public.payments p
   where p.deposit_transfer_id = p_transfer_id
   limit 1;

  if v_rental_id is null then
    raise exception 'That deduction could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_rental_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_org, 'manager'::public.org_role) then
    raise exception 'That deduction could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_org);

  select count(*) into v_open
    from public.payments p
   where p.deposit_transfer_id = p_transfer_id and p.voided_at is null;

  if v_open = 0 then
    raise exception 'That deduction has already been reversed.' using errcode = '23514';
  end if;

  -- Both legs in one statement, with the guard told this is the authorized
  -- whole-transfer reversal rather than somebody voiding one side.
  perform set_config('app.deposit_transfer_void', p_transfer_id::text, true);
  update public.payments
     set voided_at = now(),
         voided_by = (select auth.uid()),
         void_reason = nullif(btrim(coalesce(p_reason, '')), '')
   where deposit_transfer_id = p_transfer_id
     and voided_at is null;
  perform set_config('app.deposit_transfer_void', '', true);

  select * into v_rental from public.rentals where id = v_rental_id;
  return v_rental;
end;
$$;

revoke all on function public.rental_reverse_deposit_application(uuid, text) from public, anon;
grant execute on function public.rental_reverse_deposit_application(uuid, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Authorize a release — which is not a refund
-- -----------------------------------------------------------------------------

create or replace function public.rental_authorize_deposit_release(
  p_rental_id uuid,
  p_amount_minor bigint,
  p_reason text default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rental   public.rentals;
  v_position record;
  v_row      public.rental_deposit_releases;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'manager'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A release must be for a positive amount.' using errcode = '23514';
  end if;

  select * into v_position from app.rental_deposit_position(p_rental_id);

  if p_amount_minor > v_position.available_minor then
    raise exception
      'Only % is available from the deposit on this contract.', v_position.available_minor
      using errcode = '23514',
            hint = 'Funds already authorized for release are not available again.';
  end if;

  insert into public.rental_deposit_releases (
    organization_id, rental_id, amount_minor, currency, reason, authorized_by)
  values (
    v_rental.organization_id, p_rental_id, p_amount_minor, v_rental.currency,
    nullif(btrim(coalesce(p_reason, '')), ''), (select auth.uid()))
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.rental_authorize_deposit_release(uuid, bigint, text) from public, anon;
grant execute on function public.rental_authorize_deposit_release(uuid, bigint, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Cancel an unpaid authorization, releasing the funds it reserved
-- -----------------------------------------------------------------------------

create or replace function public.rental_cancel_deposit_release(
  p_release_id uuid,
  p_reason text default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row    public.rental_deposit_releases;
  v_rental public.rentals;
begin
  select * into v_row from public.rental_deposit_releases where id = p_release_id;
  if v_row.id is null then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_row.rental_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if v_row.settled_at is not null then
    raise exception 'That release has already been paid.' using errcode = '23514';
  end if;
  if v_row.cancelled_at is not null then
    raise exception 'That release has already been cancelled.' using errcode = '23514';
  end if;

  update public.rental_deposit_releases
     set cancelled_at = now(),
         cancelled_by = (select auth.uid()),
         cancel_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         updated_at = now()
   where id = p_release_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.rental_cancel_deposit_release(uuid, text) from public, anon;
grant execute on function public.rental_cancel_deposit_release(uuid, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Record the refund against its authorization
--
-- The money actually leaving is still an ordinary outbound deposit payment,
-- recorded through rental_record_payment as it always was. This links it to the
-- authorization it settles, so an open authorization stops reserving funds.
-- -----------------------------------------------------------------------------

create or replace function public.rental_settle_deposit_release(
  p_release_id uuid,
  p_method public.payment_method default 'cash',
  p_paid_at timestamptz default null,
  p_reference text default null,
  p_idempotency_key uuid default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row     public.rental_deposit_releases;
  v_rental  public.rentals;
  v_payment public.payments;
begin
  select * into v_row from public.rental_deposit_releases where id = p_release_id;
  if v_row.id is null then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_row.rental_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if v_row.settled_at is not null then
    raise exception 'That release has already been paid.' using errcode = '23514';
  end if;
  if v_row.cancelled_at is not null then
    raise exception 'That release was cancelled.' using errcode = '23514';
  end if;

  /*
   * The authorization reserved these funds, so they are excluded from
   * available_minor. The refund itself must be measured against the HELD
   * balance, which still includes them -- otherwise the reservation would
   * block the very payment it exists to authorize.
   */
  if v_row.amount_minor > v_rental.deposit_held_minor then
    raise exception
      'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor
      using errcode = '23514';
  end if;

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, method, amount_minor,
    currency, paid_at, reference, notes, recorded_by, purpose, idempotency_key)
  values (
    v_row.organization_id, v_row.rental_id, v_rental.customer_id, 'outbound', p_method,
    v_row.amount_minor, v_row.currency, coalesce(p_paid_at, now()),
    nullif(btrim(coalesce(p_reference, '')), ''), v_row.reason,
    (select auth.uid()), 'deposit', p_idempotency_key)
  returning * into v_payment;

  update public.rental_deposit_releases
     set settled_at = now(),
         settled_payment_id = v_payment.id,
         updated_at = now()
   where id = p_release_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.rental_settle_deposit_release(uuid, public.payment_method, timestamptz, text, uuid)
  from public, anon;
grant execute on function public.rental_settle_deposit_release(uuid, public.payment_method, timestamptz, text, uuid)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. The position, for the interface
-- -----------------------------------------------------------------------------

create or replace function public.rental_deposit_position(p_rental_id uuid)
returns table (
  required_minor        bigint,
  collected_minor       bigint,
  applied_minor         bigint,
  refunded_minor        bigint,
  held_minor            bigint,
  outstanding_minor     bigint,
  release_pending_minor bigint,
  available_minor       bigint,
  settlement            text
)
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.rentals where id = p_rental_id;
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  return query select * from app.rental_deposit_position(p_rental_id);
end;
$$;

revoke all on function public.rental_deposit_position(uuid) from public, anon;
grant execute on function public.rental_deposit_position(uuid) to authenticated, service_role;
