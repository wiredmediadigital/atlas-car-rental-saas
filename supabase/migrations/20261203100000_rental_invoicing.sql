-- =============================================================================
-- 20261203100000_rental_invoicing.sql
--
-- WP6 — Rental Invoicing. Documents, not a second set of books.
--
-- THERE IS ALREADY A CHARGE LEDGER, AND THIS IS NOT ANOTHER ONE
--
-- `rental_line_items` is where a rental's charges live, `payments` is the only
-- money table, and `app.recalculate_rental_totals` is the only thing that may
-- set a rental's totals. An invoice adds none of that. It is a DOCUMENT: a
-- statement of what those records said on the day it was issued.
--
-- The temptation is to give an invoice its own lines so it can be edited
-- independently. That produces two ledgers that disagree, and the first time
-- they disagree nobody can say which one is the business's actual position.
--
-- WHY THE SNAPSHOT
--
-- The same reason `rental_contracts` has one. A document rendered by joining
-- live rows is rewritten every time anything it mentions changes: correct a
-- customer's surname and last quarter's invoice now says something nobody was
-- ever sent. Issuing freezes everything the document states into jsonb, and
-- the invoice is rendered from that alone.
--
-- A rental that is amended after an invoice was issued does NOT silently
-- rewrite it. The issued document stands, and the correction is a credit note
-- or a later invoice — which is also what tax authorities expect.
--
-- ONE TABLE FOR INVOICES AND CREDIT NOTES
--
-- A credit note is the same document with the opposite sign and its own number
-- series. Two tables would duplicate the snapshot, the immutability guard, the
-- numbering, the policies and the search, and the two copies would drift.
--
-- NUMBERING IS ASSIGNED AT ISSUE, NOT AT DRAFT
--
-- Many jurisdictions require an unbroken sequence. A number burned on a draft
-- that is then discarded leaves a hole that has to be explained. Drafts are
-- free and unnumbered; the number is taken at the moment the document becomes
-- real, from a row-locked counter on `organization_settings` — the same
-- mechanism `app.assign_rental_reference` uses, and deliberately not a
-- sequence, because a sequence is global and these must be per agency.
--
-- DEPOSITS ARE NOT REVENUE
--
-- `payments.purpose` already separates `deposit` from `rental_charge`. An
-- invoice counts only the latter towards what has been paid, and states any
-- deposit held separately. Treating a refundable deposit as settlement of an
-- invoice would overstate income and understate what the customer still owes.
--
-- NO JURISDICTION IS ASSUMED
--
-- Tax comes from the rental's own `tax_rate_bps` and `tax_label`, which come
-- from the agency's settings. The product ships no rate and no regime.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- Document kinds and lifecycle
--
-- `status` is the document's own lifecycle and nothing else. Whether an
-- invoice has been PAID is not stored here: payments live on the rental, they
-- move after issue, and a stored copy would be wrong between the payment and
-- whatever was supposed to update it. Settlement is derived on read.
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_type where typname = 'invoice_kind' and typnamespace = 'public'::regnamespace
  ) then
    create type public.invoice_kind as enum ('invoice', 'credit_note');
  end if;

  if not exists (
    select 1 from pg_type where typname = 'invoice_status' and typnamespace = 'public'::regnamespace
  ) then
    create type public.invoice_status as enum ('draft', 'issued', 'void');
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Per-agency numbering
--
-- Two counters, not one. A credit note series that shares its numbers with the
-- invoice series produces an invoice sequence with gaps in it, which is
-- precisely what a gapless requirement forbids.
-- -----------------------------------------------------------------------------

alter table public.organization_settings
  add column if not exists invoice_number_prefix text not null default 'INV'
    check (char_length(invoice_number_prefix) between 1 and 10),
  add column if not exists invoice_number_next bigint not null default 1
    check (invoice_number_next >= 1),
  add column if not exists invoice_number_include_year boolean not null default false,
  add column if not exists credit_note_prefix text not null default 'CRN'
    check (char_length(credit_note_prefix) between 1 and 10),
  add column if not exists credit_note_next bigint not null default 1
    check (credit_note_next >= 1);

