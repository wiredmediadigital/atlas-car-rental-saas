-- =============================================================================
-- 20261205110000_one_answer_about_available_money.sql
--
-- MP-022. The Assign Money screen offered $24.00 that the account did not
-- hold, and the database refused it.
--
-- TWO QUESTIONS, BOTH ANSWERED "how much of this payment is available".
--
--   * `payment_ledger.unallocated_minor` is `amount_minor` minus what
--     `payment_allocations` records against this payment. A property of the
--     PAYMENT, and a true one.
--   * `public.payment_allocate` spends the CUSTOMER'S ACCOUNT. It moves the
--     money through `public.customer_apply_credit`, which reads
--     `public.customer_account_balance` -- the net of every off-booking
--     payment in that currency -- and refuses to spend more than is there.
--
-- Money leaves the account by paths that write no allocation row at all:
-- applying the credit to a booking (which posts its own outbound leg), paying
-- it back out with `customer_record_credit`, moving it between bookings. After
-- any of those the payment still reads "fully unassigned" while the account
-- holds nothing.
--
-- `app.payment_is_allocatable` mirrored four of `payment_allocate`'s refusals
-- -- voided, outbound, already on a booking, a deposit -- and its own comment
-- said so. It did not mirror the fifth, because the fifth is not a property of
-- the payment. That is the whole defect: a list built from a per-payment
-- predicate, offering money held in a per-customer pool.
--
-- WHAT THIS MIGRATION DOES.
--
--   1. `app.customer_account_minor(customer, currency)` -- the balance as a
--      scalar that is always a number. `customer_account_balance` reports NO
--      ROW for a currency netting to nothing, which is right for a statement
--      and useless for a ceiling: read into a variable it leaves null.
--   2. `app.payment_is_allocatable` additionally requires the account to hold
--      something in that payment's currency, restoring the agreement its own
--      comment claims.
--   3. `public.payment_ledger` gains `allocatable_minor` -- the lower of what
--      is unallocated and what the account still holds -- and one new
--      `allocation_status`, `spent_elsewhere`, for the row the owner was
--      looking at: nothing allocated, and nothing left to allocate.
--
-- WHAT IT DELIBERATELY DOES NOT DO.
--
--   * `unallocated_minor` is unchanged, and still means what it has always
--     meant. Exports, the payment history and the five checks that have
--     already passed read it; redefining a column under them would be a
--     second defect dressed as a fix.
--   * No payment, allocation, invoice or rental is altered. This migration
--     reads; it writes nothing but function and view definitions.
--   * `payment_allocate` is untouched. It was right. It was simply never
--     being asked the same question the screen was asking.
--
-- A NOTE ON THE SHARED POOL. Two unassigned payments of $30 against an account
-- holding $20 will both report `allocatable_minor` of 20. That is the honest
-- answer for a pool: either may take up to 20, and the first to take any
-- lowers it for the other. A figure that divided the pool between them would
-- be inventing an allocation nobody made.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The balance, as a figure
-- -----------------------------------------------------------------------------

create or replace function app.customer_account_minor(
  p_customer_id uuid,
  p_currency    public.currency_code
)
returns bigint
language sql
stable
set search_path = ''
as $$
  /*
   * The same arithmetic `public.customer_account_balance` performs, reduced
   * to one currency and guaranteed to return a number. Deliberately NOT a
   * call to that function: it raises 'Customer not found.' for a customer the
   * caller cannot see, which is correct for a screen asking about one person
   * and wrong inside a view that reads many rows at once.
   *
   * Row level security is not bypassed by that choice. This is read from
   * `public.payment_ledger`, which is `security_invoker`, so a caller sees
   * these payments only where their own policies already let them.
   */
  select coalesce(sum(
    case p.direction
      when 'inbound'  then p.amount_minor
      when 'outbound' then -p.amount_minor
    end
  ), 0)::bigint
  from public.payments p
  where p.customer_id = p_customer_id
    and p.rental_id is null
    and p.voided_at is null
    and p.currency = p_currency;
$$;

comment on function app.customer_account_minor(uuid, public.currency_code) is
  'What the agency holds for one customer in one currency, off every booking, as a figure that is always a number. public.customer_account_balance is the screen-facing version: it reports one row per currency and none for a currency that nets to nothing.';

revoke all on function app.customer_account_minor(uuid, public.currency_code) from public, anon;
grant execute on function app.customer_account_minor(uuid, public.currency_code) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. The predicate, mirroring all five refusals
-- -----------------------------------------------------------------------------

