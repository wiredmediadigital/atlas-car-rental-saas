-- C1. Allocation rows live inside the immutable issued note. The invoker view
-- inherits invoice RLS and purge, with no independently writable copy.
create view public.invoice_credit_allocations with (security_invoker = true) as
select c.organization_id, c.rental_id, c.credits_invoice_id as invoice_id,
       c.id as credit_id, c.issued_at, c.issued_by, a.value as allocation,
       a.value->>'line_item_id' as line_item_id
from public.rental_invoices c
cross join lateral jsonb_array_elements(c.snapshot #> '{credit_tax_document,allocations}') a
where c.kind='credit_note' and c.status='issued';

revoke all on public.invoice_credit_allocations from public, anon, authenticated;
grant select on public.invoice_credit_allocations to authenticated, service_role;

-- Keys are original document line UUIDs. Null selects all residuals.
-- Gross compatibility is permitted only on an exactly invertible single line.
create function app.invoice_credit_plan(p_id uuid, p_net jsonb, p_gross bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  src public.rental_invoices;
  prior bigint;
  missing boolean;
  lines jsonb;
  line jsonb;
  component jsonb;
  components jsonb;
  allocations jsonb := '[]';
  available jsonb := '[]';
  key_id text;
  matched integer := 0;
  original bigint;
  used bigint;
  requested bigint;
  original_tax bigint;
  applied bigint;
  prior_tax bigint;
  line_tax bigint;
  next_tax bigint;
  net bigint := 0;
  tax bigint := 0;
  gross bigint;
  remaining bigint;
  full_only boolean;
  position_no integer := 0;
begin
  select * into src from public.rental_invoices where id=p_id;
  if not found or src.kind <> 'invoice' or src.status <> 'issued' then
    raise exception 'Select an issued invoice in this agency.' using errcode='23514';
  end if;
  select coalesce(sum(c.total_minor),0),
         coalesce(bool_or(c.snapshot #>> '{credit_tax_document,tax_attribution}' is distinct from 'line_allocated'),false)
    into prior, missing from public.rental_invoices c
   where c.credits_invoice_id=p_id and c.status='issued';
  remaining := src.total_minor-prior;
  if remaining <= 0 or p_gross > remaining or p_gross <= 0 then
    raise exception 'Credit exceeds the remaining creditable amount.' using errcode='23514';
  end if;
  lines := coalesce(src.snapshot->'lines','[]');
  select count(*)=0 or count(distinct l->>'line_item_id')<>count(*)
    or bool_or(coalesce((l->>'amount_minor')::bigint,0)<=0
       or not coalesce((l->>'tax_selection_recorded')::boolean,false))
    or sum((l->>'amount_minor')::bigint)<>src.total_minor-src.tax_minor
    into full_only from jsonb_array_elements(lines) l;

  if missing and (src.tax_minor<>0 or not full_only or src.tax_rate_bps<>0
     or src.snapshot #>> '{tax_document,contract}'='charge_level_v2'
     or exists(select 1 from jsonb_array_elements(lines) l where (l->>'amount_minor')::bigint<=0
       or jsonb_array_length(coalesce(l->'tax_components','[]'))>0)) then
    raise exception 'Historical tax attribution unavailable. Reconcile prior credits against original evidence before crediting or replacing this invoice.' using errcode='23514';
  end if;
  -- Reconcile the entire snapshot before accepting even one selected line.
  if not full_only and (select coalesce(sum((c->>'tax_minor')::bigint),0)
    from jsonb_array_elements(lines) l cross join lateral jsonb_array_elements(l->'tax_components') c)<>src.tax_minor then
    raise exception 'Original tax basis needs review before allocation.';
  end if;
  if full_only then
    if p_net is not null or (coalesce(p_gross,remaining)<>remaining and
       (src.tax_minor<>0 or src.tax_rate_bps<>0 or exists(
          select 1 from jsonb_array_elements(lines) l where (l->>'amount_minor')::bigint<=0
            or jsonb_array_length(coalesce(l->'tax_components','[]'))>0)
        or coalesce(src.snapshot #>> '{tax_document,contract}','')='charge_level_v2')) then
      raise exception 'Line allocation unavailable for historical or signed lines. Review the original document for a full correction.' using errcode='23514';
    end if;
    gross := coalesce(p_gross,remaining);
    return jsonb_build_object('scope',case when gross=src.total_minor then 'full' else 'partial' end,
      'tax_attribution',case when gross=src.total_minor then 'full_document_snapshot' else 'unavailable_without_line_allocation' end,
      'tax_document',case when gross=src.total_minor then src.snapshot->'tax_document' end,
      'gross_minor',gross,'tax_minor',src.tax_minor,'net_minor',gross-src.tax_minor,
      'previous_minor',prior,'available','[]'::jsonb,'allocations','[]'::jsonb);
  end if;

  if p_net is not null and jsonb_typeof(p_net)<>'object' then
    raise exception 'Select original invoice lines and positive net amounts.';
  end if;
  if p_net is null and p_gross<remaining and
    (jsonb_array_length(lines)<>1 or jsonb_array_length(lines->0->'tax_components')>1) then
    raise exception 'A partial multi-tax credit requires an approved tax allocation policy. Select original lines and enter net amounts.' using errcode='23514';
  end if;

  for line in select value from jsonb_array_elements(lines) loop
    position_no := position_no+1;
    key_id := line->>'line_item_id';
    original := (line->>'amount_minor')::bigint;
    select coalesce(sum((a.allocation->>'net_minor')::bigint),0) into used
    from public.invoice_credit_allocations a where a.invoice_id=p_id and a.line_item_id=key_id;
    available := available || jsonb_build_object('line_item_id',key_id,'description',line->>'description',
      'original_minor',original,'remaining_minor',original-used,'components',line->'tax_components');
    if p_net is not null then
      if not p_net ? key_id then continue; end if;
      matched := matched+1;
      if jsonb_typeof(p_net->key_id)<>'number' or p_net->>key_id !~ '^[1-9][0-9]*$' then
        raise exception 'Enter a positive net amount in minor units.';
      end if;
      requested := (p_net->>key_id)::bigint;
    elsif p_gross<remaining then
      requested := round((prior+p_gross)::numeric*original/src.total_minor)::bigint-used;
    else
      requested := original-used;
      if requested=0 then continue; end if;
    end if;
    if requested<=0 or requested>original-used then
      raise exception 'Credit exceeds the remaining net on this line. Refresh the invoice.' using errcode='23514';
    end if;
    components := '[]';
    line_tax := 0;
    for component in select value from jsonb_array_elements(line->'tax_components') loop
      original_tax := (component->>'tax_minor')::bigint;
      if original_tax is null or original_tax<0 or component->>'tax_version_id' is null or
        (component->>'taxable_base_minor')::bigint is distinct from original then
        raise exception 'Original tax basis needs review before allocation.';
      end if;
      select coalesce(sum((t->>'tax_minor')::bigint),0) into prior_tax
      from public.invoice_credit_allocations a
      cross join lateral jsonb_array_elements(a.allocation->'components') t
      where a.invoice_id=p_id and a.line_item_id=key_id
        and t->>'tax_version_id'=component->>'tax_version_id';
      next_tax := case when used+requested=original then original_tax
        else round(original_tax::numeric*(used+requested)/original)::bigint end;
      applied := next_tax-prior_tax;
      if applied<0 or next_tax>original_tax then raise exception 'Review prior component credits.'; end if;
      components := components || (component || jsonb_build_object(
        'original_tax_minor',original_tax,'original_base_minor',original,
        'taxable_base_minor',requested,'tax_minor',applied,'remaining_tax_minor',original_tax-next_tax));
      line_tax := line_tax+applied;
    end loop;
    allocations := allocations || jsonb_build_object('line_item_id',key_id,'position',position_no,
      'description',line->>'description','original_minor',original,'net_minor',requested,
      'remaining_minor',original-used-requested,'tax_minor',line_tax,
      'gross_minor',requested+line_tax,'components',components);
    net := net+requested;
    tax := tax+line_tax;
  end loop;
  gross := net+tax;
  if p_net is not null and matched<>(select count(*) from jsonb_object_keys(p_net)) then
    raise exception 'Select only lines from this invoice.';
  end if;
  if gross<=0 or gross>remaining or (p_gross is not null and gross<>p_gross)
    or (p_net is null and p_gross is null and gross<>remaining) then
    raise exception 'Gross amount cannot be matched exactly. Select original lines and enter net amounts.' using errcode='23514';
  end if;
  return jsonb_build_object('scope',case when gross=src.total_minor then 'full' else 'partial' end,
    'tax_attribution',case when gross=src.total_minor then 'full_document_snapshot' else 'line_allocated' end,
    'tax_document',case when gross=src.total_minor then src.snapshot->'tax_document' end,
    'previous_minor',prior,'net_minor',net,'tax_minor',tax,'gross_minor',gross,
    'available',available,'allocations',allocations);
end;
$$;
revoke all on function app.invoice_credit_plan(uuid,jsonb,bigint) from public, anon;
grant execute on function app.invoice_credit_plan(uuid,jsonb,bigint) to authenticated, service_role;

-- Validate even direct inserts under the caller's invoice and billing policies.
create or replace function app.rental_credit_note_enrich_tax_snapshot()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  src public.rental_invoices;
  plan jsonb;
  request jsonb := new.snapshot->'credit_request';
  reason text := left(btrim(new.snapshot->>'reason'),500);
begin
  if new.kind<>'credit_note' then return new; end if;
  select * into src from public.rental_invoices where id=new.credits_invoice_id for update;
  if not found or new.status<>'issued' or src.organization_id<>new.organization_id
     or src.rental_id<>new.rental_id or new.currency<>src.currency or coalesce(reason,'')='' then
    raise exception 'An issued credit requires a matching invoice and reason.' using errcode='23514';
  end if;
  if current_setting('role',true)='authenticated' and
    (not app.has_min_role(src.organization_id,'manager'::public.org_role) or not app.billing_may_write(src.organization_id)) then
    raise exception 'Only a manager with billing access can issue a credit note.' using errcode='42501';
  end if;
  plan := app.invoice_credit_plan(src.id,request,new.total_minor);
  -- Even direct inserts claiming an RPC operation must match its semantics.
  if (new.snapshot->>'credit_operation'='allocate' and
        (new.snapshot->>'requested_gross_minor' is not null or
          (request is null and new.total_minor<>src.total_minor-(plan->>'previous_minor')::bigint)))
     or (new.snapshot->>'credit_operation'='legacy' and
        (request is not null or new.total_minor<>coalesce((new.snapshot->>'requested_gross_minor')::bigint,
           src.total_minor-(plan->>'previous_minor')::bigint))) then
    raise exception 'Credit request does not match the posted correction.' using errcode='23514';
  end if;
  new.subtotal_minor := (plan->>'net_minor')::bigint;
  new.discount_minor := 0;
  new.tax_minor := (plan->>'tax_minor')::bigint;
  new.tax_label := src.tax_label;
  new.tax_rate_bps := src.tax_rate_bps;
  new.issued_by := auth.uid();
  new.created_by := auth.uid();
  new.snapshot := jsonb_build_object('document_version',2,'captured_at',now(),
    'credits',jsonb_build_object('document_number',src.document_number,'issued_at',src.issued_at,'total_minor',src.total_minor),
    'reason',reason,'amount_minor',new.total_minor,'invoice_snapshot',src.snapshot,
    'credit_operation',coalesce(new.snapshot->>'credit_operation','direct'),
    'credit_request',request,'requested_gross_minor',new.snapshot->'requested_gross_minor','credit_tax_document',plan-'available');
  return new;
end;
$$;

-- Preview and post share the same computation. A write requires the previously
-- observed credit balance, a key, and a reason. Lock before checking retries.
create function public.rental_credit_allocate(p_invoice_id uuid,p_lines jsonb,
  p_previous_minor bigint,p_reason text,p_key uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  src public.rental_invoices;
  note public.rental_invoices;
  plan jsonb;
  gross bigint;
  seq integer;
begin
  perform 1 from public.rentals r join public.rental_invoices d on d.rental_id=r.id where d.id=p_invoice_id for update of r;
  select * into src from public.rental_invoices where id=p_invoice_id for update;
  if not found or (current_setting('role',true)='authenticated' and
     (not app.has_min_role(src.organization_id,'manager'::public.org_role) or not app.billing_may_write(src.organization_id))) then
    raise exception 'Credit access denied. Check manager and billing permissions.' using errcode='42501';
  end if;
  if p_key is not null then
    select * into note from public.rental_invoices where organization_id=src.organization_id and issue_idempotency_key=p_key;
    if found then
      if note.snapshot->>'credit_operation' is distinct from 'allocate' or
         note.snapshot->>'requested_gross_minor' is not null or note.credits_invoice_id is distinct from src.id or
         (note.snapshot#>>'{credit_tax_document,previous_minor}')::bigint is distinct from p_previous_minor or
         note.snapshot->'credit_request' is distinct from coalesce(p_lines,'null'::jsonb) or
         note.snapshot->>'reason' is distinct from left(btrim(p_reason),500) then
        raise exception 'This request key belongs to a different correction.';
      end if;
      return to_jsonb(note);
    end if;
  end if;
  plan := app.invoice_credit_plan(src.id,p_lines,null);
  if p_key is null and p_reason is null then return plan; end if;
  if p_key is null or coalesce(btrim(p_reason),'')='' then raise exception 'Enter a credit reason and request key.'; end if;
  if p_previous_minor is distinct from (plan->>'previous_minor')::bigint then
    raise exception 'Invoice credits changed. Refresh and review the remaining amounts.';
  end if;
  gross := (plan->>'gross_minor')::bigint;
  select coalesce(max(version),0)+1 into seq from public.rental_invoices
    where rental_id=src.rental_id and kind='credit_note';
  insert into public.rental_invoices (
    organization_id,rental_id,kind,status,version,document_number,credits_invoice_id,
    snapshot,currency,subtotal_minor,discount_minor,tax_minor,total_minor,
    tax_rate_bps,tax_label,issue_idempotency_key,issued_at,issued_by,created_by
  ) values (
    src.organization_id,src.rental_id,'credit_note','issued',seq,
    app.assign_invoice_number(src.organization_id,'credit_note'),src.id,
    jsonb_build_object('credit_operation','allocate','reason',p_reason) || case when p_lines is null then '{}'::jsonb else jsonb_build_object('credit_request',p_lines) end,
    src.currency,gross,0,0,gross,src.tax_rate_bps,src.tax_label,p_key,now(),auth.uid(),auth.uid()
  ) returning * into note;
  return to_jsonb(note);
end;
$$;
revoke all on function public.rental_credit_allocate(uuid,jsonb,bigint,text,uuid) from public,anon;
grant execute on function public.rental_credit_allocate(uuid,jsonb,bigint,text,uuid) to authenticated,service_role;

-- Acquire the same parent lock first as invoice replacement and settlement.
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
  perform 1 from public.rentals r join public.rental_invoices d on d.rental_id=r.id where d.id=p_invoice_id for update of r;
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
  perform 1 from public.rentals r join public.rental_invoices d on d.rental_id=r.id where d.id=p_invoice_id for update of r;
  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;
  if not found then raise exception 'That invoice does not exist.' using errcode = 'P0002'; end if;

  if current_setting('role',true)='authenticated' and
    (not app.has_min_role(v_invoice.organization_id,'manager'::public.org_role) or not app.billing_may_write(v_invoice.organization_id)) then
    raise exception 'Only a manager can issue a credit note.' using errcode='42501';
  end if;
  if p_idempotency_key is not null then
    select * into v_note from public.rental_invoices i
      where i.organization_id=v_invoice.organization_id and i.issue_idempotency_key=p_idempotency_key;
    if found then
      if coalesce(v_note.snapshot->>'credit_operation','legacy')<>'legacy' or v_note.kind<>'credit_note' or v_note.credits_invoice_id is distinct from p_invoice_id or
        v_note.snapshot->>'reason' is distinct from left(btrim(p_reason),500) or
        (p_amount_minor is null and not (v_note.snapshot ? 'requested_gross_minor')
          and v_note.total_minor<>v_invoice.total_minor) or
        (p_amount_minor is not null and v_note.total_minor<>p_amount_minor) or
        (v_note.snapshot ? 'requested_gross_minor' and
          (v_note.snapshot->>'requested_gross_minor')::bigint is distinct from p_amount_minor) or
        v_note.snapshot->>'credit_request' is not null then
        raise exception 'This request key belongs to a different correction.';
      end if;
      return v_note;
    end if;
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
      'document_version', 1, 'captured_at', now(), 'credit_operation','legacy','requested_gross_minor',p_amount_minor,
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

-- A direct status change must not make an issued allocation disappear from
-- the invoker view or reopen the credited balance. Purge still deletes rows.
create function app.protect_issued_credit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Retain the existing nested ON DELETE SET NULL for auth.users.
  if old.status='void' and ((new.status,new.voided_at,new.void_reason)
     is distinct from (old.status,old.voided_at,old.void_reason)
     or (new.voided_by is distinct from old.voided_by and
         not (pg_trigger_depth()>1 and new.voided_by is null))) then
    raise exception 'A voided document stays voided. Void evidence is immutable.' using errcode='23514';
  end if;
  if old.kind='credit_note' then
    if new.status<>old.status or new.credits_invoice_id is distinct from old.credits_invoice_id then
      raise exception 'Issued credits are immutable. Review the original invoice.' using errcode='23514';
    end if;
  elsif old.status='issued' and new.status='void' then
    if current_setting('role',true)='authenticated' and
       (not app.has_min_role(old.organization_id,'manager'::public.org_role) or not app.billing_may_write(old.organization_id)) then
      raise exception 'Only a manager can void an invoice.' using errcode='42501';
    end if;
    if coalesce(btrim(new.void_reason),'')='' then
      raise exception 'Voiding a document requires a reason.' using errcode='22004';
    end if;
    -- Normal void RPC already owns this lock. A direct UPDATE cannot wait
    -- behind a settlement holding the parent while it owns the invoice.
    perform 1 from public.rentals where id=old.rental_id for update nowait;
    if exists(select 1 from public.rental_invoices where credits_invoice_id=old.id and status='issued') then
      raise exception 'This invoice has a credit note against it, so it cannot also be voided.' using errcode='23514';
    end if;
    if coalesce(app.invoice_allocated_minor(old.id),0)>0 or exists(
      select 1 from public.payments where rental_id=old.rental_id and purpose='rental_charge'
        and direction='inbound' and amount_minor>0 and voided_at is null
    ) then
      raise exception 'A paid or allocated invoice cannot be voided.' using errcode='23514';
    end if;
    new.voided_by := auth.uid();
    new.voided_at := now();
  end if;
  return new;
end;
$$;
revoke all on function app.protect_issued_credit() from public,anon,authenticated;
create trigger rental_credit_status_guard before update on public.rental_invoices
for each row execute function app.protect_issued_credit();

-- The existing primary key identifies the document. Also bind the credit's
-- agency and rental at the FK boundary without retroactively modifying rows.
create unique index rental_invoice_credit_identity on public.rental_invoices(id,organization_id,rental_id);
alter table public.rental_invoices add constraint rental_credit_source_identity
foreign key (credits_invoice_id,organization_id,rental_id)
references public.rental_invoices(id,organization_id,rental_id) not valid;

-- Retain the installed allocation function's authorization patches. Acquire
-- payment, then customer, rental and finally invoice. No settlement math changes.
do $allocation_lock_order$
declare
  original text := pg_get_functiondef('public.payment_allocate(uuid,uuid,bigint,uuid)'::regprocedure);
  needle text := 'select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;';
  revised text;
begin
  revised := replace(original,needle,$locks$
  if current_setting('role',true)='authenticated' and
     not app.has_min_role(v_payment.organization_id,'staff'::public.org_role) then
    raise exception 'Payment not found.' using errcode='P0002';
  end if;
  perform 1 from public.customers where id=v_payment.customer_id for update;
  perform 1 from public.rentals r join public.rental_invoices i on i.rental_id=r.id
    where i.id=p_invoice_id and i.organization_id=v_payment.organization_id for update of r;
  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;$locks$);
  if revised=original then raise exception 'Payment allocation lock contract changed.'; end if;
  execute revised;
end;
$allocation_lock_order$;
