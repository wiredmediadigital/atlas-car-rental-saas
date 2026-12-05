-- =============================================================================
-- Reading the financial documents as a list, and the agency as a total
-- =============================================================================
--
-- WP6A and WP7A ask the Invoices and Money screens to show, per document, what
-- it is and where it stands, and to head each screen with figures for the whole
-- agency rather than for whichever page happens to be open.
--
-- Neither question could be answered without this file, and both had to be
-- answered without inventing a second set of books.
--
-- WHY A VIEW RATHER THAN A QUERY PER ROW
--
-- `rental_invoice_detail` already works out where ONE document stands. The
-- list needs the same answer for twenty-five at a time, and asking it
-- twenty-five times is twenty-five round trips whose answers can disagree with
-- each other because each is read at a different instant. The view below is
-- that function's own arithmetic, lifted to a set, and the self-check at the
-- bottom holds the two to each other on real fixtures rather than trusting
-- that they were copied correctly.
--
-- WHAT IS "RELIABLY ATTRIBUTABLE", WHICH IS THE WHOLE DIFFICULTY
--
-- WP6A is explicit: "Do not attribute rental-level outstanding balances to
-- individual invoices where the financial records do not support that
-- attribution."
--
-- Two different records can say that an invoice has been paid:
--
--   * An ALLOCATION names the invoice. `app.invoice_allocated_minor` reads it.
--     This is attribution the records support, whatever else the booking has.
--
--   * A PAYMENT names the BOOKING, never the document. A booking with one
--     issued invoice leaves no ambiguity -- the money can only be for that
--     one -- and this is what `rental_invoice_detail` has always done and what
--     the owner has already accepted on screen. A booking with two issued
--     invoices does: $100 received against INV-1 and INV-2 is not evidence
--     about either.
--
-- So the view carries both figures and says which one it used, in
-- `settlement_basis`. On a booking with one issued invoice it reads
-- 'rental_payments' and agrees with `rental_invoice_detail` exactly. On a
-- booking with more it reads 'allocations' and attributes only what was
-- allocated by name -- which can read as unpaid where money has in fact been
-- received against the booking, and that is the honest answer rather than a
-- confident wrong one. The rental-level figure is still carried, as
-- `rental_paid_minor`, so a screen can say what the booking has received
-- without claiming it for a document.
--
-- Credit notes have no settlement of their own: a credit note is not collected,
-- it reduces what is. Theirs reads 'none'.
--
-- THREE STATUSES, KEPT APART
--
-- WP6A: "Keep document lifecycle, credit status and payment settlement status
-- separate." They are three columns -- `status`, `credit_status`,
-- `settlement` -- because they answer three questions and a single badge
-- answering all three is how "fully credited" ends up looking like "paid".
--
-- A fully credited invoice reads settlement 'not_collectible'. It keeps its
-- row, its number, its snapshot and its PDF; it is simply not money anybody is
-- going to collect, and must not be added into what is owed.
--
-- NOTHING IS RECOMPUTED
--
-- `app.invoice_allocated_minor`, `public.payment_ledger`,
-- `public.allocation_ledger` and `public.outstanding_balances` are read as
-- they are. No balance is defined here that was not defined before; the only
-- new thing is the shape it arrives in.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Every financial document, with where it stands
-- -----------------------------------------------------------------------------

