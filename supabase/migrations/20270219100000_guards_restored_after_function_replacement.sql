-- Two guards that a later function replacement silently removed, restored and
-- written out in full.
--
-- WHAT HAPPENED. Both were installed the same way: a migration read the
-- then-current body with pg_get_functiondef, spliced a rule into it with
-- replace(), and executed the result. That leaves the rule in the database and
-- in NO FILE. A later migration that recreates the function from a literal
-- body carries forward only what its author could see, and what its author
-- could see did not include these.
--
--   public.rental_record_payment   the customer-credit refund ceiling
--     installed  20261217100000 (spliced)
--     lost       20270217100000 (drop + create, to add p_account_transfer_id)
--     found by   supabase/tests/rental-invoicing.test.ts, in the certification
--                campaign of 2026-12-31, batch 20 of 33
--     exposure   the candidate only. That migration is applied nowhere.
--
--   public.rental_extend           the "quote it first" requirement
--     installed  20261218100000 (spliced)
--     lost       20270209100000 (create or replace, to add the returned-vehicle rule)
--     found by   the function-replacement audit that the first defect prompted
--     exposure   LIVE. 20270209100000 is inside the deployed Release C
--                baseline, so this one is missing from staging today.
--
-- WHY THIS MIGRATION DOES NOT SPLICE. Restoring a spliced guard by splicing it
-- again would restore the defect along with the rule. Both functions are
-- restated here in full, comments and all, so that the next author who
-- recreates either one is reading every guard it carries rather than
-- inheriting some of them invisibly.
--
-- Neither signature changes, so CREATE OR REPLACE keeps the existing
-- privileges rather than re-granting them, and no new privileged path is
-- introduced: rental_record_payment stays SECURITY INVOKER, rental_extend
-- stays SECURITY DEFINER exactly as it already was. Nothing in this file
-- touches a row. No payment, balance, invoice or credit note is altered, and
-- no existing migration is modified.
--
-- The assertions at the foot are the point as much as the functions are. They
-- re-read each definition out of the catalogue after it has been written and
-- refuse to apply if a rule is missing -- including a sweep that catches the
-- NEXT guard to be dropped this way, by insisting that every app.* setting
-- written by some function is read by some function.

