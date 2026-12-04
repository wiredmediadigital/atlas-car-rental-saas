-- =============================================================================
-- 20261203100800_invoice_lifecycle.sql
--
-- WP6, the part that was missing: what happens to an invoice when the rental
-- underneath it moves.
--
-- THE GAP
--
-- 20261203100000 made an issued invoice a frozen document, and 20261203100100
-- made it the only live one a rental may have. Both are right. Together they
-- left a hole the product never filled: a rental is extended, a charge is
-- added, or a distance reconciliation posts at return — and the invoice the
-- customer is holding now states a figure that is no longer the rental's
-- position. Nothing told anybody. The document still read "issued", the
-- rental's balance quietly disagreed with it, and the only way to notice was
-- to put the two numbers side by side by hand.
--
-- Worse, the correct fix was two separate operations: credit the invoice in
-- full, then issue a new one. Between them the rental has no live document at
-- all, and a connection dropped in the middle leaves a credited invoice with
-- no replacement and a number series with a gap somebody has to explain.
--
-- WHAT THIS ADDS
--
-- `rental_invoice_position` — the comparison, in one place. What the rental
-- charges now, what the live document says, the difference, and what changed
-- since it was issued. Derived on read from the records that already exist;
-- it stores nothing, and it cannot disagree with them.
--
-- `rental_invoice_reissue` — credit in full and re-issue, in ONE transaction.
-- Not a new way to amend an invoice: an issued document is still frozen, and
-- the correction is still a credit note followed by a new invoice, which is
-- what the tax authorities expect. The only thing that changes is that the
-- two halves can no longer come apart.
--
-- WHAT THIS DELIBERATELY DOES NOT DO
--
-- It does not rewrite the issued document, and it does not amend the rental
-- to match it. It does not auto-reissue on every change either: re-issuing
-- burns a credit note number and an invoice number, and doing that silently
-- every time a line is added would fill an agency's series with documents
-- nobody decided to send. The product reports the difference; a person
-- decides.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- Where a rental stands against the document it has issued
--
-- SECURITY INVOKER, so Row Level Security on `rentals`, `rental_invoices`,
-- `rental_line_items` and `rental_pricing_amendments` decides what is visible.
-- A member of another agency gets no row rather than an error.
-- -----------------------------------------------------------------------------

create or replace function public.rental_invoice_position(p_rental_id uuid)
returns table (
  rental_id              uuid,
  currency               char(3),

  /** What the rental charges now, from its own totals. */
  rental_total_minor     bigint,

  live_invoice_id        uuid,
  live_invoice_number    text,
  live_invoice_issued_at timestamptz,

  /** What the document said on the day it was issued. */
  invoiced_total_minor   bigint,
  credited_minor         bigint,
  net_invoiced_minor     bigint,

  /** Positive when the rental now charges more than the document states. */
  difference_minor       bigint,

  state                  text,

  /** What moved since the document was issued, for saying why. */
  amendments_since       integer,
  extensions_since       integer,
  charges_added_minor    bigint,
  distance_reconciled    boolean
)
language sql
stable
set search_path = ''
as $$
  with rental as (
    select r.* from public.rentals r where r.id = p_rental_id
  ),
  live as (
    -- The one issued invoice, by WP7's rule. `order by` and `limit` state
    -- that rather than assume it.
    select i.*
    from public.rental_invoices i, rental
    where i.rental_id = rental.id
      and i.kind = 'invoice'
      and i.status = 'issued'
    order by i.version desc
    limit 1
  ),
  credited as (
    select coalesce(sum(c.total_minor), 0)::bigint as amount
    from public.rental_invoices c, live
    where c.credits_invoice_id = live.id and c.status = 'issued'
  ),
  moved as (
    select
      -- `amended_at`, the wall clock at the moment the row was written. That
      -- table deliberately does not use `now()`, so two amendments in one
      -- transaction can still be put in order.
      coalesce(count(*) filter (where a.amended_at > live.issued_at), 0)::int as amendments,
      coalesce(
        count(*) filter (where a.amended_at > live.issued_at and a.kind = 'extension'), 0
      )::int as extensions
    from live
    left join public.rental_pricing_amendments a on a.rental_id = live.rental_id
  ),
  added as (
    select
      coalesce(sum(l.amount_minor) filter (where l.created_at > live.issued_at), 0)::bigint
        as amount,
      coalesce(
        bool_or(
          l.created_at > live.issued_at
          and l.kind = 'distance'
          and l.distance_role = 'reconciliation'
        ),
        false
      ) as reconciled
    from live
    left join public.rental_line_items l on l.rental_id = live.rental_id
  )
  select
    rental.id,
    rental.currency,
    rental.total_minor,

    live.id,
    live.document_number,
    live.issued_at,

    coalesce(live.total_minor, 0)::bigint,
    coalesce(credited.amount, 0)::bigint,
    (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))::bigint,
    (rental.total_minor - (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0)))::bigint,

    case
      when live.id is null then 'not_invoiced'
      -- Credited in full and not replaced: the rental is uninvoiced again,
      -- and saying "current" because the arithmetic happens to agree at zero
      -- would be the wrong answer to the question somebody is asking.
      when coalesce(credited.amount, 0) >= live.total_minor and rental.total_minor > 0
        then 'fully_credited'
      when rental.total_minor
             = (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))
        then 'current'
      when rental.total_minor
             > (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))
        then 'understated'
      else 'overstated'
    end,

    coalesce(moved.amendments, 0),
    coalesce(moved.extensions, 0),
    coalesce(added.amount, 0)::bigint,
    coalesce(added.reconciled, false)
  from rental
  left join live on true
  left join credited on true
  left join moved on true
  left join added on true;
