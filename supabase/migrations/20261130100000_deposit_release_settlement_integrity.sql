-- =============================================================================
-- WP5 — an authorized refund has to be fulfilled, not merely paid around
--
-- WHAT OWNER ACCEPTANCE SCENARIO 6 FOUND, AND WHAT THE DATA SHOWED
--
-- On RNT-2026-00008: $200 collected, $150 applied to charges, $50 held, and a
-- $50 release authorized. The desk pressed "Record refund", entered $50, and
-- the result was a deposit reported as SETTLED while the authorization still
-- read "Awaiting payment" -- the interface asserting both at once.
--
-- Read-only inspection of the hosted records found the cause, and most of it
-- is here in the database rather than in the browser.
--
--   1. The refund payment carries no link to the authorization. The interface
--      called rental_record_payment, the ordinary refund path, so the
--      authorization was never fulfilled. That is the frontend's fault and is
--      corrected there.
--
--   2. THE ORDINARY REFUND PATH LET IT HAPPEN. rental_record_payment refuses
--      an outbound deposit payment larger than deposit_held_minor and knows
--      nothing about public.rental_deposit_releases. Held was $50 and $50 was
--      already reserved, so AVAILABLE was zero -- and the refund was allowed
--      anyway. Reserved funds were consumed by an unrelated refund, which is
--      exactly what the reservation exists to prevent.
--
--   3. THE SETTLEMENT DERIVATION CALLED IT SETTLED. Its `deposit_held_minor = 0`
--      branches are tested BEFORE `pending.reserved > 0`, so once held reaches
--      zero the release_pending branch is unreachable. A deposit with an
--      unfulfilled authorization outstanding reported as settled.
--
-- Defects 2 and 3 are what let a frontend mistake become a financial
-- contradiction instead of a refusal. A guard that only the caller remembers
-- to respect is not a guard -- which is why the reservation is enforced here
-- by a TRIGGER on public.payments rather than by another `if` inside
-- rental_record_payment. public.payments carries payments_insert, an RLS
-- policy that lets any signed-in staff member INSERT a payment row directly;
-- a check living only inside the RPC would leave that route open, and the RPC
-- is not the only way a refund row gets written.
--
-- Reviewing the neighbouring paths against the same question turned up two
-- more holes of the same kind, both closed here:
--
--   4. rental_settle_deposit_release read the authorization row WITHOUT a lock
--      and never re-read it after taking the rental lock. Two settlements of
--      one authorization arriving together both saw settled_at null, and the
--      loser went on to write a SECOND refund. Section 3 fixes the read.
--
--   5. Voiding the refund that fulfilled an authorization left the
--      authorization still reading "paid", pointing at a payment now marked as
--      never having happened, with the money back in the held balance and free
--      to be spent again. Section 4 reopens the authorization instead, which
--      is what voiding that payment actually means.
--
--   6. The held-balance ceiling itself was only ever enforced inside
--      rental_record_payment, which the payments_insert policy lets a client
--      go around. Driven from two sessions at once against the schema as it
--      stands today, two direct INSERTs returned 40000 of a 20000 deposit.
--      The trigger in Section 1 measures every refund, by whatever route, so
--      that ceiling now holds everywhere rather than only where it is asked.
--
-- WHAT THIS MIGRATION DOES NOT DO
--
-- It does not touch the existing records on RNT-2026-00008. They are
-- reproduction evidence and the owner has not authorized repairing them. After
-- this migration that rental reports `release_pending` rather than `settled`,
-- which is the truth about it: $50 was returned to the customer and a $50
-- authorization is still open. The recovery procedure is set out in the
-- remediation report and is separately authorized.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. Reserved deposit funds cannot be spent by an ordinary refund
--
-- On public.payments, not inside one function, because there is more than one
-- way a payment row gets written:
--
--   public.rental_record_payment   SECURITY INVOKER, the desk's refund route
--   a direct INSERT by a client    permitted by the payments_insert policy to
--                                  any member holding the staff role
--   service_role                   bypasses RLS entirely
--
-- SECURITY INVOKER on purpose: current_user has to name the real writer, the
-- same reasoning as app.guard_payment_transfer_columns. The authorized
-- SECURITY DEFINER functions run as the table owner and are exempt --
-- rental_settle_deposit_release is precisely the route that is SUPPOSED to
-- spend reserved funds, since it fulfils the authorization that reserved them,
-- and rental_apply_deposit measures itself against the same availability
-- figure before it writes either leg.
--
-- The figures come from app.rental_deposit_position, which is SECURITY
-- DEFINER. That matters: read as the invoker, a release row hidden by RLS
-- would compute a reserve of zero and the guard would wave the refund
-- through. A guard must not be able to fail open because the writer cannot see
-- what it is being checked against.
-- -----------------------------------------------------------------------------