-- -----------------------------------------------------------------------------
-- 1. public.rental_record_payment -- every guard, stated once, in order
--
-- The order below is the order the rules were added in, and it is load-bearing
-- for the message a caller sees: an outbound rental charge above the amount
-- received is refused for THAT reason before the credit ceiling is consulted.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.rental_record_payment(p_rental_id uuid, p_amount_minor bigint, p_direction public.payment_direction, p_purpose public.payment_purpose, p_method public.payment_method DEFAULT 'cash'::public.payment_method, p_paid_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_idempotency_key uuid DEFAULT NULL::uuid, p_account_transfer_id uuid DEFAULT NULL::uuid)
 RETURNS public.payments
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rental  public.rentals;
  v_payment public.payments;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  /*
   * A request that already succeeded.
   *
   * Returning what it wrote -- rather than writing again, or raising -- is the
   * whole point: a client that lost the connection and retried, or a person
   * who refreshed mid-submit, gets the success it already had. Raising there
   * would show a failure for money that is on the record, which is how one
   * payment becomes three.
   *
   * Before the caps below, deliberately. A retried refund would otherwise be
   * refused by a ceiling its own first attempt had already lowered.
   *
   * A key that comes back attached to a DIFFERENT payment is a different
   * matter: the caller has reused one, and answering with somebody else's
   * money would make a second booking look paid by the first one's payment.
   * That is refused rather than answered.
   */
  if p_idempotency_key is not null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;

    if found then
      if v_payment.voided_at is not null then
        raise exception
          'That payment was recorded and then voided. Record it again as a new payment.'
          using errcode = '23505';
      end if;

      if v_payment.rental_id is distinct from p_rental_id
         or v_payment.amount_minor <> p_amount_minor
         or v_payment.direction <> p_direction
         or v_payment.purpose <> p_purpose then
        raise exception
          'That payment key has already been used for a different payment.'
          using errcode = '23505';
      end if;
      return v_payment;
    end if;
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'A payment must be for a positive amount.' using errcode = '23514';
  end if;

  if v_rental.status = 'cancelled' and p_direction = 'inbound' then
    if p_purpose = 'deposit' then
      raise exception 'A cancelled reservation cannot take a deposit.' using errcode = '23514';
    end if;
    if v_rental.balance_due_minor <= 0 then
      raise exception
        'Nothing is owed on this cancelled reservation. Record a refund instead.'
        using errcode = '23514';
    end if;
    if p_amount_minor > v_rental.balance_due_minor then
      raise exception 'Only % is owed on this cancelled reservation.',
        v_rental.balance_due_minor
        using errcode = '23514';
    end if;
  end if;

  if p_direction = 'outbound' and p_purpose = 'deposit'
     and p_amount_minor > v_rental.deposit_held_minor then
    raise exception 'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor
      using errcode = '23514';
  end if;

  -- The same sentence the deposit has always had, for the other kind of money.
  if p_direction = 'outbound' and p_purpose = 'rental_charge'
     and p_amount_minor > v_rental.amount_paid_minor then
    raise exception 'Only % has been received on this contract.', v_rental.amount_paid_minor
      using errcode = '23514';
  end if;

  /*
   * THE CUSTOMER-CREDIT CEILING. Restored here, written out in full, after it
   * was lost to a function replacement.
   *
   * 20261217100000 installed this rule by reading the then-current body with
   * pg_get_functiondef, splicing the guard in front of the INSERT and
   * executing the result. That works exactly once: it leaves no text in any
   * file for the next author to see. 20270217100000 dropped the nine-argument
   * function and created a ten-argument one from a literal body, to carry
   * p_account_transfer_id, and the ceiling went with the body it had been
   * spliced into. Nothing was wrong with that migration on its own terms; the
   * guard was invisible to it.
   *
   * WHAT IT PROTECTS. An outbound rental charge is a refund. The ceiling above
   * asks whether that much money ever came in. This one asks whether the
   * agency still owes it. A contract charged 15,000 and paid 15,000, then
   * given a 5,000 concession, owes the customer 5,000 -- and without this
   * line the only remaining limit is the 15,000 that was received, so 10,000
   * that nobody is owed can be paid out and the balance driven to -15,000.
   *
   * THE EXEMPTION is not a loophole. public.payment_allocation_reverse moves
   * money that is already on the contract back to the customer account; it
   * disburses nothing, and it sets this flag for the length of its own
   * statement only (set_config(..., true) is transaction-local). It is the
   * only writer of that flag, and this is its only reader.
   */
  if p_direction = 'outbound' and p_purpose = 'rental_charge'
     and coalesce(current_setting('app.dr_d_r3_internal_allocation_reversal', true), '') <> 'on'
     and p_amount_minor > greatest(-v_rental.balance_due_minor, 0) then
    raise exception 'Only % is available as customer credit on this contract.',
      greatest(-v_rental.balance_due_minor, 0)
      using errcode = '23514';
  end if;

  insert into public.payments (
    organization_id, rental_id, customer_id, direction, purpose, method,
    amount_minor, currency, paid_at, reference, notes, recorded_by, idempotency_key,
    account_transfer_id
  )
  values (
    v_rental.organization_id, p_rental_id, v_rental.customer_id, p_direction, p_purpose, p_method,
    p_amount_minor, v_rental.currency, coalesce(p_paid_at, now()), p_reference, p_notes,
    (select auth.uid()), p_idempotency_key, p_account_transfer_id
  )
  on conflict (organization_id, idempotency_key) where idempotency_key is not null
  do nothing
  returning * into v_payment;

  -- Two copies of the same request arriving together, rather than one after
  -- the other: the one that loses the insert reads what the winner wrote, and
  -- holds it to the same test.
  if v_payment.id is null then
    select * into v_payment
    from public.payments p
    where p.organization_id = v_rental.organization_id
      and p.idempotency_key = p_idempotency_key;

    if v_payment.voided_at is not null then
      raise exception
        'That payment was recorded and then voided. Record it again as a new payment.'
        using errcode = '23505';
    end if;

    if v_payment.rental_id is distinct from p_rental_id
       or v_payment.amount_minor <> p_amount_minor
       or v_payment.direction <> p_direction
       or v_payment.purpose <> p_purpose then
      raise exception
        'That payment key has already been used for a different payment.'
        using errcode = '23505';
    end if;
  end if;

  return v_payment;
