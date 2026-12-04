-- =============================================================================
-- 20261203101100_rental_exceptions.sql
--
-- WP9 — Rental Exceptions. Two operations the desk had no honest way to
-- perform, and the accounting that makes them safe.
--
-- 1. A CUSTOMER WHO NEVER ARRIVED
--
-- The product could cancel a reservation and keep a fee. Neither record says
-- "they did not turn up" -- and an agency reviewing why its cars sat idle
-- cannot tell a customer who called to cancel from one who simply never
-- came.
--
-- The fee is NOT a new kind of charge, and finding that out was the useful
-- part. `app.settle_cancelled_rental` makes a cancelled booking charge its
-- cancellation fee AND NOTHING ELSE: it zeroes every other line. A `no_show_fee`
-- posted beside it would have been reversed the instant the booking closed,
-- which is exactly what the first version of this function did -- the money
-- looked right for one statement and was gone by the end of the transaction.
--
-- So the fee goes through `rental_cancel`, the certified path, and the fact
-- that distinguishes a no-show is recorded on the rental.
--
-- 2. A RETURN READING ENTERED WRONG
--
-- This is the one the production hardening prompt named as a WP9 candidate:
-- "Manager-authorized, auditable correction of incorrectly entered return
-- information". It is the hardest of the exception workflows because the
-- obvious implementation is the wrong one.
--
-- The obvious implementation updates `return_odometer` and recomputes the
-- distance charge. That silently replaces a charge the customer has already
-- been invoiced for, destroys the evidence of what was originally recorded,
-- and leaves an invoice stating a figure with nothing behind it.
--
-- So: the previous reading is preserved in a table of its own, the original
-- charge is left exactly as it stands, and the difference is posted as a
-- SIGNED CORRECTION beside it. The rental's total moves; its history does
-- not get rewritten. WP6's `rental_invoice_position` then reports the invoice
-- as understated or overstated, which is how the desk learns it has a
-- document to replace.
--
-- WHY THE CORRECTION IS A DISTANCE LINE AND NOT AN ADJUSTMENT
--
-- `app.recalculate_rental_totals` classifies any negative line that is not a
-- distance settlement as a DISCOUNT. A reading corrected downwards produces a
-- negative correction, and booking it as an adjustment would report it as a
-- discount the agency granted — the exact defect WP5A fixed for
-- reconciliations, reintroduced under another name. It is a distance line
-- with a role of its own, and the totals function is widened to recognise it.
--
-- WHY THE UNIQUE INDEX IS NARROWED RATHER THAN DROPPED
--
-- "One estimate, one actual, one reconciliation per rental" is what makes
-- "billed once, settled once" structural. That stays. Corrections are the one
-- role that may repeat, because a reading can be put right twice and the
-- second correction must not be refused by the first.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The index, narrowed by exactly one role
-- -----------------------------------------------------------------------------

drop index if exists public.rental_line_items_one_distance_line_per_role;

create unique index if not exists rental_line_items_one_distance_line_per_role
  on public.rental_line_items (rental_id, distance_role)
  where kind = 'distance'
    and reverses_line_item_id is null
    and distance_role <> 'correction';

comment on index public.rental_line_items_one_distance_line_per_role is
  'One unreversed estimate, one actual and one reconciliation per rental. Corrections are exempt and may repeat: a return reading can be put right more than once, and the second correction must not be refused by the first.';

