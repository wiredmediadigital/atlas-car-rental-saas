-- =============================================================================
-- RC-UAT-008 — a deposit refund cannot be recorded without an authorization
--
-- WHAT THE OWNER FOUND
--
-- "Record refund" could be pressed without "Authorize return" ever having been
-- completed, and the money left. The owner requires prior authorization.
--
-- THE ROOT CAUSE, WHICH IS ONE MISSING CHECK AND NOT A MISSING MODEL
--
-- The authorization model already exists and is correct:
-- public.rental_deposit_releases records an approval that moves no money, and
-- public.rental_settle_deposit_release pays one. Nothing about it was broken.
--
-- What was missing is that it was OPTIONAL. There are two routes by which an
-- outbound 'deposit' payment reaches public.payments:
--
--   public.rental_settle_deposit_release  fulfils an authorization. Correct.
--   public.rental_record_payment          writes a free-standing refund with
--                                         no authorization of any kind, capped
--                                         only at rentals.deposit_held_minor.
--
-- plus a direct client INSERT, which the payments_insert policy permits to any
-- member holding the staff role. 20261130100000 added
-- app.guard_deposit_refund_reserved over all three, but it asked only that a
-- refund not spend funds ALREADY RESERVED by an authorization. A rental with
-- no authorization at all reserved nothing, so the guard passed it.
--
-- That is the whole defect: the guard enforced "do not spend somebody else's
-- reservation" where the owner's rule is "have a reservation of your own".
--
-- WHAT THIS MIGRATION CHANGES
--
--   1. rental_deposit_releases.settled_minor — an authorization can now be
--      consumed in parts. Outstanding authorization is amount_minor less
--      settled_minor, and a release closes when they meet.
--   2. payments.deposit_release_id — each refund names the authorization it
--      consumed, so a void can give back exactly what that payment took.
--   3. app.guard_deposit_refund_reserved now REFUSES every unauthorized
--      outbound deposit refund, at the table, for every writer that is not one
--      of the authorized functions.
--   4. rental_settle_deposit_release takes an amount and consumes part of an
--      authorization, under the locks it already took.
--
-- WHAT IT DELIBERATELY DOES NOT DO
--
--   * No second deposit ledger, and no second refund engine. There is one
--     authorization table, one position function and one settlement function,
--     and they are the ones that were already here.
--   * No two-person approval. The same manager may authorize and then record;
--     the role checks on both functions are unchanged.
--   * No historical repair. Refunds recorded before this migration keep their
--     payment rows exactly as they are, with no authorization manufactured
--     behind them. Backfilling settled_minor on rows that already carry
--     settled_at states what those rows already mean; it invents nothing.
--   * No change to what a waiver does. A requirement is not money.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. An authorization can be consumed in parts
--
-- A $500 authorization paid $200 at a time is two refunds against one
-- approval, not two approvals. settled_minor is what has been drawn against
-- it; amount_minor never changes, so the approved figure and the staff member
-- who approved it stay exactly as recorded.
-- -----------------------------------------------------------------------------

alter table public.rental_deposit_releases
  add column if not exists settled_minor bigint not null default 0;

comment on column public.rental_deposit_releases.settled_minor is
  'How much of this authorization has actually been refunded. Outstanding authorization is amount_minor - settled_minor; the row closes when they meet. amount_minor is never rewritten.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rental_deposit_releases_settled_within'
  ) then
    alter table public.rental_deposit_releases
      add constraint rental_deposit_releases_settled_within
      check (settled_minor >= 0 and settled_minor <= amount_minor);
  end if;
end
$$;

/*
 * Forward-only, and it states what the row already says rather than changing
 * it: a release carrying settled_at was paid in full under the old function,
 * because that was the only settlement there was. Rows that are open or
 * cancelled keep zero.
 */
update public.rental_deposit_releases
   set settled_minor = amount_minor
 where settled_at is not null
   and settled_minor = 0;