end;
$function$;

comment on function public.rental_record_payment(uuid, bigint, public.payment_direction, public.payment_purpose, public.payment_method, timestamptz, text, text, uuid, uuid) is
  'Records one payment or refund against a booking. The only writer of a rental payment: every guard, every total and every idempotency rule lives here, written out rather than spliced. An outbound rental charge is bounded BOTH by what was received and by what is still owed to the customer; the one exemption is the internal allocation reversal, which moves money already on the contract and disburses nothing. p_account_transfer_id links the row to the other half of an internal customer-account transfer and is otherwise null.';

-- -----------------------------------------------------------------------------
-- 2. public.rental_extend -- the extension quote requirement, restored
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.rental_extend(p_rental_id uuid, p_new_ends_at timestamp with time zone, p_charge_minor bigint DEFAULT 0, p_charge_description text DEFAULT NULL::text, p_additional_days integer DEFAULT NULL::integer)
 RETURNS public.rentals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_rental   public.rentals;
  v_before   public.rentals;
  v_added    integer;
  v_line     public.rental_line_items;
  v_after    public.rental_line_items;
  v_quantity numeric(10, 2);
  v_amount   bigint;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;

  -- Membership and role together, and a refusal that does not confirm the
  -- rental exists: telling another agency that an id is real is itself a leak.
  if v_rental.id is null
     or (current_setting('role', true) = 'authenticated'
         and not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role)) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  -- RLS used to apply this through rental_line_items_update. It does not any
  -- more, so it is asked for directly.
  perform app.billing_require_write(v_rental.organization_id);

  if v_rental.status not in ('reserved', 'active') then
    raise exception 'Only a reservation or an active rental can be extended.' using errcode = '23514';
  end if;

  -- UAT. A rental whose vehicle is already back cannot be extended. `active`
  -- stays set between the return and the completion, so the status alone said
  -- yes to extending a hire that had physically ended -- moving `ends_at` past
  -- a recorded return, which is the date the late-return and excess-distance
  -- calculations are measured against. The interface withholds the action for
  -- the same reason; this is the rule itself.
  if v_rental.returned_at is not null then
    raise exception 'The vehicle has already been returned. Complete this rental instead of extending it.'
      using errcode = '23514';
  end if;
  /*
   * THE EXTENSION MUST BE QUOTED FIRST. Restored here, written out in full,
   * after it was lost to a function replacement.
   *
   * 20261218100000 installed this by the same pg_get_functiondef splice, and
   * 20270209100000 -- which added the returned-vehicle rule above -- replaced
   * the body with a literal one and carried everything except this. That
   * migration is in the deployed Release C baseline, so unlike the refund
   * ceiling this gap is live today.
   *
   * WHAT IT PROTECTS. public.rental_extension_preview prices an extension and
   * sets this flag; public.rental_extension_confirm checks the rental has not
   * changed since and commits it. Without the line below, an authenticated
   * caller can reach this function directly over PostgREST and move ends_at
   * while naming their own p_charge_minor -- which is the number the customer
   * is billed. The preview is not a formality; it is where the price comes
   * from.
   *
   * It binds only the authenticated role. Service-role callers, triggers and
   * the confirm path itself are unaffected, which is why the existing
   * lifecycle fixtures keep working.
   */
  if current_setting('role', true) = 'authenticated'
     and coalesce(current_setting('app.r4_extension_quote_verified', true), '') <> 'on' then
    raise exception 'Confirm a current server extension preview before extending this rental.'
      using errcode = '23514';
  end if;

  if p_new_ends_at <= v_rental.ends_at then
    raise exception 'An extension must end after the current return date.' using errcode = '23514';
  end if;

  -- The rental as it stood, kept before anything moves it.
  v_before := v_rental;

  v_added := greatest(
    coalesce(p_additional_days, public.rental_billable_days(v_rental.ends_at, p_new_ends_at)), 0);

  /*
   * `app.assignment_lifecycle_active`, NOT the session GUC the original text
   * carried. 20261120100000 rewrites every function mentioning that GUC into
   * this per-organization check, in place, with a `do` block -- so a later
   * migration that re-states the old wording silently reverts the feature to a
   * session flag nobody sets, and the assignment row a reservation needs stops
   * being opened. The rewrite has already run by the time this migration does;
   * it will not run again.
   */
  if v_rental.status = 'reserved'
     and app.assignment_lifecycle_engaged(p_rental_id, v_rental.organization_id) then
    perform app.sync_rental_assignment_schedule(
      p_rental_id, v_rental.vehicle_id, v_rental.starts_at, p_new_ends_at);
  end if;

  update public.rentals
     set ends_at = p_new_ends_at,
         original_ends_at = coalesce(original_ends_at, v_rental.ends_at),
         extension_count = extension_count + 1,
         billable_days = coalesce(billable_days, 0) + v_added
   where id = p_rental_id
  returning * into v_rental;

  select * into v_line from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'base_rental'
   order by l.sort_order, l.created_at limit 1;

  if v_line.id is not null then
    /*
     * WP5A. A starting charge is not a day rate, so extending a hire priced
     * on one must not restate its line as "3 day hire". The MONEY was already
     * right -- the amount only ever grows by p_charge_minor, so the starting
     * charge is never charged a second time -- but the line described itself
     * as something it is not, and that description is what prints on the
     * agreement.
     */
    if v_rental.pricing_model in ('base_distance', 'base_included') then
      v_quantity := v_line.quantity;
      v_amount   := v_line.amount_minor + coalesce(p_charge_minor, 0);
      update public.rental_line_items
         set amount_minor = v_amount,
             unit_amount_minor = v_amount
       where id = v_line.id
      returning * into v_after;
    else
      v_quantity := v_line.quantity + v_added;
      v_amount   := v_line.amount_minor + coalesce(p_charge_minor, 0);
      update public.rental_line_items
         set quantity = v_quantity,
             amount_minor = v_amount,
             unit_amount_minor = case
               when v_quantity > 0 then round(v_amount / v_quantity)::bigint else v_amount end,
             description = round(v_quantity)::integer || ' day hire'
       where id = v_line.id
      returning * into v_after;
    end if;
  elsif coalesce(p_charge_minor, 0) > 0 or v_added > 0 then
    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity,
      unit_amount_minor, amount_minor, currency, sort_order, created_by)
    values (
      v_rental.organization_id, p_rental_id, 'base_rental',
      greatest(v_added, 1) || ' day hire', greatest(v_added, 1),
      case when v_added > 0
        then round(coalesce(p_charge_minor, 0)::numeric / v_added)::bigint
        else coalesce(p_charge_minor, 0) end,
      coalesce(p_charge_minor, 0), v_rental.currency, 0, (select auth.uid()))
    returning * into v_after;
  end if;

  select * into v_rental from public.rentals where id = p_rental_id;

  /*
   * An extension only ever runs on a reserved or active rental, both of which
   * are past the finalization boundary, so this is unconditional.
   *
   * p_charge_description was accepted and discarded by every previous version
   * of this function. It is the reason the desk already types, so it is the
   * reason the record keeps -- no signature change, nothing new to pass.
   */
  if v_after.id is not null then
    perform app.record_rental_pricing_amendment(
      v_before, v_line, v_rental, v_after, 'extension'::public.rental_amendment_kind,
      p_charge_description);
  end if;

  return v_rental;
