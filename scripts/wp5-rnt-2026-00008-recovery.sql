-- =============================================================================
-- RNT-2026-00008 — reconciling the refund that was already made with the
-- authorization it was always meant to fulfil.
--
-- NOT AUTHORIZED TO RUN. This file is the proposal. It is kept beside the
-- migration so the exact statement the owner would be approving is written
-- down rather than described, and it is separately authorized from the
-- migration itself.
--
-- WHAT HAPPENED
--
-- On 2026-11-29, $50 was authorized to be returned to the customer
-- (authorization e602ecab) and then $50 was refunded through the ordinary
-- route (payment 4f2e440d, reference WP5-REFUND-001). The money reached the
-- customer. The authorization was never linked to it, so it stayed open while
-- the deposit it was drawn against fell to zero.
--
-- WHAT THIS DOES, AND WHAT IT DOES NOT
--
-- It records the link that was missing. It creates NO payment, moves no money,
-- voids nothing and cancels nothing: the customer's $50 was really returned on
-- 2026-11-29 and this says so. One row, one UPDATE, inside one transaction.
--
-- RUN IT ONLY AFTER 20261130100000 IS APPLIED. Before that migration the
-- derivation reports this rental as `settled` whatever the authorization says,
-- so the verification at the end could not tell a repaired rental from the
-- broken one.
--
-- Run as the project owner (the `postgres` role), which is how the Supabase
-- SQL connection arrives. After 20261130100000, `authenticated` holds no
-- UPDATE on this table at all.
-- =============================================================================

-- Executed as one transaction. Any raised exception aborts it and the COMMIT
-- below becomes a rollback, so a failed precondition leaves the records
-- exactly as they were. No psql meta-commands, so any client can run it.

begin;

-- -----------------------------------------------------------------------------
-- 1. Every precondition, checked before anything is written
--
-- Each one is a separate failure with its own sentence. A single combined
-- check would tell whoever runs this that something was wrong without saying
-- which thing, and this is a repair to financial records: "it did not apply"
-- is not an acceptable answer.
--
-- The whole statement runs inside this transaction, so any failure leaves the
-- records exactly as they are.
-- -----------------------------------------------------------------------------

do $preconditions$
declare
  v_release public.rental_deposit_releases;
  v_payment public.payments;
  v_rental  public.rentals;
begin
  /*
   * Rental first, then the rows that hang off it. That is the order every
   * authorized function takes after 20261130100000 -- rental, then the
   * authorization -- and a maintenance operation that reached for them in the
   * other order would be the one path in the system able to deadlock against
   * ordinary traffic.
   */
  select * into v_rental
    from public.rentals
   where id = 'b2d7c409-a62d-49f3-9912-60a62f58fcd8'
     for update;

  if v_rental.id is null then
    raise exception 'Recovery: rental b2d7c409-a62d-49f3-9912-60a62f58fcd8 does not exist.';
  end if;
  if v_rental.reference <> 'RNT-2026-00008' then
    raise exception 'Recovery: that rental id is %, not RNT-2026-00008.', v_rental.reference;
  end if;

  select * into v_release
    from public.rental_deposit_releases
   where id = 'e602ecab-789e-4445-a8c7-a3a23632c785'
     for update;

  if v_release.id is null then
    raise exception 'Recovery: authorization e602ecab-789e-4445-a8c7-a3a23632c785 does not exist.';
  end if;
  if v_release.rental_id is distinct from v_rental.id then
    raise exception 'Recovery: that authorization belongs to rental %, not to RNT-2026-00008.',
      v_release.rental_id;
  end if;
  if v_release.settled_at is not null then
    raise exception 'Recovery: that authorization has already been settled, on %.', v_release.settled_at;
  end if;
  if v_release.cancelled_at is not null then
    raise exception 'Recovery: that authorization was cancelled, on %.', v_release.cancelled_at;
  end if;

  select * into v_payment
    from public.payments
   where id = '4f2e440d-e87c-4bfb-915f-72f550de5060'
     for update;

  if v_payment.id is null then
    raise exception 'Recovery: payment 4f2e440d-e87c-4bfb-915f-72f550de5060 does not exist.';
  end if;
  if v_payment.voided_at is not null then
    raise exception 'Recovery: that payment has been voided. It cannot have fulfilled anything.';
  end if;
  if v_payment.direction <> 'outbound' or v_payment.purpose <> 'deposit' then
    raise exception 'Recovery: payment % is a % %, not an outbound deposit refund.',
      v_payment.id, v_payment.direction, v_payment.purpose;
  end if;
  if v_payment.deposit_transfer_id is not null then
    raise exception
      'Recovery: that payment is one leg of deposit deduction %. A transfer is not a refund to the customer.',
      v_payment.deposit_transfer_id;
  end if;

  if v_payment.rental_id is distinct from v_release.rental_id then
    raise exception 'Recovery: the payment is on rental % and the authorization on rental %.',
      v_payment.rental_id, v_release.rental_id;
  end if;
  if v_payment.organization_id is distinct from v_release.organization_id then
    raise exception 'Recovery: the payment and the authorization belong to different agencies.';
  end if;
  if v_payment.amount_minor <> v_release.amount_minor then
    raise exception 'Recovery: the payment is for % and the authorization for %. Linking them would record a return of an amount nobody approved.',
      v_payment.amount_minor, v_release.amount_minor;
  end if;
  if v_payment.currency <> v_release.currency then
    raise exception 'Recovery: the payment is in % and the authorization in %.',
      v_payment.currency, v_release.currency;
  end if;

  if exists (
    select 1 from public.rental_deposit_releases d
     where d.settled_payment_id = v_payment.id
       and d.id <> v_release.id
  ) then
    raise exception
      'Recovery: that payment already settles another authorization. One payment cannot fulfil two.';
  end if;

  -- The remediation migration has to be in place, or the verification below is
  -- reading a derivation that cannot report release_pending at all.
  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.payments'::regclass
       and tgname = 'payments_guard_deposit_refund_reserved'
  ) then
    raise exception
      'Recovery: migration 20261130100000 is not applied. Apply it first, or this cannot be verified.';
  end if;
