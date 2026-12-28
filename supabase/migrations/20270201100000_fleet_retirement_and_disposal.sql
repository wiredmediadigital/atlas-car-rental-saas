-- =============================================================================
-- F-9: a vehicle can leave the fleet
-- =============================================================================
--
-- THE GAP. Pevvy records how a vehicle arrived -- the date, the price, the
-- method, the supplier -- and had no way to record that it left. A fleet
-- that cannot be retired accumulates cars that no longer exist: they count
-- towards the plan's vehicle limit, they appear in availability searches, and
-- every utilisation figure is divided by a denominator that includes them.
-- Archiving a vehicle hid it and said nothing about why it was gone.
--
-- WHAT THIS DOES NOT DO, and will not.
--
--   * **No accounting treatment.** There is no book value here, no
--     depreciation schedule, no useful-life assumption, and no gain or loss.
--     Those are decisions an accountant makes under a standard, in a
--     jurisdiction, for a business; a rental system that invented them would
--     be putting figures in front of an owner that look authoritative and
--     are not.
--   * **No automatic posting.** A disposal writes nothing to
--     `rental_line_items`, `payments` or `expenses`. The proceeds are recorded
--     as a fact about the vehicle, and an agency that wants them in its books
--     records them in its books.
--   * **No arithmetic the agency did not supply.** The report below reports
--     proceeds, acquisition price, and their plain difference, labelled as
--     exactly that, and only when the two are in the same currency.
--
-- WHAT IT DOES DO. It records what happened to a vehicle, refuses to retire
-- one that is still committed, takes it out of the fleet, and can be reversed
-- by an administrator when somebody records the wrong car -- without deleting
-- the record of either the mistake or its correction.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. How a vehicle can leave.
--
--    Five, and `other` is one of them deliberately: a list that cannot say
--    "something else" makes people pick the nearest wrong answer.
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'vehicle_disposal_method') then
    create type public.vehicle_disposal_method as enum (
      'sold', 'written_off', 'returned_to_lessor', 'scrapped', 'other'
    );
  end if;
end;
$$;

create table if not exists public.vehicle_disposals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vehicle_id uuid not null,

  method public.vehicle_disposal_method not null,
  disposed_on date not null,

  /*
   * What the agency received, if anything. Zero is a real answer -- a vehicle
   * scrapped for nothing, or written off with the insurer paying the finance
   * company rather than the agency -- and is different from "not recorded",
   * which is null.
   */
  proceeds_minor bigint check (proceeds_minor is null or proceeds_minor >= 0),
  proceeds_currency public.currency_code,

  /** Who bought it, who wrote it off, which lessor took it back. */
  counterparty text check (counterparty is null or char_length(btrim(counterparty)) between 1 and 160),
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 2000),

  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),

  /*
   * A disposal recorded against the wrong car is a mistake somebody has to be
   * able to undo. It is undone by reversing it, not by deleting it: a fleet
   * that silently loses the record of a vehicle having been retired and
   * un-retired is a fleet nobody can reconcile.
   */
  reversed_at timestamptz,
  reversed_by uuid references auth.users(id) on delete set null,
  reversal_reason text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint vehicle_disposals_vehicle_fkey
    foreign key (vehicle_id, organization_id)
    references public.vehicles(id, organization_id) on delete restrict,
  constraint vehicle_disposals_proceeds_currency_check
    check ((proceeds_minor is null) = (proceeds_currency is null)),
  constraint vehicle_disposals_reversal_check
    check (
      (reversed_at is null and reversed_by is null and reversal_reason is null)
      or (reversed_at is not null and length(btrim(coalesce(reversal_reason, ''))) > 0)
    )
);

/*
 * One LIVE disposal per vehicle. A reversed one stays, so a vehicle can be
 * retired, un-retired and retired again, and the history reads in order.
 */
create unique index if not exists vehicle_disposals_one_live
  on public.vehicle_disposals (vehicle_id)
  where reversed_at is null;

create index if not exists vehicle_disposals_org_idx
  on public.vehicle_disposals (organization_id, disposed_on desc);

comment on table public.vehicle_disposals is
  'How a vehicle left the fleet, and what the agency received for it. A record of fact, not an accounting entry: no book value, no depreciation, no gain or loss, and nothing posted to any ledger.';

alter table public.vehicle_disposals enable row level security;

drop policy if exists vehicle_disposals_select on public.vehicle_disposals;
create policy vehicle_disposals_select
  on public.vehicle_disposals for select
  to authenticated
  using (app.is_org_member(organization_id));

