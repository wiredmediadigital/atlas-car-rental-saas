-- =============================================================================
-- WP5 Security Deposit Management — applying a deposit, and releasing one
--
-- WHAT ALREADY WORKED, AND IS NOT CHANGED HERE
--
-- Deposits stopped being revenue on 2026-08-15. public.payments.purpose
-- separates 'deposit' from 'rental_charge', rentals.deposit_held_minor is
-- recomputed by trigger as a FULL AGGREGATE over non-voided deposit payments,
-- public.rental_record_payment takes the rental `for update` before refusing an
-- over-refund, and payments are voided rather than deleted. None of that is
-- touched. This migration adds the one operation that was missing and the
-- figures needed to report on it.
--
-- THE MISSING OPERATION
--
-- There was no way to APPLY a held deposit against a legitimate charge. The
-- desk could refund the deposit and separately take a payment, which is two
-- external cash movements that never happened, or raise a charge and leave it
-- unpaid. Neither says what occurred: money the agency was already holding
-- became the agency's, in settlement of a charge.
--
-- HOW IT IS MODELLED
--
-- One transaction, two linked payment rows:
--
--   * an OUTBOUND 'deposit' payment  -> reduces deposit_held_minor
--   * an INBOUND 'rental_charge' payment -> settles the charge
--
-- Both carry the same deposit_transfer_id. Every existing aggregate therefore
-- stays correct BY CONSTRUCTION rather than by a special case added to each
-- one -- which matters, because `payments` is consumed by the rental read
-- models, the dashboard, the period reports, the customer ledger and the
-- exports, and the first place somebody forgot would silently disagree with
-- the money.
--
-- The charge line itself is never touched, so its tax treatment is unchanged.
-- Settling a charge with deposit money rather than card money is not a taxable
-- event, and nothing here re-applies tax.
--
-- WHY A TRANSFER IS NOT A CASH MOVEMENT
--
-- The pair is an INTERNAL transfer. No money entered or left the agency: it
-- arrived when the deposit was collected. So deposit_transfer_id is also the
-- marker that lets the period reports, the method totals and a future WP7
-- reconciliation tell an internal transfer from an external payment. The
-- outbound leg is NOT a customer refund and must never be reported as one.
--
-- COUNTERFEIT PROTECTION
--
-- deposit_transfer_id is refused to every writer that is not the table owner,
-- so an ordinary client insert cannot dress a payment up as half of a
-- deduction. Same shape as the rental lifecycle guard: SECURITY INVOKER, so
-- current_user names the real writer.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The link between the two halves of a deduction
-- -----------------------------------------------------------------------------

alter table public.payments
  add column if not exists deposit_transfer_id uuid;

comment on column public.payments.deposit_transfer_id is
  'Set on BOTH halves of a deposit deduction: the outbound deposit leg and the inbound rental_charge leg. Non-null means this row is an internal transfer, not external cash -- it must never be counted as cash received, as a customer refund, or in payment-method totals. Writable only by the authorized function.';

create index if not exists payments_deposit_transfer_idx
  on public.payments (deposit_transfer_id)
  where deposit_transfer_id is not null;

-- The charge a deduction settles. Nullable: every other payment has none.
alter table public.payments
  add column if not exists settles_line_item_id uuid;

comment on column public.payments.settles_line_item_id is
  'The charge line this payment settles, recorded only for a deposit deduction so the association is durable and auditable. Writable only by the authorized function.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payments_settles_line_item_fkey'
  ) then
    alter table public.payments
      add constraint payments_settles_line_item_fkey
      foreign key (settles_line_item_id, organization_id)
      references public.rental_line_items (id, organization_id)
      on delete restrict;
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. A client cannot counterfeit half a deduction
-- -----------------------------------------------------------------------------

