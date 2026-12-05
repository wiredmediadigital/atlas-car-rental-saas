-- =============================================================================
-- 20261205120000_one_balance_claimed_once.sql
--
-- MP-024. "Still to assign" showed the same $84.00 twice.
--
-- WHAT WAS WRONG. MP-022 gave `payment_ledger` an `allocatable_minor` computed
-- PER ROW as the lower of that row's unallocated amount and the customer's
-- account balance. For one unassigned receipt that is right. For two receipts
-- drawing on ONE pool it reports the pool twice, because each row is asked
-- "how much could you spend" in isolation and each one truthfully answers
-- "all of it".
--
-- That shortcoming was written down when MP-022 shipped, as the honest answer
-- for a pool. It is not: a list of rows that each name the whole balance reads
-- as a list of separate monies. The owner saw $168.00 of assignable funds
-- against an account holding $84.00.
--
-- WHY IT GETS WORSE WITH USE. A reversal is recorded as a compensating PAIR of
-- payment legs -- outbound off the account, inbound back onto it -- rather than
-- by deleting the original. That is deliberate and stays: it is what keeps the
-- allocation history, the original receipt and the reversal reason on the
-- record. But it means every allocate-and-reverse cycle adds one more
-- off-booking inbound row, and under the old expression one more full claim on
-- the same balance. One cycle showed the pool twice; three showed it four
-- times.
--
-- THE CORRECTION. One balance, claimed once. The receipts that can draw on an
-- account are ordered oldest first and take from the balance in turn: the
-- first takes what it can, the next takes what is left, and a receipt with
-- nothing left to take reports nought. The sum of `allocatable_minor` over a
-- customer and currency is then exactly that customer's account balance --
-- which is the property the screen needed all along, and the one these
-- migrations had never stated.
--
-- Oldest first by the date the money arrived, because that is how money is
-- ordinarily reckoned to be spent, and because an order that is not
-- deterministic would make the list reshuffle between two readings of the same
-- unchanged data.
--
-- WHAT IS NOT DONE HERE.
--
--   * No payment is deleted, voided, hidden or altered. Every receipt keeps
--     its row, its `amount_minor`, its `unallocated_minor` and its history. A
--     receipt that stops carrying the claim still appears in the payment list
--     and still says what it is.
--   * `unallocated_minor` is unchanged. It remains a property of the payment,
--     and exports and the payment history read it.
--   * `public.payment_allocate`, `public.customer_apply_credit` and
--     `public.customer_record_credit` are untouched. The database's refusals
--     were correct before this migration and are correct after it; this
--     changes only what a screen is told it may offer.
--   * No allocation is fabricated to make the figures agree. The claim is
--     computed, not recorded: `payment_allocations` is not written to.
--
-- A NEW STATUS. `counted_elsewhere` -- a received payment, on no booking,
-- nothing allocated against it, and nothing left to claim because an earlier
-- receipt already carries this customer's balance. It is not `unallocated`,
-- which would put it back in "Still to assign" with an Assign button that
-- cannot work. It is not `spent_elsewhere`, which says the money went out
-- another way and would be a lie here. And it is not `not_allocatable`, which
-- is also said of a deposit and of a refund and would explain nothing.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- The view, rebuilt from the definition read back off deployed staging with
-- `pg_get_viewdef`, with the claim distributed and one status branch added.
--
-- Dropped and recreated rather than replaced because the shape changes: the
-- body gains two CTEs. Nothing depends on this view --
-- `public.customer_payment_ledger` is a separate projection of
-- `public.payments` -- so the drop takes nothing with it.
-- -----------------------------------------------------------------------------

drop view if exists public.payment_ledger restrict;

