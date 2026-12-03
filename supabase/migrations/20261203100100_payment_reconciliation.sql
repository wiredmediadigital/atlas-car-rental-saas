-- =============================================================================
-- 20261203100100_payment_reconciliation.sql
--
-- WP7 — Payment Reconciliation. Which invoice a payment was for.
--
-- WHAT THIS IS NOT
--
-- Not a general ledger. `payments` stays the only money table and
-- `rental_line_items` stays the only charge ledger; an allocation records a
-- DECISION about money that already exists, and moves none of it.
--
-- Not a way to correct history by deletion either. An allocation is reversed
-- by a second, negative allocation that names the first — so what the agency
-- decided in March is still legible in December, along with the fact that it
-- changed its mind.
--
-- ONE LIVE INVOICE PER RENTAL, WHICH WP6 SHOULD HAVE SAID
--
-- Issuing froze the rental's WHOLE position each time, so a second invoice on
-- the same rental restated the first rather than supplementing it: a rental
-- charged 8,000 could carry two live invoices totalling 12,000. The customer
-- would have been right to query it and the agency would have had no answer.
--
-- So a rental has at most one live invoice. Correcting one is a credit note,
-- which was the accounting answer all along, and re-invoicing requires the
-- previous document to be voided or credited in full first.
--
-- WHAT ALLOCATION IS FOR, THEN
--
-- Not splitting one rental's payment between its own invoices; that case no
-- longer exists. It is for a customer who pays ONE SUM against SEVERAL
-- RENTALS: money that arrives on their account belonging to no booking, and
-- that somebody has to assign.
--
-- Allocating moves the money the way the product already moves it, through
-- `customer_apply_credit` -- off the account, onto the invoice's rental, by
-- the one function that knows what a booking may take. The allocation row
-- records WHICH INVOICE it was meant for. Nothing is counted twice, because
-- the invoice's paid figure still comes from the rental exactly as before.
--
-- MP-004 IS FIXED HERE
--
-- `customer_apply_credit` and `rental_move_to_account` took no idempotency
-- key and failed closed on their balance caps, so a retry of a request that
-- had in fact succeeded was shown as an error — and the obvious next action,
-- trying again, risked applying the credit twice. Both now take a key and
-- check it BEFORE the caps, for the reason `rental_record_payment` already
-- gives: a retry must not be refused by a ceiling its own first attempt
-- lowered.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- MP-004 — money on account, retried safely
--
-- Dropped and recreated rather than overloaded: a defaulted fourth argument
-- beside the three-argument original is ambiguous to PostgREST, and an
-- ambiguous money function is worse than a renamed one.
-- -----------------------------------------------------------------------------

drop function if exists public.customer_apply_credit(uuid, uuid, bigint);

create function public.customer_apply_credit(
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
    amount_minor, currency, paid_at, notes, recorded_by
  )
  values (
    v_rental.organization_id, null, p_customer_id, 'outbound', 'rental_charge', 'other',
    p_amount_minor, v_rental.currency, now(),
    'Applied to ' || v_rental.reference, (select auth.uid())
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
    'Applied from the customer''s account', p_idempotency_key
  );

  return v_payment;
end;
$$;

comment on function public.customer_apply_credit(uuid, uuid, bigint, uuid) is
  'Puts money the agency holds for a customer against one of their bookings, as two entries rather than by moving one. Locks the customer before reading the balance, then the rental. A retry carrying the same key returns the payment the first attempt made, checked before the balance caps the first attempt lowered.';

drop function if exists public.rental_move_to_account(uuid, bigint);

create function public.rental_move_to_account(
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
    'Moved to the customer''s account'
  );

  -- The account side carries the key, because it is the row returned.
  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, notes, recorded_by, idempotency_key
  )
  values (
    v_rental.organization_id, null, v_rental.customer_id, 'inbound', 'rental_charge', 'other',
    p_amount_minor, v_rental.currency, now(),
    'Moved from ' || v_rental.reference, (select auth.uid()), p_idempotency_key
  )
  returning * into v_payment;

  return v_payment;
end;
$$;