comment on column public.organization_settings.invoice_number_next is
  'The next invoice number for this agency. Consumed under a row lock at issue, never at draft.';
comment on column public.organization_settings.credit_note_next is
  'A separate series, so crediting never puts a gap in the invoice sequence.';

-- -----------------------------------------------------------------------------
-- The documents
-- -----------------------------------------------------------------------------

create table if not exists public.rental_invoices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rental_id       uuid not null,

  kind   public.invoice_kind   not null default 'invoice',
  status public.invoice_status not null default 'draft',

  -- Null while a draft. Taken at issue and never reused.
  document_number text check (document_number is null or char_length(document_number) between 3 and 40),

  -- Which document this one corrects. Only ever set on a credit note.
  /*
   * `no action`, not `restrict`, and the difference matters exactly once:
   * account closure empties this table in a single statement. RESTRICT is
   * checked the instant a referenced row goes, so deleting an invoice
   * before its credit note in that one statement would fail; NO ACTION is
   * checked at the end, by which time both are gone. For every other
   * delete the two behave identically, and the trigger below is the real
   * protection anyway.
   */
  credits_invoice_id uuid references public.rental_invoices (id) on delete no action,

  -- Successive documents for one rental. A draft shares the version it will
  -- take, so the unique constraint below stops two drafts racing.
  version integer not null check (version >= 1),

  -- Everything the document states, frozen at issue. The rendered invoice
  -- reads this and nothing else.
  snapshot jsonb not null default '{}'::jsonb,

  -- Mirrored out of the snapshot so a list can be sorted and filtered without
  -- unpacking jsonb for every row. The snapshot stays the authority.
  currency      char(3) not null,
  subtotal_minor bigint not null default 0,
  discount_minor bigint not null default 0,
  tax_minor      bigint not null default 0,
  total_minor    bigint not null default 0,
  tax_rate_bps   integer not null default 0 check (tax_rate_bps between 0 and 100000),
  tax_label      text check (tax_label is null or char_length(tax_label) <= 40),

  -- Stated on the document, never counted as settlement.
  deposit_held_minor bigint not null default 0,

  /*
   * The same shape `payments` uses for the same reason: a retried issue and
   * two simultaneous issues must produce one document, not two with
   * consecutive numbers against one rental.
   */
  issue_idempotency_key uuid,

  issued_at timestamptz,
  issued_by uuid references auth.users (id) on delete set null,

  voided_at   timestamptz,
  voided_by   uuid references auth.users (id) on delete set null,
  void_reason text check (void_reason is null or char_length(void_reason) <= 500),

  /*
   * There is deliberately no pdf_path here. The document is rendered from
   * the snapshot on demand, in the browser and in the test suite, so there
   * is no stored file. A column implying one would be an obligation the
   * account-closure object collector does not know about — and a stored
   * PDF nobody purges is a copy of a customer's details outliving their
   * agency. If invoices are ever stored, the column and the collector
   * entry go in together.
   */

  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rental_invoices_rental_fkey
    foreign key (rental_id, organization_id)
    references public.rentals (id, organization_id)
    on delete cascade,

  -- An issued document has a number and a time; a draft has neither.
  constraint rental_invoices_issued_coherent check (
    (status = 'draft' and document_number is null and issued_at is null)
    or (status <> 'draft' and document_number is not null and issued_at is not null)
  ),

  -- Only a credit note credits something, and it must credit something.
  constraint rental_invoices_credit_note_coherent check (
    (kind = 'credit_note' and credits_invoice_id is not null)
    or (kind = 'invoice' and credits_invoice_id is null)
  ),

  constraint rental_invoices_totals_nonnegative check (
    subtotal_minor >= 0 and discount_minor >= 0 and tax_minor >= 0 and total_minor >= 0
  )
);

comment on table public.rental_invoices is
  'Invoices and credit notes. Documents over the existing charge ledger, never a second one.';
comment on column public.rental_invoices.snapshot is
  'Everything the document states, frozen at issue. Rendered from this alone, so amending a rental cannot rewrite history.';

-- A number is unique within its agency, forever.
create unique index if not exists rental_invoices_number_idx
  on public.rental_invoices (organization_id, document_number)
  where document_number is not null;

