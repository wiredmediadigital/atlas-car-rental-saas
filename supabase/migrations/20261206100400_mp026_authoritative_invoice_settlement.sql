-- MP-026: keep rental receipts and document settlement distinct.
--
-- A payment names a rental, not an invoice. When exactly one collectible
-- invoice remains, rental payments are usable evidence that the invoice was
-- paid, but the document cannot claim more than its net collectible amount.
-- The excess remains visible in rental_paid_minor and in the existing rental
-- customer financial summary; this migration does not move, refund, or
-- recreate any payment.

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
      when 'none' then 0::bigint
      when 'rental_payments' then greatest(
        least(s.rental_paid_minor, greatest(s.total_minor - s.credited_minor, 0::bigint)),
        0::bigint
      )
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

  case
    when q.kind = 'credit_note'                then 'credit_note'
    when q.credited_minor <= 0                 then 'none'
    when q.credited_minor >= q.total_minor     then 'fully_credited'
    else 'partly_credited'
  end as credit_status,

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
  'Every invoice and credit note with lifecycle, credit and settlement standing. '
  'rental_paid_minor remains the rental receipt total; settled_minor is capped '
  'at the net collectible document obligation for rental-payment attribution, '
  'while allocation-based settlement remains allocation-driven.';

create or replace function public.rental_invoice_detail(p_invoice_id uuid)
returns table (
  id                  uuid,
  rental_id           uuid,
  kind                public.invoice_kind,
  status              public.invoice_status,
  document_number     text,
  version             integer,
  currency            char(3),
  subtotal_minor      bigint,
  discount_minor      bigint,
  tax_minor           bigint,
  total_minor         bigint,
  deposit_held_minor  bigint,
  issued_at           timestamptz,
  credited_minor      bigint,
  paid_minor          bigint,
  outstanding_minor   bigint,
  settlement          text,
  snapshot            jsonb
)
language sql
stable
set search_path = ''
as $$
  with doc as (
    select * from public.rental_invoices i where i.id = p_invoice_id
  ),
  credited as (
    select coalesce(sum(c.total_minor), 0)::bigint as amount
    from public.rental_invoices c, doc
    where c.credits_invoice_id = doc.id and c.status = 'issued'
  ),
  paid as (
    select coalesce(sum(
      case when p.direction = 'inbound' then p.amount_minor else -p.amount_minor end
    ), 0)::bigint as amount
    from public.payments p, doc
    where p.rental_id = doc.rental_id
      and p.purpose = 'rental_charge'
      and p.voided_at is null
  ),
  position as (
    select
      doc.*,
      credited.amount as credited_amount,
      case
        when doc.kind <> 'invoice' or doc.status <> 'issued' then 0::bigint
        else greatest(least(paid.amount, greatest(doc.total_minor - credited.amount, 0::bigint)), 0::bigint)
      end as settled_amount
    from doc, credited, paid
  )
  select
    id, rental_id, kind, status, document_number, version, currency,
    subtotal_minor, discount_minor, tax_minor, total_minor, deposit_held_minor,
    issued_at,
    credited_amount,
    settled_amount,
    case
      when kind <> 'invoice' or status <> 'issued' then 0::bigint
      else greatest(total_minor - credited_amount - settled_amount, 0::bigint)
    end,
    case
      when status = 'void' then 'void'
      when status = 'draft' then 'draft'
      when total_minor - credited_amount - settled_amount <= 0 then 'settled'
      when settled_amount > 0 or credited_amount > 0 then 'part_settled'
      else 'outstanding'
    end,
    snapshot
  from position;
$$;

comment on function public.rental_invoice_detail(uuid) is
  'One document with live settlement capped at its net collectible obligation. '
  'Rental receipts remain visible in invoice_ledger.rental_paid_minor.';

revoke all on function public.rental_invoice_detail(uuid) from public, anon;
grant execute on function public.rental_invoice_detail(uuid) to authenticated;