comment on function public.rental_move_to_account(uuid, bigint, uuid) is
  'Moves money a booking is holding over what it charges onto the customer''s account, as one transaction: off the booking and onto the account, or neither. A retry carrying the same key returns the payment the first attempt made.';

revoke all on function public.customer_apply_credit(uuid, uuid, bigint, uuid) from public, anon;
revoke all on function public.rental_move_to_account(uuid, bigint, uuid) from public, anon;
grant execute on function public.customer_apply_credit(uuid, uuid, bigint, uuid) to authenticated;
grant execute on function public.rental_move_to_account(uuid, bigint, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Allocations
--
-- A row says: this much of this payment was for this invoice. It moves no
-- money and changes no total; it records a decision somebody made.
--
-- A reversal is a second row with a negative amount naming the first, so the
-- net is a plain sum and the history survives. Nothing here deletes a
-- financial record to correct one.
-- -----------------------------------------------------------------------------

create table if not exists public.payment_allocations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  payment_id      uuid not null references public.payments (id) on delete cascade,
  invoice_id      uuid not null references public.rental_invoices (id) on delete cascade,

  /*
   * Positive on an allocation, negative on a reversal. Never zero: a row that
   * allocates nothing is a row that says nothing, and it would still have to
   * be read and explained by everybody who came after it.
   */
  amount_minor bigint not null check (amount_minor <> 0),
  currency     char(3) not null,

  -- `no action`, not `restrict`, for the same reason the invoice self-
  -- reference uses it: account closure empties this table in one statement.
  reverses_allocation_id uuid references public.payment_allocations (id) on delete no action,
  reversal_reason        text check (reversal_reason is null or char_length(reversal_reason) <= 500),

  idempotency_key uuid,

  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),

  -- A negative amount is only ever a reversal, and a reversal always says why.
  constraint payment_allocations_reversal_coherent check (
    (reverses_allocation_id is null and amount_minor > 0 and reversal_reason is null)
    or (reverses_allocation_id is not null and amount_minor < 0 and reversal_reason is not null)
  )
);

comment on table public.payment_allocations is
  'Which invoice a payment was for. Records a decision; moves no money. Reversal is a negative row naming the original, never a delete.';

-- One reversal per allocation. Reversing twice would take the money off an
-- invoice twice and leave it looking paid when nothing was received.
create unique index if not exists payment_allocations_one_reversal_idx
  on public.payment_allocations (reverses_allocation_id)
  where reverses_allocation_id is not null;