create or replace function app.guard_deposit_refund_reserved()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner    text;
  v_position record;
begin
  if new.purpose <> 'deposit' or new.direction <> 'outbound' then
    return new;
  end if;

  -- The outbound leg of a deduction is an internal transfer, not a refund, and
  -- rental_apply_deposit has already measured it against available funds.
  if new.deposit_transfer_id is not null then
    return new;
  end if;

  select pg_catalog.pg_get_userbyid(c.relowner) into v_owner
    from pg_catalog.pg_class c
   where c.oid = 'public.payments'::regclass;

  if current_user = v_owner then
    return new;
  end if;

  /*
   * The same locking boundary as the payment itself.
   *
   * public.rental_record_payment already holds this lock, so this is a no-op
   * on that path. A direct INSERT holds nothing, and two of those arriving
   * together would each read a reserve the other was about to commit. Taking
   * the rental row here puts every writer of a deposit refund behind one
   * lock, which is the only thing that makes the check below mean anything
   * under concurrency.
   *
   * Every authorized function takes this same lock first and none of them take
   * it second, so the order is uniform and there is no cycle to deadlock on.
   */
  perform 1 from public.rentals where id = new.rental_id for update;

  select * into v_position from app.rental_deposit_position(new.rental_id);

  if new.amount_minor > v_position.available_minor then
    /*
     * Two refusals, because they are two different problems with two
     * different answers. Money committed to an authorization is refused with
     * the route that IS allowed; money that simply is not there is refused in
     * the sentence the held-balance check has always used.
     *
     * The second one is not redundant with rental_record_payment's own check.
     * The control run proved it: without this trigger, two direct INSERTs
     * refunded 40000 of a 20000 deposit, because the held-balance test lives
     * inside a function the payments_insert policy lets a client go around.
     */
    if v_position.release_pending_minor > 0 then
      raise exception
        'Only % of the deposit is available to refund; % is already authorized for release.',
        v_position.available_minor, v_position.release_pending_minor
        using errcode = '23514',
              hint = 'Record the payment against that authorization instead of refunding separately.';
    end if;

    raise exception
      'Only % is held as a deposit on this contract.', v_position.held_minor
      using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function app.guard_deposit_refund_reserved() is
  'Refuses an ordinary deposit refund that would spend funds an open release authorization has reserved. SECURITY INVOKER so current_user names the real writer; the authorized SECURITY DEFINER functions run as the table owner and are exempt.';

revoke all on function app.guard_deposit_refund_reserved() from public, anon, authenticated;

drop trigger if exists payments_guard_deposit_refund_reserved on public.payments;
create trigger payments_guard_deposit_refund_reserved
  before insert on public.payments
  for each row
  execute function app.guard_deposit_refund_reserved();

