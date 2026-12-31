-- RD-4, D-RD4-1: an internal transfer is not external cash, and the database
-- says which it is.
--
-- THE DEFECT. Moving money between a booking and the same customer's account
-- writes two rental_charge payments that cancel out. Net cash was right; both
-- GROSS lines were wrong. A $90 transfer added $90 to "Charges received",
-- $90 to "Refunds paid" and 2 to the payment count, because the report had no
-- way to tell the two halves from money that actually arrived and left.
--
-- WHY NOT FREE TEXT. The two functions write recognisable notes -- "Applied
-- to RNT-...", "Moved from RNT-..." -- and the browser has been matching on
-- them. A note is editable by whoever records a payment, so classifying money
-- by it would let anyone make a genuine refund disappear from the agency's own
-- reports by typing the right sentence. Financial classification has to be
-- structural.
--
-- WHY INVOKER RIGHTS SURVIVE. The obvious design -- a marker only the table
-- owner may write, as deposit_transfer_id is -- would mean converting
-- customer_apply_credit and rental_move_to_account to SECURITY DEFINER. Both
-- rely on RLS for tenant isolation today and contain no membership check of
-- their own, so that conversion would move a security boundary in order to fix
-- a reporting defect. It is not necessary.
--
-- Instead the marker is client-writable and SELF-VALIDATING:
--
--   * it may only be set when a payment is recorded, or on that same row
--     inside the same transaction, and never changed afterwards;
--   * it may only be set on a rental-charge payment, so a deposit can never
--     be reclassified as a transfer;
--   * a DEFERRED CONSTRAINT refuses the commit unless the id names exactly
--     two halves, opposite in direction, equal in amount, in one currency, on
--     one customer, in one agency.
--
-- So the only thing a marker can describe is a pair that nets to zero. Hiding
-- a refund would require inventing a receipt of the same size on the same
-- customer, which is not hiding anything: it is the legitimate shape of a
-- transfer, and it leaves the customer's balance saying so.
--
-- NOTHING HISTORICAL IS INVENTED. The backfill links only pairs the database
-- itself wrote atomically and can still be identified structurally -- same
-- instant, same customer, same currency, same amount, opposite directions,
-- exactly one of them with no booking, and exactly one candidate on each
-- side. Anything ambiguous is left alone and counted. No amount, balance or
-- payment row is altered: the migration writes one new nullable column.

-- -----------------------------------------------------------------------------
-- 1. The marker
-- -----------------------------------------------------------------------------

alter table public.payments
  add column if not exists account_transfer_id uuid;

comment on column public.payments.account_transfer_id is
  'Set on BOTH halves of a transfer between a booking and the same customer''s account. Non-null means this row is an internal transfer, not external cash -- it must never be counted as money received, as a refund paid, or in payment counts. Deposit deductions use deposit_transfer_id instead; the two are never mixed.';

create index if not exists payments_account_transfer_idx
  on public.payments (account_transfer_id)
  where account_transfer_id is not null;

-- -----------------------------------------------------------------------------
-- 2. What a client may do with it
--
-- Extends the existing guard rather than adding a second one, so there is one
-- place that answers "who may write a link column".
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
    -- A deposit is the customer's money held against a contract; a transfer is
    -- their money moving between their own records. Marking one as the other
    -- would take a deposit out of the deposit figures.
    if new.account_transfer_id is not null and new.purpose <> 'rental_charge' then
      raise exception
        'Only a rental-charge payment can be half of an internal customer-account transfer.'
        using errcode = '42501';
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

  /*
   * The transfer link may be added to a row the caller has only just recorded,
   * because the booking half is written by rental_record_payment and comes
   * back without one. It may never be changed, and it may never be attached to
   * a payment from an earlier transaction -- which is what stops anyone
   * reclassifying history.
   */
  if new.account_transfer_id is distinct from old.account_transfer_id then
    if old.account_transfer_id is not null then
      raise exception
        'The transfer a payment belongs to is set when it is recorded, not by editing the record.'
        using errcode = '42501';
    end if;
    if old.created_at <> pg_catalog.transaction_timestamp() then
      raise exception
        'A payment can only be linked to an internal transfer in the transaction that recorded it.'
        using errcode = '42501';
    end if;
    if new.purpose <> 'rental_charge' then
      raise exception
        'Only a rental-charge payment can be half of an internal customer-account transfer.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

comment on function app.guard_payment_transfer_columns() is
  'Refuses a client write to the deposit-deduction, refund-authorization and account-transfer link columns. SECURITY INVOKER on purpose: current_user has to name the real writer.';