create unique index if not exists payment_allocations_idempotency_idx
  on public.payment_allocations (organization_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists payment_allocations_payment_idx
  on public.payment_allocations (payment_id);
create index if not exists payment_allocations_invoice_idx
  on public.payment_allocations (invoice_id);

/*
 * Nothing about an allocation is editable, and nothing is deletable outside
 * the purge. A row that could be amended afterwards would be a decision with
 * no date on it.
 */
create or replace function app.guard_allocation_immutability()
returns trigger
language plpgsql
as $$
begin
  raise exception 'An allocation is reversed, never edited.' using errcode = '23514';
end;
$$;

drop trigger if exists payment_allocations_immutable on public.payment_allocations;
create trigger payment_allocations_immutable
  before update on public.payment_allocations
  for each row execute function app.guard_allocation_immutability();

create or replace function app.guard_allocation_deletion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Account closure is the one delete this must not stop; see
  -- app.guard_invoice_deletion for why this setting can be trusted.
  if coalesce(current_setting('app.account_purge', true), '') = old.organization_id::text then
    return old;
  end if;
  raise exception 'An allocation is reversed, never deleted.' using errcode = '23514';
end;
$$;

drop trigger if exists payment_allocations_no_delete on public.payment_allocations;
create trigger payment_allocations_no_delete
  before delete on public.payment_allocations
  for each row execute function app.guard_allocation_deletion();

-- -----------------------------------------------------------------------------
-- What "paid" means, in one place
-- -----------------------------------------------------------------------------

/** Net allocated to one invoice. Reversals are negative, so this is a sum. */
create or replace function app.invoice_allocated_minor(p_invoice_id uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(a.amount_minor), 0)::bigint
  from public.payment_allocations a
  where a.invoice_id = p_invoice_id;
$$;

/** Net allocated out of one payment. */
create or replace function app.payment_allocated_minor(p_payment_id uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(a.amount_minor), 0)::bigint
  from public.payment_allocations a
  where a.payment_id = p_payment_id;
$$;

-- -----------------------------------------------------------------------------
-- Allocating
-- -----------------------------------------------------------------------------

create or replace function public.payment_allocate(
  p_payment_id      uuid,
  p_invoice_id      uuid,
  p_amount_minor    bigint,
  p_idempotency_key uuid default null
)
returns public.payment_allocations
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_payment    public.payments;
  v_invoice    public.rental_invoices;
  v_rental     public.rentals;
  v_allocation public.payment_allocations;
  v_free       bigint;
  v_owing      bigint;
  v_credited   bigint;
  v_move_key   uuid;
begin
  /*
   * PAYMENT FIRST, THEN INVOICE. Always, everywhere.
   *
   * Two operators allocating the same pair in opposite orders is a deadlock,
   * and a deadlock in a money path shows up as an intermittent failure
   * nobody can reproduce. The order is fixed here; the move below takes the
   * customer before the rental, which is the order the rest of the schema
   * already uses.
   */
  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;

  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;

  -- A retry that already succeeded, answered before the caps it lowered.
  if p_idempotency_key is not null then
    select * into v_allocation
    from public.payment_allocations a
    where a.organization_id = v_payment.organization_id
      and a.idempotency_key = p_idempotency_key;
    if found then
      return v_allocation;
    end if;
  end if;

  if v_payment.organization_id is distinct from v_invoice.organization_id then
    raise exception 'That payment and that invoice belong to different agencies.'
      using errcode = '42501';
  end if;

  /*
   * The restricted-agency gate, asked the way an invoker function must ask
   * it. `app.billing_require_write` is granted to service_role only, and
   * widening that to every signed-in user to save three lines would be
   * changing a security boundary as a side effect. `app.billing_may_write`
   * is the half that authenticated may call, and the message is the one
   * `app.require_write` raises.
   */
  if not app.billing_may_write(v_payment.organization_id) then
    raise exception 'This agency has no active subscription, so its records are read-only.'
      using errcode = '42501';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'A voided payment cannot be allocated.' using errcode = '23514';
  end if;
  if v_payment.direction <> 'inbound' then
    raise exception 'Only money received can be allocated to an invoice.' using errcode = '23514';
  end if;

  /*
   * Account money only. A payment already attached to a booking is already
   * against that booking's invoice and there is nothing left to decide;
   * allocating it would either do nothing or count it twice.
   */
  if v_payment.rental_id is not null then
    raise exception 'That payment is already against a booking. Allocation is for money held on the account.'
      using errcode = '23514';
  end if;

  /*
   * A deposit is the customer's money held by the agency. Allocating it to an
   * invoice would turn a liability into revenue with no event behind it, and
   * report a customer as paid up while the agency still owes the money back.
   */
  if v_payment.purpose <> 'rental_charge' then
    raise exception 'A deposit is not settlement. Apply it to the rental instead.'
      using errcode = '23514';
  end if;

  if v_invoice.kind <> 'invoice' then
    raise exception 'A credit note is not paid; it reduces what is owed.' using errcode = '23514';
  end if;
  if v_invoice.status <> 'issued' then
    raise exception 'Only an issued invoice can be paid.' using errcode = '23514';
  end if;
  if v_payment.currency is distinct from v_invoice.currency then
    raise exception 'That payment is in % and the invoice is in %.',
      v_payment.currency, v_invoice.currency using errcode = '23514';
  end if;

  select * into v_rental from public.rentals r where r.id = v_invoice.rental_id;

  /*
   * Same customer. A payment from one customer settling another's invoice is
   * either a mistake or an arrangement the product knows nothing about, and
   * permitting it silently makes a customer statement untrue.
   */
  if v_payment.customer_id is distinct from v_rental.customer_id then
    raise exception 'That payment came from a different customer.' using errcode = '23514';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'An allocation must be for a positive amount.' using errcode = '23514';
  end if;

  v_free := v_payment.amount_minor - app.payment_allocated_minor(p_payment_id);
  if p_amount_minor > v_free then
    raise exception 'Only % of that payment is still unallocated.', v_free
      using errcode = '23514';
  end if;

  select coalesce(sum(c.total_minor), 0) into v_credited
  from public.rental_invoices c
  where c.credits_invoice_id = p_invoice_id and c.status = 'issued';

  v_owing := v_invoice.total_minor - v_credited - app.invoice_allocated_minor(p_invoice_id);
  if p_amount_minor > v_owing then
    raise exception 'Only % is still owing on that invoice.', greatest(v_owing, 0)
      using errcode = '23514';
  end if;

  /*
   * And now the money moves, through the path that already knows how to move
   * it: off the account and onto the invoice's rental, by the one function
   * that knows what a booking may take.
   *
   * The allocation row records WHICH invoice it was meant for; the rental is
   * where the money lands, so the invoice's paid figure comes from exactly
   * where it came from before and nothing is counted twice.
   *
   * The move carries a key derived from this one, so a retry of the pair
   * cannot move the money a second time while returning the first row.
   */
  v_move_key := case
    when p_idempotency_key is null then null
    else md5('allocate:' || p_idempotency_key::text)::uuid
  end;

  perform public.customer_apply_credit(
    v_payment.customer_id, v_rental.id, p_amount_minor, v_move_key
  );

  insert into public.payment_allocations (
    organization_id, payment_id, invoice_id, amount_minor, currency,
    idempotency_key, created_by
  )
  values (
    v_payment.organization_id, p_payment_id, p_invoice_id, p_amount_minor, v_payment.currency,
    p_idempotency_key, (select auth.uid())
  )
  returning * into v_allocation;

  return v_allocation;
end;
$$;

create or replace function public.payment_allocation_reverse(
  p_allocation_id uuid,
  p_reason        text
)
returns public.payment_allocations
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_original public.payment_allocations;
  v_reversal public.payment_allocations;
  v_invoice  public.rental_invoices;
  v_rental   public.rentals;
begin
  /*
   * No `for update`, and that is not an oversight.
   *
   * This table has no UPDATE policy — an allocation is immutable — and under
   * row level security `select ... for update` can only see rows an UPDATE
   * policy admits. Adding one so a lock could be taken would mean granting a
   * write path purely to forbid it in a trigger.
   *
   * Nothing is lost: the guarantee against reversing twice is the partial
   * unique index on `reverses_allocation_id`, which two concurrent callers
   * cannot both satisfy. A lock here would restate what the index already
   * enforces.
   */
  select * into v_original
  from public.payment_allocations a
  where a.id = p_allocation_id;

  if not found then
    raise exception 'Allocation not found.' using errcode = 'P0002';
  end if;
  if v_original.reverses_allocation_id is not null then
    raise exception 'A reversal cannot itself be reversed. Allocate again instead.'
      using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Reversing an allocation requires a reason.' using errcode = '22004';
  end if;

  if not app.billing_may_write(v_original.organization_id) then
    raise exception 'This agency has no active subscription, so its records are read-only.'
      using errcode = '42501';
  end if;

  /*
   * The money goes back the way it came: off the booking and onto the
   * customer's account. Reversing only the record would leave the invoice
   * paid by money the agency had since decided was for something else.
   *
   * Written out rather than calling `rental_move_to_account`, and the
   * difference matters. That function moves only what a booking holds OVER
   * what it charges, which is the right rule for somebody voluntarily
   * sweeping a surplus. This is not that: it is the agency undoing a
   * transfer it made itself, so it is entitled to take back exactly what it
   * put on — and in the ordinary case the booking is not in surplus at all,
   * which is why the first attempt was refused.
   *
   * The booking side still goes through `rental_record_payment`, so the
   * refund cap (never more than the booking has received) still applies.
   */
  select * into v_invoice from public.rental_invoices i where i.id = v_original.invoice_id;
  select * into v_rental from public.rentals r where r.id = v_invoice.rental_id for update;

  perform public.rental_record_payment(
    v_rental.id, v_original.amount_minor, 'outbound', 'rental_charge', 'other',
    now(), null, 'Allocation reversed'
  );

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, notes, recorded_by
  )
  values (
    v_original.organization_id, null, v_rental.customer_id, 'inbound', 'rental_charge', 'other',
    v_original.amount_minor, v_original.currency, now(),
    'Returned from ' || v_rental.reference, (select auth.uid())
  );

  insert into public.payment_allocations (
    organization_id, payment_id, invoice_id, amount_minor, currency,
    reverses_allocation_id, reversal_reason, created_by
  )
  values (
    v_original.organization_id, v_original.payment_id, v_original.invoice_id,
    -v_original.amount_minor, v_original.currency,
    p_allocation_id, left(btrim(p_reason), 500), (select auth.uid())
  )
  returning * into v_reversal;

  return v_reversal;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reading