-- The composite key the payment link references, so the link cannot cross a
-- tenant boundary even if an id were guessed.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rental_deposit_releases_id_org_key'
  ) then
    alter table public.rental_deposit_releases
      add constraint rental_deposit_releases_id_org_key unique (id, organization_id);
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. A refund names the authorization it consumed
--
-- rental_deposit_releases.settled_payment_id points at the payment that CLOSED
-- the authorization and is kept as it was. It cannot carry a partial history:
-- one column holds one id, and a part-paid authorization has several. The link
-- therefore lives on the payment, where there is one of each.
-- -----------------------------------------------------------------------------

alter table public.payments
  add column if not exists deposit_release_id uuid;

comment on column public.payments.deposit_release_id is
  'The release authorization this refund consumed. Set only on an outbound deposit refund, written only by the authorized function, and the amount voiding this payment gives back to that authorization.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payments_deposit_release_fkey'
  ) then
    alter table public.payments
      add constraint payments_deposit_release_fkey
      foreign key (deposit_release_id, organization_id)
      references public.rental_deposit_releases (id, organization_id)
      on delete restrict;
  end if;
end
$$;

create index if not exists payments_deposit_release_idx
  on public.payments (deposit_release_id)
  where deposit_release_id is not null;

-- -----------------------------------------------------------------------------
-- 3. A client cannot counterfeit the link either
--
-- Same shape and same reasoning as the deduction columns this extends: without
-- it, a client could write its own refund and then point it at an
-- authorization it never consumed, which is the defect this migration closes
-- wearing a different hat.
-- -----------------------------------------------------------------------------

create or replace function app.guard_payment_transfer_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner text;
begin
  select pg_catalog.pg_get_userbyid(c.relowner) into v_owner
    from pg_catalog.pg_class c
   where c.oid = 'public.payments'::regclass;

  -- The authorized function runs as the table owner. Everyone else is a client.
  if current_user = v_owner then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.deposit_transfer_id is not null or new.settles_line_item_id is not null then
      raise exception
        'A deposit deduction is recorded by applying the deposit, not by writing a payment.'
        using errcode = '42501',
              hint = 'Use public.rental_apply_deposit.';
    end if;
    if new.deposit_release_id is not null then
      raise exception
        'A refund is linked to its authorization by the action that records it, not by writing a payment.'
        using errcode = '42501',
              hint = 'Use public.rental_settle_deposit_release.';
    end if;
    return new;
  end if;

  if new.deposit_transfer_id is distinct from old.deposit_transfer_id
     or new.settles_line_item_id is distinct from old.settles_line_item_id then
    raise exception
      'The deduction a payment belongs to is set by the action that created it, not by editing the record.'
      using errcode = '42501';
  end if;

  if new.deposit_release_id is distinct from old.deposit_release_id then
    raise exception
      'The authorization a refund consumed is set by the action that recorded it, not by editing the record.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function app.guard_payment_transfer_columns() is
  'Refuses a client write to the deposit-deduction and refund-authorization link columns. SECURITY INVOKER on purpose: current_user has to name the real writer.';

revoke all on function app.guard_payment_transfer_columns() from public, anon, authenticated;

drop trigger if exists payments_guard_transfer_columns on public.payments;
create trigger payments_guard_transfer_columns
  before insert or update on public.payments
  for each row
  execute function app.guard_payment_transfer_columns();

-- -----------------------------------------------------------------------------
-- 4. THE RULE: no authorization, no refund
--
-- On public.payments rather than inside one function, for the reason
-- 20261130100000 gave and which has not changed: there is more than one way a
-- payment row gets written, and the one the owner's UAT used was the one
-- without the check.
--
--   public.rental_record_payment   SECURITY INVOKER, the desk's refund route
--   a direct INSERT by a client    permitted by the payments_insert policy
--   service_role                   bypasses RLS entirely
--
-- SECURITY INVOKER so current_user names the real writer. The authorized
-- SECURITY DEFINER functions run as the table owner and are exempt:
-- rental_settle_deposit_release is the route that is SUPPOSED to spend an
-- authorization, because it is the one that consumes it in the same
-- transaction, and rental_apply_deposit's outbound leg is an internal transfer
-- and not a refund at all.
--
-- THE REFUSAL IS UNCONDITIONAL, not a ceiling. Previously this asked whether
-- the amount fitted inside available_minor, which a rental with no
-- authorization always satisfied. Asking for a smaller amount was the way
-- past it, and asking for a smaller amount is not authorization.
-- -----------------------------------------------------------------------------