revoke all on function app.guard_payment_transfer_columns() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. A marker can only describe a balanced pair
--
-- Deferred to commit, because the first half is written before the second one
-- exists. This is what makes the column safe to let a client write: an id that
-- does not name two balanced halves is not a classification, it is a refused
-- transaction.
-- -----------------------------------------------------------------------------

create or replace function app.assert_account_transfer_balanced()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id         uuid := new.account_transfer_id;
  v_legs       integer;
  v_named      integer;
  v_in         bigint;
  v_out        bigint;
  v_currencies integer;
  v_customers  integer;
  v_orgs       integer;
  v_other      integer;
begin
  select count(*),
         count(p.customer_id),
         coalesce(sum(p.amount_minor) filter (where p.direction = 'inbound'), 0),
         coalesce(sum(p.amount_minor) filter (where p.direction = 'outbound'), 0),
         count(distinct p.currency),
         count(distinct p.customer_id),
         count(distinct p.organization_id),
         count(*) filter (where p.purpose <> 'rental_charge')
    into v_legs, v_named, v_in, v_out, v_currencies, v_customers, v_orgs, v_other
  from public.payments p
  where p.account_transfer_id = v_id;

  if v_legs <> 2 or v_named <> 2 or v_other <> 0
     or v_in <> v_out or v_in = 0
     or v_currencies <> 1 or v_customers <> 1 or v_orgs <> 1 then
    raise exception
      'An internal transfer is two balanced halves of one rental charge, on one customer, in one currency, in one agency.'
      using errcode = '23514';
  end if;

  return null;
end;
$$;

comment on function app.assert_account_transfer_balanced() is
  'Deferred check: an account-transfer id must name exactly two opposite, equal, same-currency, same-customer rental-charge payments. Invoker rights -- the pair is always in the caller''s own agency.';

revoke all on function app.assert_account_transfer_balanced() from public, anon, authenticated;

drop trigger if exists payments_account_transfer_balanced on public.payments;
create constraint trigger payments_account_transfer_balanced
  after insert or update on public.payments
  deferrable initially deferred
  for each row
  when (new.account_transfer_id is not null)
  execute function app.assert_account_transfer_balanced();

-- -----------------------------------------------------------------------------
-- 4. The one function that writes a rental payment learns the marker
--
-- Dropped and recreated with one more parameter, defaulted. Every existing
-- caller -- SQL, RPC, test -- resolves to the new function unchanged, because
-- the parameter it does not pass has a default. The alternative was to set
-- the link with an UPDATE afterwards, and `authenticated` has no UPDATE on
-- payments: 20261206100100 took it away so that table UPDATE could not become
-- a second void API. That boundary stays exactly where it is.
-- -----------------------------------------------------------------------------

drop function if exists public.rental_record_payment(uuid, bigint, public.payment_direction, public.payment_purpose, public.payment_method, timestamptz, text, text, uuid);