-- -----------------------------------------------------------------------------
-- 2. A correction is not a discount
--
-- Rebuilt from the live definition with three marked changes and everything
-- else byte-identical. The three are the same three WP5A made for
-- `reconciliation`: a correction belongs with the charge it corrects, whether
-- it adds or subtracts.
-- -----------------------------------------------------------------------------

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
    -- WP9: and so does a correction to the reading behind it.
    coalesce(sum(l.amount_minor) filter (
      where l.reverses_line_item_id is null and l.kind <> 'base_rental'
        and (l.amount_minor > 0
             or l.distance_role in ('reconciliation', 'correction'))), 0)
      + coalesce(sum(l.amount_minor) filter (
          where o.id is not null and o.kind <> 'base_rental' and o.amount_minor > 0), 0),

    -- WP5A: and so it is not counted a second time as a discount.
    -- WP9: nor is a downward correction reported as a discount nobody granted.
    coalesce(-sum(l.amount_minor) filter (
      where l.reverses_line_item_id is null and l.amount_minor < 0
        and (l.distance_role is null
             or l.distance_role not in ('reconciliation', 'correction'))), 0)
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
-- 2b. A negative correction is a correction, not a malformed charge
--
-- `rental_line_items_discount_is_negative` says an ordinary charge is
-- positive and only a discount is negative, with two exceptions: a reversal,
-- and a distance reconciliation. A correction to a return reading that went
-- down is a third, for exactly the reason the second exists — settling
-- against a shorter journey is a reduction, and it is not a discount.
-- -----------------------------------------------------------------------------

alter table public.rental_line_items
  drop constraint if exists rental_line_items_discount_is_negative;

alter table public.rental_line_items
  add constraint rental_line_items_discount_is_negative
  check (
    reverses_line_item_id is not null
    or distance_role in ('reconciliation', 'correction')
    or (case when kind = 'discount' then amount_minor < 0 else amount_minor >= 0 end)
  );

comment on constraint rental_line_items_discount_is_negative on public.rental_line_items is
  'An ordinary charge is positive and a discount is negative. A reversal is excepted because reversing a discount takes it back, and is positive; a distance reconciliation and a reading correction are excepted because both can reduce a usage charge without anybody granting a concession. The integrity trigger and the one-of-each index are what keep all three honest.';

-- -----------------------------------------------------------------------------
-- 3. What was recorded before somebody put it right
--
-- A table rather than a column, because a reading can be corrected more than
-- once and "the previous value" is not one value. Append only: no update
-- policy, no delete policy, and the purge empties it with the rest.
-- -----------------------------------------------------------------------------

create table if not exists public.rental_odometer_corrections (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rental_id       uuid not null,

  previous_odometer integer not null check (previous_odometer >= 0),
  corrected_odometer integer not null check (corrected_odometer >= 0),

  /** Signed, stored, so every reader gets the same number. */
  difference integer generated always as (corrected_odometer - previous_odometer) stored,

  /** The correction line this produced, where the rental charges for distance. */
  line_item_id uuid references public.rental_line_items (id) on delete set null,
  amount_minor bigint not null default 0,
  currency     char(3) not null,

  reason text not null check (char_length(btrim(reason)) between 1 and 500),

  idempotency_key uuid,

  corrected_by uuid references auth.users (id) on delete set null,
  corrected_at timestamptz not null default clock_timestamp(),

  constraint rental_odometer_corrections_rental_fkey
    foreign key (rental_id, organization_id)
    references public.rentals (id, organization_id) on delete cascade,

  -- A correction that changes nothing is a row that says nothing, and it
  -- would still have to be read and explained by everybody who came after it.
  constraint rental_odometer_corrections_moved check (corrected_odometer <> previous_odometer)
);

comment on table public.rental_odometer_corrections is
  'What a rental''s return reading was before somebody put it right, and what the correction cost. Append only: the original charge is never replaced, so this is the evidence that explains the correction beside it.';

