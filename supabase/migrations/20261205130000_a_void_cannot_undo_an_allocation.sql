-- =============================================================================
-- Voiding is not a reversal, and it must stop pretending to be one
-- =============================================================================
--
-- MP-025. Found while auditing the Void action for WP6A/WP7A, which asked
-- whether "Void actions on allocation-related payment entries ... can bypass
-- controlled allocation reversal or corrupt financial balances". They could.
--
-- Allocating money from a customer's account to an invoice writes a PAIR of
-- payment legs and one allocation row:
--
--   customer_apply_credit  -- outbound, rental_id null  "Applied to RNT-..."
--                          -- inbound,  on the booking  "Applied from the
--                                                        customer's account"
--   payment_allocate       -- one payment_allocations row, +amount
--
-- Reversing writes the mirror pair and a second allocation row of -amount, so
-- the receipt, the allocation and the reason all stay on the record. That is
-- the controlled path, and it is the only one that should move allocated money.
--
-- rental_void_payment refused only what made a ROLLUP go negative. The inbound
-- leg of a live allocation makes nothing negative, so it voided cleanly, and
-- the probe on a fresh database recorded exactly this:
--
--   before  rental amount_paid 8400   balance_due  9000
--   void    refused: null
--   after   rental amount_paid    0   balance_due 17400
--           source payment still allocated 8400
--           customer account still holding       0
--           invoice still allocated             8400
--
-- $84.00 came off the customer's account, is no longer credited to the booking,
-- and is still recorded as allocated against both the source receipt and the
-- invoice. No reversal row, no reason, no compensating legs. The money is gone
-- from the books and the audit trail says it was never moved.
--
-- WHAT IS ADDED, and why it is shaped like this
--
-- Not a provenance flag. The legs carry no foreign key back to the allocation
-- -- they cannot, because customer_apply_credit writes them BEFORE
-- payment_allocate has a row to point at -- and a column added now would be
-- null on every record already written, including the owner's acceptance
-- records, which are not to be touched. A guard that only protects rows
-- created after today protects nothing that is presently at risk.
--
-- So the guard is an invariant over what is already recorded, and it holds for
-- every row of every age:
--
--   1. A booking's net rental_charge receipts must cover the allocations
--      standing against its invoices.
--   2. A booking's rental_charge refunds must cover the reversals standing
--      against its invoices.
--   3. A customer's off-booking payouts must cover the allocations standing
--      against their invoices in that currency.
--   4. A customer's off-booking receipts must cover the reversals.
--
-- Each is true of every database that has only ever used the controlled path,
-- because every allocation writes one payout and one booking receipt, and
-- every reversal writes one refund and one account receipt. Each stops being
-- true the moment one half of such a pair is voided on its own.
--
-- A GENUINE payment is never refused by any of the four. Voiding a real cash
-- receipt of A is refused by (1) only if the booking's other receipts fall
-- short of what is allocated -- and the allocation's own leg is one of those
-- others, so it does not. The same argument runs for the other three: the row
-- being voided is counted on the side that must stay large enough, and the
-- rows that put the figure there in the first place are still standing.
--
-- WHAT IS NOT CHANGED
--
-- No balance is recomputed, no row is written, no allocation is created or
-- undone. payment_allocate, payment_allocation_reverse, customer_apply_credit
-- and the rollup trigger are untouched. The two helpers below read
-- payment_allocations, which is the same ledger app.payment_allocated_minor
-- and app.invoice_allocated_minor already read; they are a third question put
-- to one record, not a second record.
--
-- The remaining limit, stated rather than hidden: money is fungible, and these
-- four read totals rather than provenance, so a real payment of the same size
-- standing beside an internal leg can cover for it. A booking holding a cash
-- payment as large as its allocation still satisfies (1); an account still
-- holding the receipt the money first arrived on still satisfies (4), which is
-- why the test for (4) has to void that receipt before the guard has anything
-- to say. (2) and (3) have no such gap in practice, because a reversal's
-- refund and an allocation's payout are the only rows of their kind on most
-- bookings and accounts.
--
-- The reachable surface is narrower than the gap: the only Void control in the
-- product is on a booking's own payments, where (1) applies, and the four
-- together close every path the owner's acceptance records can take. The
-- honest fix for the general case is provenance on new rows, which belongs
-- with a decision about the records already written rather than with a
-- migration that must not touch them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- What stands against a booking, and against a customer
--
-- Net and reversed are asked for separately because they guard opposite
-- directions: net says how much must still be credited, reversed says how much
-- must still be refunded. A reversal row is negative, so net is already net.
-- -----------------------------------------------------------------------------