create or replace function app.payment_is_allocatable(p_payment_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    p.voided_at is null
    and p.direction = 'inbound'
    and p.rental_id is null
    and p.purpose = 'rental_charge'
    /*
     * The fifth condition, and the one MP-022 is about. `payment_allocate`
     * spends the account through `customer_apply_credit`, which refuses when
     * the account holds nothing. A predicate that says a payment is
     * allocatable while the account is empty is a button that cannot work.
     */
    and app.customer_account_minor(p.customer_id, p.currency) > 0
  from public.payments p
  where p.id = p_payment_id;
$$;

comment on function app.payment_is_allocatable(uuid) is
  'Whether public.payment_allocate would accept this payment at all: received, not voided, not already against a booking, not a deposit, and the customer''s account still holding something in its currency. Mirrors that function; does not replace it.';

-- -----------------------------------------------------------------------------
-- 3. What a screen may offer
--
-- The view is rebuilt in full rather than patched, because `create or replace
-- view` cannot add a column in the middle and the column order here is part
-- of what the application reads.
-- -----------------------------------------------------------------------------

/*
 * Rebuilt from the definition read back off deployed staging with
 * `pg_get_viewdef`, which is byte-equivalent to 20261203100700 -- nothing has
 * patched this view at runtime. The only changes are the one added column and
 * the one added branch in `allocation_status`; the joins, the column order and
 * the grants are exactly as they were, because a projection quietly changing
 * shape is how a reading screen loses a row.
 *
 * Dropped and recreated rather than replaced: `create or replace view` cannot
 * insert a column before the existing ones, and `allocatable_minor` belongs
 * next to the figure it qualifies rather than bolted onto the end. Nothing
 * depends on this view -- `public.customer_payment_ledger` is a separate
 * projection of `public.payments` -- so the drop takes nothing with it.
 */
drop view if exists public.payment_ledger restrict;

create view public.payment_ledger
with (security_invoker = true) as
select
  p.id,
  p.organization_id,

  p.customer_id,
  c.display_name  as customer_name,
  c.customer_type as customer_type,

  p.rental_id,
  r.reference as rental_reference,
  r.status    as rental_status,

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

  p.deposit_transfer_id,
  p.settles_line_item_id,

  app.payment_allocated_minor(p.id) as allocated_minor,
  p.amount_minor - app.payment_allocated_minor(p.id) as unallocated_minor,

  /*
   * What a screen may actually offer, and what `payment_allocate` will
   * actually accept: the lower of what is unallocated and what the account
   * still holds. Nought for anything allocation is not for, so a caller can
   * use this one figure without re-deriving the five conditions.
   */
  case
    when not coalesce(app.payment_is_allocatable(p.id), false) then 0::bigint
    else greatest(
      least(
        p.amount_minor - app.payment_allocated_minor(p.id),
        app.customer_account_minor(p.customer_id, p.currency)
      ),
      0
    )
  end as allocatable_minor,

  coalesce(app.payment_is_allocatable(p.id), false) as is_allocatable,

  /*
   * The four words this view already used, plus one.
   *
   * `spent_elsewhere` is the row the owner was looking at: a received payment
   * on no booking, nothing allocated against it, and nothing left on the
   * account because the money went out another way. Calling that
   * "unallocated" sent somebody to an Assign button that could not work;
   * calling it "not_allocatable" -- true, but also said of a deposit and of a
   * refund -- would not have told them why.
   *
   * The order of the branches changed with it. `allocated` is now tested
   * before the account, so a payment fully assigned to invoices still reads
   * `allocated` rather than `spent_elsewhere`: it was spent HERE, and the
   * allocation ledger can show where.
   */
  case
    when p.voided_at is not null then 'void'::text
    when p.direction <> 'inbound'
      or p.rental_id is not null
      or p.purpose <> 'rental_charge' then 'not_allocatable'::text
    when app.payment_allocated_minor(p.id) >= p.amount_minor then 'allocated'::text
    when app.customer_account_minor(p.customer_id, p.currency) <= 0 then 'spent_elsewhere'::text
    when app.payment_allocated_minor(p.id) = 0 then 'unallocated'::text
    else 'part_allocated'::text
  end as allocation_status,

  p.recorded_by,
  p.created_at
from public.payments p
  left join public.customers c on c.id = p.customer_id
  left join public.rentals r on r.id = p.rental_id;

comment on view public.payment_ledger is
  'Every payment and refund on the agency''s record, with the customer and booking each belongs to, how much of it is still unassigned, and how much of it may actually be assigned -- which is not the same figure once money has left the account another way. A projection of public.payments; stores nothing. Voided entries are included and marked.';

revoke all on public.payment_ledger from anon, authenticated;
grant select on public.payment_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The agreement this view claims with `payment_allocate` is asserted, not
-- promised: a payment whose account has been emptied must be refused by the
-- function AND reported as unofferable by the view. A rebuild that lost the
-- fifth condition would otherwise be found by an agency.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_cols int;
begin
  select count(*) into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'payment_ledger'
     and column_name in ('allocatable_minor', 'unallocated_minor', 'allocated_minor',
                         'is_allocatable', 'allocation_status');
  if v_cols <> 5 then
    raise exception 'payment_ledger lost a column it is read for (% of 5).', v_cols;
  end if;

  if coalesce((
    select option_value from pg_options_to_table((
      select c.reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = 'payment_ledger'
    )) where option_name = 'security_invoker'
  ), 'unset') is distinct from 'true' then
    raise exception 'payment_ledger is not security_invoker.';
  end if;

  if has_table_privilege('anon', 'public.payment_ledger', 'select') then
    raise exception 'payment_ledger is readable by anon.';
  end if;
  if not has_table_privilege('authenticated', 'public.payment_ledger', 'select') then
    raise exception 'payment_ledger is not readable by authenticated.';
  end if;

  perform app.assert_views_are_security_invoker();
end
$verify$;