-- -----------------------------------------------------------------------------

/** One payment, and how much of it is still looking for an invoice. */
create or replace function public.payment_reconciliation(p_payment_id uuid)
returns table (
  payment_id        uuid,
  customer_id       uuid,
  currency          char(3),
  amount_minor      bigint,
  allocated_minor   bigint,
  unallocated_minor bigint,
  status            text
)
language sql
stable
set search_path = ''
as $$
  select
    p.id,
    p.customer_id,
    p.currency,
    p.amount_minor,
    app.payment_allocated_minor(p.id),
    p.amount_minor - app.payment_allocated_minor(p.id),
    case
      when p.voided_at is not null then 'void'
      when app.payment_allocated_minor(p.id) = 0 then 'unallocated'
      when app.payment_allocated_minor(p.id) >= p.amount_minor then 'allocated'
      else 'part_allocated'
    end
  from public.payments p
  where p.id = p_payment_id;
$$;

/** Every allocation against one invoice, reversals included. */
create or replace function public.invoice_allocations(p_invoice_id uuid)
returns setof public.payment_allocations
language sql
stable
set search_path = ''
as $$
  select a.*
  from public.payment_allocations a
  where a.invoice_id = p_invoice_id
  order by a.created_at;
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security, grants, and the obligations a tenant table carries
-- -----------------------------------------------------------------------------