create or replace view public.invoice_ledger
with (security_invoker = true) as
with credited as (
  select c.credits_invoice_id as invoice_id,
         coalesce(sum(c.total_minor), 0)::bigint as credited_minor
  from public.rental_invoices c
  where c.credits_invoice_id is not null
    and c.status = 'issued'
  group by c.credits_invoice_id
),
rental_paid as (
  select p.rental_id,
         coalesce(sum(
           case when p.direction = 'inbound' then p.amount_minor else -p.amount_minor end
         ), 0)::bigint as paid_minor
  from public.payments p
  where p.purpose = 'rental_charge'
    and p.voided_at is null
    and p.rental_id is not null
  group by p.rental_id
),
competing as (
  /*
   * How many issued invoices on this booking could the booking's payments be
   * for? Not "how many were issued" -- reissuing credits the old document in
   * full and raises a new one, so a booking that has been reissued once has
   * two issued invoices and only ever one to collect. Counting both would
   * read the owner's own RNT-2026-00011 -- INV-00001 credited in full,
   * INV-00002 for 954.00, the booking paid in full -- as 954.00 still owed.
   *
   * A document credited in full is not competing for anything.
   */
  select i.rental_id, count(*)::int as competing_count
  from public.rental_invoices i
  left join credited cc on cc.invoice_id = i.id
  where i.kind = 'invoice'
    and i.status = 'issued'
    and coalesce(cc.credited_minor, 0) < i.total_minor
  group by i.rental_id
),
shaped as (
  select
    i.id,
    i.organization_id,
    i.rental_id,
    i.kind,
    i.status,
    i.document_number,
    i.credits_invoice_id,
    i.version,
    i.currency,
    i.subtotal_minor,
    i.discount_minor,
    i.tax_minor,
    i.total_minor,
    i.deposit_held_minor,
    i.issued_at,
    i.voided_at,
    i.void_reason,
    i.created_at,

    r.reference as rental_reference,
    r.status    as rental_status,
    r.customer_id,
    c.display_name  as customer_name,
    c.customer_type as customer_type,

    coalesce(cr.credited_minor, 0)::bigint        as credited_minor,
    app.invoice_allocated_minor(i.id)::bigint     as allocated_minor,
    coalesce(rp.paid_minor, 0)::bigint            as rental_paid_minor,

    case
      when i.kind <> 'invoice' or i.status <> 'issued'              then 'none'
      when coalesce(cr.credited_minor, 0) >= i.total_minor          then 'none'
      when coalesce(cp.competing_count, 0) <= 1                     then 'rental_payments'
      else 'allocations'
    end as settlement_basis
  from public.rental_invoices i
  join public.rentals r          on r.id = i.rental_id
  left join public.customers c   on c.id = r.customer_id
  left join credited cr          on cr.invoice_id = i.id
  left join rental_paid rp       on rp.rental_id = i.rental_id
  left join competing cp         on cp.rental_id = i.rental_id
),
settled as (
  select
    s.*,
    case s.settlement_basis
      when 'none'            then 0::bigint
      when 'rental_payments' then s.rental_paid_minor
      else s.allocated_minor
    end as settled_minor
  from shaped s
)
select
  q.id,
  q.organization_id,
  q.rental_id,
  q.kind,
  q.status,
  q.document_number,
  q.credits_invoice_id,
  q.version,
  q.currency,
  q.subtotal_minor,
  q.discount_minor,
  q.tax_minor,
  q.total_minor,
  q.deposit_held_minor,
  q.issued_at,
  q.voided_at,
  q.void_reason,
  q.created_at,

  q.rental_reference,
  q.rental_status,
  q.customer_id,
  q.customer_name,
  q.customer_type,

  q.credited_minor,
  q.allocated_minor,
  q.rental_paid_minor,
  q.settlement_basis,
  q.settled_minor,

  case
    when q.settlement_basis = 'none' then 0::bigint
    else greatest(q.total_minor - q.credited_minor - q.settled_minor, 0)::bigint
  end as outstanding_minor,


  /*
   * Credit status. A credit note is not credited; it credits.
   */
  case
    when q.kind = 'credit_note'                then 'credit_note'
    when q.credited_minor <= 0                 then 'none'
    when q.credited_minor >= q.total_minor     then 'fully_credited'
    else 'partly_credited'
  end as credit_status,

  /*
   * Settlement, and nothing but settlement. Whether the document is still a
   * document (`status`) and whether it has been credited (`credit_status`)
   * are asked and answered elsewhere.
   *
   * 'not_collectible' is the one that matters: an invoice credited in full is
   * still a document, still readable, still downloadable, and is not money
   * anybody will collect. Calling it 'paid' would put it in the agency's
   * takings; calling it 'unpaid' would put it in what is owed.
   */
  case
    when q.kind = 'credit_note'                                    then 'not_applicable'
    when q.status <> 'issued'                                      then 'not_applicable'
    when q.credited_minor >= q.total_minor                         then 'not_collectible'
    when q.total_minor - q.credited_minor - q.settled_minor <= 0   then 'paid'
    when q.settled_minor > 0                                       then 'part_paid'
    else 'unpaid'
  end as settlement
from settled q;

revoke all on public.invoice_ledger from public, anon, authenticated;
grant select on public.invoice_ledger to authenticated;

comment on view public.invoice_ledger is
  'Every invoice and credit note with its lifecycle, credit and settlement '
  'standing. settled_minor follows settlement_basis: allocations where a '
  'booking has more than one issued invoice, the booking''s own payments '
  'where it has one, which is what rental_invoice_detail has always done.';