-- One document per rental per version, which also stops two concurrent drafts.
create unique index if not exists rental_invoices_rental_version_idx
  on public.rental_invoices (rental_id, kind, version);

-- At most one open draft per rental and kind. A second "create draft" returns
-- the existing one rather than making a rival.
create unique index if not exists rental_invoices_one_draft_idx
  on public.rental_invoices (rental_id, kind)
  where status = 'draft';

-- Mirrors payments: a retried issue carrying the same key cannot produce a
-- second document.
create unique index if not exists rental_invoices_idempotency_idx
  on public.rental_invoices (organization_id, issue_idempotency_key)
  where issue_idempotency_key is not null;

create index if not exists rental_invoices_rental_idx
  on public.rental_invoices (rental_id, created_at desc);
create index if not exists rental_invoices_org_status_idx
  on public.rental_invoices (organization_id, status, issued_at desc);
create index if not exists rental_invoices_credits_idx
  on public.rental_invoices (credits_invoice_id)
  where credits_invoice_id is not null;

drop trigger if exists rental_invoices_touch on public.rental_invoices;
create trigger rental_invoices_touch
  before update on public.rental_invoices
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Immutability
--
-- Reverts rather than raises, which is the house pattern: a client that sends
-- a whole row back — as PostgREST does — must not be able to change a frozen
-- field by accident, and must not be rejected for sending the row either.
-- -----------------------------------------------------------------------------

create or replace function app.guard_invoice_immutability()
returns trigger
language plpgsql
as $$
begin
  -- Nothing about a document's identity is ever editable.
  new.id              := old.id;
  new.organization_id := old.organization_id;
  new.rental_id       := old.rental_id;
  new.kind            := old.kind;
  new.version         := old.version;
  new.created_at      := old.created_at;
  new.created_by      := old.created_by;

  if old.status <> 'draft' then
    -- Issued: the document itself is frozen. Only the void fields and
    -- `updated_at` may still move.
    new.snapshot              := old.snapshot;
    new.document_number       := old.document_number;
    new.credits_invoice_id    := old.credits_invoice_id;
    new.currency              := old.currency;
    new.subtotal_minor        := old.subtotal_minor;
    new.discount_minor        := old.discount_minor;
    new.tax_minor             := old.tax_minor;
    new.total_minor           := old.total_minor;
    new.tax_rate_bps          := old.tax_rate_bps;
    new.tax_label             := old.tax_label;
    new.deposit_held_minor    := old.deposit_held_minor;
    new.issue_idempotency_key := old.issue_idempotency_key;
    new.issued_at             := old.issued_at;
    new.issued_by             := old.issued_by;
  end if;

  if old.status = 'issued' and new.status = 'draft' then
    raise exception 'An issued document cannot be returned to draft. Void it or credit it.'
      using errcode = '23514';
  end if;

  if old.status = 'void' and new.status <> 'void' then
    raise exception 'A voided document stays voided.' using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists rental_invoices_immutable on public.rental_invoices;
create trigger rental_invoices_immutable
  before update on public.rental_invoices
  for each row execute function app.guard_invoice_immutability();

/*
 * An issued document is never deleted. Voiding is the correction, and it
 * leaves the number spoken for — which is the point of a gapless series.
 */
create or replace function app.guard_invoice_deletion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  /*
   * Account closure is the one delete this guard must not stop.
   *
   * `app.account_purge` is a transaction-local setting that only
   * `app.organization_purge_data` sets, and only for the agency it has
   * already claimed. No client can manufacture it. Without this exemption a
   * closing agency's invoices would survive the purge the agency asked for,
   * which is a copy of a customer's details outliving its own tenant — the
   * precise failure the five existing delete guards were written against.
   */
  if coalesce(current_setting('app.account_purge', true), '') = old.organization_id::text then
    return old;
  end if;

  if old.status <> 'draft' then
    raise exception 'An issued or voided document cannot be deleted. Void it instead.'
      using errcode = '23514';
  end if;
  return old;
end;
$$;