alter table public.payment_allocations enable row level security;

drop policy if exists payment_allocations_select on public.payment_allocations;
create policy payment_allocations_select on public.payment_allocations
  for select to authenticated
  using (app.is_org_member(organization_id));

drop policy if exists payment_allocations_insert on public.payment_allocations;
create policy payment_allocations_insert on public.payment_allocations
  for insert to authenticated
  with check (app.has_min_role(organization_id, 'staff'::public.org_role)
              and app.billing_may_write(organization_id));

grant select, insert on public.payment_allocations to authenticated;
revoke all on table public.payment_allocations from anon;

revoke all on function app.invoice_allocated_minor(uuid) from public, anon;
revoke all on function app.payment_allocated_minor(uuid) from public, anon;
revoke all on function app.guard_allocation_immutability() from public, anon;
revoke all on function app.guard_allocation_deletion() from public, anon;

grant execute on function app.invoice_allocated_minor(uuid) to authenticated;
grant execute on function app.payment_allocated_minor(uuid) to authenticated;

revoke all on function public.payment_allocate(uuid, uuid, bigint, uuid) from public, anon;
revoke all on function public.payment_allocation_reverse(uuid, text) from public, anon;
revoke all on function public.payment_reconciliation(uuid) from public, anon;
revoke all on function public.invoice_allocations(uuid) from public, anon;

