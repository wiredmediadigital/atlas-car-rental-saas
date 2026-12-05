-- =============================================================================
-- 20261205110100_distance_charges_stop_writing_money_into_prose.sql
--
-- MP-023. A distance charge read "300 km at 190 per km". The rate is $1.90.
--
-- WHAT WAS WRONG. Both functions that post a distance charge built the line's
-- description by concatenating `distance_rate_minor` into a sentence. That
-- column holds MINOR UNITS. The arithmetic was right -- the owner's rental
-- totalled $954.00 and passed manual acceptance -- and the secondary line the
-- screen draws from `quantity` and `unit_amount_minor` was right too. Only the
-- sentence was wrong, and only because money was written by a layer that
-- cannot format money.
--
-- WHY THE RATE IS NOT SIMPLY FORMATTED HERE. Formatting a monetary amount
-- needs the currency's exponent: 190 is $1.90, and also Y190, and also 0.190
-- dinars. `public.currency_code` is an open ISO 4217 domain -- any three
-- letters an agency enters are valid -- so this database cannot know the
-- exponent without a hand-maintained table of every currency on earth.
-- `src/lib/money/money.ts` deliberately derives it from `Intl` instead, for
-- exactly that reason. Adding the table here would create a second place for
-- that knowledge to be wrong, and the first time they disagreed the figure on
-- a contract would be the one that was wrong.
--
-- So the database stops putting money into prose. The rate is already stored,
-- structured and exact, in `unit_amount_minor`; the presentation layer joins
-- the two (`src/features/rentals/charge-description.ts`) and writes
-- "300 km at $1.90 per km" for the agency's own currency and distance unit.
--
-- EXISTING ROWS ARE NOT TOUCHED, and do not need to be. The rewriting in the
-- presentation layer reads the line's columns, so a charge posted before this
-- migration -- the owner's RNT-2026-00011 among them -- displays correctly
-- without being reversed, recreated or edited. No invoice snapshot is
-- rewritten and no contract is reissued. The owner asked for exactly that.
--
-- NOTHING FINANCIAL CHANGES HERE. Not one figure: `quantity`,
-- `unit_amount_minor`, `amount_minor`, the tax and the totals are computed by
-- the same expressions as before. The functions below are the definitions read
-- back from deployed staging with `pg_get_functiondef`, with three string
-- expressions changed and nothing else.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The charge settled when a return is recorded
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app.post_rental_distance_charge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actual    integer;
  v_billable  integer;
  v_amount    bigint;
  v_billed    bigint;
  v_estimated integer;
  v_delta     bigint;
  v_unit      text;
