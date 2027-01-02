-- =============================================================================
-- Two counts that did not say which population they were counting
-- =============================================================================
--
-- OWNER UAT, 2027-01-01, RD-UAT-001 and RD-UAT-006. Both findings are about a
-- number that is arithmetically correct and is read as an answer to a question
-- it was never asked.
--
--   1. A customer's Activity tab said "Rentals 7" for a customer with six
--      contracts and one draft quotation, while the Overview tab of the same
--      customer said "6 contracts in total" and named the draft separately.
--      `public.customer_directory.rental_count` and
--      `public.customer_rental_summary.rental_count` are both `count(*)` over
--      every row in `public.rentals`, drafts included. Nothing server-side
--      could tell the interface how many of a customer's rentals are
--      contracts, so the two tabs could not agree without one of them
--      inventing the figure. This adds the missing count rather than letting
--      the browser derive it from a capped list of rows.
--
--   2. `public.report_fleet_by_category` double counted every vehicle-level
--      quantity for a vehicle that traded in more than one currency.
--      `report_fleet_performance` returns ONE ROW PER VEHICLE AND CURRENCY and
--      repeats `hires_started`, `hires_completed` and `distance_units` on each
--      of them; `report_fleet_availability` does the same with its day columns
--      whenever a vehicle carries maintenance spend in two currencies. The
--      rollup summed those repeated rows, so a two-currency vehicle counted
--      its own hires and its own days twice, and `vehicles` counted the car
--      twice. The money columns were never wrong -- they are genuinely per
--      currency -- and they are untouched here.
--
-- WHAT THIS IS NOT. No business data is read, written or moved. No figure in
-- any financial report changes for a single-currency agency, which is every
-- agency on staging: section 2 is a correction that can only change an answer
-- where two currencies meet on one vehicle. Nothing here touches the deposit
-- hierarchy, a rental, a payment or a policy.
--
-- SECURITY. Both functions keep invoker rights, keep their own authorization
-- assertions, and keep exactly the grants they had: `authenticated` may
-- execute, `public` and `anon` may not. The grants are restated after each
-- replacement because `drop function` takes them with it.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. A customer's rentals, split into contracts and quotations
--
-- The return type gains two columns, so the function is dropped and recreated
-- rather than replaced: `create or replace function` may not change a return
-- type. The body is otherwise the body that was there, including the
-- "indistinguishable from does not exist" refusal, which is a tenant boundary
-- and is restated verbatim.
-- -----------------------------------------------------------------------------

drop function if exists public.customer_rental_summary(uuid);

create function public.customer_rental_summary(p_customer_id uuid)
returns table (
  rental_count       bigint,
  completed_count    bigint,
  cancelled_count    bigint,
  -- Rentals that are still quotations. A draft is not a contract and is not an
  -- obligation; `rental_count` includes it, and the interface needs to be able
  -- to say so without counting rows itself.
  draft_count        bigint,
  -- `rental_count` less `draft_count`. Stated rather than left to be derived.
  contract_count     bigint,
  first_rental_at    timestamptz,
  last_rental_ends_at timestamptz,
  active_rental_id   uuid,
  upcoming_rental_id uuid
)
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_organization_id uuid;
begin
  select c.organization_id into v_organization_id
  from public.customers c
  where c.id = p_customer_id;

  -- Indistinguishable from "does not exist", so a probe cannot confirm that an
  -- identifier belongs to some other agency.
  if v_organization_id is null or not app.is_org_member(v_organization_id) then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;

  return query
  select
    count(*),
    count(*) filter (where r.status = 'completed'),
    count(*) filter (where r.status = 'cancelled'),
    count(*) filter (where r.status = 'draft'),
    count(*) filter (where r.status <> 'draft'),
    min(r.starts_at),
    max(r.ends_at) filter (where r.status = 'completed'),
    (array_agg(r.id order by (r.returned_at is not null), r.starts_at)
       filter (where r.status = 'active'))[1],
    (array_agg(r.id order by r.starts_at)
       filter (where r.status = 'reserved' and r.ends_at > now()))[1]
  from public.rentals r
  where r.customer_id = p_customer_id;
end;
$fn$;

comment on function public.customer_rental_summary(uuid) is
  'One customer rental history as counts: every rental, those completed, those cancelled, those still draft quotations, and those that are contracts. rental_count includes drafts; contract_count does not. Refuses a customer outside the caller agencies indistinguishably from one that does not exist.';

