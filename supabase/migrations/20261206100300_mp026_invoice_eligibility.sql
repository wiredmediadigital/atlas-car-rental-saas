-- MP-026 — invoice lifecycle action eligibility and domain errors.
--
-- The invoice ledger remains the sole read authority. These checks sit at the
-- existing RPC boundary so hiding a button cannot be mistaken for financial
-- authorization.

set search_path = public, extensions, pg_temp;

create or replace function public.rental_invoice_issue(
  p_rental_id uuid,
  p_idempotency_key uuid default null
)
returns public.rental_invoices
language plpgsql
set search_path = ''
as $$
declare
  v_rental public.rentals;
  v_invoice public.rental_invoices;
  v_live public.rental_invoices;
  v_number text;
  v_credited bigint;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  if p_idempotency_key is not null then
    select * into v_invoice
      from public.rental_invoices i
     where i.organization_id = v_rental.organization_id
       and i.issue_idempotency_key = p_idempotency_key;
    if found then return v_invoice; end if;
  end if;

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
     where c.credits_invoice_id = v_live.id
       and c.status = 'issued';
    if v_credited < v_live.total_minor then
      raise exception 'An invoice already exists for this rental. Open the existing invoice, or replace it if the rental charges have changed.'
        using errcode = '23514';
    end if;
  end if;

  v_invoice := public.rental_invoice_draft(p_rental_id);
  if v_invoice.total_minor = 0
     and jsonb_array_length(v_invoice.snapshot -> 'lines') = 0 then
    raise exception 'There is nothing to invoice on this rental yet.' using errcode = '23514';
  end if;

  v_number := app.assign_invoice_number(v_rental.organization_id, 'invoice');
  update public.rental_invoices
     set status = 'issued', document_number = v_number, issued_at = now(),
         issued_by = (select auth.uid()), issue_idempotency_key = p_idempotency_key
   where id = v_invoice.id
   returning * into v_invoice;
  return v_invoice;
end;
$$;

create or replace function public.rental_invoice_void(
  p_invoice_id uuid,
  p_reason text
)
returns public.rental_invoices
language plpgsql
set search_path = ''
as $$
declare
  v_invoice public.rental_invoices;
  v_rental public.rentals;
begin
  select i.* into v_invoice
    from public.rental_invoices i
   where i.id = p_invoice_id
   for update;
  if not found then
    raise exception 'That document does not exist.' using errcode = 'P0002';
  end if;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_invoice.organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can void an invoice.' using errcode = '42501';
  end if;
  if v_invoice.kind <> 'invoice' then
    raise exception 'Credit notes cannot be voided through the ordinary invoice action.'
      using errcode = '23514';
  end if;
  if v_invoice.status = 'void' then return v_invoice; end if;
  if v_invoice.status = 'draft' then
    raise exception 'A draft is discarded, not voided.' using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Voiding a document requires a reason.' using errcode = '22004';
  end if;

  -- Lock the rental too: payment and allocation writers use the rental as the
  -- serialization point, so a concurrent settlement cannot race this check.
  select r.* into v_rental from public.rentals r where r.id = v_invoice.rental_id for update;

  if exists (
    select 1 from public.rental_invoices c
     where c.credits_invoice_id = p_invoice_id and c.status = 'issued'
  ) then
    raise exception 'This invoice has a credit note against it, so it cannot also be voided.'
      using errcode = '23514';
  end if;
  if coalesce(app.invoice_allocated_minor(p_invoice_id), 0) > 0 then
    raise exception 'This invoice has an active payment allocation and cannot be voided.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.payments p
     where p.rental_id = v_invoice.rental_id
       and p.purpose = 'rental_charge'
       and p.direction = 'inbound'
       and p.amount_minor > 0
       and p.voided_at is null
  ) then
    raise exception 'This invoice has already been partially or fully paid and cannot be voided. Use a credit note to make an eligible correction.'
      using errcode = '23514';
  end if;

  update public.rental_invoices
     set status = 'void', voided_at = now(), voided_by = (select auth.uid()),
         void_reason = left(btrim(p_reason), 500)
   where id = p_invoice_id
   returning * into v_invoice;
  return v_invoice;