begin
  /*
   * Only on the transition that records a return, and only for a model that
   * charges for distance. An update that touches anything else, or a second
   * write of the same reading, does nothing at all.
   */
  if new.return_odometer is null
     or old.return_odometer is not null
     or new.pricing_model = 'daily' then
    return new;
  end if;

  if new.pickup_odometer is null then
    return new;
  end if;

  v_actual := new.return_odometer - new.pickup_odometer;

  -- The progression constraint already refuses this, so it is belt and braces
  -- rather than a real path -- but a negative distance must never reach the
  -- arithmetic, where it would become a credit nobody agreed.
  if v_actual < 0 then
    raise exception 'The return reading is below the reading at hand-over.'
      using errcode = '23514';
  end if;

  v_billable := public.rental_billable_distance(
    new.pricing_model, v_actual, new.included_distance, new.billable_days);

  v_amount := public.rental_distance_charge_minor(
    new.pricing_model, v_actual, new.included_distance,
    new.billable_days, new.distance_rate_minor);

  v_unit := new.distance_unit;

  /*
   * What the estimate actually put on the contract. Read from the ledger
   * rather than recomputed, and the EXISTENCE of the line is what decides
   * which path this takes: a rental that billed nothing up front -- a
   * deliberate zero, an estimate a manager reversed, a draft that was never
   * given one -- owes the whole of the actual charge, and owes it as an
   * ordinary charge rather than as a settlement of something that never
   * happened.
   */
  select coalesce(sum(l.amount_minor), 0) into v_billed
    from public.rental_line_items l
   where l.rental_id = new.id and l.kind = 'distance'
     and l.distance_role = 'estimate' and l.reverses_line_item_id is null;

  if new.distance_billing = 'upfront_estimate' and exists (
    select 1 from public.rental_line_items l
     where l.rental_id = new.id and l.kind = 'distance'
       and l.distance_role = 'estimate' and l.reverses_line_item_id is null
  ) then
    v_delta := v_amount - v_billed;

    -- Outcome B: the odometer agreed with the estimate. Nothing to settle.
    if v_delta = 0 then
      return new;
    end if;

    -- Already settled. Nothing to do and nothing to complain about.
    if exists (
      select 1 from public.rental_line_items l
       where l.rental_id = new.id and l.kind = 'distance'
         and l.distance_role = 'reconciliation' and l.reverses_line_item_id is null
    ) then
      return new;
    end if;

    v_estimated := coalesce(new.estimated_distance, 0);

    insert into public.rental_line_items (
      organization_id, rental_id, kind, distance_role, description,
      quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order
    )
    values (
      new.organization_id, new.id, 'distance', 'reconciliation',
      case when v_delta > 0
        then 'Distance over the estimate: ' || v_billable || ' ' || v_unit ||
             ' driven against ' || v_estimated || ' ' || v_unit || ' estimated'
        else 'Distance under the estimate: ' || v_billable || ' ' || v_unit ||
             ' driven against ' || v_estimated || ' ' || v_unit || ' estimated'
      end,
      -- Positive, like every other line's quantity: a discount carries a
      -- positive quantity and a negative amount too, and the description says
      -- which way this went.
      abs(v_billable - v_estimated),
      new.distance_rate_minor,
      v_delta,
      new.currency, true, 100
    );

    return new;
  end if;

  /*
   * A legitimate zero. A rental driven nothing, or driven entirely within its
   * allowance, posts NO line rather than a line reading zero -- a zero charge
   * on a contract invites the question of what it is for, and the answer is
   * nothing.
   */
  if v_billable = 0 or v_amount = 0 then
    return new;
  end if;

  -- Already posted. Nothing to do and nothing to complain about.
  if exists (
    select 1 from public.rental_line_items l
     where l.rental_id = new.id
       and l.kind = 'distance'
       and l.distance_role = 'actual'
       and l.reverses_line_item_id is null
  ) then
    return new;
  end if;

  insert into public.rental_line_items (
    organization_id, rental_id, kind, distance_role, description,
    quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order
  )
  values (
    new.organization_id,
    new.id,
    'distance',
    'actual',
    'Distance: ' || v_billable || ' ' || v_unit,
    v_billable,
    new.distance_rate_minor,
    v_amount,
    new.currency,
    true,
    100
  );

  return new;
end;
$function$;


-- -----------------------------------------------------------------------------
-- 2. The estimate posted with the contract
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app.post_rental_estimated_distance_charge(p_rental_id uuid)
 RETURNS rental_line_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rental public.rentals;
  v_amount bigint;
  v_line   public.rental_line_items;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  if v_rental.distance_billing <> 'upfront_estimate' then
    return null;
  end if;

  if v_rental.estimated_distance is null then
    raise exception
      'This hire bills the estimated distance with the contract, so it needs an estimate. Zero is a valid answer.'
      using errcode = '23514';
  end if;

  select * into v_line from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'distance'
     and l.distance_role = 'estimate' and l.reverses_line_item_id is null;

  v_amount := public.rental_distance_charge_minor(
    v_rental.pricing_model, v_rental.estimated_distance, v_rental.included_distance,
    v_rental.billable_days, v_rental.distance_rate_minor);

  if v_line.id is not null then
    /*
     * A draft is still being written, and changing the expected distance on
     * one is ordinary. Restated rather than supplemented, because there is
     * one estimate and this is it -- and only while the rental is a draft:
     * once the contract is agreed, the estimate is what the customer was
     * billed, and correcting it is a reversal and a new charge, not a quiet
     * edit.
     */
    if v_rental.status = 'draft' then
      if v_amount = 0 then
        delete from public.rental_line_items where id = v_line.id;
        return null;
      end if;
      if v_line.amount_minor <> v_amount or v_line.quantity <> v_rental.estimated_distance then
        update public.rental_line_items
           set quantity = v_rental.estimated_distance,
               unit_amount_minor = v_rental.distance_rate_minor,
               amount_minor = v_amount,
               description = 'Estimated distance: ' || v_rental.estimated_distance || ' ' ||
                 v_rental.distance_unit || ' (reconciled at return)'
         where id = v_line.id
        returning * into v_line;
      end if;
    end if;
    -- Answered from the row that is already there, so a retried creation is a
    -- no-op rather than a failure over work already done.
    return v_line;
  end if;

  /*
   * A deliberate zero posts no line, exactly as a return driven nothing posts
   * none: a charge of nothing on a contract invites the question of what it
   * is for. The reconciliation at return still runs, and still settles the
   * whole of the actual distance, because it compares against what was
   * billed -- which is nothing.
   */
  if v_amount = 0 then
    return null;
  end if;

  insert into public.rental_line_items (
    organization_id, rental_id, kind, distance_role, description,
    quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order
  )
  values (
    v_rental.organization_id, p_rental_id, 'distance', 'estimate',
    'Estimated distance: ' || v_rental.estimated_distance || ' ' || v_rental.distance_unit ||
      ' (reconciled at return)',
    v_rental.estimated_distance, v_rental.distance_rate_minor, v_amount,
    v_rental.currency, true, 99
  )
  returning * into v_line;

  return v_line;