create or replace function app.rental_allocation_totals(
  p_rental_id uuid,
  out allocated_minor bigint,
  out reversed_minor  bigint
)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(sum(a.amount_minor), 0)::bigint,
    coalesce(sum(-a.amount_minor) filter (where a.amount_minor < 0), 0)::bigint
  from public.payment_allocations a
  join public.rental_invoices i on i.id = a.invoice_id
  where i.rental_id = p_rental_id;
$$;

create or replace function app.customer_allocation_totals(
  p_customer_id uuid,
  p_currency    public.currency_code,
  out allocated_minor bigint,
  out reversed_minor  bigint
)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(sum(a.amount_minor), 0)::bigint,
    coalesce(sum(-a.amount_minor) filter (where a.amount_minor < 0), 0)::bigint
  from public.payment_allocations a
  join public.rental_invoices i on i.id = a.invoice_id
  join public.rentals r on r.id = i.rental_id
  where r.customer_id = p_customer_id
    and a.currency = p_currency;
$$;

revoke all on function app.rental_allocation_totals(uuid) from public, anon;
revoke all on function app.customer_allocation_totals(uuid, public.currency_code)
  from public, anon;

grant execute on function app.rental_allocation_totals(uuid) to authenticated;
grant execute on function app.customer_allocation_totals(uuid, public.currency_code)
  to authenticated;

-- -----------------------------------------------------------------------------
-- What the booking's own screen needs to stop drawing a dead button
--
-- The Void control sits on a booking's payments. It has to know what is
-- allocated against that booking to know which of them the database will
-- refuse, and the figure must come from the ledger rather than be inferred
-- from the payment rows -- inferring it is how this defect was possible.
--
-- security invoker, like everything else here: row level security decides
-- which allocations and invoices the caller can see, and a caller who can see
-- neither gets zero rather than somebody else's figures.
-- -----------------------------------------------------------------------------

create or replace function public.rental_allocation_position(p_rental_id uuid)
returns table (
  allocated_minor bigint,
  reversed_minor  bigint
)
language sql
stable
set search_path = ''
as $$
  select t.allocated_minor, t.reversed_minor
  from app.rental_allocation_totals(p_rental_id) t;
$$;