create or replace function app.guard_deposit_refund_reserved()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner    text;
  v_position record;
begin
  if new.purpose <> 'deposit' or new.direction <> 'outbound' then
    return new;
  end if;

  -- The outbound leg of a deduction is an internal transfer, not a refund, and
  -- rental_apply_deposit has already measured it against available funds.
  if new.deposit_transfer_id is not null then
    return new;
  end if;

  select pg_catalog.pg_get_userbyid(c.relowner) into v_owner
    from pg_catalog.pg_class c
   where c.oid = 'public.payments'::regclass;

  if current_user = v_owner then
    return new;
  end if;

  /*
   * A deposit belongs to a rental. Without one there is no deposit position to
   * measure, and no authorization that could have approved this. No
   * legitimate path writes such a row -- customer account credit uses
   * rental_charge -- so this is refused rather than waved through, which is
   * what the previous guard did when the position came back empty.
   */
  if new.rental_id is null then
    raise exception
      'A deposit refund belongs to a rental, and has to be authorized before it is recorded.'
      using errcode = '23514';
  end if;

  /*
   * The same locking boundary as the payment itself, kept for the same reason:
   * rental_record_payment already holds this lock so this is a no-op there, a
   * direct INSERT holds nothing, and the figures below are only meaningful
   * behind one lock. Rental first and never second, as every other path does.
   */
  perform 1 from public.rentals where id = new.rental_id for update;

  select * into v_position from app.rental_deposit_position(new.rental_id);

  /*
   * Two sentences, because they are two different situations with two
   * different next actions. Nothing authorized at all is the owner's finding
   * and the common case; an authorization too small for the amount is a
   * genuine attempt at the right thing.
   */
  if v_position.release_pending_minor <= 0 then
    raise exception
      'A deposit refund has to be authorized before it is recorded. Nothing is authorized for return on this contract.'
      using errcode = '23514',
            hint = 'Authorize the return of these funds, then record the refund against that authorization.';
  end if;

  raise exception
    'Record this refund against the authorization that approved it. % is authorized for return on this contract.',
    v_position.release_pending_minor
    using errcode = '23514',
          hint = 'Use public.rental_settle_deposit_release.';
end;
$$;

comment on function app.guard_deposit_refund_reserved() is
  'RC-UAT-008. Refuses any outbound deposit refund that is not being recorded against an open release authorization. SECURITY INVOKER so current_user names the real writer; the authorized SECURITY DEFINER functions run as the table owner and are exempt.';

revoke all on function app.guard_deposit_refund_reserved() from public, anon, authenticated;

drop trigger if exists payments_guard_deposit_refund_reserved on public.payments;
create trigger payments_guard_deposit_refund_reserved
  before insert on public.payments
  for each row
  execute function app.guard_deposit_refund_reserved();

-- -----------------------------------------------------------------------------
-- 5. The position counts what is still outstanding on an authorization
--
-- Everything else in this function is unchanged, including the order of the
-- settlement branches. Only the reserve changes: a $500 authorization with
-- $200 already refunded reserves the $300 it has left, not the $500 it
-- approved, because the other $200 has already left the held balance.
-- -----------------------------------------------------------------------------