create function public.rental_record_payment(
  p_rental_id uuid,
  p_amount_minor bigint,
  p_direction public.payment_direction,
  p_purpose public.payment_purpose,
  p_method public.payment_method default 'cash',
  p_paid_at timestamptz default null,
  p_reference text default null,
  p_notes text default null,
  p_idempotency_key uuid default null,
  /*
   * RD-4. The id both halves of an internal customer-account transfer
   * share. It travels in on the INSERT because `authenticated` has no
   * UPDATE on payments at all -- 20261206100100 removed it so that table
   * UPDATE could not become a second void API -- and that boundary is
   * worth more than the convenience of setting the link afterwards.
   *
   * Defaulted, so every existing caller is unaffected. The guard refuses
   * it on anything but a rental charge, and a deferred constraint refuses
   * the commit unless the id names two balanced halves.
   */
  p_account_transfer_id uuid default null
)
returns public.payments
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_rental  public.rentals;
  v_payment public.payments;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  /*
   * A request that already succeeded.
   *
   * Returning what it wrote -- rather than writing again, or raising -- is the
   * whole point: a client that lost the connection and retried, or a person
   * who refreshed mid-submit, gets the success it already had. Raising there
   * would show a failure for money that is on the record, which is how one
   * payment becomes three.
   *
   * Before the caps below, deliberately. A retried refund would otherwise be
   * refused by a ceiling its own first attempt had already lowered.
   *
   * A key that comes back attached to a DIFFERENT payment is a different
   * matter: the caller has reused one, and answering with somebody else's
   * money would make a second booking look paid by the first one's payment.
   * That is refused rather than answered.
   */
  if p_idempotency_key is not null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;

    if found then
      if v_payment.voided_at is not null then
        raise exception
          'That payment was recorded and then voided. Record it again as a new payment.'
          using errcode = '23505';
      end if;

      if v_payment.rental_id is distinct from p_rental_id
         or v_payment.amount_minor <> p_amount_minor
         or v_payment.direction <> p_direction
         or v_payment.purpose <> p_purpose then
        raise exception
          'That payment key has already been used for a different payment.'
          using errcode = '23505';
      end if;
      return v_payment;
    end if;
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A payment must be for a positive amount.' using errcode = '23514';
  end if;

  if v_rental.status = 'cancelled' and p_direction = 'inbound' then
    if p_purpose = 'deposit' then
      raise exception 'A cancelled reservation cannot take a deposit.' using errcode = '23514';
    end if;
    if v_rental.balance_due_minor <= 0 then
      raise exception
        'Nothing is owed on this cancelled reservation. Record a refund instead.'
        using errcode = '23514';
    end if;
    if p_amount_minor > v_rental.balance_due_minor then
      raise exception 'Only % is owed on this cancelled reservation.',
        v_rental.balance_due_minor
        using errcode = '23514';
    end if;
  end if;

  if p_direction = 'outbound' and p_purpose = 'deposit'
     and p_amount_minor > v_rental.deposit_held_minor then
    raise exception 'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor
      using errcode = '23514';
  end if;

  -- The same sentence the deposit has always had, for the other kind of money.
  if p_direction = 'outbound' and p_purpose = 'rental_charge'
     and p_amount_minor > v_rental.amount_paid_minor then
    raise exception 'Only % has been received on this contract.', v_rental.amount_paid_minor
      using errcode = '23514';
  end if;

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, reference, notes, recorded_by, idempotency_key,
    account_transfer_id
  )
  values (
    v_rental.organization_id, p_rental_id, v_rental.customer_id, p_direction, p_purpose, p_method,
    p_amount_minor, v_rental.currency, coalesce(p_paid_at, now()), p_reference, p_notes,
    (select auth.uid()), p_idempotency_key, p_account_transfer_id
  )
  on conflict (organization_id, idempotency_key) where idempotency_key is not null
  do nothing
  returning * into v_payment;

  -- Two copies of the same request arriving together, rather than one after
  -- the other: the one that loses the insert reads what the winner wrote, and
  -- holds it to the same test.
  if v_payment.id is null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;

    if v_payment.voided_at is not null then
      raise exception
        'That payment was recorded and then voided. Record it again as a new payment.'
        using errcode = '23505';
    end if;

    if v_payment.rental_id is distinct from p_rental_id
       or v_payment.amount_minor <> p_amount_minor
       or v_payment.direction <> p_direction
       or v_payment.purpose <> p_purpose then
      raise exception
        'That payment key has already been used for a different payment.'
        using errcode = '23505';
    end if;
  end if;

  return v_payment;
end;
$$;

comment on function public.rental_record_payment(uuid, bigint, public.payment_direction, public.payment_purpose, public.payment_method, timestamptz, text, text, uuid, uuid) is
  'Records one payment or refund against a booking. The only writer of a rental payment: every guard, every total and every idempotency rule lives here. p_account_transfer_id links the row to the other half of an internal customer-account transfer and is otherwise null.';

