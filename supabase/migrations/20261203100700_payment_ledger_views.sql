-- =============================================================================
-- 20261203100700_payment_ledger_views.sql
--
-- WP7 — the reading half. Three views an agency can run its money from.
--
-- WHAT THESE ARE NOT
--
-- Not ledgers. The word is in two of the names because that is what the work
-- package calls them, and it is worth saying plainly what they are instead:
-- PROJECTIONS of records that already exist. `public.payments` remains the
-- only money table, `public.rental_line_items` the only charge ledger, and
-- `public.payment_allocations` the only record of which invoice a payment was
-- meant for. Nothing below stores a figure. Every number is derived, at read
-- time, from those three.
--
-- That distinction is the whole reason to build them as views. A second table
-- holding "the payment ledger" would be a second place for the truth to live,
-- and the day it disagreed with `payments` nobody would know which one the
-- agency's accountant should believe. A view cannot disagree with its source.
--
-- WHY ANYTHING AT ALL, THEN
--
-- `customer_payment_ledger` answers "what has this one customer paid". It is
-- scoped to a customer because that is the question the customer record asks.
-- An agency running its money asks the other question -- "what came in this
-- month, who from, and how much of it is still looking for an invoice" --
-- and answering it from the raw table means every caller re-deriving the
-- allocated figure, joining the customer for a name, and inventing its own
-- word for a payment that is half allocated.
--
-- SECURITY INVOKER, AND WHAT THAT BUYS
--
-- All three are `security_invoker`, so Row Level Security on `payments`,
-- `payment_allocations`, `rentals`, `rental_invoices` and `customers` decides
-- every row. A view here grants nobody anything: a user who cannot read a
-- payment cannot read it through a projection of it either, and a user in
-- another agency sees an empty result rather than an error. The grants below
-- are `select` only, and `anon` is revoked explicitly, because Supabase's
-- default privileges are generous and a view inherits them.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- Which payments allocation is even for
--
-- `public.payment_allocate` refuses four shapes of payment, each with its own
-- message: a voided one, an outbound one, one already against a booking, and
-- a deposit. This mirrors those four conditions so a list can say which rows
-- are actionable without calling the function once per row and catching the
-- exception.
--
-- `payment_allocate` remains the authority. This is a reading convenience,
-- and the agreement between the two is asserted by the test suite calling the
-- real function for each shape -- not by this comment promising it.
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
  from public.payments p
  where p.id = p_payment_id;
$$;

comment on function app.payment_is_allocatable(uuid) is
  'Whether public.payment_allocate would accept this payment at all: received, not voided, not already against a booking, and not a deposit. Mirrors that function; does not replace it.';