end;
$function$;

comment on function public.rental_extend(uuid, timestamptz, bigint, text, integer) is
  'Extends a reservation or an active hire. An authenticated caller must have obtained a server extension preview first: p_charge_minor is what the customer is billed, and the preview is where that number is supposed to come from.';

-- -----------------------------------------------------------------------------
-- 3. The guards are re-read from the catalogue, and the apply is refused
--    without them
-- -----------------------------------------------------------------------------

do $assert_payment_guards$
declare
  v_sig text := 'public.rental_record_payment(uuid,bigint,public.payment_direction,public.payment_purpose,public.payment_method,timestamptz,text,text,uuid,uuid)';
  v_def text := pg_get_functiondef(v_sig::regprocedure);
  v_rule text;
begin
  foreach v_rule in array array[
    'is available as customer credit',            -- the ceiling this migration restores
    'dr_d_r3_internal_allocation_reversal',       -- and its only exemption
    'has been received on this contract',         -- the ceiling that survived
    'is held as a deposit on this contract',      -- the deposit ceiling
    'cannot take a deposit',                      -- cancelled reservation, inbound deposit
    'is owed on this cancelled reservation',      -- cancelled reservation, inbound charge
    'A payment must be for a positive amount',
    'idempotency_key',
    'account_transfer_id'
  ] loop
    if position(v_rule in v_def) = 0 then
      raise exception 'rental_record_payment lost the rule: %', v_rule;
    end if;
  end loop;

  if position('is available as customer credit' in v_def)
       < position('has been received on this contract' in v_def) then
    raise exception
      'The received-payments ceiling must be consulted before the credit ceiling, or a refusal names the wrong rule.';
  end if;

  if (select p.prosecdef from pg_proc p where p.oid = v_sig::regprocedure) then
    raise exception 'rental_record_payment must stay SECURITY INVOKER.';
  end if;

  if has_function_privilege('anon', v_sig, 'EXECUTE') then
    raise exception 'anon may record a payment.';
  end if;
  if not has_function_privilege('authenticated', v_sig, 'EXECUTE') then
    raise exception 'the desk lost the ability to record a payment.';
  end if;
