-- =============================================================================
-- WP5A — a daily-rate-plus-distance hire bills its estimate up front
--
-- THE BUSINESS RULE, confirmed by the owner. Under "Daily rate, plus distance"
-- the customer is charged for the days AND for the distance they say they
-- expect to drive, at the moment the contract is agreed. When the vehicle
-- comes back the odometer decides what the distance really was, and the
-- difference is settled then. The estimate stops being a quotation and becomes
-- part of what is owed.
--
-- The other four models are deliberately untouched. "Starting charge, plus
-- distance" and both included-distance models still charge distance from the
-- odometer at return, and "Daily rate, unlimited distance" charges none at
-- all.
--
-- WHAT A RENTAL REMEMBERS. Rentals created before today under Model C were
-- agreed on the old terms: nothing was billed up front, and the whole of the
-- distance is charged at return. Reading the new rule onto them would invent
-- a payment obligation nobody agreed to, and reading it off new ones would
-- bill the distance twice. So the rental says which it is, in a column, rather
-- than being guessed at from the presence of an estimate -- an estimate has
-- always been recordable and has never meant it was billed.
--
-- THE LEDGER. One charge ledger, as before: `rental_line_items`. A Model C
-- rental now carries at most two distance lines, and they say what they are --
-- the estimate that was billed, and the reconciliation that settled it. The
-- effective distance charge is their sum, which is the actual distance charge
-- exactly. Nothing posts the actual charge on top of the estimate.
--
--   Estimated distance charge   $78.00
--   Reconciliation              $58.50
--   Effective distance charge  $136.50   <- the actual charge, not $214.50
--
-- A rental under the old policy carries one line, marked `actual`, exactly as
-- it did before this migration existed.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Which policy a rental was agreed under
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'rental_distance_billing') then
    create type public.rental_distance_billing as enum ('on_return', 'upfront_estimate');
  end if;
end;
$$;

comment on type public.rental_distance_billing is
  'When the distance on a rental is charged: from the odometer at return, or estimated and billed with the contract and then reconciled. A property of the agreement, not of the pricing model, so that a change of policy never restates a contract somebody already signed.';

alter table public.rentals
  add column if not exists distance_billing public.rental_distance_billing;

-- Everything that already exists was agreed on the old terms. Stated, not
-- defaulted: a default would also catch new rows, and the trigger below is
-- what decides those.
update public.rentals set distance_billing = 'on_return' where distance_billing is null;

alter table public.rentals alter column distance_billing set not null;

comment on column public.rentals.distance_billing is
  'Whether this rental''s distance was billed up front from an estimate and reconciled at return, or charged from the odometer at return. Set when the rental is created and never afterwards; historical rentals read on_return.';

-- -----------------------------------------------------------------------------
-- 2. A new rental under Model C bills its estimate
--
-- Filled only when the caller did not state one, so a restore, an import or a
-- future correction tool can still write a rental under the old policy on
-- purpose. Frozen afterwards: the policy is a term of the agreement.
-- -----------------------------------------------------------------------------

create or replace function app.set_rental_distance_billing()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  if new.distance_billing is null then
    new.distance_billing := case
      when new.pricing_model = 'daily_distance' then 'upfront_estimate'::public.rental_distance_billing
      else 'on_return'::public.rental_distance_billing
    end;
  end if;
  return new;
end;
$fn$;

revoke all on function app.set_rental_distance_billing() from public, anon, authenticated;

comment on function app.set_rental_distance_billing() is
  'Gives a new rental its distance billing policy when the caller did not state one: up-front estimate for a daily-rate-plus-distance hire, odometer-at-return for every other model.';

drop trigger if exists rentals_set_distance_billing on public.rentals;
create trigger rentals_set_distance_billing
  before insert on public.rentals
  for each row execute function app.set_rental_distance_billing();

-- The agreed policy is as frozen as the agreed rates.
drop trigger if exists rentals_freeze_distance_billing on public.rentals;
create trigger rentals_freeze_distance_billing
  before update on public.rentals
  for each row execute function app.freeze_columns('distance_billing');

-- -----------------------------------------------------------------------------
-- 3. What a distance line is
--
-- `rental_line_items_one_distance_charge` gave a rental one unreversed
-- distance charge, full stop. That guarantee is kept exactly -- one `actual`
-- and one `estimate` are the same slot, and neither can be posted twice -- and
-- a second slot is opened for the reconciliation, which is a different thing
-- and has to be distinguishable from the estimate in the books and in the
-- reports rather than inferred from its sign or its wording.
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'rental_distance_role') then
    create type public.rental_distance_role as enum ('actual', 'estimate', 'reconciliation');
  end if;
