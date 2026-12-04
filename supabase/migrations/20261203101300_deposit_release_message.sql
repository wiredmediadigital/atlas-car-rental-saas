-- =============================================================================
-- 20261203101300_deposit_release_message.sql
--
-- WP10, the one message that was defined and never queued.
--
-- WHAT WAS WRONG, AND IT WAS MY OWN REPORT THAT SAID SO
--
-- `20261203101200` defined `deposit_released` as a message kind, wrote its
-- wording, rendered it and tested the rendering — and put no trigger behind
-- it. The work package lists "deposit-related communications where
-- appropriate" among its required capabilities, so a kind that can never be
-- queued is not a deferred decision; it is a gap with a comment over it.
--
-- WHY THE RELEASE AND NOT THE DEDUCTION
--
-- Two things happen to a deposit. Money is spent from it against a charge,
-- and money is given back.
--
-- A deduction already reaches the customer: it posts a charge, the charge
-- changes what the booking comes to, and the invoice and the receipt say so.
-- A second message about the same event would be the product saying the same
-- thing twice in different words.
--
-- A release is different. It is the agency sending money back, the customer
-- has been waiting for it, and nothing else in the product tells them it has
-- happened — the payment is outbound and `payment_receipt` deliberately
-- excludes outbound money, because a refund is not a payment they made.
--
-- WHY `settled_at` AND NOT THE AUTHORIZATION
--
-- `rental_deposit_releases` records an authorization first and settles it
-- afterwards, and the two are deliberately separate: a manager may authorize
-- a release that is then cancelled. Telling a customer their deposit has been
-- released at the moment somebody decided it should be would be telling them
-- about an intention. The message goes when the money does.
--
-- THIS MIGRATION CHANGES NOTHING ABOUT DEPOSITS. No function in the deposit
-- path is touched, no constraint, no policy. One AFTER trigger, reading the
-- row that was just settled.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function app.queue_deposit_release_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
begin
  /*
   * Only on the transition that settles it. An authorization being written,
   * an authorization being cancelled, or a second write of the same
   * settlement all do nothing at all.
   */
  if new.settled_at is null or old.settled_at is not null then
    return null;
  end if;

  select * into v_rental from public.rentals r where r.id = new.rental_id;
  if v_rental.id is null then
    return null;
  end if;

  perform app.enqueue_customer_message(
    new.organization_id, v_rental.customer_id, new.rental_id,
    'deposit_released', 'deposit_released:' || new.id::text,
    jsonb_build_object(
      'reference', v_rental.reference,
      'currency', new.currency,
      'amount_minor', new.amount_minor
    )
  );

  return null;
end;
$$;

comment on function app.queue_deposit_release_message() is
  'Tells the customer their deposit has gone back, at the moment it goes rather than when somebody authorized it. A cancelled authorization queues nothing, because nothing happened.';

revoke all on function app.queue_deposit_release_message() from public, anon, authenticated;

drop trigger if exists rental_deposit_releases_queue_message on public.rental_deposit_releases;
create trigger rental_deposit_releases_queue_message
  after update of settled_at on public.rental_deposit_releases
  for each row execute function app.queue_deposit_release_message();

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The trigger, and the thing it is easy to get wrong: a message kind with no
-- way of being produced. Every kind in the enum should now be reachable, and
-- this asserts the one that was not.
-- -----------------------------------------------------------------------------

do $verify$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'rental_deposit_releases_queue_message' and not tgisinternal
  ) then
    raise exception 'WP10: a deposit release still queues nothing.';
  end if;

  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname = 'queue_deposit_release_message'
      and p.prosecdef
  ) then
    raise exception 'WP10: the deposit release trigger must be SECURITY DEFINER.';
  end if;
end
$verify$;