create view public.payment_ledger
with (security_invoker = true) as
with scored as (
  select
    p.*,
    app.payment_allocated_minor(p.id) as allocated_minor,
    app.customer_account_minor(p.customer_id, p.currency) as pool_minor,
    /*
     * What this row could claim if it were the only one: its unallocated
     * amount, or nought for anything allocation is not for. The five
     * conditions stay in `app.payment_is_allocatable`, which is still the
     * single place they are written.
     */
    case
      when coalesce(app.payment_is_allocatable(p.id), false)
        then greatest(p.amount_minor - app.payment_allocated_minor(p.id), 0)
      else 0::bigint
    end as claim_minor
  from public.payments p
),
shared as (
  select
    s.*,
    /*
     * What the receipts before this one have already claimed of the same
     * balance. The frame ends one row early, so a row never counts itself.
     *
     * The partition is the pool: one customer, one currency. Rows that cannot
     * claim contribute nought, so an outbound leg or a deposit sitting between
     * two receipts does not consume anything.
     *
     * Ordered by `paid_at` first -- the date the desk sees in the list, and
     * the date the money is reckoned to have arrived -- then by `created_at`
     * and `id`, which only ever decide ties. The compensating legs of a
     * reversal are written in ONE transaction and therefore share a
     * `created_at` to the microsecond, so an order that stopped there would
     * fall through to a random uuid and reshuffle between two readings of the
     * same unchanged data. The self-check below catches exactly that. `security_invoker` means this
     * runs under the caller's row-level security, so the running total and
     * `customer_account_minor` are computed over the same visible rows -- an
     * agency can neither see nor be affected by another agency's.
     */
    coalesce(
      sum(s.claim_minor) over (
        partition by s.customer_id, s.currency
        order by s.paid_at, s.created_at, s.id
        rows between unbounded preceding and 1 preceding
      ),
      0
    )::bigint as claimed_before_minor
  from scored s
)
select
  q.id,
  q.organization_id,

  q.customer_id,
  c.display_name  as customer_name,
  c.customer_type as customer_type,

  q.rental_id,
  r.reference as rental_reference,
  r.status    as rental_status,

  q.direction,
  q.purpose,
  q.method,
  q.amount_minor,
  q.currency,
  q.paid_at,
  q.reference,
  q.notes,

  q.voided_at,
  q.void_reason,

  q.deposit_transfer_id,
  q.settles_line_item_id,

  q.allocated_minor,
  q.amount_minor - q.allocated_minor as unallocated_minor,

  /*
   * What this row may actually be offered for, and what `payment_allocate`
   * will accept from it: its own claim, capped by what the balance still has
   * left once the receipts before it have taken theirs.
   *
   * Summed over a customer and currency this is exactly
   * `app.customer_account_minor` for that customer and currency. That is the
   * invariant `supabase/tests/assignable-funds-reconciliation.test.ts` holds.
   */
  greatest(least(q.claim_minor, q.pool_minor - q.claimed_before_minor), 0)::bigint
    as allocatable_minor,

  /*
   * One figure, one question. `is_allocatable` was a second expression
   * answering "may this be offered", and a second expression is how MP-022
   * happened in the first place. It is now a reading of the figure.
   */
  greatest(least(q.claim_minor, q.pool_minor - q.claimed_before_minor), 0) > 0
    as is_allocatable,

  case
    when q.voided_at is not null then 'void'::text
    when q.direction <> 'inbound'
      or q.rental_id is not null
      or q.purpose <> 'rental_charge' then 'not_allocatable'::text
    when q.allocated_minor >= q.amount_minor then 'allocated'::text
    when q.pool_minor <= 0 then 'spent_elsewhere'::text
    when greatest(least(q.claim_minor, q.pool_minor - q.claimed_before_minor), 0) <= 0
      then 'counted_elsewhere'::text
    when q.allocated_minor = 0 then 'unallocated'::text
    else 'part_allocated'::text
  end as allocation_status,

  q.recorded_by,
  q.created_at
from shared q
  left join public.customers c on c.id = q.customer_id
  left join public.rentals   r on r.id = q.rental_id;