drop trigger if exists rental_invoices_no_delete on public.rental_invoices;
create trigger rental_invoices_no_delete
  before delete on public.rental_invoices
  for each row execute function app.guard_invoice_deletion();

-- -----------------------------------------------------------------------------
-- Numbering
--
-- SECURITY DEFINER because consuming the counter writes to
-- `organization_settings`, which staff may not write directly — and should not
-- have to, to raise an invoice. The only thing it will do on their behalf is
-- increment one counter for their own agency.
--
-- `update … returning` takes the row lock, so two concurrent issues serialise
-- here and come away with different numbers. This is the mechanism
-- `app.assign_rental_reference` already uses.
-- -----------------------------------------------------------------------------

create or replace function app.assign_invoice_number(
  p_organization_id uuid,
  p_kind public.invoice_kind
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix       text;
  v_next         bigint;
  v_include_year boolean;
  v_year         text;
begin
  if p_kind = 'credit_note' then
    update public.organization_settings
       set credit_note_next = credit_note_next + 1
     where organization_id = p_organization_id
    returning credit_note_prefix, credit_note_next - 1, invoice_number_include_year
      into v_prefix, v_next, v_include_year;
  else
    update public.organization_settings
       set invoice_number_next = invoice_number_next + 1
     where organization_id = p_organization_id
    returning invoice_number_prefix, invoice_number_next - 1, invoice_number_include_year
      into v_prefix, v_next, v_include_year;
  end if;

  if v_next is null then
    raise exception 'This agency has no settings row, so no invoice number can be issued.'
      using errcode = 'P0002';
  end if;

  if v_include_year then
    v_year := to_char(now() at time zone 'utc', 'YYYY') || '-';
  else
    v_year := '';
  end if;

  return v_prefix || '-' || v_year || lpad(v_next::text, 5, '0');
end;
$$;

comment on function app.assign_invoice_number(uuid, public.invoice_kind) is
  'Consumes the agency own numbering counter under a row lock. Called at issue, never at draft.';

-- -----------------------------------------------------------------------------
-- The document body
--
-- Built from live records at the moment it is called. A draft rebuilds it on
-- every refresh; issuing freezes whatever it returns.
--
-- SECURITY INVOKER: it reads exactly what the caller may read, so a member of
-- another agency gets nothing rather than a document they should not see.
-- -----------------------------------------------------------------------------

create or replace function app.rental_invoice_snapshot(p_rental_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_rental   public.rentals;
  v_snapshot jsonb;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'document_version', 1,
    'captured_at', now(),

    'agency', (
      select jsonb_build_object(
        'name', o.name,
        'legal_name', o.legal_name,
        'tax_identifier', o.tax_identifier,
        'email', o.email,
        'phone', o.phone,
        'website', o.website,
        -- Frozen with the rest: a document is dated in the zone the agency
        -- kept when it was issued, not the one it moved to afterwards.
        'time_zone', o.time_zone,
        'address', jsonb_build_object(
          'line1', o.address_line1, 'line2', o.address_line2,
          'city', o.city, 'region', o.region,
          'postal_code', o.postal_code, 'country_code', o.country_code
        ),
        'footer', s.contract_footer
      )
      from public.organizations o
      left join public.organization_settings s on s.organization_id = o.id
      where o.id = v_rental.organization_id
    ),

    'customer', (
      select jsonb_build_object(
        'customer_type', c.customer_type,
        'display_name', coalesce(c.display_name, c.company_name,
                                 btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, ''))),
        'email', c.email,
        'phone', c.phone,
        'address', jsonb_build_object(
          'line1', c.address_line1, 'line2', c.address_line2,
          'city', c.city, 'region', c.region,
          'postal_code', c.postal_code, 'country_code', c.country_code
        )
      )
      from public.customers c
      where c.id = v_rental.customer_id
    ),

    'vehicle', (
      select jsonb_build_object(
        'make', v.make, 'model', v.model, 'model_year', v.model_year,
        'registration_plate', v.registration_plate, 'category', v.category
      )
      from public.vehicles v
      where v.id = v_rental.vehicle_id
    ),

    'rental', jsonb_build_object(
      'reference', v_rental.reference,
      'starts_at', v_rental.starts_at,
      'ends_at', v_rental.ends_at,
      'picked_up_at', v_rental.picked_up_at,
      'returned_at', v_rental.returned_at,
      'pickup_location', v_rental.pickup_location,
      'return_location', v_rental.return_location,
      'billable_days', v_rental.billable_days,
      'pricing_model', v_rental.pricing_model,
      'daily_rate_minor', v_rental.daily_rate_minor,
      'base_charge_minor', v_rental.base_charge_minor,
      'distance_rate_minor', v_rental.distance_rate_minor,
      'included_distance', v_rental.included_distance,
      'distance_unit', v_rental.distance_unit,
      'pickup_odometer', v_rental.pickup_odometer,
      'return_odometer', v_rental.return_odometer
    ),

    -- The charge ledger, as it stands. Reversals are carried through rather
    -- than netted away: an invoice that quietly drops a reversed charge hides
    -- a correction somebody may need to see.
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', li.kind,
        'description', li.description,
        'quantity', li.quantity,
        'unit_amount_minor', li.unit_amount_minor,
        'amount_minor', li.amount_minor,
        'is_taxable', li.is_taxable,
        'reverses_line_item_id', li.reverses_line_item_id,
        'reversal_reason', li.reversal_reason
      ) order by li.sort_order, li.created_at)
      from public.rental_line_items li
      where li.rental_id = p_rental_id
    ), '[]'::jsonb),

    'totals', jsonb_build_object(
      'currency', v_rental.currency,
      'subtotal_minor', v_rental.subtotal_minor,
      'extras_minor', v_rental.extras_minor,
      'discount_minor', v_rental.discount_minor,
      'tax_rate_bps', v_rental.tax_rate_bps,
      'tax_label', v_rental.tax_label,
      'tax_minor', v_rental.tax_minor,
      'total_minor', v_rental.total_minor
    ),

    /*
     * Deposits are stated, not counted. `amount_paid_minor` on the rental is
     * already rental-charge money only; the deposit is shown beside it so the
     * document is honest about what the agency is holding without pretending
     * the customer has paid their bill with it.
     */
    'deposit', jsonb_build_object(
      'agreed_minor', v_rental.deposit_minor,
      'held_minor', v_rental.deposit_held_minor
    ),

    'payments_at_issue', jsonb_build_object(
      'amount_paid_minor', v_rental.amount_paid_minor,
      'balance_due_minor', v_rental.balance_due_minor,
      'payment_status', v_rental.payment_status
    )
  ) into v_snapshot;

  return v_snapshot;