create or replace function app.rental_deposit_position(p_rental_id uuid)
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
language sql
stable
security definer
set search_path = ''
as $$
  with r as (
    select id, organization_id, deposit_minor, deposit_held_minor, status
      from public.rentals where id = p_rental_id
  ),
  flows as (
    select
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'inbound'
          and p.deposit_transfer_id is null), 0)::bigint as collected,
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'outbound'
          and p.deposit_transfer_id is not null), 0)::bigint as applied,
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'outbound'
          and p.deposit_transfer_id is null), 0)::bigint as refunded
    from public.payments p, r
    where p.rental_id = r.id and p.voided_at is null
  ),
  pending as (
    select coalesce(sum(greatest(d.amount_minor - d.settled_minor, 0)), 0)::bigint as reserved
      from public.rental_deposit_releases d, r
     where d.rental_id = r.id and d.settled_at is null and d.cancelled_at is null
  )
  select
    r.deposit_minor::bigint,
    flows.collected,
    flows.applied,
    flows.refunded,
    r.deposit_held_minor::bigint,
    greatest(r.deposit_minor - flows.collected, 0)::bigint,
    pending.reserved,
    greatest(r.deposit_held_minor - pending.reserved, 0)::bigint,
    case
      when r.deposit_minor = 0 and flows.collected = 0           then 'not_required'
      when flows.collected = 0                                   then 'not_collected'
      -- An authorization that has not been paid comes FIRST. Money promised to
      -- a customer and not yet returned is not a settled deposit, whatever the
      -- held balance has been reduced to.
      when pending.reserved > 0                                  then 'release_pending'
      when flows.collected < r.deposit_minor
           and r.deposit_held_minor > 0                          then 'partially_collected'
      when r.deposit_held_minor = 0 and flows.applied > 0
           and flows.refunded > 0                                then 'settled'
      when r.deposit_held_minor = 0 and flows.applied > 0        then 'fully_applied'
      when r.deposit_held_minor = 0 and flows.refunded > 0       then 'fully_refunded'
      when r.deposit_held_minor = 0                              then 'settled'
      when flows.applied > 0 and flows.refunded > 0              then 'partially_settled'
      when flows.applied > 0                                     then 'partially_applied'
      when flows.refunded > 0                                    then 'partially_refunded'
      else 'held'
    end::text
  from r, flows, pending;
$$;

comment on function app.rental_deposit_position(uuid) is
  'The authoritative deposit figures for one rental, derived from payment rows. release_pending_minor is what open authorizations still have outstanding. Settlement is derived, never stored.';

revoke all on function app.rental_deposit_position(uuid) from public, anon;
grant execute on function app.rental_deposit_position(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Settlement, in whole or in part
--
-- The 5-argument form is dropped rather than left beside this one. Two
-- overloads both reachable with five arguments is a resolution puzzle for
-- PostgREST and for every later reader, and the old one is the one that can
-- only pay in full.
-- -----------------------------------------------------------------------------

drop function if exists public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid);