create or replace function app.guard_payment_transfer_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner text;
begin
  select pg_catalog.pg_get_userbyid(c.relowner) into v_owner
    from pg_catalog.pg_class c
   where c.oid = 'public.payments'::regclass;

  -- The authorized function runs as the table owner. Everyone else is a client.
  if current_user = v_owner then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.deposit_transfer_id is not null or new.settles_line_item_id is not null then
      raise exception
        'A deposit deduction is recorded by applying the deposit, not by writing a payment.'
        using errcode = '42501',
              hint = 'Use public.rental_apply_deposit.';
    end if;
    return new;
  end if;

  if new.deposit_transfer_id is distinct from old.deposit_transfer_id
     or new.settles_line_item_id is distinct from old.settles_line_item_id then
    raise exception
      'The deduction a payment belongs to is set by the action that created it, not by editing the record.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function app.guard_payment_transfer_columns() is
  'Refuses a client write to the deposit-deduction link columns. SECURITY INVOKER on purpose: current_user has to name the real writer.';

revoke all on function app.guard_payment_transfer_columns() from public, anon, authenticated;

drop trigger if exists payments_guard_transfer_columns on public.payments;
create trigger payments_guard_transfer_columns
  before insert or update on public.payments
  for each row
  execute function app.guard_payment_transfer_columns();

-- -----------------------------------------------------------------------------
-- 3. Neither half of a deduction can be voided on its own
--
-- Voiding one leg would leave the held deposit and the settled charge
-- disagreeing: the money would have come off the deposit without settling
-- anything, or settled a charge without coming off the deposit. Both legs go
-- together or neither does.
-- -----------------------------------------------------------------------------

create or replace function app.guard_deposit_transfer_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partner_voided boolean;
begin
  if new.deposit_transfer_id is null then
    return new;
  end if;
  if new.voided_at is not distinct from old.voided_at then
    return new;
  end if;

  -- app.deposit_transfer_void is set by the authorized reversal while it voids
  -- both legs in one transaction.
  if coalesce(current_setting('app.deposit_transfer_void', true), '') = new.deposit_transfer_id::text then
    return new;
  end if;

  select bool_and(p.voided_at is not null) into v_partner_voided
    from public.payments p
   where p.deposit_transfer_id = new.deposit_transfer_id
     and p.id <> new.id;

  if coalesce(v_partner_voided, true) then
    return new;
  end if;

  raise exception
    'A deposit deduction is reversed as a whole, not one side at a time.'
    using errcode = '23514',
          hint = 'Use public.rental_reverse_deposit_application.';
end;
$$;

revoke all on function app.guard_deposit_transfer_void() from public, anon, authenticated;

drop trigger if exists payments_guard_transfer_void on public.payments;
create trigger payments_guard_transfer_void
  before update on public.payments
  for each row
  execute function app.guard_deposit_transfer_void();

-- -----------------------------------------------------------------------------
-- 4. Refund authorizations — authorizing is not paying
--
-- An outbound deposit payment asserts money has left. Authorizing a release
-- does not. They are different facts and are recorded as different rows, so an
-- authorized-but-unpaid refund can never report as completed.
--
-- An open authorization RESERVES funds: they cannot also be deducted or
-- refunded through another route while it stands.
-- -----------------------------------------------------------------------------

create table if not exists public.rental_deposit_releases (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rental_id       uuid not null,
  amount_minor    bigint not null check (amount_minor > 0),
  currency        public.currency_code not null,
  reason          text check (reason is null or char_length(reason) <= 500),

  authorized_at   timestamptz not null default now(),
  authorized_by   uuid references auth.users (id) on delete set null,

  -- Exactly one of these ends the authorization.
  settled_payment_id uuid references public.payments (id) on delete set null,
  settled_at         timestamptz,
  cancelled_at       timestamptz,
  cancelled_by       uuid references auth.users (id) on delete set null,
  cancel_reason      text check (cancel_reason is null or char_length(cancel_reason) <= 500),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rental_deposit_releases_rental_fkey
    foreign key (rental_id, organization_id)
    references public.rentals (id, organization_id)
    on delete cascade,

  constraint rental_deposit_releases_one_outcome
    check (not (settled_at is not null and cancelled_at is not null))
);

comment on table public.rental_deposit_releases is
  'Authorization to return deposit money to a customer. An open row reserves funds; it is NOT a refund. The refund itself is an outbound deposit payment, linked back here when it is recorded.';