revoke all on function public.rental_record_payment(uuid, bigint, public.payment_direction, public.payment_purpose, public.payment_method, timestamptz, text, text, uuid, uuid) from public, anon;
grant execute on function public.rental_record_payment(uuid, bigint, public.payment_direction, public.payment_purpose, public.payment_method, timestamptz, text, text, uuid, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. The two functions that write a transfer
-- -----------------------------------------------------------------------------

create or replace function public.customer_apply_credit(
  p_customer_id     uuid,
  p_rental_id       uuid,
  p_amount_minor    bigint,
  p_idempotency_key uuid default null
)
returns public.payments
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid;
  v_rental      public.rentals;
  v_held        bigint;
  v_payment     public.payments;
  -- The id both halves of this transfer will share.
  v_transfer    uuid := gen_random_uuid();
begin
  -- Customer first, then rental. Nothing in the schema takes these two the
  -- other way round, and a later function that needs both must not either.
  select c.id into v_customer_id
  from public.customers c
  where c.id = p_customer_id
  for update;

  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  if v_rental.customer_id is distinct from p_customer_id or v_customer_id is null then
    raise exception 'That booking belongs to somebody else.' using errcode = '23514';
  end if;

  /*
   * A request that already succeeded, answered before the caps below.
   *
   * This is the whole of MP-004. The caps are a balance ceiling that the
   * first attempt itself lowered, so a retry that reached them was told the
   * account was short — a failure reported for money that is on the record.
   * Returning what the first attempt wrote is the only answer that does not
   * invite the operator to apply the credit a second time by hand.
   */
  if p_idempotency_key is not null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;
    if found then
      return v_payment;
    end if;
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A payment must be for a positive amount.' using errcode = '23514';
  end if;

  select coalesce(b.on_account_minor, 0) into v_held
  from public.customer_account_balance(p_customer_id) b
  where b.currency = v_rental.currency;

  if coalesce(v_held, 0) <= 0 then
    raise exception 'Nothing is held on this customer''s account in %.', v_rental.currency
      using errcode = '23514';
  end if;
  if p_amount_minor > v_held then
    raise exception 'Only % is held on this customer''s account.', v_held
      using errcode = '23514';
  end if;

  -- Off the account first, so a booking that refuses the money leaves the
  -- balance exactly where it was rather than taking it twice.
  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, notes, recorded_by, account_transfer_id
  )
  values (
    v_rental.organization_id, null, p_customer_id, 'outbound', 'rental_charge', 'other',
    p_amount_minor, v_rental.currency, now(),
    'Applied to ' || v_rental.reference, (select auth.uid()), v_transfer
  );

  /*
   * And onto the booking through the one function that knows what a booking
   * may take. The key travels with it: the row this returns is the row the
   * retry above looks for, so both legs of the pair are covered by one key
   * even though only one of them carries it. They commit together or not at
   * all, so there is no state in which one exists without the other.
   */
  v_payment := public.rental_record_payment(
    p_rental_id, p_amount_minor, 'inbound', 'rental_charge', 'other', now(), null,
    'Applied from the customer''s account', p_idempotency_key, v_transfer
  );

  return v_payment;
end;
$$;

create or replace function public.rental_move_to_account(
  p_rental_id       uuid,
  p_amount_minor    bigint,
  p_idempotency_key uuid default null
)
returns public.payments
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_rental     public.rentals;
  v_refundable bigint;
  v_payment    public.payments;
  -- The id both halves of this transfer will share.
  v_transfer   uuid := gen_random_uuid();
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  if v_rental.customer_id is null then
    raise exception 'This booking has no customer to hold the money for.' using errcode = '23514';
  end if;

  -- Before the caps, for the reason given in customer_apply_credit above.
  if p_idempotency_key is not null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;
    if found then
      return v_payment;
    end if;
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A payment must be for a positive amount.' using errcode = '23514';
  end if;

  -- What the booking is holding beyond what it charges. On a cancelled
  -- booking that is everything above the cancellation fee; on any other it is
  -- an overpayment.
  v_refundable := greatest(-v_rental.balance_due_minor, 0);

  if v_refundable <= 0 then
    raise exception 'This booking is not holding anything over what it charges.'
      using errcode = '23514';
  end if;
  if p_amount_minor > v_refundable then
    raise exception 'Only % is held over what this booking charges.', v_refundable
      using errcode = '23514';
  end if;

  perform public.rental_record_payment(
    p_rental_id, p_amount_minor, 'outbound', 'rental_charge', 'other', now(), null,
    'Moved to the customer''s account', null, v_transfer
  );

  -- The account side carries the key, because it is the row returned.
  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, notes, recorded_by, idempotency_key,
    account_transfer_id
  )
  values (
    v_rental.organization_id, null, v_rental.customer_id, 'inbound', 'rental_charge', 'other',
    p_amount_minor, v_rental.currency, now(),
    'Moved from ' || v_rental.reference, (select auth.uid()), p_idempotency_key,
    v_transfer
  )
  returning * into v_payment;

  return v_payment;
end;
$$;

comment on function public.customer_apply_credit(uuid, uuid, bigint, uuid) is
  'Puts money the agency holds for a customer against one of their bookings, as two entries rather than by moving one. Both entries share an account_transfer_id, so no report counts either of them as cash. Locks the customer before reading the balance, then the rental.';

comment on function public.rental_move_to_account(uuid, bigint, uuid) is
  'Moves money a booking is holding over what it charges onto the customer''s account, as one transaction: off the booking and onto the account, or neither. Both entries share an account_transfer_id, so no report counts either of them as cash.';