create function public.rental_settle_deposit_release(
  p_release_id uuid,
  p_method public.payment_method default 'cash',
  p_paid_at timestamptz default null,
  p_reference text default null,
  p_idempotency_key uuid default null,
  p_amount_minor bigint default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row         public.rental_deposit_releases;
  v_rental      public.rentals;
  v_payment     public.payments;
  v_outstanding bigint;
  v_amount      bigint;
begin
  select * into v_row from public.rental_deposit_releases where id = p_release_id;
  if v_row.id is null then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_row.rental_id for update;

  -- Re-read under the lock. The copy above was only to find the rental.
  select * into v_row
    from public.rental_deposit_releases where id = p_release_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  /*
   * A request that already succeeded, answered before the tests below rather
   * than after. Inside the rental lock, so a retry that arrives while the
   * first attempt is still committing waits and then finds it. Without this a
   * dropped connection retried would draw the authorization down twice: one
   * approval, two refunds, and the second one is money the customer was never
   * owed.
   */
  if p_idempotency_key is not null then
    select * into v_payment
      from public.payments p
     where p.organization_id = v_row.organization_id
       and p.idempotency_key = p_idempotency_key;
    if found and v_payment.voided_at is null then
      if v_payment.deposit_release_id is distinct from p_release_id then
        raise exception 'That payment key has already been used for a different payment.'
          using errcode = '23505';
      end if;
      return v_row;
    end if;
  end if;

  if v_row.settled_at is not null then
    raise exception 'That release has already been paid.' using errcode = '23514';
  end if;
  if v_row.cancelled_at is not null then
    raise exception 'That release was cancelled.' using errcode = '23514';
  end if;

  v_outstanding := v_row.amount_minor - v_row.settled_minor;
  v_amount := coalesce(p_amount_minor, v_outstanding);

  if v_amount <= 0 then
    raise exception 'A refund must be for a positive amount.' using errcode = '23514';
  end if;

  if v_amount > v_outstanding then
    raise exception
      'Only % of that authorization is still outstanding.', v_outstanding
      using errcode = '23514',
            hint = 'Authorize the rest separately if more is to be returned.';
  end if;

  /*
   * The authorization reserved these funds, so they are excluded from
   * available_minor. The refund itself is measured against the HELD balance,
   * which still includes them -- otherwise the reservation would block the
   * very payment it exists to authorize. It is also what stops a stale
   * authorization outliving the money: deposit funds since applied to a charge
   * are gone from held, and this refuses against that, not against the figure
   * the authorization was approved at.
   */
  if v_amount > v_rental.deposit_held_minor then
    raise exception
      'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor
      using errcode = '23514';
  end if;

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, method, amount_minor,
    currency, paid_at, reference, notes, recorded_by, purpose, idempotency_key,
    deposit_release_id)
  values (
    v_row.organization_id, v_row.rental_id, v_rental.customer_id, 'outbound', p_method,
    v_amount, v_row.currency, coalesce(p_paid_at, now()),
    nullif(btrim(coalesce(p_reference, '')), ''), v_row.reason,
    (select auth.uid()), 'deposit', p_idempotency_key, p_release_id)
  returning * into v_payment;

  update public.rental_deposit_releases
     set settled_minor = settled_minor + v_amount,
         -- The authorization closes only when it is fully drawn. A part-paid
         -- one stays open and keeps reserving what it has left.
         settled_at = case
           when settled_minor + v_amount >= amount_minor then now() else null end,
         settled_payment_id = case
           when settled_minor + v_amount >= amount_minor then v_payment.id
           else settled_payment_id end,
         updated_at = now()
   where id = p_release_id
  returning * into v_row;

  return v_row;
end;
$$;

comment on function public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid, bigint) is
  'Records that authorized deposit money has gone back to the customer, in whole or in part. The refund cannot exceed what the authorization still has outstanding, nor what the deposit still holds.';

revoke all on function public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid, bigint) from public, anon;
grant execute on function public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid, bigint) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Voiding a refund gives back exactly what that refund took
--
-- With partial settlement the old rule -- clear settled_at where
-- settled_payment_id matches -- is no longer enough: it would reopen the
-- authorization while leaving every earlier draw against it counted, or miss
-- the void of a part-payment entirely because that payment never became the
-- closing one.
--
-- Both paths are handled. Rows written before this migration carry no
-- deposit_release_id on their payment and are still matched the old way.
-- -----------------------------------------------------------------------------

create or replace function app.reopen_release_on_payment_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.voided_at is null or old.voided_at is not null then
    return new;
  end if;

  if new.deposit_release_id is not null then
    update public.rental_deposit_releases
       set settled_minor = greatest(settled_minor - new.amount_minor, 0),
           settled_at = null,
           settled_payment_id = case
             when settled_payment_id = new.id then null else settled_payment_id end,
           updated_at = now()
     where id = new.deposit_release_id;

    return new;
  end if;

  -- Settled before this migration: one payment, the whole authorization.
  update public.rental_deposit_releases
     set settled_at = null,
         settled_payment_id = null,
         settled_minor = 0,
         updated_at = now()
   where settled_payment_id = new.id
     and settled_at is not null;

  return new;
end;
$$;

comment on function app.reopen_release_on_payment_void() is
  'Reopens a release authorization when a refund that drew on it is voided, giving back exactly the amount that payment took. A payment that never happened cannot have fulfilled anything.';

revoke all on function app.reopen_release_on_payment_void() from public, anon, authenticated;

drop trigger if exists payments_reopen_release_on_void on public.payments;
create trigger payments_reopen_release_on_void
  after update of voided_at on public.payments
  for each row
  execute function app.reopen_release_on_payment_void();