$$;

comment on function public.rental_invoice_position(uuid) is
  'What the rental charges now against what its live invoice says, the difference, and what moved since the document was issued. Derived on read; stores nothing.';

revoke all on function public.rental_invoice_position(uuid) from public, anon;
grant execute on function public.rental_invoice_position(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Credit in full and re-issue, atomically
--
-- SECURITY INVOKER on purpose. Both halves are existing functions that run as
-- the caller, so the subscription gate, the row level security policies and
-- the manager-only credit permission all still apply exactly as they do when
-- somebody performs the two steps by hand. A definer wrapper here would be a
-- way to credit an invoice without holding the permission to credit one, and
-- that is a security boundary this migration has no business moving.
-- -----------------------------------------------------------------------------

create or replace function public.rental_invoice_reissue(
  p_rental_id       uuid,
  p_reason          text,
  p_idempotency_key uuid default null
)
returns public.rental_invoices
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_rental   public.rentals;
  v_live     public.rental_invoices;
  v_invoice  public.rental_invoices;
  v_credited bigint;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  /*
   * A retry that already succeeded, answered before any of the checks below.
   *
   * The whole operation is one transaction, so if this key is on an invoice
   * then the credit note that preceded it committed too. Returning the
   * document is the complete and correct answer; the caller cannot tell
   * whether its first attempt was lost going out or coming back.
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

  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Re-issuing requires a reason: the credit note has to say why.'
      using errcode = '22004';
  end if;

  select * into v_live
  from public.rental_invoices i
  where i.rental_id = p_rental_id
    and i.kind = 'invoice'
    and i.status = 'issued'
  order by i.version desc
  limit 1;

  if not found then
    raise exception 'This rental has no live invoice to replace. Issue one instead.'
      using errcode = '23514';
  end if;

  select coalesce(sum(c.total_minor), 0) into v_credited
  from public.rental_invoices c
  where c.credits_invoice_id = v_live.id and c.status = 'issued';

  /*
   * Refused when the document already states the rental's position.
   *
   * Re-issuing burns a credit note number and an invoice number. Doing that
   * to produce a document identical to the one already in the customer's
   * hands puts two unexplained entries in a sequence that an auditor will
   * one day read.
   */
  if v_rental.total_minor = v_live.total_minor - v_credited then
    raise exception 'Invoice % already states this rental''s position.', v_live.document_number
      using errcode = '23514';
  end if;

  -- Only when something is left to credit. A document already credited in
  -- full needs no second note, and asking for one would be refused.
  if v_credited < v_live.total_minor then
    perform public.rental_credit_note_issue(v_live.id, p_reason, null, null);
  end if;

  v_invoice := public.rental_invoice_issue(p_rental_id, p_idempotency_key);

  return v_invoice;
end;
$$;

comment on function public.rental_invoice_reissue(uuid, text, uuid) is
  'Credits the rental''s live invoice in full and issues a replacement stating its current position, in one transaction. The frozen document is never rewritten; the correction is still a credit note followed by a new invoice.';

revoke all on function public.rental_invoice_reissue(uuid, text, uuid) from public, anon;
grant execute on function public.rental_invoice_reissue(uuid, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
-- -----------------------------------------------------------------------------

do $verify$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rental_invoice_position'
  ) then
    raise exception 'WP6: rental_invoice_position is missing.';
  end if;

  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rental_invoice_reissue'
  ) then
    raise exception 'WP6: rental_invoice_reissue is missing.';
  end if;

  -- Neither may be SECURITY DEFINER: both exist to run under the caller's
  -- permissions, and a definer one would be a way around the credit gate.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('rental_invoice_position', 'rental_invoice_reissue')
      and p.prosecdef
  ) then
    raise exception 'WP6: an invoice lifecycle function is SECURITY DEFINER.';
  end if;

  if has_function_privilege(
       'anon', 'public.rental_invoice_reissue(uuid, text, uuid)', 'execute'
     ) then
    raise exception 'WP6: anon can re-issue an invoice.';
  end if;
end
$verify$;