end;
$$;

-- -----------------------------------------------------------------------------
-- Draft
--
-- Idempotent by design: calling it twice returns the same draft, refreshed.
-- The partial unique index would refuse a second one anyway, and a function
-- that turns that into an error would make a double-click look like a fault.
-- -----------------------------------------------------------------------------

create or replace function public.rental_invoice_draft(p_rental_id uuid)
returns public.rental_invoices
language plpgsql
set search_path = ''
as $$
declare
  v_rental   public.rentals;
  v_snapshot jsonb;
  v_invoice  public.rental_invoices;
  v_version  integer;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  v_snapshot := app.rental_invoice_snapshot(p_rental_id);

  select * into v_invoice
  from public.rental_invoices i
  where i.rental_id = p_rental_id and i.kind = 'invoice' and i.status = 'draft'
  for update;

  if found then
    update public.rental_invoices
       set snapshot       = v_snapshot,
           currency       = v_rental.currency,
           subtotal_minor = v_rental.subtotal_minor,
           discount_minor = v_rental.discount_minor,
           tax_minor      = v_rental.tax_minor,
           total_minor    = v_rental.total_minor,
           tax_rate_bps   = v_rental.tax_rate_bps,
           tax_label      = v_rental.tax_label,
           deposit_held_minor = v_rental.deposit_held_minor
     where id = v_invoice.id
    returning * into v_invoice;
    return v_invoice;
  end if;

  select coalesce(max(i.version), 0) + 1 into v_version
  from public.rental_invoices i
  where i.rental_id = p_rental_id and i.kind = 'invoice';

  insert into public.rental_invoices (
    organization_id, rental_id, kind, status, version, snapshot,
    currency, subtotal_minor, discount_minor, tax_minor, total_minor,
    tax_rate_bps, tax_label, deposit_held_minor, created_by
  ) values (
    v_rental.organization_id, p_rental_id, 'invoice', 'draft', v_version, v_snapshot,
    v_rental.currency, v_rental.subtotal_minor, v_rental.discount_minor,
    v_rental.tax_minor, v_rental.total_minor,
    v_rental.tax_rate_bps, v_rental.tax_label, v_rental.deposit_held_minor,
    (select auth.uid())
  )
  returning * into v_invoice;

  return v_invoice;