end;
$$;

comment on type public.rental_distance_role is
  'What a distance line is: the whole charge worked out at return (actual), the estimate billed with the contract (estimate), or the difference settled against that estimate (reconciliation).';

alter table public.rental_line_items
  add column if not exists distance_role public.rental_distance_role;

update public.rental_line_items
   set distance_role = 'actual'
 where kind = 'distance' and distance_role is null;

alter table public.rental_line_items
  drop constraint if exists rental_line_items_distance_role_shape;

alter table public.rental_line_items
  add constraint rental_line_items_distance_role_shape check (
    (kind = 'distance') = (distance_role is not null)
  );

comment on constraint rental_line_items_distance_role_shape on public.rental_line_items is
  'Every distance line says what it is, and nothing else claims to be one.';

comment on column public.rental_line_items.distance_role is
  'For a distance line, which of the three it is. Null for every other kind of charge.';

drop index if exists public.rental_line_items_one_distance_charge;

create unique index if not exists rental_line_items_one_distance_line_per_role
  on public.rental_line_items (rental_id, distance_role)
  where kind = 'distance' and reverses_line_item_id is null;

comment on index public.rental_line_items_one_distance_line_per_role is
  'One unreversed distance line of each kind per rental. A retry, a concurrent return or a future caller cannot produce a second estimate or a second reconciliation, which is what makes "billed once, settled once" structural rather than guarded.';

-- -----------------------------------------------------------------------------
-- 4. Posting the estimate when the contract is agreed
-- -----------------------------------------------------------------------------

create or replace function app.post_rental_estimated_distance_charge(p_rental_id uuid)
returns public.rental_line_items
language plpgsql
security definer
set search_path = ''
as $fn$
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
                 v_rental.distance_unit || ' at ' || v_rental.distance_rate_minor || ' per ' ||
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
      ' at ' || v_rental.distance_rate_minor || ' per ' || v_rental.distance_unit ||
      ' (reconciled at return)',
    v_rental.estimated_distance, v_rental.distance_rate_minor, v_amount,
    v_rental.currency, true, 99
  )
  returning * into v_line;

  return v_line;
end;
$fn$;

revoke all on function app.post_rental_estimated_distance_charge(uuid) from public, anon, authenticated;

/*
 * The estimate is posted by the database, on every path that creates a
 * rental.
 *
 * A trigger rather than a call from `public.rental_create`, for two reasons.
 * The poster is SECURITY DEFINER and deliberately not executable by
 * `authenticated` -- a client that could call it could post an estimate
 * against somebody else's rental -- so a SECURITY INVOKER creation function
 * cannot call it without that grant being opened. And a trigger covers the
 * other ways a rental comes into being, a converted booking request among
 * them, which a call in one function would not.
 *
 * On UPDATE it fires only while the rental is a draft, which is the state the
 * poster itself will restate a line in. Once the contract is agreed, the
 * estimate is what the customer was billed.
 */
create or replace function app.rentals_post_estimated_distance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.distance_billing = 'upfront_estimate' and new.estimated_distance is not null then
    perform app.post_rental_estimated_distance_charge(new.id);
  end if;
  return null;
end;
$fn$;

revoke all on function app.rentals_post_estimated_distance() from public, anon, authenticated;

comment on function app.rentals_post_estimated_distance() is
  'Posts, or restates on a draft, the estimated distance charge whenever a rental that bills one is created or has its estimate changed.';

drop trigger if exists rentals_post_estimated_distance on public.rentals;
create trigger rentals_post_estimated_distance
  after insert on public.rentals
  for each row execute function app.rentals_post_estimated_distance();

drop trigger if exists rentals_restate_estimated_distance on public.rentals;
create trigger rentals_restate_estimated_distance
  after update of estimated_distance on public.rentals
  for each row when (new.status = 'draft')
  execute function app.rentals_post_estimated_distance();

comment on function app.post_rental_estimated_distance_charge(uuid) is
  'Posts the estimated distance charge for a rental billed up front. SECURITY DEFINER so it writes as the table owner and passes the distance-line guard, which is what keeps a client from posting one by hand. Idempotent: a second call answers from the line already there.';

-- -----------------------------------------------------------------------------
-- 5. Settling it at return
--
-- Three outcomes, and the middle one is the one worth stating: when the
-- odometer agrees with the estimate exactly, NOTHING is posted. A zero
-- adjustment is not an adjustment, and a line reading zero on a customer's
-- contract is a question with no answer.
-- -----------------------------------------------------------------------------