revoke all on function public.rental_allocation_position(uuid) from public, anon;
grant execute on function public.rental_allocation_position(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- The guard itself
--
-- Rebuilt whole from the definition deployed to the database -- the body below
-- is pg_get_functiondef's, with the four checks added and nothing else moved.
-- -----------------------------------------------------------------------------

create or replace function public.rental_void_payment(
  p_payment_id uuid,
  p_reason     text default null
)
returns public.payments
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_payment        public.payments;
  v_paid_after     bigint;
  v_deposit_after  bigint;
  v_refunded_after bigint;
  -- Off-booking only: what the account would still have received, which is
  -- the floor the reversals have to fit under.
  v_received_after bigint;
  v_allocated      bigint;
  v_reversed       bigint;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;

  if v_payment.id is null then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;
  if v_payment.voided_at is not null then
    raise exception 'That payment has already been voided.' using errcode = '23514';
  end if;

  /*
   * Would this leave the arithmetic standing?
   *
   * app.sync_rental_payment_totals recomputes the rolled up figures from the
   * entries that are not voided, and clamps them at zero -- the right call for
   * a trigger, which cannot refuse without aborting somebody else's write.
   * Nothing refused on its behalf, so voiding the receipt that a refund was
   * drawn from left the contract reporting that the money was never received,
   * the refund still sitting on the ledger, and the books out by the
   * difference. The clamp's own comment calls that a data error and then
   * absorbs it.
   *
   * This is the detectable half of "was that payment real". Whether money
   * arrived is not knowable here; whether the ledger still adds up without
   * this entry is exactly knowable, and is refused when it does not.
   */
  if v_payment.rental_id is not null then
    select
      coalesce(sum(
        case p.direction when 'inbound' then p.amount_minor else -p.amount_minor end
      ) filter (where p.purpose = 'rental_charge'), 0),
      coalesce(sum(
        case p.direction when 'inbound' then p.amount_minor else -p.amount_minor end
      ) filter (where p.purpose = 'deposit'), 0),
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'rental_charge' and p.direction = 'outbound'
      ), 0)
      into v_paid_after, v_deposit_after, v_refunded_after
    from public.payments p
    where p.rental_id = v_payment.rental_id
      and p.voided_at is null
      and p.id <> p_payment_id;

    if v_paid_after < 0 then
      raise exception
        'Refunds on this contract would be % more than was received. Void the refund first, or record a correcting payment instead.',
        -v_paid_after
        using errcode = '23514';
    end if;
    if v_deposit_after < 0 then
      raise exception
        'Deposit returns on this contract would be % more than was taken. Void the return first.',
        -v_deposit_after
        using errcode = '23514';
    end if;

    /*
     * And is this entry one half of an allocation?
     *
     * Voiding is not reversing. A reversal gives the money back to the
     * customer's account, writes the mirror legs and records a reason; a void
     * takes the booking's side of the pair away and leaves the allocation
     * standing against an invoice that is no longer credited with it. The
     * money is then off the account, off the booking, and still recorded as
     * allocated.
     */
    select t.allocated_minor, t.reversed_minor into v_allocated, v_reversed
    from app.rental_allocation_totals(v_payment.rental_id) t;

    if v_paid_after < v_allocated then
      raise exception
        'This payment is money allocated to this booking from the customer''s account. Reverse the allocation instead, so the money goes back to the account and the reason is recorded.'
        using errcode = '23514';
    end if;
    if v_refunded_after < v_reversed then
      raise exception
        'This payment is the booking''s side of an allocation that was reversed. Voiding it would take the money off the booking a second time.'
        using errcode = '23514';
    end if;

  elsif v_payment.customer_id is not null then
    -- Money on the account, which has no rollup to clamp it: the balance
    -- would simply read less than nothing.
    select
      coalesce(sum(
        case p.direction when 'inbound' then p.amount_minor else -p.amount_minor end
      ), 0),
      coalesce(sum(p.amount_minor) filter (where p.direction = 'outbound'), 0),
      coalesce(sum(p.amount_minor) filter (where p.direction = 'inbound'), 0)
      into v_paid_after, v_refunded_after, v_received_after
    from public.payments p
    where p.customer_id = v_payment.customer_id
      and p.rental_id is null
      and p.currency = v_payment.currency
      and p.voided_at is null
      and p.id <> p_payment_id;

    if v_paid_after < 0 then
      raise exception
        'This customer''s account would be left holding % less than nothing. The money has already been spent or paid out.',
        -v_paid_after
        using errcode = '23514';
    end if;

    /*
     * The account's side of the same pair. Every allocation took money off
     * this account; every reversal put money back on it. Voiding either leg
     * would leave the account disagreeing with the allocation ledger.
     */
    select t.allocated_minor, t.reversed_minor into v_allocated, v_reversed
    from app.customer_allocation_totals(v_payment.customer_id, v_payment.currency) t;

    if v_refunded_after < v_allocated then
      raise exception
        'This payment is money taken off the account and allocated to an invoice. Reverse the allocation instead.'
        using errcode = '23514';
    end if;
    if v_received_after < v_reversed then
      raise exception
        'This payment is money returned to the account when an allocation was reversed. Voiding it would take the money away again.'
        using errcode = '23514';
    end if;
  end if;

  update public.payments
     set voided_at = now(),
         voided_by = (select auth.uid()),
         void_reason = p_reason
   where id = p_payment_id
  returning * into v_payment;

  return v_payment;
end;
$$;

-- -----------------------------------------------------------------------------
-- Prove it on this database before anything else runs
--
-- The fixtures are written directly rather than through payment_allocate,
-- because the controlled path needs an active subscription and this file has
-- no business creating one. The rows written are exactly the rows that path
-- writes; what is under test is the refusal, not the path.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org       uuid;
  v_customer  uuid;
  v_vehicle   uuid;
  v_rental    uuid;
  v_invoice   uuid;
  v_leg       uuid;
  v_cash      uuid;
  v_payout    uuid;
  v_refused   boolean;