-- Every write goes through a function that checks the role and the vehicle's
-- commitments. A disposal a client could insert would be a vehicle a client
-- could remove from the fleet by hand.
revoke all on public.vehicle_disposals from anon, authenticated;
grant select on public.vehicle_disposals to authenticated;

drop trigger if exists vehicle_disposals_set_updated_at on public.vehicle_disposals;
create trigger vehicle_disposals_set_updated_at
  before update on public.vehicle_disposals
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Retiring one.
--
--    An administrator's decision, not a manager's. Taking a car off the road
--    is operational and reversible by the next person on shift; selling it is
--    neither.
-- -----------------------------------------------------------------------------

create or replace function public.vehicle_dispose(
  p_vehicle_id uuid,
  p_method public.vehicle_disposal_method,
  p_disposed_on date,
  p_proceeds_minor bigint default null,
  p_proceeds_currency public.currency_code default null,
  p_counterparty text default null,
  p_reference text default null,
  p_notes text default null
)
returns public.vehicle_disposals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_vehicle public.vehicles;
  v_disposal public.vehicle_disposals;
  v_blocker text;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id for update;
  if v_vehicle.id is null
     or not app.is_org_member(v_vehicle.organization_id)
     or not app.has_min_role(v_vehicle.organization_id, 'admin'::public.org_role) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_vehicle.organization_id);

  if v_vehicle.archived_at is not null then
    raise exception 'This vehicle has already left the fleet.' using errcode = '23514';
  end if;

  if p_disposed_on is null then
    raise exception 'Record the date the vehicle left the fleet.' using errcode = '23514';
  end if;
  if p_disposed_on > (now() at time zone 'UTC')::date + 1 then
    raise exception 'A vehicle cannot be recorded as disposed of in the future.'
      using errcode = '23514';
  end if;
  if v_vehicle.acquired_on is not null and p_disposed_on < v_vehicle.acquired_on then
    raise exception 'The disposal date is before the vehicle was acquired.'
      using errcode = '23514';
  end if;

  /*
   * A vehicle still spoken for cannot leave. Checked one commitment at a time
   * so the refusal names the one that is in the way -- "this vehicle is
   * committed" sends somebody hunting through three screens.
   */
  if exists (
    select 1 from public.rentals r
     where r.organization_id = v_vehicle.organization_id
       and r.vehicle_id = v_vehicle.id
       and r.status = 'active'
  ) then
    raise exception 'This vehicle is out on an active rental. It has to come back first.'
      using errcode = 'P0001';
  end if;

  select r.reference into v_blocker
    from public.rentals r
   where r.organization_id = v_vehicle.organization_id
     and r.vehicle_id = v_vehicle.id
     and r.status = 'reserved'
   order by r.starts_at
   limit 1;
  if v_blocker is not null then
    raise exception 'Reservation % still holds this vehicle. Move it to another car or cancel it first.',
      v_blocker using errcode = 'P0001';
  end if;

  select m.reference into v_blocker
    from public.maintenance_records m
   where m.organization_id = v_vehicle.organization_id
     and m.vehicle_id = v_vehicle.id
     and m.status in ('scheduled', 'in_progress')
   order by coalesce(m.actual_start, m.scheduled_start)
   limit 1;
  if v_blocker is not null then
    raise exception 'Maintenance % is still open on this vehicle. Complete or cancel it first.',
      v_blocker using errcode = 'P0001';
  end if;

  if p_proceeds_minor is not null and p_proceeds_currency is null then
    raise exception 'Say which currency the proceeds are in.' using errcode = '23514';
  end if;

  insert into public.vehicle_disposals (
    organization_id, vehicle_id, method, disposed_on,
    proceeds_minor, proceeds_currency,
    counterparty, reference, notes, recorded_by
  ) values (
    v_vehicle.organization_id, v_vehicle.id, p_method, p_disposed_on,
    p_proceeds_minor, p_proceeds_currency,
    nullif(btrim(coalesce(p_counterparty, '')), ''),
    nullif(btrim(coalesce(p_reference, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    (select auth.uid())
  )
  returning * into v_disposal;

  -- Out of the fleet. `unavailable` rather than a new status: the enum is read
  -- by availability, by the calendar and by every badge in the product, and a
  -- sixth value would need all of them to learn it. `archived_at` is what
  -- actually removes the vehicle from the fleet, and the disposal record is
  -- what says why.
  perform set_config('pevvy.vehicle_status_write', 'on', true);
  update public.vehicles
     set status = 'unavailable',
         archived_at = now()
   where id = p_vehicle_id;
  perform set_config('pevvy.vehicle_status_write', 'off', true);

  return v_disposal;
end;
$fn$;

comment on function public.vehicle_dispose(uuid, public.vehicle_disposal_method, date, bigint, public.currency_code, text, text, text) is
  'Records that a vehicle left the fleet and takes it out of service. Refuses a vehicle still on hire, still reserved, or with maintenance open, naming the one that is in the way. Posts nothing to any ledger and computes no gain or loss.';

revoke all on function public.vehicle_dispose(uuid, public.vehicle_disposal_method, date, bigint, public.currency_code, text, text, text) from public, anon;
grant execute on function public.vehicle_dispose(uuid, public.vehicle_disposal_method, date, bigint, public.currency_code, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Undoing one.
-- -----------------------------------------------------------------------------

create or replace function public.vehicle_disposal_reverse(
  p_vehicle_id uuid,
  p_reason text
)
returns public.vehicle_disposals
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_vehicle public.vehicles;
  v_disposal public.vehicle_disposals;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id for update;
  if v_vehicle.id is null
     or not app.is_org_member(v_vehicle.organization_id)
     or not app.has_min_role(v_vehicle.organization_id, 'admin'::public.org_role) then
    raise exception 'Vehicle not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_vehicle.organization_id);

  if length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why this disposal is being reversed.'
      using errcode = '23514',
            hint = 'A vehicle coming back into the fleet without a reason is a fleet nobody can reconcile.';
  end if;

  select * into v_disposal from public.vehicle_disposals
   where vehicle_id = p_vehicle_id and reversed_at is null
   for update;
  if v_disposal.id is null then
    raise exception 'This vehicle has no disposal to reverse.' using errcode = 'P0002';
  end if;

  /*
   * The plan's vehicle limit is NOT checked here, and not because it does not
   * apply. `app.enforce_vehicle_limit` already fires on exactly the
   * archived-to-active transition the update below performs, and raises 55000
   * if the agency is at its limit. Checking it a second time here would be a
   * second place for the rule to be written, and the two would eventually
   * disagree about what the limit is.
   */

  update public.vehicle_disposals
     set reversed_at = now(),
         reversed_by = (select auth.uid()),
         reversal_reason = btrim(p_reason)
   where id = v_disposal.id
  returning * into v_disposal;

  perform set_config('pevvy.vehicle_status_write', 'on', true);
  update public.vehicles
     set status = 'available',
         archived_at = null
   where id = p_vehicle_id;
  perform set_config('pevvy.vehicle_status_write', 'off', true);

  return v_disposal;
end;
$fn$;

comment on function public.vehicle_disposal_reverse(uuid, text) is
  'Brings a disposed vehicle back into the fleet, keeping both the disposal and the reason it was reversed. Passes the plan vehicle limit, because a reversal adds a vehicle.';

revoke all on function public.vehicle_disposal_reverse(uuid, text) from public, anon;
grant execute on function public.vehicle_disposal_reverse(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. A vehicle that has left cannot be quietly brought back by an UPDATE.
--
--    `archived_at` is an ordinary column a member of staff can clear through
--    the vehicles policy. Without this, un-archiving would restore a sold car
--    to the fleet with its disposal still standing -- a vehicle that is both
--    retired and available.
-- -----------------------------------------------------------------------------

create or replace function app.guard_disposed_vehicle_restore()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if old.archived_at is null or new.archived_at is not null then
    return new;
  end if;
  if exists (
    select 1 from public.vehicle_disposals d
     where d.vehicle_id = new.id and d.reversed_at is null
  ) then
    raise exception 'This vehicle was retired from the fleet. Reverse the disposal to bring it back.'
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

comment on function app.guard_disposed_vehicle_restore() is
  'Refuses to un-archive a vehicle that still carries a live disposal, which would leave it both retired and available.';

revoke all on function app.guard_disposed_vehicle_restore() from public, anon, authenticated;

drop trigger if exists vehicles_guard_disposed_restore on public.vehicles;
create trigger vehicles_guard_disposed_restore
  before update of archived_at on public.vehicles
  for each row execute function app.guard_disposed_vehicle_restore();

-- -----------------------------------------------------------------------------
-- 5. Reporting it.
--
--    Proceeds, acquisition price, and the difference between them -- which is
--    a difference between two recorded figures and is NOT a gain, a loss, or
--    any other accounting result. It is null whenever the two are in different
--    currencies or either is missing, because a difference nobody can compute
--    honestly is better left empty than guessed.
-- -----------------------------------------------------------------------------

create or replace function public.report_vehicle_disposals(
  p_organization_id uuid,
  p_from date,
  p_to date
)
returns table (
  disposal_id uuid,
  vehicle_id uuid,
  registration_plate text,
  make text,
  model text,
  model_year smallint,
  method public.vehicle_disposal_method,
  disposed_on date,
  acquired_on date,
  /** Whole days the agency held it, when both dates are known. */
  days_held integer,
  proceeds_minor bigint,
  proceeds_currency public.currency_code,
  acquisition_price_minor bigint,
  acquisition_currency public.currency_code,
  /** Proceeds less acquisition price. Null unless both are known, in one currency. */
  proceeds_less_acquisition_minor bigint,
  counterparty text,
  reference text,
  recorded_at timestamptz,
  recorded_by_name text
)
/*
 * SECURITY INVOKER, like every other `report_*` function in this schema, and
 * `reports.test.ts` asserts that there are no exceptions. Row-level security
 * decides what a report sees: `vehicle_disposals` and `vehicles` are both
 * readable to members of the agency, and `profiles` is readable to colleagues
 * who share one, so the actor's name resolves without privilege. A definer
 * report would be a second authorization surface beside the policies, which
 * is exactly the thing this product keeps refusing to build.
 */
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
begin
  perform app.assert_report_access(p_organization_id);
  if p_to <= p_from then
    raise exception 'The reporting period must end after it starts.' using errcode = '22023';
  end if;

  return query
  select
    d.id,
    v.id,
    v.registration_plate,
    v.make,
    v.model,
    v.model_year,
    d.method,
    d.disposed_on,
    v.acquired_on,
    case when v.acquired_on is not null then (d.disposed_on - v.acquired_on) end,
    d.proceeds_minor,
    d.proceeds_currency,
    v.acquisition_price_minor,
    v.acquisition_currency,
    case
      when d.proceeds_minor is not null
       and v.acquisition_price_minor is not null
       and d.proceeds_currency is not distinct from v.acquisition_currency
      then d.proceeds_minor - v.acquisition_price_minor
    end,
    d.counterparty,
    d.reference,
    d.recorded_at,
    actor.name
  from public.vehicle_disposals d
  join public.vehicles v on v.id = d.vehicle_id
  left join lateral (
    select coalesce(nullif(btrim(pr.full_name), ''), pr.email) as name
      from public.profiles pr where pr.id = d.recorded_by
  ) actor on true
  where d.organization_id = p_organization_id
    and d.reversed_at is null
    and d.disposed_on >= p_from
    and d.disposed_on < p_to
  order by d.disposed_on desc, v.registration_plate;
end;
$fn$;

comment on function public.report_vehicle_disposals(uuid, date, date) is
  'Vehicles retired in a period, with what the agency received and what it had paid. The difference between the two is a difference between two recorded figures and is not a gain, a loss, or any accounting result: no depreciation is applied and nothing is posted.';

revoke all on function public.report_vehicle_disposals(uuid, date, date) from public, anon;
grant execute on function public.report_vehicle_disposals(uuid, date, date) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Purge. A disposal is tenant-owned and references the vehicle.
--
--    The WHOLE list again, in the order 20270131100000 left it, with one entry
--    added before `vehicles`. The verify block below checks the names in both
--    directions and the ordering against every restricting foreign key, so a
--    partial restatement fails here rather than in a suite somebody might not
--    run.
-- -----------------------------------------------------------------------------

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    'notification_preferences', 'notification_states', 'notification_events',
    'customer_messages',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- A condition photo holds its inspection and assignment with `on delete
    -- restrict`, so it goes before both.
    'rental_condition_photos',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    -- Half of a deposit deduction is a payment pointing at the charge it
    -- settles, with `on delete restrict`.
    'payments',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    -- A disposal holds its vehicle with `on delete restrict`.
    'vehicle_disposals',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 7. The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_tables text[];
  v_expected text[] := array[
    'booking_leads', 'customer_documents', 'customer_eligibility_commitment_approvals',
    'customer_eligibility_events', 'customer_identity_decisions', 'customer_import_sessions',
    'customer_messages', 'customers', 'expense_attachments', 'expense_categories',
    'expense_change_events', 'expense_vendors', 'expenses', 'financing_agreements',
    'financing_change_events', 'financing_documents', 'financing_installments',
    'financing_payments', 'gps_positions', 'gps_provider_connections',
    'gps_provider_credentials', 'gps_sync_runs', 'gps_unit_assignments', 'gps_units',
    'incident_attachments', 'incidents', 'lenders', 'maintenance_documents',
    'maintenance_records', 'notification_events', 'notification_preferences',
    'notification_states', 'optional_product_taxes', 'optional_product_vehicles',
    'optional_products', 'organization_invitations', 'organization_members',
    'organization_settings', 'organization_tax_versions', 'organization_taxes',
    'organization_team_events', 'payment_allocations', 'payments',
    'rental_assignment_backfill_anomalies', 'rental_assignment_corrections',
    'rental_condition_photos', 'rental_contracts', 'rental_deposit_releases',
    'rental_deposit_requirement_adjustments', 'rental_drivers', 'rental_invoices',
    'rental_line_item_optional_products', 'rental_line_items',
    'rental_odometer_corrections', 'rental_pricing_amendments',
    'rental_proposed_charges', 'rental_protection_decision_events',
    'rental_vehicle_assignments', 'rental_vehicle_inspections', 'rentals',
    'security_events', 'vehicle_disposals', 'vehicle_documents', 'vehicle_images',
    'vehicles'
  ];
  v_violation text;
begin
  v_tables := app.organization_purge_tables();

  if array_length(v_tables, 1) <> array_length(v_expected, 1) then
    raise exception 'The purge list is % entries; % were expected.',
      array_length(v_tables, 1), array_length(v_expected, 1);
  end if;

  /*
   * Identity in both directions, as SET MEMBERSHIP. A count alone would let
   * one table be swapped for another and still pass, which is why this is
   * spelled out rather than counted.
   *
   * It is deliberately NOT a comparison of two sorted arrays. That is what
   * this block did first, and it passed on PGlite and failed on real
   * PostgreSQL: `order by` uses the database's collation, and under
   * `en_US.UTF-8` the underscore is ignored at the primary level, so
   * `optional_products` sorts BEFORE `optional_product_taxes` while under C
   * collation it sorts after. The assertion then reported "Added: none.
   * Missing: none" and refused the migration anyway -- a failure that would
   * have stopped `supabase db push` halfway through a staging apply.
   *
   * Membership asks the question the assertion is actually about, and asks it
   * the same way whatever the database is collating with.
   */
  if exists (select 1 from unnest(v_tables) x where not (x = any(v_expected)))
     or exists (select 1 from unnest(v_expected) x where not (x = any(v_tables)))
  then
    raise exception 'The purge list no longer names the same tables. Added: %. Missing: %.',
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_tables) x where not (x = any(v_expected))),
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_expected) x where not (x = any(v_tables)));
  end if;

  -- And no name appears twice, which a membership check on its own would miss.
  if array_length(v_tables, 1) <> (select count(distinct t) from unnest(v_tables) as t) then
    raise exception 'The purge list names the same table more than once.';
  end if;

  select cc.relname || ' is purged after ' || pc.relname || ', which refuses the delete'
    into v_violation
    from pg_constraint c
    join pg_class cc on cc.oid = c.conrelid
    join pg_class pc on pc.oid = c.confrelid
    join pg_namespace cn on cn.oid = cc.relnamespace
    join pg_namespace pn on pn.oid = pc.relnamespace
   where c.contype = 'f'
     and c.confdeltype in ('a', 'r')
     and cn.nspname = 'public' and pn.nspname = 'public'
     and cc.relname <> pc.relname
     and cc.relname = any(v_tables)
     and pc.relname = any(v_tables)
     and array_position(v_tables, cc.relname) > array_position(v_tables, pc.relname)
   limit 1;
  if v_violation is not null then
    raise exception 'The purge order would fail: %', v_violation;
  end if;

  -- A disposal must never post money. The three ledger tables are named here
  -- rather than trusted, because this is the one invariant the owner stated.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('vehicle_dispose', 'vehicle_disposal_reverse')
       and (pg_get_functiondef(p.oid) ~* 'rental_line_items'
         or pg_get_functiondef(p.oid) ~* 'into public\.payments'
         or pg_get_functiondef(p.oid) ~* 'into public\.expenses')
  ) then
    raise exception 'A disposal must post nothing to the ledger.';
  end if;

  -- And must invent no accounting: no depreciation anywhere in this feature.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('vehicle_dispose', 'vehicle_disposal_reverse', 'report_vehicle_disposals')
       and pg_get_functiondef(p.oid) ~* 'depreciat'
  ) then
    raise exception 'Disposal must not compute depreciation.';
  end if;

  if has_function_privilege('anon', 'public.vehicle_dispose(uuid, public.vehicle_disposal_method, date, bigint, public.currency_code, text, text, text)', 'execute') then
    raise exception 'Disposal is callable by anon.';
  end if;
end;
$verify$;