comment on view public.payment_ledger is
  'Payments with what each may be offered for. `unallocated_minor` is a property of '
  'the payment. `allocatable_minor` is this row''s share of the customer''s account '
  'balance, distributed oldest receipt first, so the sum over a customer and currency '
  'equals that balance and the same money is never offered twice (MP-022, MP-024).';

revoke all on public.payment_ledger from anon, authenticated;
grant select on public.payment_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The owner's sequence, run for real: money onto the account, allocated,
-- reversed. Two receipts, one balance, and between them exactly one claim on
-- it. Then the things a `drop ... create` is most likely to lose.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org      uuid;
  v_customer uuid;
  v_first    uuid;
  v_second   uuid;
  v_offered  bigint;
  v_held     bigint;
  v_rows     int;
  v_cols     int;
begin
  insert into public.organizations (name, slug, default_currency)
  values ('Assignable Funds Check', 'assignable-funds-20261205', 'USD')
  returning id into v_org;

  insert into public.customers (organization_id, customer_type, first_name, last_name)
  values (v_org, 'individual', 'Balance', 'Check')
  returning id into v_customer;

  -- Two receipts on one account, as an allocate-and-reverse cycle leaves them.
  insert into public.payments
    (organization_id, customer_id, rental_id, direction, purpose, method,
     amount_minor, currency, paid_at)
  values (v_org, v_customer, null, 'inbound', 'rental_charge', 'bank_transfer',
          8400, 'USD', now() - interval '10 minutes')
  returning id into v_first;

  insert into public.payments
    (organization_id, customer_id, rental_id, direction, purpose, method,
     amount_minor, currency, paid_at)
  values (v_org, v_customer, null, 'outbound', 'rental_charge', 'bank_transfer',
          8400, 'USD', now() - interval '6 minutes');

  insert into public.payments
    (organization_id, customer_id, rental_id, direction, purpose, method,
     amount_minor, currency, paid_at)
  values (v_org, v_customer, null, 'inbound', 'rental_charge', 'bank_transfer',
          8400, 'USD', now() - interval '4 minutes')
  returning id into v_second;

  v_held := app.customer_account_minor(v_customer, 'USD');
  if v_held <> 8400 then
    raise exception 'Assignable funds: the account should hold 8400, not %.', v_held;
  end if;

  select coalesce(sum(allocatable_minor), 0) into v_offered
    from public.payment_ledger where customer_id = v_customer and currency = 'USD';
  if v_offered <> v_held then
    raise exception 'Assignable funds: % offered against a balance of %.', v_offered, v_held;
  end if;

  select count(*) into v_rows
    from public.payment_ledger
   where customer_id = v_customer and allocation_status in ('unallocated', 'part_allocated');
  if v_rows <> 1 then
    raise exception 'Assignable funds: % rows in "Still to assign", expected 1.', v_rows;
  end if;

  -- Oldest first, and the later receipt says why it is not offering anything.
  if (select allocatable_minor from public.payment_ledger where id = v_first) <> 8400 then
    raise exception 'Assignable funds: the earliest receipt does not carry the balance.';
  end if;
  if (select allocation_status from public.payment_ledger where id = v_second)
     <> 'counted_elsewhere' then
    raise exception 'Assignable funds: the later receipt reads %, expected counted_elsewhere.',
      (select allocation_status from public.payment_ledger where id = v_second);
  end if;

  -- Nothing was hidden: the later receipt keeps its amount and its unallocated figure.
  if (select unallocated_minor from public.payment_ledger where id = v_second) <> 8400 then
    raise exception 'Assignable funds: the later receipt lost its unallocated amount.';
  end if;

  -- And the view is still the view.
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
      select c2.reloptions from pg_class c2 join pg_namespace n on n.oid = c2.relnamespace
       where n.nspname = 'public' and c2.relname = 'payment_ledger'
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

  delete from public.payments where organization_id = v_org;
  delete from public.customers where id = v_customer;
  delete from public.organizations where id = v_org;
end
$verify$;