end;
$$;

create or replace function public.rental_credit_note_issue(
  p_invoice_id uuid,
  p_reason text,
  p_amount_minor bigint default null,
  p_idempotency_key uuid default null
)
returns public.rental_invoices
language plpgsql
set search_path = ''
as $$
declare
  v_invoice public.rental_invoices;
  v_existing bigint;
  v_amount bigint;
  v_note public.rental_invoices;
  v_number text;
  v_version integer;
begin
  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;
  if not found then raise exception 'That invoice does not exist.' using errcode = 'P0002'; end if;

  -- Idempotent retries must be answered before lifecycle validation: the
  -- first successful credit may have made the invoice fully credited.
  if p_idempotency_key is not null then
    select * into v_note from public.rental_invoices i
     where i.organization_id = v_invoice.organization_id
       and i.issue_idempotency_key = p_idempotency_key;
    if found then return v_note; end if;
  end if;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_invoice.organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can issue a credit note.' using errcode = '42501';
  end if;
  if v_invoice.kind <> 'invoice' then
    raise exception 'A credit note cannot be raised against another credit note.' using errcode = '23514';
  end if;
  if v_invoice.status <> 'issued' then
    raise exception 'Only an issued invoice can be credited.' using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'A credit note requires a reason.' using errcode = '22004';
  end if;

  select coalesce(sum(c.total_minor), 0) into v_existing
    from public.rental_invoices c
   where c.credits_invoice_id = p_invoice_id and c.status = 'issued';
  v_amount := coalesce(p_amount_minor, v_invoice.total_minor - v_existing);
  if v_amount <= 0 then
    raise exception 'This invoice has already been fully credited. No further credit or Void action is available.'
      using errcode = '23514';
  end if;
  if v_existing + v_amount > v_invoice.total_minor then
    raise exception 'The requested credit exceeds the remaining creditable amount.' using errcode = '23514';
  end if;

  select coalesce(max(c.version), 0) + 1 into v_version
    from public.rental_invoices c
   where c.rental_id = v_invoice.rental_id and c.kind = 'credit_note';
  v_number := app.assign_invoice_number(v_invoice.organization_id, 'credit_note');
  insert into public.rental_invoices (
    organization_id, rental_id, kind, status, version, document_number,
    credits_invoice_id, snapshot, currency, subtotal_minor, discount_minor,
    tax_minor, total_minor, tax_rate_bps, tax_label, issue_idempotency_key,
    issued_at, issued_by, created_by
  ) values (
    v_invoice.organization_id, v_invoice.rental_id, 'credit_note', 'issued',
    v_version, v_number, p_invoice_id,
    jsonb_build_object(
      'document_version', 1, 'captured_at', now(),
      'credits', jsonb_build_object('document_number', v_invoice.document_number,
        'issued_at', v_invoice.issued_at, 'total_minor', v_invoice.total_minor),
      'reason', left(btrim(p_reason), 500), 'amount_minor', v_amount,
      'invoice_snapshot', v_invoice.snapshot
    ), v_invoice.currency, v_amount, 0, 0, v_amount,
    v_invoice.tax_rate_bps, v_invoice.tax_label, p_idempotency_key,
    now(), (select auth.uid()), (select auth.uid())
  ) returning * into v_note;
  return v_note;
end;
$$;

comment on function public.rental_invoice_void(uuid, text) is
  'Voids only an unpaid, unallocated invoice for an authorized manager; history and rental charges remain unchanged.';
comment on function public.rental_credit_note_issue(uuid, text, bigint, uuid) is
  'Issues a bounded, manager-authorized credit note with idempotent retries and immutable source documents.';