begin
  if to_regprocedure('app.rental_allocation_totals(uuid)') is null then
    raise exception 'app.rental_allocation_totals did not survive this migration.';
  end if;
  if to_regprocedure('app.customer_allocation_totals(uuid, public.currency_code)') is null then
    raise exception 'app.customer_allocation_totals did not survive this migration.';
  end if;
  if has_function_privilege('anon', 'public.rental_allocation_position(uuid)', 'execute') then
    raise exception 'rental_allocation_position is callable by anon.';
  end if;
  if not has_function_privilege(
        'authenticated', 'public.rental_allocation_position(uuid)', 'execute') then
    raise exception 'rental_allocation_position is not callable by authenticated.';
  end if;

  /*
   * The fixtures below are rolled back rather than deleted: an allocation row
   * cannot be deleted at all -- the table's own trigger says "An allocation is
   * reversed, never deleted" -- so the subtransaction is the only way to leave
   * this database exactly as it was found.
   */
  begin

  insert into public.organizations (name, slug, default_currency)
  values ('Void guard check', 'void-guard-20261205', 'USD')
  returning id into v_org;

  insert into public.customers (organization_id, customer_type, first_name, last_name)
  values (v_org, 'individual', 'Void', 'Guard')
  returning id into v_customer;

  insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                               odometer, daily_rate_minor, pricing_model)
  values (v_org, 'Mazda', '3', 'VOID-GUARD-1', 'USD', 0, 5000, 'daily')
  returning id into v_vehicle;

  insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
                              currency, status, daily_rate_minor, billable_days, tax_rate_bps,
                              deposit_minor, pricing_model, total_minor)
  values (v_org, v_vehicle, v_customer, now(), now() + interval '3 days', 'USD', 'reserved',
          5000, 3, 0, 0, 'daily', 17400)
  returning id into v_rental;

  insert into public.rental_invoices (organization_id, rental_id, kind, status, document_number,
                                      version, currency, subtotal_minor, total_minor, issued_at)
  values (v_org, v_rental, 'invoice', 'issued', 'INV-VOID-GUARD', 1, 'USD', 17400, 17400, now())
  returning id into v_invoice;

  -- The pair customer_apply_credit writes, and the row payment_allocate writes.
  insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
                               method, amount_minor, currency, paid_at, notes)
  values (v_org, v_customer, null, 'inbound', 'rental_charge', 'bank_transfer',
          8400, 'USD', now() - interval '10 minutes', 'Received on account');

  insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
                               method, amount_minor, currency, paid_at, notes)
  values (v_org, v_customer, null, 'outbound', 'rental_charge', 'other',
          8400, 'USD', now() - interval '5 minutes', 'Applied to the booking')
  returning id into v_payout;

  insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
                               method, amount_minor, currency, paid_at, notes)
  values (v_org, v_customer, v_rental, 'inbound', 'rental_charge', 'other',
          8400, 'USD', now() - interval '5 minutes', 'Applied from the customer''s account')
  returning id into v_leg;

  insert into public.payment_allocations (organization_id, payment_id, invoice_id,
                                          amount_minor, currency)
  select v_org, p.id, v_invoice, 8400, 'USD'
    from public.payments p
   where p.organization_id = v_org and p.rental_id is null and p.direction = 'inbound'
   limit 1;

  -- 1. The booking's side of a live allocation is refused.
  v_refused := false;
  begin
    perform public.rental_void_payment(v_leg, 'self check');
  exception when check_violation then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'Void guard: the allocation''s booking leg was voided.';
  end if;

  -- 2. The account's side of the same allocation is refused.
  v_refused := false;
  begin
    perform public.rental_void_payment(v_payout, 'self check');
  exception when check_violation then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'Void guard: the allocation''s account leg was voided.';
  end if;

  -- 3. A genuine payment on the same booking still voids.
  insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
                               method, amount_minor, currency, paid_at, notes)
  values (v_org, v_customer, v_rental, 'inbound', 'rental_charge', 'card',
          5000, 'USD', now() - interval '1 minute', 'Paid at the desk')
  returning id into v_cash;

  perform public.rental_void_payment(v_cash, 'self check');
  if (select voided_at from public.payments where id = v_cash) is null then
    raise exception 'Void guard: a genuine payment was refused.';
  end if;

  -- 4. And the figures the screen reads are the ledger's.
  if (select allocated_minor from public.rental_allocation_position(v_rental)) <> 8400 then
    raise exception 'Void guard: rental_allocation_position does not read the ledger.';
  end if;
  if (select reversed_minor from public.rental_allocation_position(v_rental)) <> 0 then
    raise exception 'Void guard: rental_allocation_position invented a reversal.';
  end if;

  raise exception 'void-guard-self-check-passed';

  exception when raise_exception then
    if sqlerrm <> 'void-guard-self-check-passed' then
      raise;
    end if;
  end;
end
$verify$;