revoke all on function public.customer_rental_summary(uuid) from public, anon;
grant execute on function public.customer_rental_summary(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. A category counts each vehicle once, whatever currencies it traded in
--
-- The money columns are summed over every row the per-vehicle report emits,
-- because those rows ARE the currencies. Everything that belongs to the
-- vehicle rather than to a currency -- the headcount, the hires, the distance
-- and the days -- is summed over a DISTINCT set taken per vehicle first.
--
-- It still recalculates nothing: every figure is still a sum of figures
-- `report_fleet_performance` and `report_fleet_availability` already produce
-- for the same window, which is what makes a category total reconcile to the
-- vehicle-level report. It is only summed over the right set of rows.
-- -----------------------------------------------------------------------------

create or replace function public.report_fleet_by_category(
  p_organization_id uuid,
  p_from date,
  p_to   date
)
returns table (
  category_id                  uuid,
  category_name                text,
  category_code                text,
  category_display_order       integer,
  vehicles                     bigint,
  currency                     public.currency_code,
  currency_conflict            boolean,

  rental_revenue_minor         bigint,
  vehicle_expense_minor        bigint,
  rental_expense_minor         bigint,
  direct_expense_minor         bigint,
  operating_contribution_minor bigint,
  financing_cash_minor         bigint,
  financing_cost_minor         bigint,
  financing_cost_complete      boolean,
  after_financing_minor        bigint,
  outstanding_minor            bigint,

  hires_started                bigint,
  hires_completed              bigint,
  distance_units               bigint,

  in_service_days              numeric,
  rented_days                  numeric,
  maintenance_days             numeric,
  available_days               numeric,
  -- Weighted by vehicle-days. NULL when the class was never in service.
  calendar_utilisation_bps     integer,
  available_utilisation_bps    integer,

  maintenance_jobs             bigint,
  maintenance_cost_minor       bigint
)
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_default public.currency_code;
begin
  perform app.assert_report_access(p_organization_id);
  select w.currency into v_default
    from app.report_window(p_organization_id, p_from, p_to) w;

  return query
  with performance as (
    select * from public.report_fleet_performance(p_organization_id, p_from, p_to)
  ),
  availability as (
    select * from public.report_fleet_availability(p_organization_id, p_from, p_to)
  ),
  /*
   * The class each vehicle carries now. A left join, because a vehicle with no
   * category still belongs in the answer. Archived vehicles are included: a
   * car sold in March still earned what it earned in February, and the class
   * totals must still add up to the fleet.
   */
  classified as (
    select
      v.id as vehicle_id,
      c.id as category_id,
      c.name as category_name,
      c.code as category_code,
      c.display_order as category_display_order
    from public.vehicles v
    left join public.vehicle_categories c
      on c.id = v.category_id and c.organization_id = v.organization_id
    where v.organization_id = p_organization_id
  ),
  -- Per vehicle and currency: the money.
  money as (
    select
      cl.category_id, cl.category_name, cl.category_code, cl.category_display_order,
      coalesce(min(p.currency), v_default)::public.currency_code as currency,
      -- A class spanning two currencies cannot be summed honestly, and says so
      -- the same way the vehicle report does rather than quietly adding them.
      (bool_or(p.currency_conflict) or count(distinct p.currency) > 1) as currency_conflict,
      coalesce(sum(p.rental_revenue_minor), 0)::bigint         as rental_revenue_minor,
      coalesce(sum(p.vehicle_expense_minor), 0)::bigint        as vehicle_expense_minor,
      coalesce(sum(p.rental_expense_minor), 0)::bigint         as rental_expense_minor,
      coalesce(sum(p.direct_expense_minor), 0)::bigint         as direct_expense_minor,
      coalesce(sum(p.operating_contribution_minor), 0)::bigint as operating_contribution_minor,
      coalesce(sum(p.financing_cash_minor), 0)::bigint         as financing_cash_minor,
      coalesce(sum(p.financing_cost_minor), 0)::bigint         as financing_cost_minor,
      bool_and(p.financing_cost_complete)                      as financing_cost_complete,
      coalesce(sum(p.after_financing_minor), 0)::bigint        as after_financing_minor,
      coalesce(sum(p.outstanding_minor), 0)::bigint            as outstanding_minor
    from classified cl
    join performance p on p.vehicle_id = cl.vehicle_id
    group by cl.category_id, cl.category_name, cl.category_code, cl.category_display_order
  ),
  /*
   * Once per vehicle. `hires_started`, `hires_completed` and `distance_units`
   * are vehicle-level figures repeated on every currency row the per-vehicle
   * report emits; summing the rows counted a two-currency car twice.
   */
  vehicle_once as (
    select distinct p.vehicle_id, p.hires_started, p.hires_completed, p.distance_units
    from performance p
  ),
  counts as (
    select
      cl.category_id,
      count(*)::bigint                            as vehicles,
      coalesce(sum(v.hires_started), 0)::bigint   as hires_started,
      coalesce(sum(v.hires_completed), 0)::bigint as hires_completed,
      coalesce(sum(v.distance_units), 0)::bigint  as distance_units
    from classified cl
    join vehicle_once v on v.vehicle_id = cl.vehicle_id
    group by cl.category_id
  ),
  -- The same, for the day columns, which repeat per maintenance-spend currency.
  days_once as (
    select distinct a.vehicle_id, a.in_service_days, a.rented_days,
                    a.maintenance_days, a.available_days, a.maintenance_jobs
    from availability a
  ),
  days as (
    select
      cl.category_id,
      coalesce(sum(d.in_service_days), 0)::numeric  as in_service_days,
      coalesce(sum(d.rented_days), 0)::numeric      as rented_days,
      coalesce(sum(d.maintenance_days), 0)::numeric as maintenance_days,
      coalesce(sum(d.available_days), 0)::numeric   as available_days,
      coalesce(sum(d.maintenance_jobs), 0)::bigint  as maintenance_jobs
    from classified cl
    join days_once d on d.vehicle_id = cl.vehicle_id
    group by cl.category_id
  ),
  -- Maintenance money IS per currency, so it is summed over every row.
  maintenance_money as (
    select
      cl.category_id,
      coalesce(sum(a.maintenance_cost_minor), 0)::bigint as maintenance_cost_minor
    from classified cl
    join availability a on a.vehicle_id = cl.vehicle_id
    group by cl.category_id
  )
  select
    m.category_id,
    m.category_name,
    m.category_code,
    m.category_display_order,
    c.vehicles,
    m.currency,
    m.currency_conflict,

    m.rental_revenue_minor,
    m.vehicle_expense_minor,
    m.rental_expense_minor,
    m.direct_expense_minor,
    m.operating_contribution_minor,
    m.financing_cash_minor,
    m.financing_cost_minor,
    m.financing_cost_complete,
    m.after_financing_minor,
    m.outstanding_minor,

    c.hires_started,
    c.hires_completed,
    c.distance_units,

    d.in_service_days,
    d.rented_days,
    d.maintenance_days,
    d.available_days,

    -- Aggregated vehicle-days, not a mean of percentages.
    case
      when d.in_service_days > 0
        then round(least(d.rented_days / d.in_service_days, 1) * 10000)::integer
    end,
    case
      when d.available_days > 0
        then round(least(d.rented_days / d.available_days, 1) * 10000)::integer
    end,

    d.maintenance_jobs,
    mm.maintenance_cost_minor
  from money m
  -- `is not distinct from`: Uncategorized is a real group and its key is null.
  join counts c             on c.category_id  is not distinct from m.category_id
  join days d               on d.category_id  is not distinct from m.category_id
  join maintenance_money mm on mm.category_id is not distinct from m.category_id
  -- Uncategorized last, after every class an agency actually named.
  order by coalesce(m.category_display_order, 2147483647), m.category_name nulls last;
end;
$fn$;

comment on function public.report_fleet_by_category(uuid, date, date) is
  'Fleet money, days and hires rolled up to the rental category, summed from report_fleet_performance and report_fleet_availability so a category total cannot disagree with the vehicle-level reports. Money is summed over every currency row; the headcount, hires, distance and days are summed once per vehicle, because those reports repeat them on each of a vehicle currency rows. Utilisation is weighted by vehicle-days, never an average of percentages. Vehicles with no category are reported as one row with a null id, so the totals still reconcile. Groups by the category a vehicle carries now: there is no historical category attribution, so re-classifying a vehicle moves its history with it.';

revoke all on function public.report_fleet_by_category(uuid, date, date) from public, anon;
grant execute on function public.report_fleet_by_category(uuid, date, date) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. The migration refuses to leave either function in a state it did not mean
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_cols text;
begin
  select string_agg(a.attname, ',' order by a.attnum) into v_cols
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral unnest(p.proargmodes, p.proargnames)
      with ordinality as a(attmode, attname, attnum)
   where n.nspname = 'public' and p.proname = 'customer_rental_summary'
     and a.attmode = 't';

  if v_cols is null or position('draft_count' in v_cols) = 0 then
    raise exception 'customer_rental_summary does not return draft_count: %', coalesce(v_cols, '<none>');
  end if;
  if position('contract_count' in v_cols) = 0 then
    raise exception 'customer_rental_summary does not return contract_count: %', v_cols;
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('customer_rental_summary', 'report_fleet_by_category')
       and p.prosecdef
  ) then
    raise exception 'A replaced read model came back SECURITY DEFINER.';
  end if;

  if has_function_privilege('anon', 'public.customer_rental_summary(uuid)', 'execute')
     or has_function_privilege('anon', 'public.report_fleet_by_category(uuid, date, date)', 'execute')
  then
    raise exception 'A replaced read model is executable by anon.';
  end if;

  if not has_function_privilege('authenticated', 'public.customer_rental_summary(uuid)', 'execute')
     or not has_function_privilege(
          'authenticated', 'public.report_fleet_by_category(uuid, date, date)', 'execute')
  then
    raise exception 'A replaced read model lost its grant to authenticated.';
  end if;
end;
$verify$;