-- -----------------------------------------------------------------------------
-- The agency's figures, one row per currency
--
-- WP6A and WP7A both say the same two things about these: never add two
-- currencies together, and never work the total out from the page that happens
-- to be open. Grouping by currency does the first. Reading the whole view
-- rather than a window of it does the second.
--
-- stable, not immutable, and security invoker: each of these reads a
-- security_invoker view, so an agency sees its own rows and nobody else's --
-- the p_organization_id argument narrows a result, it does not guard one.
-- -----------------------------------------------------------------------------

create or replace function public.invoice_summary(p_organization_id uuid)
returns table (
  currency                 char(3),
  invoices_issued          int,
  invoices_total_minor     bigint,
  credit_notes_issued      int,
  credit_notes_total_minor bigint,
  net_invoiced_minor       bigint,
  outstanding_minor        bigint,
  outstanding_documents    int
)
language sql
stable
set search_path = ''
as $$
  select
    l.currency,
    count(*) filter (where l.kind = 'invoice' and l.status = 'issued')::int,
    coalesce(sum(l.total_minor) filter (
      where l.kind = 'invoice' and l.status = 'issued'), 0)::bigint,
    count(*) filter (where l.kind = 'credit_note' and l.status = 'issued')::int,
    coalesce(sum(l.total_minor) filter (
      where l.kind = 'credit_note' and l.status = 'issued'), 0)::bigint,
    (
      coalesce(sum(l.total_minor) filter (
        where l.kind = 'invoice' and l.status = 'issued'), 0)
      - coalesce(sum(l.total_minor) filter (
        where l.kind = 'credit_note' and l.status = 'issued'), 0)
    )::bigint,
    coalesce(sum(l.outstanding_minor) filter (
      where l.settlement in ('unpaid', 'part_paid')), 0)::bigint,
    count(*) filter (where l.settlement in ('unpaid', 'part_paid'))::int
  from public.invoice_ledger l
  where l.organization_id = p_organization_id
  group by l.currency
  order by l.currency;
$$;

revoke all on function public.invoice_summary(uuid) from public, anon;
grant execute on function public.invoice_summary(uuid) to authenticated;

create or replace function public.money_summary(p_organization_id uuid)
returns table (
  currency              char(3),
  assignable_minor      bigint,
  assignable_payments   int,
  assignable_customers  int,
  outstanding_minor     bigint,
  outstanding_rentals   int,
  allocated_minor       bigint,
  allocation_count      int
)
language sql
stable
set search_path = ''
as $$
  with assignable as (
    select
      l.currency,
      coalesce(sum(l.allocatable_minor), 0)::bigint as assignable_minor,
      count(*) filter (where l.allocatable_minor > 0)::int as assignable_payments,
      count(distinct l.customer_id) filter (where l.allocatable_minor > 0)::int
        as assignable_customers
    from public.payment_ledger l
    where l.organization_id = p_organization_id
    group by l.currency
  ),
  owing as (
    select
      o.currency,
      coalesce(sum(o.balance_due_minor), 0)::bigint as outstanding_minor,
      count(*)::int as outstanding_rentals
    from public.outstanding_balances o
    where o.organization_id = p_organization_id
      and o.balance_due_minor > 0
    group by o.currency
  ),
  allocated as (
    select
      a.currency,
      coalesce(sum(a.amount_minor), 0)::bigint as allocated_minor,
      count(*)::int as allocation_count
    from public.allocation_ledger a
    where a.organization_id = p_organization_id
      and a.is_effective
    group by a.currency
  ),
  currencies as (
    select currency from assignable
    union select currency from owing
    union select currency from allocated
  )
  select
    c.currency,
    coalesce(s.assignable_minor, 0)::bigint,
    coalesce(s.assignable_payments, 0),
    coalesce(s.assignable_customers, 0),
    coalesce(w.outstanding_minor, 0)::bigint,
    coalesce(w.outstanding_rentals, 0),
    coalesce(d.allocated_minor, 0)::bigint,
    coalesce(d.allocation_count, 0)
  from currencies c
  left join assignable s on s.currency = c.currency
  left join owing      w on w.currency = c.currency
  left join allocated  d on d.currency = c.currency
  order by c.currency;
$$;