revoke all on function public.customer_apply_credit(uuid, uuid, bigint, uuid) from public, anon;
revoke all on function public.rental_move_to_account(uuid, bigint, uuid) from public, anon;
grant execute on function public.customer_apply_credit(uuid, uuid, bigint, uuid) to authenticated;
grant execute on function public.rental_move_to_account(uuid, bigint, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. The reports stop counting them
--
-- Same mechanism as 20261129100300, which took deposit transfers out of the
-- same seven functions: read each definition back out of the catalog, add one
-- predicate beside the one already there, and ask the catalog whether it
-- worked. A replace that silently does not match would recreate the function
-- unchanged and leave the defect in place.
-- -----------------------------------------------------------------------------

do $exclude_transfers$
declare
  v_fn         text;
  v_definition text;
  v_patched    text;
  v_count      integer;
begin
  foreach v_fn in array array[
    'report_business_summary', 'report_financial_series', 'report_fleet_performance',
    'report_rental_values', 'report_customer_revenue',
    'organization_overview', 'organization_financial_series'
  ] loop
    select count(*) into v_count
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if v_count <> 1 then
      raise exception 'Transfer exclusion: expected exactly one public.%, found %.', v_fn, v_count;
    end if;

    select pg_get_functiondef(p.oid) into v_definition
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if position('and p.deposit_transfer_id is null' in v_definition) = 0 then
      raise exception
        'Transfer exclusion: public.% has no deposit-transfer predicate to sit beside.', v_fn;
    end if;

    v_patched := replace(
      v_definition,
      'and p.deposit_transfer_id is null',
      'and p.account_transfer_id is null and p.deposit_transfer_id is null');

    if v_patched = v_definition then
      raise exception 'Transfer exclusion: public.% came out unchanged.', v_fn;
    end if;

    execute v_patched;
  end loop;
end;
$exclude_transfers$;

do $verify_transfers$
declare
  v_fn         text;
  v_definition text;
begin
  foreach v_fn in array array[
    'report_business_summary', 'report_financial_series', 'report_fleet_performance',
    'report_rental_values', 'report_customer_revenue',
    'organization_overview', 'organization_financial_series'
  ] loop
    select pg_get_functiondef(p.oid) into v_definition
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if position('account_transfer_id is null' in v_definition) = 0 then
      raise exception 'Transfer exclusion: public.% does not exclude account transfers.', v_fn;
    end if;
    if position('deposit_transfer_id is null' in v_definition) = 0 then
      raise exception 'Transfer exclusion: public.% lost its deposit-transfer predicate.', v_fn;
    end if;
  end loop;
end;
$verify_transfers$;

-- -----------------------------------------------------------------------------
-- 7. The ledger says which it is, structurally
--
-- The browser has been reading the notes to decide whether an entry is a
-- transfer. The column is exposed so it can stop.
-- -----------------------------------------------------------------------------

create or replace view public.customer_payment_ledger
with (security_invoker = true) as
select
  p.id,
  p.organization_id,
  p.customer_id,
  p.rental_id,

  p.direction,
  p.purpose,
  p.method,
  p.amount_minor,
  p.currency,
  p.paid_at,
  p.reference,
  p.notes,

  p.voided_at,
  p.void_reason,

  r.reference as rental_reference,
  r.status    as rental_status,

  p.deposit_transfer_id,
  p.settles_line_item_id,
  -- Appended rather than slotted in beside deposit_transfer_id: `create or
  -- replace view` may add columns at the end and may not reorder them.
  p.account_transfer_id
from public.payments p
left join public.rentals r on r.id = p.rental_id;

comment on view public.customer_payment_ledger is
  'Every payment and refund on one customer''s record, across all of their contracts, with the booking each one belongs to. Voided entries are included and marked. A non-null deposit_transfer_id marks an internal deposit deduction and a non-null account_transfer_id marks a transfer between a booking and the customer''s account; neither is a payment the customer made or a refund they received.';

revoke all on public.customer_payment_ledger from anon, authenticated;
grant select on public.customer_payment_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- 8. The pairs this database already wrote
--
-- Structural only. Both halves of every transfer were written inside one
-- transaction with now(), so they share an exact paid_at, a customer, a
-- currency and an amount, with opposite directions and exactly one of them
-- carrying no booking. A pair with more than one candidate on either side is
-- NOT linked: an ambiguous match is a guess, and a guess about money is worse
-- than an unclassified row.
--
-- No amount, balance, direction or payment row is altered. One nullable column
-- is written.
-- -----------------------------------------------------------------------------

do $backfill$
declare
  v_pairs     integer := 0;
  v_ambiguous integer := 0;
begin
  with candidate as (
    select
      out_leg.id  as out_id,
      in_leg.id   as in_id,
      count(*) over (partition by out_leg.id) as out_matches,
      count(*) over (partition by in_leg.id)  as in_matches
    from public.payments out_leg
    join public.payments in_leg
      on in_leg.organization_id = out_leg.organization_id
     and in_leg.customer_id     = out_leg.customer_id
     and in_leg.currency        = out_leg.currency
     and in_leg.amount_minor    = out_leg.amount_minor
     and in_leg.paid_at         = out_leg.paid_at
     and in_leg.direction       = 'inbound'
     and in_leg.purpose         = 'rental_charge'
     and in_leg.account_transfer_id is null
     and in_leg.deposit_transfer_id is null
     and (in_leg.rental_id is null) <> (out_leg.rental_id is null)
    where out_leg.direction = 'outbound'
      and out_leg.purpose   = 'rental_charge'
      and out_leg.customer_id is not null
      and out_leg.account_transfer_id is null
      and out_leg.deposit_transfer_id is null
  ),
  unambiguous as (
    select out_id, in_id, gen_random_uuid() as pair_id
      from candidate
     where out_matches = 1 and in_matches = 1
  ),
  linked as (
    update public.payments p
       set account_transfer_id = u.pair_id
      from unambiguous u
     where p.id = u.out_id or p.id = u.in_id
    returning p.account_transfer_id as pair
  )
  select count(distinct pair) into v_pairs from linked;

  select count(*) into v_ambiguous
  from public.payments p
  where p.purpose = 'rental_charge'
    and p.customer_id is not null
    and p.account_transfer_id is null
    and p.deposit_transfer_id is null
    and exists (
      select 1 from public.payments q
       where q.organization_id = p.organization_id
         and q.customer_id     = p.customer_id
         and q.currency        = p.currency
         and q.amount_minor    = p.amount_minor
         and q.paid_at         = p.paid_at
         and q.direction      <> p.direction
         and q.purpose         = 'rental_charge'
         and q.account_transfer_id is null
         and (q.rental_id is null) <> (p.rental_id is null)
    );

  raise notice 'Account transfers: % historical pair(s) linked, % row(s) left unclassified as ambiguous.',
    v_pairs, v_ambiguous;
end;
$backfill$;

-- -----------------------------------------------------------------------------
-- 9. Ask the database whether all of that is true
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_count integer;
begin
  select count(*) into v_count
    from information_schema.columns
   where table_schema = 'public' and table_name = 'payments'
     and column_name = 'account_transfer_id' and is_nullable = 'YES';
  if v_count <> 1 then
    raise exception 'The transfer marker is missing or is not nullable.';
  end if;

  select count(*) into v_count
    from pg_trigger t
   where t.tgrelid = 'public.payments'::regclass
     and t.tgname = 'payments_account_transfer_balanced'
     and t.tgdeferrable
     and t.tginitdeferred;
  if v_count <> 1 then
    raise exception 'The balanced-pair constraint is missing or is not deferred.';
  end if;

  -- Every marker in the database names a balanced pair, including the ones
  -- the backfill just wrote.
  select count(*) into v_count
  from (
    select p.account_transfer_id
      from public.payments p
     where p.account_transfer_id is not null
     group by p.account_transfer_id
    having count(*) <> 2
        or count(distinct p.currency) <> 1
        or count(distinct p.customer_id) <> 1
        or count(distinct p.organization_id) <> 1
        or coalesce(sum(p.amount_minor) filter (where p.direction = 'inbound'), 0)
           <> coalesce(sum(p.amount_minor) filter (where p.direction = 'outbound'), 0)
  ) unbalanced;
  if v_count <> 0 then
    raise exception '% account-transfer id(s) do not name a balanced pair.', v_count;
  end if;

  -- And no deposit was swept into one.
  select count(*) into v_count
    from public.payments p
   where p.account_transfer_id is not null and p.purpose <> 'rental_charge';
  if v_count <> 0 then
    raise exception '% deposit payment(s) were marked as account transfers.', v_count;
  end if;

  select count(*) into v_count
    from public.payments p
   where p.account_transfer_id is not null and p.deposit_transfer_id is not null;
  if v_count <> 0 then
    raise exception '% payment(s) carry both transfer markers.', v_count;
  end if;
end;
$verify$;