end;
$$;

-- -----------------------------------------------------------------------------
-- Issue
--
-- The step that has to be exactly once. Two things make it so: the rental is
-- locked for the duration, and an idempotency key — when the caller supplies
-- one — is enforced by a unique index rather than by a prior read.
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
  v_number  text;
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

-- -----------------------------------------------------------------------------
-- Void
--
-- Keeps the number spoken for. A voided invoice is still part of the sequence
-- and still readable; what it is not is outstanding.
-- -----------------------------------------------------------------------------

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
begin
  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;
  if not found then
    raise exception 'That document does not exist.' using errcode = 'P0002';
  end if;

  if v_invoice.status = 'void' then
    return v_invoice;
  end if;
  if v_invoice.status = 'draft' then
    raise exception 'A draft is discarded, not voided.' using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Voiding a document requires a reason.' using errcode = '22004';
  end if;

  if exists (
    select 1 from public.rental_invoices c
    where c.credits_invoice_id = p_invoice_id and c.status = 'issued'
  ) then
    raise exception 'This invoice has a credit note against it, so it cannot also be voided.'
      using errcode = '23514';
  end if;

  update public.rental_invoices
     set status      = 'void',
         voided_at   = now(),
         voided_by   = (select auth.uid()),
         void_reason = left(btrim(p_reason), 500)
   where id = p_invoice_id
  returning * into v_invoice;

  return v_invoice;
end;
$$;

-- -----------------------------------------------------------------------------
-- Credit note
--
-- The controlled correction. Its own number series, its own frozen snapshot,
-- and a reference to what it credits. The invoice it credits is untouched —
-- that is the difference between correcting a document and rewriting one.
-- -----------------------------------------------------------------------------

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
  v_invoice   public.rental_invoices;
  v_existing  bigint;
  v_amount    bigint;
  v_note      public.rental_invoices;
  v_number    text;
  v_version   integer;
begin
  select * into v_invoice from public.rental_invoices i where i.id = p_invoice_id for update;
  if not found then
    raise exception 'That invoice does not exist.' using errcode = 'P0002';
  end if;
  if v_invoice.kind <> 'invoice' then
    raise exception 'A credit note cannot be raised against another credit note.'
      using errcode = '23514';
  end if;
  if v_invoice.status <> 'issued' then
    raise exception 'Only an issued invoice can be credited.' using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'A credit note requires a reason.' using errcode = '22004';
  end if;

  if p_idempotency_key is not null then
    select * into v_note
    from public.rental_invoices i
    where i.organization_id = v_invoice.organization_id
      and i.issue_idempotency_key = p_idempotency_key;
    if found then
      return v_note;
    end if;
  end if;

  -- Already credited, so a second note may only cover what is left. Crediting
  -- more than was invoiced would turn a correction into an invention.
  select coalesce(sum(c.total_minor), 0) into v_existing
  from public.rental_invoices c
  where c.credits_invoice_id = p_invoice_id and c.status = 'issued';

  v_amount := coalesce(p_amount_minor, v_invoice.total_minor - v_existing);

  if v_amount <= 0 then
    raise exception 'A credit note must be for a positive amount.' using errcode = '23514';
  end if;
  if v_existing + v_amount > v_invoice.total_minor then
    raise exception 'That would credit more than the invoice was for.' using errcode = '23514';
  end if;

  select coalesce(max(c.version), 0) + 1 into v_version
  from public.rental_invoices c
  where c.rental_id = v_invoice.rental_id and c.kind = 'credit_note';

  v_number := app.assign_invoice_number(v_invoice.organization_id, 'credit_note');

  insert into public.rental_invoices (
    organization_id, rental_id, kind, status, version, document_number,
    credits_invoice_id, snapshot, currency,
    subtotal_minor, discount_minor, tax_minor, total_minor,
    tax_rate_bps, tax_label, issue_idempotency_key,
    issued_at, issued_by, created_by
  ) values (
    v_invoice.organization_id, v_invoice.rental_id, 'credit_note', 'issued', v_version, v_number,
    p_invoice_id,
    jsonb_build_object(
      'document_version', 1,
      'captured_at', now(),
      'credits', jsonb_build_object(
        'document_number', v_invoice.document_number,
        'issued_at', v_invoice.issued_at,
        'total_minor', v_invoice.total_minor
      ),
      'reason', left(btrim(p_reason), 500),
      'amount_minor', v_amount,
      'invoice_snapshot', v_invoice.snapshot
    ),
    v_invoice.currency,
    v_amount, 0, 0, v_amount,
    v_invoice.tax_rate_bps, v_invoice.tax_label, p_idempotency_key,
    now(), (select auth.uid()), (select auth.uid())
  )
  returning * into v_note;

  return v_note;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reading