grant execute on function public.payment_allocate(uuid, uuid, bigint, uuid) to authenticated;
grant execute on function public.payment_allocation_reverse(uuid, text) to authenticated;
grant execute on function public.payment_reconciliation(uuid) to authenticated;
grant execute on function public.invoice_allocations(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Account closure must know about this table too
--
-- Redefined whole because the array is the deletion ORDER.
-- `payment_allocations` goes before `rental_invoices`: its rows reference
-- both the invoice and the payment, and both are emptied after it.
-- -----------------------------------------------------------------------------

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    -- GPS
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    -- notifications
    'notification_preferences', 'notification_states', 'notification_events',
    -- team
    'organization_team_events', 'organization_invitations', 'organization_members',
    -- expenses (expenses.maintenance_id points at a record emptied below)
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    -- financing
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    -- public booking (references vehicles, customers and rentals)
    'booking_leads',
    -- maintenance and incidents: both reference vehicles with on delete
    -- restrict, so they are emptied before the fleet
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    -- assignment children and assignment-scoped evidence
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies',
    'rental_vehicle_assignments',
    -- rentals and customers; allocations reference invoices and payments,
    -- pricing amendments reference the charge lines, deposit release
    -- authorizations reference both payments and rentals, and invoices
    -- reference the rental they document
    'payment_allocations',
    'rental_invoices',
    'rental_pricing_amendments',
    'rental_deposit_releases',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_items', 'rental_drivers', 'payments', 'rentals', 'customers',
    -- fleet
    'vehicle_documents', 'vehicle_images', 'vehicles',
    -- settings
    'organization_settings',
    -- security
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. Explicit on purpose: a table missing from this list is a table the purge silently leaves behind. Add new tenant tables here in the same change that creates them.';

revoke all on function app.organization_purge_tables() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- One live invoice per rental
--
-- A defect in WP6, found by WP7's own test and fixed here rather than by
-- editing the migration that shipped it.
--
-- `rental_invoice_issue` freezes the rental's WHOLE position every time, so a
-- second invoice on the same rental RESTATED the first rather than adding to
-- it. A rental charged 8,000 could carry two live invoices totalling 12,000,
-- and both would be perfectly valid documents.
--
-- The accounting answer was always a credit note, so that is now the only
-- answer available: a rental may have one live invoice, and re-invoicing
-- requires the previous one to be voided or credited in full.
-- -----------------------------------------------------------------------------

create or replace function public.rental_invoice_issue(
  p_rental_id uuid,
  p_idempotency_key uuid default null
)
returns public.rental_invoices
language plpgsql
set search_path = ''
as $$
declare
  v_rental  public.rentals;
  v_invoice public.rental_invoices;
  v_live    public.rental_invoices;
  v_number  text;
  v_credited bigint;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  /*
   * A retry arrives here having already succeeded. Answering with the
   * document it created is the whole point: the caller cannot tell whether
   * its first attempt was lost on the way out or on the way back.
   */
  if p_idempotency_key is not null then
    select * into v_invoice
    from public.rental_invoices i
    where i.organization_id = v_rental.organization_id
      and i.issue_idempotency_key = p_idempotency_key;
    if found then
      return v_invoice;
    end if;
  end if;

  /*
   * A live invoice already stands for this rental.
   *
   * Checked after the idempotency key, deliberately: a retry must not be
   * refused by the document its own first attempt created.
   */
  select * into v_live
  from public.rental_invoices i
  where i.rental_id = p_rental_id
    and i.kind = 'invoice'
    and i.status = 'issued'
  order by i.version desc
  limit 1;

  if found then
    select coalesce(sum(c.total_minor), 0) into v_credited
    from public.rental_invoices c
    where c.credits_invoice_id = v_live.id and c.status = 'issued';

    if v_credited < v_live.total_minor then
      raise exception
        'Invoice % still stands for this rental. Void it or credit it in full before issuing another.',
        v_live.document_number
        using errcode = '23514';
    end if;
  end if;

  v_invoice := public.rental_invoice_draft(p_rental_id);

  if v_invoice.total_minor = 0 and jsonb_array_length(v_invoice.snapshot -> 'lines') = 0 then
    raise exception 'There is nothing to invoice on this rental yet.' using errcode = '23514';
  end if;

  v_number := app.assign_invoice_number(v_rental.organization_id, 'invoice');

  update public.rental_invoices
     set status                = 'issued',
         document_number       = v_number,
         issued_at             = now(),
         issued_by             = (select auth.uid()),
         issue_idempotency_key = p_idempotency_key
   where id = v_invoice.id
  returning * into v_invoice;

  return v_invoice;
end;
$$;

comment on function public.rental_invoice_issue(uuid, uuid) is
  'Issues the rental invoice: freezes the snapshot and takes a number, once. Refuses while a live invoice already stands for the rental, because issuing restates the whole position rather than supplementing it.';

revoke all on function public.rental_invoice_issue(uuid, uuid) from public, anon;
grant execute on function public.rental_invoice_issue(uuid, uuid) to authenticated;