revoke all on function app.payment_is_allocatable(uuid) from public, anon;
grant execute on function app.payment_is_allocatable(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Every payment the agency has taken, and what is still unassigned
--
-- Voided entries are included and marked, for the reason they are included
-- everywhere else: a payment that vanishes when it is reversed leaves an
-- agency unable to explain a figure that changed.
--
-- `allocated_minor` reuses `app.payment_allocated_minor`, the function the
-- allocation path itself uses. Re-summing the table here would be a second
-- definition of "how much of this is allocated", and the first time a
-- reversal rule changed only one of them would follow.
-- -----------------------------------------------------------------------------

create or replace view public.payment_ledger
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

  -- An internal deposit transfer is neither a payment received nor a refund
  -- given. The marker travels so a cash figure can exclude it.
  p.deposit_transfer_id,
  p.settles_line_item_id,

  app.payment_allocated_minor(p.id) as allocated_minor,
  p.amount_minor - app.payment_allocated_minor(p.id) as unallocated_minor,

  coalesce(app.payment_is_allocatable(p.id), false) as is_allocatable,

  /*
   * The same four words `public.payment_reconciliation` uses, plus one for
   * the rows that were never allocatable. A payment against a booking is
   * already settling that booking; calling it "unallocated" would send
   * somebody looking for work that does not exist.
   */
  case
    when p.voided_at is not null then 'void'
    when not coalesce(app.payment_is_allocatable(p.id), false) then 'not_allocatable'
    when app.payment_allocated_minor(p.id) = 0 then 'unallocated'
    when app.payment_allocated_minor(p.id) >= p.amount_minor then 'allocated'
    else 'part_allocated'
  end as allocation_status,

  p.recorded_by,
  p.created_at
from public.payments p
left join public.customers c on c.id = p.customer_id
left join public.rentals r   on r.id = p.rental_id;

comment on view public.payment_ledger is
  'Every payment and refund on the agency''s record, with the customer and booking each belongs to and how much of it is still unassigned. A projection of public.payments; stores nothing. Voided entries are included and marked.';

revoke all on public.payment_ledger from anon, authenticated;
grant select on public.payment_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Every allocation decision, and whether it still stands
--
-- An allocation is reversed by a second, negative row naming the first. Both
-- rows appear here, because both happened. `is_reversal` says which kind a
-- row is and `reversed_by_allocation_id` says whether an original has since
-- been undone -- so a list can show the decisions that still stand without
-- anybody re-deriving that from the sign of the amount.
-- -----------------------------------------------------------------------------

create or replace view public.allocation_ledger
with (security_invoker = true) as
select
  a.id,
  a.organization_id,

  a.payment_id,
  a.invoice_id,
  a.amount_minor,
  a.currency,

  a.reverses_allocation_id,
  a.reversal_reason,
  (a.reverses_allocation_id is not null) as is_reversal,
  reversal.id         as reversed_by_allocation_id,
  reversal.created_at as reversed_at,
  (a.reverses_allocation_id is null and reversal.id is null) as is_effective,

  i.document_number as invoice_number,
  i.kind            as invoice_kind,
  i.status          as invoice_status,
  i.total_minor     as invoice_total_minor,

  i.rental_id,
  r.reference as rental_reference,
  r.status    as rental_status,

  p.customer_id,
  c.display_name as customer_name,
  p.paid_at,
  p.method,
  p.reference as payment_reference,

  a.created_by,
  a.created_at
from public.payment_allocations a
join public.payments p        on p.id = a.payment_id
join public.rental_invoices i on i.id = a.invoice_id
left join public.rentals r    on r.id = i.rental_id
left join public.customers c  on c.id = p.customer_id
left join public.payment_allocations reversal
       on reversal.reverses_allocation_id = a.id;

comment on view public.allocation_ledger is
  'Which invoice each payment was assigned to, who assigned it and whether it has since been reversed. A projection of public.payment_allocations; records decisions, holds no money.';

revoke all on public.allocation_ledger from anon, authenticated;
grant select on public.allocation_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- 3. What is still owed, finished bookings included
--
-- The work package is explicit that a completed rental with an outstanding
-- balance belongs in the collection workflow, and it is worth saying why that
-- had to be written down: the product deliberately does not let an unpaid
-- balance block a return. A car comes back, the hire completes, and the money
-- is still owed. If the collection list only showed live bookings, the one
-- case most likely to go uncollected would be the one case it hid.
--
-- `balance_due_minor` is the rental's own generated column. Nothing is
-- recomputed here; the row is selected on the figure the database already
-- maintains.
-- -----------------------------------------------------------------------------

create or replace view public.outstanding_balances
with (security_invoker = true) as
select
  r.id as rental_id,
  r.organization_id,
  r.reference,
  r.status,
  r.currency,

  r.total_minor,
  r.amount_paid_minor,
  r.balance_due_minor,
  r.payment_status,

  r.starts_at,
  r.ends_at,
  r.returned_at,
  (r.status in ('completed', 'cancelled')) as is_finished,
  public.rental_is_overdue(r.status, r.ends_at, r.returned_at) as is_overdue,

  /*
   * Days since the money fell due. A hire that has been returned owed money
   * from the day it came back; one still running owes it from the day it was
   * meant to end. Never negative: a booking that has not ended yet is nought
   * days old, not minus six.
   */
  greatest(
    0,
    floor(
      extract(epoch from (now() - coalesce(r.returned_at, r.ends_at))) / 86400
    )::int
  ) as days_outstanding,

  r.customer_id,
  c.display_name as customer_name,
  c.customer_type,
  c.email        as customer_email,
  c.phone        as customer_phone,

  invoice.id              as invoice_id,
  invoice.document_number as invoice_number,
  invoice.status          as invoice_status,
  invoice.issued_at       as invoice_issued_at,

  r.vehicle_id,
  v.registration_plate as vehicle_plate
from public.rentals r
join public.customers c on c.id = r.customer_id
join public.vehicles v  on v.id = r.vehicle_id
left join lateral (
  -- The live document, if there is one. A rental has at most one, by WP7's
  -- own rule; `order by` and `limit` make that explicit rather than assumed.
  select i.id, i.document_number, i.status, i.issued_at
  from public.rental_invoices i
  where i.rental_id = r.id
    and i.kind = 'invoice'
    and i.status = 'issued'
  order by i.issued_at desc nulls last
  limit 1
) invoice on true
where r.balance_due_minor > 0;

comment on view public.outstanding_balances is
  'Every booking still owing money, completed and cancelled ones included, with how long it has been outstanding and the live invoice if one was raised. A projection of public.rentals; the balance is the rental''s own generated column.';

revoke all on public.outstanding_balances from anon, authenticated;
grant select on public.outstanding_balances to authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
--
-- A view that silently failed to be created leaves the interface reading an
-- object that does not exist, which surfaces as an empty table rather than an
-- error. Three asserts, and one that the projections really are projections:
-- a view owning storage would be a table.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_name text;
begin
  foreach v_name in array array['payment_ledger', 'allocation_ledger', 'outstanding_balances']
  loop
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = v_name and c.relkind = 'v'
    ) then
      raise exception 'WP7: % is missing, or is not a view.', v_name;
    end if;

    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = v_name
        and c.reloptions @> array['security_invoker=true']
    ) then
      raise exception 'WP7: % is not security_invoker, so it would bypass row level security.', v_name;
    end if;

    if has_table_privilege('anon', 'public.' || v_name, 'select') then
      raise exception 'WP7: anon can read %.', v_name;
    end if;

    if not has_table_privilege('authenticated', 'public.' || v_name, 'select') then
      raise exception 'WP7: authenticated cannot read %.', v_name;
    end if;
  end loop;
end
$verify$;