end;
$preconditions$;

-- -----------------------------------------------------------------------------
-- 2. The repair
--
-- settled_at is the moment the money actually went back, taken from the
-- payment, not now(). The authorization was fulfilled on 2026-11-29; recording
-- today's date would make the record say the customer waited for it.
-- -----------------------------------------------------------------------------

update public.rental_deposit_releases d
   set settled_payment_id = p.id,
       settled_at         = p.paid_at,
       updated_at         = now()
  from public.payments p
 where d.id = 'e602ecab-789e-4445-a8c7-a3a23632c785'
   and p.id = '4f2e440d-e87c-4bfb-915f-72f550de5060'
   and d.settled_at is null
   and d.cancelled_at is null;

-- -----------------------------------------------------------------------------
-- 3. Verification, before the commit
--
-- If any of this is not what was expected, the transaction aborts and the
-- records stay as they were.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_position record;
  v_release  public.rental_deposit_releases;
  v_balance  bigint;
begin
  select * into v_release
    from public.rental_deposit_releases
   where id = 'e602ecab-789e-4445-a8c7-a3a23632c785';

  if v_release.settled_payment_id is distinct from '4f2e440d-e87c-4bfb-915f-72f550de5060'::uuid then
    raise exception 'Recovery: the link was not written.';
  end if;

  select * into v_position
    from app.rental_deposit_position(v_release.rental_id);

  if v_position.collected_minor <> 20000 then
    raise exception 'Recovery: collected is % and should be 20000.', v_position.collected_minor;
  end if;
  if v_position.applied_minor <> 15000 then
    raise exception 'Recovery: applied is % and should be 15000.', v_position.applied_minor;
  end if;
  if v_position.refunded_minor <> 5000 then
    raise exception 'Recovery: refunded is % and should be 5000.', v_position.refunded_minor;
  end if;
  if v_position.held_minor <> 0 then
    raise exception 'Recovery: held is % and should be 0.', v_position.held_minor;
  end if;
  if v_position.release_pending_minor <> 0 then
    raise exception 'Recovery: % is still authorized and unpaid.', v_position.release_pending_minor;
  end if;
  if v_position.settlement <> 'settled' then
    raise exception 'Recovery: the deposit reports % and should report settled.', v_position.settlement;
  end if;

  -- The hire is a separate matter and this must not have touched it.
  select balance_due_minor into v_balance from public.rentals where id = v_release.rental_id;
  if v_balance <> 3000 then
    raise exception
      'Recovery: the rental balance is % and should be unchanged at 3000. Something moved that should not have.',
      v_balance;
  end if;

  raise notice 'Recovery verified: deposit settled, 3000 still owed on the hire.';
end;
$verify$;

commit;

-- -----------------------------------------------------------------------------
-- 4. What to read afterwards
-- -----------------------------------------------------------------------------

select reference, status, balance_due_minor, deposit_minor, deposit_held_minor
  from public.rentals where reference = 'RNT-2026-00008';

select id, amount_minor, reason, authorized_at, settled_at, settled_payment_id, cancelled_at
  from public.rental_deposit_releases
 where rental_id = (select id from public.rentals where reference = 'RNT-2026-00008')
 order by authorized_at;

select * from app.rental_deposit_position(
  (select id from public.rentals where reference = 'RNT-2026-00008'));