-- -----------------------------------------------------------------------------
-- 2. An open authorization means the deposit is not settled
--
-- The reserved check is moved ahead of every `held = 0` branch. A deposit with
-- money promised to a customer and not yet paid is not finished, whatever the
-- held balance says.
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
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'inbound'
          and p.deposit_transfer_id is null), 0)::bigint as collected,
      coalesce(sum(p.amount_minor) filter (
        where p.purpose = 'deposit' and p.direction = 'outbound'
          and p.deposit_transfer_id is not null), 0)::bigint as applied,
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
    greatest(r.deposit_minor - flows.collected, 0)::bigint,
    pending.reserved,
    greatest(r.deposit_held_minor - pending.reserved, 0)::bigint,
    case
      when r.deposit_minor = 0 and flows.collected = 0           then 'not_required'
      when flows.collected = 0                                   then 'not_collected'
      -- An authorization that has not been paid comes FIRST. Money promised to
      -- a customer and not yet returned is not a settled deposit, whatever the
      -- held balance has been reduced to. Putting this after the `held = 0`
      -- branches is what let a deposit report as settled with a release still
      -- awaiting payment.
      when pending.reserved > 0                                  then 'release_pending'
      when flows.collected < r.deposit_minor
           and r.deposit_held_minor > 0                          then 'partially_collected'
      when r.deposit_held_minor = 0 and flows.applied > 0
           and flows.refunded > 0                                then 'settled'
      when r.deposit_held_minor = 0 and flows.applied > 0        then 'fully_applied'
      when r.deposit_held_minor = 0 and flows.refunded > 0       then 'fully_refunded'
      when r.deposit_held_minor = 0                              then 'settled'
      when flows.applied > 0 and flows.refunded > 0              then 'partially_settled'
      when flows.applied > 0                                     then 'partially_applied'
      when flows.refunded > 0                                    then 'partially_refunded'
      else 'held'
    end::text
  from r, flows, pending;
$$;

comment on function app.rental_deposit_position(uuid) is
  'The authoritative deposit figures for one rental, derived from payment rows. An unpaid release authorization reports release_pending regardless of the held balance: money promised and not returned is not a settled deposit. Settlement is derived, never stored.';

revoke all on function app.rental_deposit_position(uuid) from public, anon;
grant execute on function app.rental_deposit_position(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. One authorization is paid once
--
-- Both functions read the authorization, then took the rental lock, then acted
-- on what they had read BEFORE the lock. Under READ COMMITTED that is a
-- time-of-check-to-time-of-use gap wide enough for a second refund: two
-- settlements of one authorization arriving together both saw settled_at null,
-- one committed, and the other wrote its own payment row against a reading
-- that had already stopped being true.
--
-- The row is re-read FOR UPDATE after the rental lock, so the loser blocks and
-- then sees the winner's work. Rental first, then the authorization, in both
-- functions: the same order every other path takes.
--
-- Rewritten in full rather than patched, so what runs is what this file says.
-- -----------------------------------------------------------------------------

create or replace function public.rental_settle_deposit_release(
  p_release_id uuid,
  p_method public.payment_method default 'cash',
  p_paid_at timestamptz default null,
  p_reference text default null,
  p_idempotency_key uuid default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row     public.rental_deposit_releases;
  v_rental  public.rentals;
  v_payment public.payments;
begin
  select * into v_row from public.rental_deposit_releases where id = p_release_id;
  if v_row.id is null then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_row.rental_id for update;

  -- Re-read under the lock. The copy above was only to find the rental.
  select * into v_row
    from public.rental_deposit_releases where id = p_release_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if v_row.settled_at is not null then
    raise exception 'That release has already been paid.' using errcode = '23514';
  end if;
  if v_row.cancelled_at is not null then
    raise exception 'That release was cancelled.' using errcode = '23514';
  end if;

  /*
   * The authorization reserved these funds, so they are excluded from
   * available_minor. The refund itself must be measured against the HELD
   * balance, which still includes them -- otherwise the reservation would
   * block the very payment it exists to authorize.
   */
  if v_row.amount_minor > v_rental.deposit_held_minor then
    raise exception
      'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor
      using errcode = '23514';
  end if;

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, method, amount_minor,
    currency, paid_at, reference, notes, recorded_by, purpose, idempotency_key)
  values (
    v_row.organization_id, v_row.rental_id, v_rental.customer_id, 'outbound', p_method,
    v_row.amount_minor, v_row.currency, coalesce(p_paid_at, now()),
    nullif(btrim(coalesce(p_reference, '')), ''), v_row.reason,
    (select auth.uid()), 'deposit', p_idempotency_key)
  returning * into v_payment;

  update public.rental_deposit_releases
     set settled_at = now(),
         settled_payment_id = v_payment.id,
         updated_at = now()
   where id = p_release_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid) from public, anon;