create unique index if not exists rental_odometer_corrections_idempotency_idx
  on public.rental_odometer_corrections (organization_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists rental_odometer_corrections_rental_idx
  on public.rental_odometer_corrections (rental_id, corrected_at);

alter table public.rental_odometer_corrections enable row level security;

drop policy if exists rental_odometer_corrections_select on public.rental_odometer_corrections;
create policy rental_odometer_corrections_select on public.rental_odometer_corrections
  for select to authenticated
  using (app.is_org_member(organization_id));

-- No insert policy. The only writer is the SECURITY DEFINER function below,
-- which checks the role itself; a client INSERT would be a correction with no
-- correction behind it.
-- `authenticated` is revoked first, not only `anon`. Supabase's default
-- privileges grant insert, update and delete on every new table to both, so
-- granting select alone would leave the other three standing -- and "the only
-- writer is the function" would be a claim rather than a fact.
revoke all on table public.rental_odometer_corrections from anon, authenticated;
grant select on table public.rental_odometer_corrections to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Putting a return reading right
-- -----------------------------------------------------------------------------

create or replace function public.rental_correct_return_odometer(
  p_rental_id        uuid,
  p_return_odometer  integer,
  p_reason           text,
  p_idempotency_key  uuid default null
)
returns public.rental_odometer_corrections
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rental     public.rentals;
  v_correction public.rental_odometer_corrections;
  v_previous   bigint;
  v_revised    bigint;
  v_delta      bigint;
  v_line       public.rental_line_items;
  v_old_units  integer;
  v_new_units  integer;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  /*
   * SECURITY DEFINER, so every gate is checked here by hand.
   *
   * This function writes `return_odometer`, which no client may update, and
   * posts a distance line, which `app.guard_rental_distance_charge` exists to
   * stop a client writing. Both are deliberate: the point of the operation is
   * that it is the ONLY way to change a finalised reading. What a definer
   * must then not do is skip the checks an invoker would have had applied to
   * it, so they are all restated below.
   */
  if not app.is_org_member(v_rental.organization_id) then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  if not app.has_min_role(v_rental.organization_id, 'manager') then
    raise exception 'Correcting a finalised return reading is a manager''s decision.'
      using errcode = '42501';
  end if;

  -- `billing_require_write`, not `may_write`: this is a definer function and
  -- so bypasses the policies that carry the same gate. The structural test in
  -- `billing-restricted-access.test.ts` looks for exactly this call on every
  -- definer write path, which is the point of looking for it.
  perform app.billing_require_write(v_rental.organization_id);

  -- A retry that already succeeded, answered before the checks it would now
  -- fail: the second attempt's reading equals the first attempt's result.
  if p_idempotency_key is not null then
    select * into v_correction
    from public.rental_odometer_corrections c
    where c.organization_id = v_rental.organization_id
      and c.idempotency_key = p_idempotency_key;
    if found then
      return v_correction;
    end if;
  end if;

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A correction has to say why.' using errcode = '22004';
  end if;

  if v_rental.return_odometer is null then
    raise exception 'This rental has no return reading to correct.' using errcode = '23514';
  end if;

  if p_return_odometer = v_rental.return_odometer then
    raise exception 'That is the reading already recorded.' using errcode = '23514';
  end if;

  if v_rental.pickup_odometer is not null and p_return_odometer < v_rental.pickup_odometer then
    raise exception 'The corrected reading is below the reading at hand-over.'
      using errcode = '23514';
  end if;

  /*
   * What the distance came to before and after, from the same functions the
   * original charge used. Recomputing it differently here is how two figures
   * that must agree stop agreeing.
   */
  if v_rental.pricing_model <> 'daily' and v_rental.pickup_odometer is not null then
    v_old_units := v_rental.return_odometer - v_rental.pickup_odometer;
    v_new_units := p_return_odometer - v_rental.pickup_odometer;

    v_previous := public.rental_distance_charge_minor(
      v_rental.pricing_model, v_old_units, v_rental.included_distance,
      v_rental.billable_days, v_rental.distance_rate_minor);

    v_revised := public.rental_distance_charge_minor(
      v_rental.pricing_model, v_new_units, v_rental.included_distance,
      v_rental.billable_days, v_rental.distance_rate_minor);

    v_delta := v_revised - v_previous;
  else
    v_delta := 0;
  end if;

  /*
   * The original charge is NOT touched.
   *
   * It is what the agency billed, and an invoice may already state it. The
   * difference is posted beside it as a correction, so the contract shows
   * both what was charged and what was put right — which is the only version
   * of this operation a customer can be shown.
   */
  if v_delta <> 0 then
    insert into public.rental_line_items (
      organization_id, rental_id, kind, distance_role, description,
      quantity, unit_amount_minor, amount_minor, currency, is_taxable, sort_order
    )
    values (
      v_rental.organization_id, v_rental.id, 'distance', 'correction',
      'Return reading corrected from ' || v_rental.return_odometer ||
        ' to ' || p_return_odometer || ' ' || v_rental.distance_unit,
      -- Quantity must be positive; the sign lives in the amount, as it does
      -- on a reconciliation.
      abs(v_new_units - v_old_units),
      v_rental.distance_rate_minor,
      v_delta,
      v_rental.currency,
      true,
      900
    )
    returning * into v_line;
  end if;

  insert into public.rental_odometer_corrections (
    organization_id, rental_id, previous_odometer, corrected_odometer,
    line_item_id, amount_minor, currency, reason, idempotency_key, corrected_by
  )
  values (
    v_rental.organization_id, v_rental.id, v_rental.return_odometer, p_return_odometer,
    v_line.id, coalesce(v_delta, 0), v_rental.currency, btrim(p_reason),
    p_idempotency_key, auth.uid()
  )
  returning * into v_correction;

  /*
   * The reading itself, last.
   *
   * `app.post_rental_distance_charge` fires on this update and does nothing,
   * because it only ever acts on the transition from no reading to a reading.
   * That is not an accident this relies on quietly: it is why the correction
   * above had to be posted by hand, and why posting it first cannot produce a
   * second charge from the trigger.
   */
  update public.rentals
     set return_odometer = p_return_odometer
   where id = p_rental_id;

  perform app.recalculate_rental_totals(p_rental_id);

  return v_correction;
end;
$$;

comment on function public.rental_correct_return_odometer(uuid, integer, text, uuid) is
  'Puts a finalised return reading right. Manager only. The previous reading is preserved, the original charge is left standing, and the difference is posted beside it as a signed correction.';

revoke all on function public.rental_correct_return_odometer(uuid, integer, text, uuid)
  from public, anon;
grant execute on function public.rental_correct_return_odometer(uuid, integer, text, uuid)
  to authenticated;

-- -----------------------------------------------------------------------------
-- 5. A customer who never arrived
--
-- SECURITY INVOKER, unlike the correction above, because everything it does
-- is something the caller may already do: post an ordinary charge, and cancel
-- a reservation. The manager check is restated because the fee is a charge
-- the customer will be asked to pay and the booking is closed in the same
-- breath; neither half should be a front-desk decision on its own.
-- -----------------------------------------------------------------------------

alter table public.rentals add column if not exists no_show_at timestamptz;

comment on column public.rentals.no_show_at is
  'When the agency recorded that the customer never collected the vehicle. Set only by public.rental_record_no_show; no client may write it, because the column is outside the column-level update grant.';

create index if not exists rentals_no_show_idx
  on public.rentals (organization_id, no_show_at)
  where no_show_at is not null;

create or replace function public.rental_record_no_show(
  p_rental_id uuid,
  p_fee_minor bigint default 0,
  p_reason    text default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rental public.rentals;
  v_reason text;
begin
  select * into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  /*
   * SECURITY DEFINER, so every gate is restated here by hand.
   *
   * It writes `no_show_at`, which is outside the column-level update grant
   * and so is writable by nobody else -- that is the point of the column.
   * What a definer must then not do is skip the checks an invoker would have
   * had applied to it.
   */
  if not app.is_org_member(v_rental.organization_id) then
    raise exception 'That rental does not exist.' using errcode = 'P0002';
  end if;

  if not app.has_min_role(v_rental.organization_id, 'manager') then
    raise exception 'Recording a no-show is a manager''s decision.' using errcode = '42501';
  end if;

  -- `billing_require_write`, not `may_write`: this is a definer function and
  -- so bypasses the policies that carry the same gate. The structural test in
  -- `billing-restricted-access.test.ts` looks for exactly this call on every
  -- definer write path, which is the point of looking for it.
  perform app.billing_require_write(v_rental.organization_id);

  /*
   * A retry that already succeeded, answered without an idempotency key.
   *
   * `no_show_at` is the record of the first attempt. Refusing instead --
   * which the status check below would do, the booking now being cancelled --
   * would tell an operator their retry failed when it had worked.
   */
  if v_rental.no_show_at is not null then
    return v_rental;
  end if;

  if v_rental.status <> 'reserved' then
    raise exception
      'Only a reservation can be recorded as a no-show. This hire is %.', v_rental.status
      using errcode = '23514';
  end if;

  if coalesce(p_fee_minor, 0) < 0 then
    raise exception 'A no-show fee cannot be negative.' using errcode = '23514';
  end if;

  v_reason := coalesce(nullif(btrim(p_reason), ''), 'The customer did not collect the vehicle.');

  -- Stamped before the cancellation, so a reader of the cancelled booking can
  -- never find it without the fact that explains it.
  update public.rentals set no_show_at = now() where id = p_rental_id;

  /*
   * Through the product's own cancellation, which is what releases the
   * vehicle, zeroes the hire that is not happening and settles whatever the
   * agency keeps. Writing any of that here instead would be a second
   * cancellation path, and the first time the two disagreed the car would
   * stay unavailable with no booking holding it.
   */
  v_rental := public.rental_cancel(
    p_rental_id, 'No-show. ' || v_reason, coalesce(p_fee_minor, 0));

  return v_rental;
end;
$$;

comment on function public.rental_record_no_show(uuid, bigint, text) is
  'Records that a customer never collected the vehicle: stamps the booking as a no-show and cancels it, keeping whatever the agency''s policy keeps, in one transaction. Manager only.';

revoke all on function public.rental_record_no_show(uuid, bigint, text) from public, anon;
grant execute on function public.rental_record_no_show(uuid, bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. The purge has to empty what this added
--
-- An account closure that left corrections behind would leave a record of a
-- customer's hire after the agency asked for all of it to go.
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
    -- rentals and customers; allocations reference invoices and payments,
    -- pricing amendments reference the charge lines, deposit release
    -- authorizations reference both payments and rentals, and invoices
    -- reference the rental they document
    'payment_allocations',
    'rental_invoices',
    'rental_pricing_amendments',
    'rental_deposit_releases',
    -- WP9: corrections point at the charge line they produced, so they are
    -- emptied before it
    'rental_odometer_corrections',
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

-- -----------------------------------------------------------------------------
-- Self-check
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'rental_odometer_corrections'
  ) then
    raise exception 'WP9: rental_odometer_corrections is missing.';
  end if;

  -- The narrowing must not have taken the guarantee with it.
  select exists (
    select 1 from pg_index i
     where i.indexrelid = 'public.rental_line_items_one_distance_line_per_role'::regclass
       and i.indisunique
  ) into v_ok;
  if not v_ok then
    raise exception 'WP9: one estimate, one actual and one reconciliation is no longer structural.';
  end if;

  if has_table_privilege('anon', 'public.rental_odometer_corrections', 'select') then
    raise exception 'WP9: anon can read odometer corrections.';
  end if;

  if has_table_privilege('authenticated', 'public.rental_odometer_corrections', 'insert') then
    raise exception 'WP9: a client can write a correction directly.';
  end if;

  if has_function_privilege(
       'anon',
       'public.rental_correct_return_odometer(uuid, integer, text, uuid)',
       'execute'
     ) then
    raise exception 'WP9: anon can correct a return reading.';
  end if;
end
$verify$;