end;
$function$;


-- -----------------------------------------------------------------------------
-- Self-check
--
-- Two things, on a real return.
--
-- That the description no longer contains the rate, which is the defect; and
-- that `unit_amount_minor` still does, which is what the presentation layer
-- reads. A "fix" that dropped the rate from both would read correctly and say
-- nothing.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_org      uuid;
  v_vehicle  uuid;
  v_customer uuid;
  v_rental   uuid;
  v_line     public.rental_line_items;
begin
  insert into public.organizations (name, slug, default_currency)
  values ('Distance Wording Check', 'distance-wording-20261205', 'USD')
  returning id into v_org;

  insert into public.vehicles
    (organization_id, make, model, registration_plate, currency, odometer,
     daily_rate_minor, pricing_model, distance_rate_minor, included_distance)
  values (v_org, 'Mazda', 'Mazda3', 'MP023-1', 'USD', 0, 7500, 'daily_included', 190, 300)
  returning id into v_vehicle;

  insert into public.customers (organization_id, customer_type, first_name, last_name)
  values (v_org, 'individual', 'Wording', 'Check')
  returning id into v_customer;

  insert into public.rentals
    (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
     daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model,
     distance_rate_minor, included_distance, distance_unit, pickup_odometer)
  values (v_org, v_vehicle, v_customer,
          now(), now() + interval '3 days', 'USD', 'active',
          7500, 3, 2000, 0, 'daily_included', 190, 300, 'km', 1000)
  returning id into v_rental;

  update public.rentals
     set status = 'completed', returned_at = now(), return_odometer = 2200
   where id = v_rental;

  select * into v_line
    from public.rental_line_items
   where rental_id = v_rental and kind = 'distance' and distance_role = 'actual';

  if v_line.id is null then
    raise exception 'Distance wording: no distance charge was posted.';
  end if;

  -- The arithmetic, unchanged: 1,200 driven, 900 included, 300 billable at 190.
  if v_line.quantity <> 300 or v_line.unit_amount_minor <> 190 or v_line.amount_minor <> 57000 then
    raise exception 'Distance wording: the charge changed — % x % = %.',
      v_line.quantity, v_line.unit_amount_minor, v_line.amount_minor;
  end if;

  -- The sentence, with no money in it.
  if v_line.description ~ '\mper\M' or v_line.description ~ '\m190\M' then
    raise exception 'Distance wording: the rate is still written into the description (%).',
      v_line.description;
  end if;
  if v_line.description !~ '300' or v_line.description !~ 'km' then
    raise exception 'Distance wording: the description lost the distance (%).',
      v_line.description;
  end if;

  delete from public.rental_line_items where rental_id = v_rental;
  delete from public.payments where rental_id = v_rental;
  delete from public.rentals where id = v_rental;
  delete from public.customers where id = v_customer;
  delete from public.vehicles where id = v_vehicle;
  delete from public.organizations where id = v_org;
end
$verify$;