-- -----------------------------------------------------------------------------
-- 8. The purge order follows the new key
--
-- payments.deposit_release_id restricts, so a refund now holds the
-- authorization it consumed. Final agency purge deleted the authorizations
-- first and was refused by exactly that key -- caught by
-- account-closure-purge, which walks every restricting foreign key in the
-- catalog rather than trusting this list.
--
-- `payments` moves from just before `rental_line_items` to just before the
-- deposit authorizations. It still precedes the line items its deduction leg
-- holds, and still follows `payment_allocations`, which holds payments. One
-- entry moves and nothing else about the order changes.
-- -----------------------------------------------------------------------------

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
    'operational_events',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- An assessment points at the proposal it raised and at the incident it
    -- assessed, so it goes before both.
    'rental_damage_assessments',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- A condition photo holds its inspection and assignment with `on delete
    -- restrict`, so it goes before both.
    'rental_condition_photos',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    -- Half of a deposit deduction is a payment pointing at the charge it
    -- settles, with `on delete restrict`, and since RC-UAT-008 a refund also
    -- points at the authorization it consumed, likewise restricting. So
    -- payments go before the authorizations and still before the line items.
    'payments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    -- A disposal holds its vehicle with `on delete restrict`.
    'vehicle_disposals',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    -- A vehicle holds its category with `on delete restrict`, so the category
    -- goes after the vehicles.
    'vehicle_categories',
    'organization_tax_versions', 'organization_taxes',
    -- The record of what a retired setting last held (20270207100000), beside
    -- the table it was retired from.
    'retired_setting_audit',
    'organization_settings',
    'security_events'
  ];
$$;


comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 9. What must still be true afterwards
-- -----------------------------------------------------------------------------

do $verify$
begin
  if not exists (
    select 1 from pg_trigger
     where tgname = 'payments_guard_deposit_refund_reserved'
       and tgrelid = 'public.payments'::regclass
       and not tgisinternal
  ) then
    raise exception 'The deposit refund authorization guard is not attached to public.payments.';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgname = 'payments_reopen_release_on_void'
       and tgrelid = 'public.payments'::regclass
       and not tgisinternal
  ) then
    raise exception 'The void-reopens-authorization trigger is not attached to public.payments.';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'rental_deposit_releases_settled_within'
  ) then
    raise exception 'An authorization can be drawn beyond the amount approved.';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'payments_deposit_release_fkey'
  ) then
    raise exception 'A refund can name an authorization belonging to another agency.';
  end if;

  -- The authorization table stays unwritable from the browser. Settlement
  -- changed; who may write it did not.
  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public'
       and table_name = 'rental_deposit_releases'
       and grantee = 'authenticated'
       and privilege_type <> 'SELECT'
  ) then
    raise exception 'rental_deposit_releases is writable by authenticated.';
  end if;

  if has_function_privilege('anon', 'public.rental_settle_deposit_release(uuid, public.payment_method, timestamptz, text, uuid, bigint)', 'execute') then
    raise exception 'anon can record a deposit refund.';
  end if;

  if not has_function_privilege('authenticated', 'public.rental_settle_deposit_release(uuid, public.payment_method, timestamptz, text, uuid, bigint)', 'execute') then
    raise exception 'Staff cannot record a deposit refund.';
  end if;

  -- The 5-argument form is gone, so there is exactly one settlement function.
  if exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'rental_settle_deposit_release'
       and p.pronargs <> 6
  ) then
    raise exception 'More than one rental_settle_deposit_release survives this migration.';
  end if;

  -- The positive-amount rule on an authorization is untouched.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.rental_deposit_releases'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%amount_minor > 0%'
  ) then
    raise exception 'An authorization may now be approved for a non-positive amount.';
  end if;
  -- The authorizations are purged after the refunds that hold them.
  if array_position(app.organization_purge_tables(), 'payments')
     > array_position(app.organization_purge_tables(), 'rental_deposit_releases') then
    raise exception 'Agency purge would delete an authorization a refund still holds.';
  end if;
end
$verify$;