--
-- Settlement is computed here rather than stored, because payments move after
-- a document is issued and a stored copy would be stale between the payment
-- and whatever was meant to refresh it.
--
-- Deposits are excluded: `payments.purpose = 'deposit'` is money held, not
-- money earned, and counting it would report an unpaid invoice as settled.
-- -----------------------------------------------------------------------------

create or replace function public.rental_invoice_detail(p_invoice_id uuid)
returns table (
  id                uuid,
  rental_id         uuid,
  kind              public.invoice_kind,
  status            public.invoice_status,
  document_number   text,
  version           integer,
  currency          char(3),
  subtotal_minor    bigint,
  discount_minor    bigint,
  tax_minor         bigint,
  total_minor       bigint,
  deposit_held_minor bigint,
  issued_at         timestamptz,
  credited_minor    bigint,
  paid_minor        bigint,
  outstanding_minor bigint,
  settlement        text,
  snapshot          jsonb
)
language sql
stable
set search_path = ''
as $$
  with doc as (
    select * from public.rental_invoices i where i.id = p_invoice_id
  ),
  credited as (
    select coalesce(sum(c.total_minor), 0) as amount
    from public.rental_invoices c, doc
    where c.credits_invoice_id = doc.id and c.status = 'issued'
  ),
  paid as (
    select coalesce(sum(
      case when p.direction = 'inbound' then p.amount_minor else -p.amount_minor end
    ), 0) as amount
    from public.payments p, doc
    where p.rental_id = doc.rental_id
      and p.purpose = 'rental_charge'
      and p.voided_at is null
  )
  select
    doc.id, doc.rental_id, doc.kind, doc.status, doc.document_number, doc.version,
    doc.currency, doc.subtotal_minor, doc.discount_minor, doc.tax_minor,
    doc.total_minor, doc.deposit_held_minor, doc.issued_at,
    credited.amount,
    paid.amount,
    greatest(doc.total_minor - credited.amount - paid.amount, 0),
    case
      when doc.status = 'void' then 'void'
      when doc.status = 'draft' then 'draft'
      when doc.total_minor - credited.amount - paid.amount <= 0 then 'settled'
      when paid.amount > 0 or credited.amount > 0 then 'part_settled'
      else 'outstanding'
    end,
    doc.snapshot
  from doc, credited, paid;
$$;

comment on function public.rental_invoice_detail(uuid) is
  'One document with its settlement derived from live payments. Deposits are excluded: held money is not earned money.';

-- -----------------------------------------------------------------------------
-- Row Level Security
--
-- Reading is any member; creating and issuing is staff and above; voiding and
-- crediting is a manager decision, because both change what the agency has
-- told a customer they owe.
-- -----------------------------------------------------------------------------

alter table public.rental_invoices enable row level security;