create index if not exists rental_deposit_releases_open_idx
  on public.rental_deposit_releases (rental_id)
  where settled_at is null and cancelled_at is null;

alter table public.rental_deposit_releases enable row level security;

drop policy if exists rental_deposit_releases_select on public.rental_deposit_releases;
create policy rental_deposit_releases_select on public.rental_deposit_releases
  for select to authenticated
  using (app.is_org_member(organization_id));

-- No client insert, update or delete: the authorized functions do it all.
revoke all on table public.rental_deposit_releases from anon;
grant select on table public.rental_deposit_releases to authenticated;

-- -----------------------------------------------------------------------------
-- 5. The authoritative deposit position
--
-- One calculation, in the database, derived from the payment rows. Nothing is
-- stored that could drift from them, and the frontend reads this rather than
-- recomputing.
-- -----------------------------------------------------------------------------

create or replace function app.rental_deposit_position(p_rental_id uuid)
returns table (
  required_minor        bigint,
  collected_minor       bigint,
  applied_minor         bigint,
  refunded_minor        bigint,
  held_minor            bigint,
  outstanding_minor     bigint,
  release_pending_minor bigint,
  available_minor       bigint,
  settlement            text
)
language sql
stable
security definer
set search_path = ''
as $$
  with r as (
    select id, organization_id, deposit_minor, deposit_held_minor, status
      from public.rentals where id = p_rental_id
  ),
  flows as (
    select
      -- Gross collected: external money in. A transfer is never a collection.
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'inbound'
          and p.deposit_transfer_id is null), 0)::bigint as collected,
      -- Applied: the outbound leg of a deduction. NOT a customer refund.
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'outbound'
          and p.deposit_transfer_id is not null), 0)::bigint as applied,
      -- Refunded: external money out, and only that.
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'outbound'
          and p.deposit_transfer_id is null), 0)::bigint as refunded
    from public.payments p, r
    where p.rental_id = r.id and p.voided_at is null
  ),
  pending as (
    select coalesce(sum(d.amount_minor), 0)::bigint as reserved
      from public.rental_deposit_releases d, r
     where d.rental_id = r.id and d.settled_at is null and d.cancelled_at is null
  )
  select
    r.deposit_minor::bigint,
    flows.collected,
    flows.applied,
    flows.refunded,
    r.deposit_held_minor::bigint,
    -- Outstanding is measured against what was EVER collected, never against
    -- what remains held. Applying or refunding a deposit on purpose must not
    -- make the system ask for it again.
    greatest(r.deposit_minor - flows.collected, 0)::bigint,
    pending.reserved,
    greatest(r.deposit_held_minor - pending.reserved, 0)::bigint,
    case
      when r.deposit_minor = 0 and flows.collected = 0           then 'not_required'
      when flows.collected = 0                                   then 'not_collected'
      when flows.collected < r.deposit_minor
           and r.deposit_held_minor > 0                          then 'partially_collected'
      when r.deposit_held_minor = 0 and flows.applied > 0
           and flows.refunded > 0                                then 'settled'
      when r.deposit_held_minor = 0 and flows.applied > 0        then 'fully_applied'
      when r.deposit_held_minor = 0 and flows.refunded > 0       then 'fully_refunded'
      when r.deposit_held_minor = 0                              then 'settled'
      when pending.reserved > 0                                  then 'release_pending'
      when flows.applied > 0 and flows.refunded > 0              then 'partially_settled'
      when flows.applied > 0                                     then 'partially_applied'
      when flows.refunded > 0                                    then 'partially_refunded'
      else 'held'
    end::text
  from r, flows, pending;
$$;

comment on function app.rental_deposit_position(uuid) is
  'The authoritative deposit figures for one rental, derived from payment rows. Settlement is derived, never stored, so it cannot drift from the money it describes.';

revoke all on function app.rental_deposit_position(uuid) from public, anon;
grant execute on function app.rental_deposit_position(uuid) to authenticated, service_role;