revoke all on function public.money_summary(uuid) from public, anon;
grant execute on function public.money_summary(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Prove it reconciles, on this database, before anything reads it
--
-- The point of the check is not that the view runs. It is that on a booking
-- with one issued invoice the view and `rental_invoice_detail` give the same
-- two numbers, because that is the figure the owner has already accepted on
-- screen and the one a second read model is most likely to quietly contradict.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org      uuid;
  v_customer uuid;
  v_vehicle  uuid;
  v_rental   uuid;
  v_invoice  uuid;
  v_credit   uuid;
  v_second   uuid;
  v_row      record;
  v_detail   record;
  v_cols     int;
begin
  select count(*) into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'invoice_ledger'
     and column_name in ('settlement', 'credit_status', 'settlement_basis',
                         'settled_minor', 'outstanding_minor', 'allocated_minor',
                         'rental_paid_minor', 'customer_name', 'rental_reference');
  if v_cols <> 9 then
    raise exception 'invoice_ledger is missing a column it is read for (% of 9).', v_cols;
  end if;

  if coalesce((
    select option_value from pg_options_to_table((
      select c2.reloptions from pg_class c2 join pg_namespace n on n.oid = c2.relnamespace
       where n.nspname = 'public' and c2.relname = 'invoice_ledger'
    )) where option_name = 'security_invoker'
  ), 'unset') is distinct from 'true' then
    raise exception 'invoice_ledger is not security_invoker.';
  end if;
  if has_table_privilege('anon', 'public.invoice_ledger', 'select') then
    raise exception 'invoice_ledger is readable by anon.';
  end if;
  if not has_table_privilege('authenticated', 'public.invoice_ledger', 'select') then
    raise exception 'invoice_ledger is not readable by authenticated.';
  end if;
  if has_function_privilege('anon', 'public.invoice_summary(uuid)', 'execute')
     or has_function_privilege('anon', 'public.money_summary(uuid)', 'execute') then
    raise exception 'The agency summaries are callable by anon.';
  end if;

  begin

  insert into public.organizations (name, slug, default_currency)
  values ('Invoice ledger check', 'invoice-ledger-20261205', 'USD')
  returning id into v_org;

  insert into public.customers (organization_id, customer_type, first_name, last_name)
  values (v_org, 'individual', 'Ledger', 'Check')
  returning id into v_customer;

  insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                               odometer, daily_rate_minor, pricing_model)
  values (v_org, 'Mazda', '3', 'LEDGER-CHECK-1', 'USD', 0, 5000, 'daily')
  returning id into v_vehicle;

  insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
                              currency, status, daily_rate_minor, billable_days, tax_rate_bps,
                              deposit_minor, pricing_model, total_minor)
  values (v_org, v_vehicle, v_customer, now(), now() + interval '3 days', 'USD', 'reserved',
          5000, 3, 0, 0, 'daily', 17400)
  returning id into v_rental;

  insert into public.rental_invoices (organization_id, rental_id, kind, status, document_number,
                                      version, currency, subtotal_minor, total_minor, issued_at)
  values (v_org, v_rental, 'invoice', 'issued', 'INV-LEDGER-1', 1, 'USD', 17400, 17400, now())
  returning id into v_invoice;

  insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
                               method, amount_minor, currency, paid_at, notes)
  values (v_org, v_customer, v_rental, 'inbound', 'rental_charge', 'card',
          5000, 'USD', now(), 'Paid at the desk');

  -- One issued invoice: the view must agree with rental_invoice_detail exactly.
  select settled_minor, outstanding_minor, settlement_basis, settlement, credit_status
    into v_row
    from public.invoice_ledger where id = v_invoice;
  select paid_minor, outstanding_minor
    into v_detail
    from public.rental_invoice_detail(v_invoice);

  if v_row.settlement_basis <> 'rental_payments' then
    raise exception 'invoice_ledger used % for a booking with one invoice.',
      v_row.settlement_basis;
  end if;
  if v_row.settled_minor <> v_detail.paid_minor then
    raise exception 'invoice_ledger says % settled, rental_invoice_detail says %.',
      v_row.settled_minor, v_detail.paid_minor;
  end if;
  if v_row.outstanding_minor <> v_detail.outstanding_minor then
    raise exception 'invoice_ledger says % outstanding, rental_invoice_detail says %.',
      v_row.outstanding_minor, v_detail.outstanding_minor;
  end if;
  if v_row.settlement <> 'part_paid' then
    raise exception 'invoice_ledger reads % for a part paid invoice.', v_row.settlement;
  end if;
  if v_row.credit_status <> 'none' then
    raise exception 'invoice_ledger invented a credit.';
  end if;

  -- A credit note for the whole amount: still a document, no longer collectible.
  insert into public.rental_invoices (organization_id, rental_id, kind, status, document_number,
                                      credits_invoice_id, version, currency, subtotal_minor,
                                      total_minor, issued_at)
  values (v_org, v_rental, 'credit_note', 'issued', 'CRN-LEDGER-1', v_invoice, 2, 'USD',
          17400, 17400, now())
  returning id into v_credit;

  select settlement, credit_status, outstanding_minor into v_row
    from public.invoice_ledger where id = v_invoice;
  if v_row.credit_status <> 'fully_credited' then
    raise exception 'A fully credited invoice reads credit status %.', v_row.credit_status;
  end if;
  if v_row.settlement <> 'not_collectible' then
    raise exception 'A fully credited invoice reads settlement %.', v_row.settlement;
  end if;
  if v_row.outstanding_minor <> 0 then
    raise exception 'A fully credited invoice still shows % outstanding.',
      v_row.outstanding_minor;
  end if;

  select settlement, credit_status into v_row
    from public.invoice_ledger where id = v_credit;
  if v_row.credit_status <> 'credit_note' or v_row.settlement <> 'not_applicable' then
    raise exception 'A credit note reads credit % settlement %.',
      v_row.credit_status, v_row.settlement;
  end if;

  /*
   * The reissue shape, which is the owner's RNT-2026-00011: the first invoice
   * is credited in full and a second is raised. There is still only one
   * document to collect, so the booking's payments are still its evidence --
   * counting the credited predecessor as a rival would report a fully paid
   * booking as owing the whole of its second invoice.
   */
  insert into public.rental_invoices (organization_id, rental_id, kind, status, document_number,
                                      version, currency, subtotal_minor, total_minor, issued_at)
  values (v_org, v_rental, 'invoice', 'issued', 'INV-LEDGER-2', 3, 'USD', 9000, 9000, now())
  returning id into v_second;

  select settlement_basis, settled_minor, outstanding_minor, settlement into v_row
    from public.invoice_ledger where id = v_second;
  if v_row.settlement_basis <> 'rental_payments' then
    raise exception 'A reissued booking stopped reading its own payments (%).',
      v_row.settlement_basis;
  end if;
  if v_row.settled_minor <> 5000 or v_row.outstanding_minor <> 4000 then
    raise exception 'The reissued invoice reads % settled, % outstanding.',
      v_row.settled_minor, v_row.outstanding_minor;
  end if;
  if v_row.settlement <> 'part_paid' then
    raise exception 'The reissued invoice reads %.', v_row.settlement;
  end if;

  -- A third, uncredited, invoice: now two documents really are competing, and
  -- the booking's payments stop being evidence about either of them.
  insert into public.rental_invoices (organization_id, rental_id, kind, status, document_number,
                                      version, currency, subtotal_minor, total_minor, issued_at)
  values (v_org, v_rental, 'invoice', 'issued', 'INV-LEDGER-3', 4, 'USD', 6000, 6000, now());

  select settlement_basis, settled_minor, rental_paid_minor, outstanding_minor into v_row
    from public.invoice_ledger where id = v_second;
  if v_row.settlement_basis <> 'allocations' then
    raise exception 'A booking with two live invoices still attributed its payments.';
  end if;
  if v_row.settled_minor <> 0 then
    raise exception 'An invoice with no allocation claims % settled.', v_row.settled_minor;
  end if;
  if v_row.outstanding_minor <> 9000 then
    raise exception 'The unattributed invoice reads % outstanding, expected its whole total.',
      v_row.outstanding_minor;
  end if;
  if v_row.rental_paid_minor <> 5000 then
    raise exception 'The booking''s own figure was lost (%).', v_row.rental_paid_minor;
  end if;

  -- The agency's totals, per currency, over everything rather than a page.
  select invoices_issued, credit_notes_issued, net_invoiced_minor into v_row
    from public.invoice_summary(v_org) where currency = 'USD';
  if v_row.invoices_issued <> 3 or v_row.credit_notes_issued <> 1 then
    raise exception 'invoice_summary counted % invoices and % credit notes.',
      v_row.invoices_issued, v_row.credit_notes_issued;
  end if;
  -- 17400 + 9000 + 6000 issued, less a 17400 credit note.
  if v_row.net_invoiced_minor <> 15000 then
    raise exception 'invoice_summary netted % rather than 15000.', v_row.net_invoiced_minor;
  end if;

  select outstanding_rentals, allocation_count into v_row
    from public.money_summary(v_org) where currency = 'USD';
  if v_row.allocation_count <> 0 then
    raise exception 'money_summary found % allocations where none were made.',
      v_row.allocation_count;
  end if;

  perform app.assert_views_are_security_invoker();

  raise exception 'invoice-ledger-self-check-passed';

  exception when raise_exception then
    if sqlerrm <> 'invoice-ledger-self-check-passed' then
      raise;
    end if;
  end;
end
$verify$;