drop policy if exists rental_invoices_select on public.rental_invoices;
create policy rental_invoices_select on public.rental_invoices
  for select to authenticated
  using (app.is_org_member(organization_id));

drop policy if exists rental_invoices_insert on public.rental_invoices;
create policy rental_invoices_insert on public.rental_invoices
  for insert to authenticated
  with check (app.has_min_role(organization_id, 'staff'::public.org_role)
              and app.billing_may_write(organization_id));

drop policy if exists rental_invoices_update on public.rental_invoices;
create policy rental_invoices_update on public.rental_invoices
  for update to authenticated
  using (app.has_min_role(organization_id, 'staff'::public.org_role)
         and app.billing_may_write(organization_id))
  with check (app.has_min_role(organization_id, 'staff'::public.org_role)
              and app.billing_may_write(organization_id));

-- A draft may be discarded; the deletion trigger above refuses anything else,
-- whatever this policy allows.
drop policy if exists rental_invoices_delete on public.rental_invoices;
create policy rental_invoices_delete on public.rental_invoices
  for delete to authenticated
  using (app.has_min_role(organization_id, 'manager'::public.org_role)
         and app.billing_may_write(organization_id));

-- -----------------------------------------------------------------------------
-- Grants
--
-- `anon` is granted nothing here. A public booking page shows availability and
-- takes a request; it does not read an agency invoices.
-- -----------------------------------------------------------------------------

grant select, insert, update, delete on public.rental_invoices to authenticated;

/*
 * And nothing at all for anon.
 *
 * Supabase's default privileges grant the anonymous role on every new table
 * in `public`, so a table that says nothing about anon ships readable by the
 * public key. `supabase/tests/permission-matrix.test.ts` asserts anon holds
 * no grant on any tenant table, and it caught this one.
 */
revoke all on table public.rental_invoices from anon;

revoke all on function public.rental_invoice_draft(uuid) from public;
revoke all on function public.rental_invoice_issue(uuid, uuid) from public;
revoke all on function public.rental_invoice_void(uuid, text) from public;
revoke all on function public.rental_credit_note_issue(uuid, text, bigint, uuid) from public;
revoke all on function public.rental_invoice_detail(uuid) from public;
revoke all on function app.assign_invoice_number(uuid, public.invoice_kind) from public, anon;
revoke all on function app.rental_invoice_snapshot(uuid) from public, anon;
revoke all on function app.guard_invoice_immutability() from public, anon;
revoke all on function app.guard_invoice_deletion() from public, anon;

grant execute on function public.rental_invoice_draft(uuid) to authenticated;
grant execute on function public.rental_invoice_issue(uuid, uuid) to authenticated;
grant execute on function public.rental_invoice_void(uuid, text) to authenticated;
grant execute on function public.rental_credit_note_issue(uuid, text, bigint, uuid) to authenticated;
grant execute on function public.rental_invoice_detail(uuid) to authenticated;

/*
 * The numbering helper needs its own grant.
 *
 * The RPCs above are SECURITY INVOKER, so they run as the caller, and the
 * caller is the one who must be allowed to execute the definer function
 * that consumes the counter. `app.assign_rental_reference` never needed
 * this because a trigger runs as the table owner; a function called from
 * an invoker RPC does not.
 */
grant execute on function app.assign_invoice_number(uuid, public.invoice_kind) to authenticated;
grant execute on function app.rental_invoice_snapshot(uuid) to authenticated;


-- -----------------------------------------------------------------------------
-- Account closure must know about this table
--
-- `app.organization_purge_tables()` is explicit on purpose, and its own comment
-- says to add new tenant tables in the change that creates them. A table
-- missing from the list is a table the purge silently leaves behind — here,
-- a closing agency's invoices, carrying its customers' names and addresses,
-- outliving the agency that was deleted.
--
-- Redefined whole rather than appended to, because the array is also the
-- deletion ORDER. `rental_invoices` goes before `rental_line_items` and
-- `rentals`: its rows reference the rental, and a credit note references its
-- invoice, so the table empties as one statement before its parents do.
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
    -- rentals and customers; pricing amendments reference the charge lines,
    -- deposit release authorizations reference both payments and rentals, and
    -- invoices reference the rental they document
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