grant execute on function public.rental_settle_deposit_release(
  uuid, public.payment_method, timestamptz, text, uuid) to authenticated, service_role;

create or replace function public.rental_cancel_deposit_release(
  p_release_id uuid,
  p_reason text default null
)
returns public.rental_deposit_releases
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row    public.rental_deposit_releases;
  v_rental public.rentals;
begin
  select * into v_row from public.rental_deposit_releases where id = p_release_id;
  if v_row.id is null then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;

  select * into v_rental from public.rentals where id = v_row.rental_id for update;

  select * into v_row
    from public.rental_deposit_releases where id = p_release_id for update;

  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'That release could not be found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  if v_row.settled_at is not null then
    raise exception 'That release has already been paid.' using errcode = '23514';
  end if;
  if v_row.cancelled_at is not null then
    raise exception 'That release has already been cancelled.' using errcode = '23514';
  end if;

  update public.rental_deposit_releases
     set cancelled_at = now(),
         cancelled_by = (select auth.uid()),
         cancel_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         updated_at = now()
   where id = p_release_id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.rental_cancel_deposit_release(uuid, text) from public, anon;
grant execute on function public.rental_cancel_deposit_release(uuid, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Voiding the refund reopens the authorization it paid
--
-- Voiding says the payment never happened. If the payment that fulfilled an
-- authorization never happened, then neither did the fulfilment: the money is
-- back in the held balance and the agency still owes the customer the sum it
-- authorized. Leaving the row reading "paid" would point an answered
-- authorization at a payment marked as never made, and free the reserved funds
-- for something else at the same time.
--
-- Reopening is not a loss of history. The void itself is on the payment row
-- with its actor and its reason, which is where that fact belongs.
-- -----------------------------------------------------------------------------

create or replace function app.reopen_release_on_payment_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.voided_at is null or old.voided_at is not null then
    return new;
  end if;

  update public.rental_deposit_releases
     set settled_at = null,
         settled_payment_id = null,
         updated_at = now()
   where settled_payment_id = new.id
     and settled_at is not null;

  return new;
end;
$$;

comment on function app.reopen_release_on_payment_void() is
  'Reopens a release authorization when the refund that fulfilled it is voided. A payment that never happened cannot have fulfilled anything.';

revoke all on function app.reopen_release_on_payment_void() from public, anon, authenticated;

drop trigger if exists payments_reopen_release_on_void on public.payments;
create trigger payments_reopen_release_on_void
  after update of voided_at on public.payments
  for each row
  execute function app.reopen_release_on_payment_void();

-- -----------------------------------------------------------------------------
-- 5. Defence in depth: no direct client writes to the authorizations
--
-- Supabase grants ALL on a new table in the public schema to `authenticated`
-- by default, and granting SELECT in the table's own migration does not take
-- the rest away. Row Level Security is what has been refusing these writes --
-- there is no INSERT, UPDATE or DELETE policy, so every one of them is denied
-- -- and that is a real defence, but it is the only one. A future policy
-- written for one legitimate case would silently open all three.
--
-- The privilege is removed so that two independent things would have to be
-- wrong. SELECT stays: the panel reads the authorization history directly.
-- -----------------------------------------------------------------------------

revoke insert, update, delete, truncate, references, trigger
  on table public.rental_deposit_releases from authenticated;

do $verify_grants$
declare
  v_extra text;
begin
  select string_agg(privilege_type, ', ' order by privilege_type) into v_extra
    from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name = 'rental_deposit_releases'
     and grantee = 'authenticated'
     and privilege_type <> 'SELECT';

  if v_extra is not null then
    raise exception
      'rental_deposit_releases still grants % to authenticated.', v_extra;
  end if;

  if not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public'
       and table_name = 'rental_deposit_releases'
       and grantee = 'authenticated'
       and privilege_type = 'SELECT'
  ) then
    raise exception
      'rental_deposit_releases no longer grants SELECT to authenticated; the panel cannot read its own history.';
  end if;
end;
$verify_grants$;