end;
$assert_payment_guards$;

do $assert_extend_guards$
declare
  v_sig text := 'public.rental_extend(uuid,timestamptz,bigint,text,integer)';
  v_def text := pg_get_functiondef(v_sig::regprocedure);
  v_rule text;
begin
  foreach v_rule in array array[
    'Confirm a current server extension preview',  -- the rule this migration restores
    'r4_extension_quote_verified',
    'already been returned',                       -- 20270209100000's own rule, kept
    'has_min_role',                                -- membership and role
    'billing_require_write',                       -- a restricted agency is read-only
    'must end after the current return date'
  ] loop
    if position(v_rule in v_def) = 0 then
      raise exception 'rental_extend lost the rule: %', v_rule;
    end if;
  end loop;

  if not (select p.prosecdef from pg_proc p where p.oid = v_sig::regprocedure) then
    raise exception 'rental_extend must stay SECURITY DEFINER; its membership check depends on it.';
  end if;

  if has_function_privilege('anon', v_sig, 'EXECUTE') then
    raise exception 'anon may extend a rental.';
  end if;
end;
$assert_extend_guards$;

/*
 * The sweep that catches the next one.
 *
 * A guard of this shape always leaves the same fingerprint when it is dropped:
 * some function still WRITES a session setting that no function READS any
 * more. That is exactly what the customer-credit ceiling left behind --
 * payment_allocation_reverse went on setting a flag whose only reader had been
 * deleted -- and it is a cheap, general thing to insist on.
 *
 * app.r4_handover_daily_rate_minor is the one documented exception. It has
 * been written and never read since the migration that introduced it
 * (20261223100000); it is not a guard that was lost, it is a value nobody ever
 * consumed. It is recorded rather than removed, because deleting it means
 * editing a function this migration has no other reason to touch.
 */
do $assert_no_orphaned_settings$
declare
  v_written text[];
  v_read    text[];
  v_orphan  text;
begin
  with bodies as (
    select pg_get_functiondef(p.oid) as def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app') and p.prokind = 'f'
  ),
  written as (
    select distinct m[1] as name
      from bodies, regexp_matches(def, 'set_config\(\s*''(app\.[a-z0-9_]+)''', 'gi') m
  ),
  reads as (
    select distinct m[1] as name
      from bodies, regexp_matches(def, 'current_setting\(\s*''(app\.[a-z0-9_]+)''', 'gi') m
  )
  select array(select name from written), array(select name from reads)
    into v_written, v_read;

  foreach v_orphan in array v_written loop
    if not (v_orphan = any (v_read)) and v_orphan <> 'app.r4_handover_daily_rate_minor' then
      raise exception
        'Session setting % is written by a function and read by none. A guard was probably dropped by a function replacement.',
        v_orphan;
    end if;
  end loop;
end;
$assert_no_orphaned_settings$;