create or replace function app.post_rental_distance_charge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    v_billable || ' ' || v_unit || ' at ' || new.distance_rate_minor || ' per ' || v_unit,
    v_billable,
    new.distance_rate_minor,
    v_amount,
    new.currency,
    true,
    100
  );

  return new;
end;
$$;

comment on function app.post_rental_distance_charge() is
  'Settles the distance when a return is recorded: the whole charge for a rental billed at return, and only the difference for one whose estimate was billed with the contract. SECURITY DEFINER so it writes as the table owner and passes the line-item guard. Runs in the return''s own transaction: the charge and the return commit together or neither does.';

-- -----------------------------------------------------------------------------
-- 6. The arithmetic the check-in screen shows, from the server
--
-- Read-only and takes a proposed reading, so the desk sees the consequence of
-- what it is about to type before it types it, and sees the SAME arithmetic
-- the trigger will perform rather than a second implementation of it.
-- -----------------------------------------------------------------------------

create or replace function public.rental_distance_reconciliation(
  p_rental_id uuid,
  p_return_odometer integer default null
)
returns table (
  pricing_model public.rental_pricing_model,
  distance_billing public.rental_distance_billing,
  distance_unit text,
  currency text,
  tax_rate_bps integer,
  pickup_odometer integer,
  return_odometer integer,
  estimated_distance integer,
  actual_distance integer,
  distance_difference integer,
  allowance integer,
  billable_distance integer,
  distance_rate_minor bigint,
  estimated_charge_minor bigint,
  actual_charge_minor bigint,
  adjustment_minor bigint,
  tax_adjustment_minor bigint,
  total_adjustment_minor bigint,
  total_before_minor bigint,
  total_after_minor bigint,
  payments_minor bigint,
  balance_after_minor bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $fn$
declare
  v_rental  public.rentals;
  v_reading integer;
  v_actual  integer;
  v_billed  bigint;
  v_taxable bigint;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id;
  if v_rental.id is null then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  v_reading := coalesce(p_return_odometer, v_rental.return_odometer);

  if v_rental.pickup_odometer is null or v_reading is null then
    v_actual := null;
  else
    v_actual := greatest(v_reading - v_rental.pickup_odometer, 0);
  end if;

  select coalesce(sum(l.amount_minor), 0) into v_billed
    from public.rental_line_items l
   where l.rental_id = p_rental_id and l.kind = 'distance'
     and l.distance_role = 'estimate' and l.reverses_line_item_id is null;

  /*
   * The taxable sum as `app.recalculate_rental_totals` reads it: every taxable
   * line, reversals and discounts included, net. Derived here rather than
   * taken from a column because the rental keeps the tax it has, not the base
   * the tax was worked out from -- and working the adjustment's tax out as a
   * percentage of the adjustment alone drifts from the recalculated total by
   * a minor unit now and again. A preview that disagrees with the result by a
   * cent is a preview nobody trusts.
   */
  select coalesce(sum(l.amount_minor) filter (where l.is_taxable), 0) into v_taxable
    from public.rental_line_items l where l.rental_id = p_rental_id;

  pricing_model        := v_rental.pricing_model;
  distance_billing     := v_rental.distance_billing;
  distance_unit        := v_rental.distance_unit;
  currency             := v_rental.currency;
  tax_rate_bps         := v_rental.tax_rate_bps;
  pickup_odometer      := v_rental.pickup_odometer;
  return_odometer      := v_reading;
  estimated_distance   := v_rental.estimated_distance;
  actual_distance      := v_actual;
  distance_difference  := case
                            when v_actual is null then null
                            else v_actual - coalesce(v_rental.estimated_distance, 0)
                          end;
  allowance            := public.rental_distance_allowance(
                            v_rental.pricing_model, v_rental.included_distance,
                            v_rental.billable_days);
  billable_distance    := case
                            when v_actual is null then null
                            else public.rental_billable_distance(
                                   v_rental.pricing_model, v_actual,
                                   v_rental.included_distance, v_rental.billable_days)
                          end;
  distance_rate_minor  := v_rental.distance_rate_minor;
  estimated_charge_minor := v_billed;
  actual_charge_minor  := case
                            when v_actual is null then null
                            else public.rental_distance_charge_minor(
                                   v_rental.pricing_model, v_actual,
                                   v_rental.included_distance, v_rental.billable_days,
                                   v_rental.distance_rate_minor)
                          end;

  adjustment_minor := case
    when actual_charge_minor is null then null
    when v_rental.distance_billing = 'upfront_estimate' then actual_charge_minor - v_billed
    else actual_charge_minor
  end;

  /*
   * Tax on the adjustment, worked out the way the totals are: on the taxable
   * sum, rounded once. Deriving it as a percentage of the adjustment alone
   * would drift from the recalculated total by a minor unit now and again,
   * and a preview that disagrees with the result by a cent is a preview
   * nobody trusts.
   */
  tax_adjustment_minor := case
    when adjustment_minor is null then null
    else round(greatest(v_taxable + adjustment_minor, 0)::numeric
               * coalesce(v_rental.tax_rate_bps, 0) / 10000.0)::bigint
         - coalesce(v_rental.tax_minor, 0)
  end;

  total_adjustment_minor := case
    when adjustment_minor is null then null
    else adjustment_minor + tax_adjustment_minor
  end;

  total_before_minor := coalesce(v_rental.total_minor, 0);
  total_after_minor  := case
    when total_adjustment_minor is null then total_before_minor
    else total_before_minor + total_adjustment_minor
  end;
  /*
   * What has actually been received, which is not the same question as what
   * was billed. `amount_paid_minor` is the figure the rental itself keeps and
   * the figure `balance_due_minor` is generated from, so the preview and the
   * rental cannot disagree about it.
   */
  payments_minor      := coalesce(v_rental.amount_paid_minor, 0);
  balance_after_minor := total_after_minor - payments_minor;

  return next;
end;
$fn$;

revoke all on function public.rental_distance_reconciliation(uuid, integer) from public, anon;
grant execute on function public.rental_distance_reconciliation(uuid, integer)
  to authenticated, service_role;

comment on function public.rental_distance_reconciliation(uuid, integer) is
  'What recording this return reading would do to the money: the distance driven against the distance estimated, the adjustment and its tax, the revised total, what has actually been paid and what would then be outstanding. Read-only, and the same arithmetic the posting trigger performs, so the desk is shown the result rather than a second opinion about it.';

-- -----------------------------------------------------------------------------
-- 7. The migration checks its own work
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  select exists (
    select 1 from pg_index i
     where i.indexrelid = 'public.rental_line_items_one_distance_line_per_role'::regclass
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the distance-line index is missing.';
  end if;

  select exists (
    select 1 from pg_attribute
     where attrelid = 'public.rentals'::regclass
       and attname = 'distance_billing' and attnotnull
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: rentals.distance_billing is missing or nullable.';
  end if;

  select exists (
    select 1 from public.rentals where distance_billing is null
  ) into v_ok;
  if v_ok then
    raise exception 'WP5A: a rental was left without a distance billing policy.';
  end if;

  select exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'post_rental_estimated_distance_charge'
       and p.prosecdef
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the estimate poster is missing or is not SECURITY DEFINER.';
  end if;

  select has_function_privilege('anon', 'public.rental_distance_reconciliation(uuid, integer)', 'EXECUTE')
    into v_ok;
  if v_ok then
    raise exception 'WP5A: anon can execute the reconciliation preview.';
  end if;
end;
$verify$;

-- -----------------------------------------------------------------------------
-- 8. A settlement that reduces the bill is not a discount
--
-- Two rules had to learn the difference, and the difference matters: a
-- discount is a commercial decision somebody made, and a reconciliation is the
-- odometer disagreeing with an estimate. Reporting the second as the first
-- would tell an agency it had given away money it never gave away.
-- -----------------------------------------------------------------------------

alter table public.rental_line_items
  drop constraint if exists rental_line_items_discount_is_negative;

alter table public.rental_line_items
  add constraint rental_line_items_discount_is_negative
  check (
    reverses_line_item_id is not null
    or distance_role = 'reconciliation'
    or (case when kind = 'discount' then amount_minor < 0 else amount_minor >= 0 end)
  );

comment on constraint rental_line_items_discount_is_negative on public.rental_line_items is
  'An ordinary charge is positive and a discount is negative. A reversal is excepted because reversing a discount takes it back, and is positive; a distance reconciliation is excepted because settling an estimate against a shorter journey is a reduction, and the integrity trigger and the one-of-each index are what keep both honest.';

/*
 * app.recalculate_rental_totals, reconstructed from the live definition.
 * Everything outside the two marked blocks is byte-identical to the deployed
 * body.
 */
create or replace function app.recalculate_rental_totals(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_base      bigint;
  v_extras    bigint;
  v_discount  bigint;
  v_taxable   bigint;
  v_tax       bigint;
  v_rate      integer;
  v_status    public.rental_status;
begin
  select r.tax_rate_bps, r.status into v_rate, v_status
  from public.rentals r
  where r.id = p_rental_id;

  if v_rate is null then
    return;
  end if;

  select
    coalesce(sum(l.amount_minor) filter (
      where l.reverses_line_item_id is null and l.kind = 'base_rental' and l.amount_minor > 0), 0)
      + coalesce(sum(l.amount_minor) filter (where o.kind = 'base_rental'), 0),

    -- WP5A: a distance reconciliation belongs with the charge it settles,
    -- whichever way it went. It is part of what the hire came to, not an
    -- extra when it adds and a discount when it subtracts.
    coalesce(sum(l.amount_minor) filter (
      where l.reverses_line_item_id is null and l.kind <> 'base_rental'
        and (l.amount_minor > 0 or l.distance_role = 'reconciliation')), 0)
      + coalesce(sum(l.amount_minor) filter (
          where o.id is not null and o.kind <> 'base_rental' and o.amount_minor > 0), 0),

    -- WP5A: and so it is not counted a second time as a discount.
    coalesce(-sum(l.amount_minor) filter (
      where l.reverses_line_item_id is null and l.amount_minor < 0
        and l.distance_role is distinct from 'reconciliation'), 0)
      - coalesce(sum(l.amount_minor) filter (where o.amount_minor < 0), 0),

    coalesce(sum(l.amount_minor) filter (where l.is_taxable), 0)
    into v_base, v_extras, v_discount, v_taxable
  from public.rental_line_items l
  left join public.rental_line_items o on o.id = l.reverses_line_item_id
  where l.rental_id = p_rental_id;

  -- Tax applies to the taxable lines net of any taxable discount, never to the
  -- deposit, which is not a charge at all.
  v_tax := round(greatest(v_taxable, 0)::numeric * v_rate / 10000.0)::bigint;

  if v_base + v_extras - v_discount + v_tax < 0 then
    raise exception 'The discount on this contract exceeds its charges.'
      using errcode = '23514';
  end if;

  perform set_config('app.rental_totals_sync', 'on', true);
  update public.rentals r
     set subtotal_minor = v_base,
         extras_minor   = v_extras,
         discount_minor = v_discount,
         tax_minor      = v_tax,
         total_minor    = v_base + v_extras - v_discount + v_tax
   where r.id = p_rental_id;
  perform set_config('app.rental_totals_sync', 'off', true);
end;
$function$;

-- -----------------------------------------------------------------------------
-- 9. A reversal of a distance line is a distance line
--
-- `rental_line_items_distance_role_shape` requires every distance line to say
-- which of the three it is, and a reversal is one -- it carries the kind of the
-- charge it takes back, and it has to carry its role too, or the constraint
-- refuses a correction a manager is entitled to make.
--
-- Reconstructed from the live definition. Everything outside the marked line is
-- byte-identical to the deployed body.
-- -----------------------------------------------------------------------------

create or replace function public.rental_reverse_charge(p_line_item_id uuid, p_reason text)
returns public.rental_line_items
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_original public.rental_line_items;
  v_reversal public.rental_line_items;
begin
  select * into v_original
    from public.rental_line_items l
   where l.id = p_line_item_id;

  if v_original.id is null then
    raise exception 'Charge not found.' using errcode = 'P0002';
  end if;

  if v_original.kind = 'base_rental' then
    raise exception
      'The hire itself is changed by repricing, extension or an early return, not by a reversal.'
      using errcode = '23514';
  end if;

  if v_original.reverses_line_item_id is not null then
    raise exception 'A reversal cannot itself be reversed.' using errcode = '23514';
  end if;

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reversal has to say why.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.rental_line_items x
     where x.reverses_line_item_id = v_original.id
  ) then
    raise exception 'That charge has already been reversed.' using errcode = '23505';
  end if;

  insert into public.rental_line_items (
    organization_id, rental_id, kind, distance_role, description,
    quantity, unit_amount_minor, amount_minor, currency,
    is_taxable, sort_order, created_by,
    reverses_line_item_id, reversal_reason
  ) values (
    v_original.organization_id,
    v_original.rental_id,
    v_original.kind,
    -- WP5A: the role travels with the kind.
    v_original.distance_role,
    'Reversal — ' || v_original.description,
    v_original.quantity,
    -v_original.unit_amount_minor,
    -v_original.amount_minor,
    v_original.currency,
    v_original.is_taxable,
    v_original.sort_order,
    auth.uid(),
    v_original.id,
    btrim(p_reason)
  )
  returning * into v_reversal;

  return v_reversal;
end;
$function$;
