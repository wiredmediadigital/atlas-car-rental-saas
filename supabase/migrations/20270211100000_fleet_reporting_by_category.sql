-- =============================================================================
-- Fleet reporting by category
-- =============================================================================
--
-- WHAT THIS IS. One function that rolls the fleet's money, days and hires up
-- to the category, so a class is an operational and reporting dimension rather
-- than a label on a vehicle page.
--
-- HOW IT RECONCILES, which the directive required. It does not recalculate
-- anything. It SELECTS FROM `public.report_fleet_performance` and
-- `public.report_fleet_availability` -- the existing per-vehicle engines -- and
-- groups their rows. Every figure here is a sum of figures those reports
-- already produce for the same window, so a category total cannot drift from
-- the vehicle-level report: there is no second calculation to drift from.
-- That also means the existing distinctions survive untouched -- revenue,
-- direct costs, operating contribution and after-financing stay four separate
-- columns here exactly as they are there, and nothing is netted into anything
-- else.
--
-- UTILISATION IS WEIGHTED, NOT AVERAGED. A category's utilisation is
-- `sum(rented days) / sum(eligible vehicle-days)`, not the mean of each
-- vehicle's percentage. The two differ whenever vehicles were in service for
-- different lengths of time, and the mean is the wrong one: a car bought in
-- the last week of the window would otherwise count as much as one that was on
-- the lot all year. The denominators are the same two the per-vehicle report
-- uses -- days in service for calendar utilisation, days in service less days
-- in the workshop for available utilisation -- and the ratio is capped at
-- 100%, as it is per vehicle.
--
-- UNCATEGORIZED IS A ROW, NOT AN OMISSION. Vehicles with no category are
-- reported as one group with a null id. Dropping them would make the category
-- totals quietly disagree with the fleet totals, which is exactly the kind of
-- report nobody notices is wrong.
--
-- HOW A VEHICLE CHANGING CATEGORY BEHAVES, stated rather than discovered. The
-- grouping uses the category a vehicle carries NOW. There is no historical
-- category attribution anywhere in the schema, and this migration does not
-- invent one: re-classifying a car moves its whole history with it, including
-- windows that closed before the change. That is a deliberate choice over
-- fabricating a past assignment that nobody recorded. An agency that needs
-- as-at-the-time reporting needs historical attribution designed first, and
-- that is a separate, owner-authorized piece of work.
--
-- WHAT IT DOES NOT DO. No category-level pricing, no mileage default, no
-- substitution, no category-level booking. It reads; it is `stable`; it writes
-- nothing. Authorization is the report authorization that already exists:
-- `app.assert_report_access` is asserted here and again inside each inner
-- report, and the function is invoker-rights, so a caller sees only their own
-- agency's rows.
-- =============================================================================

set search_path = public, extensions, pg_temp;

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
  /** Weighted by vehicle-days. NULL when the class was never in service. */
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
   * category still belongs in the answer.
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
  joined as (
    select
      cl.category_id, cl.category_name, cl.category_code, cl.category_display_order,
      p.currency, p.currency_conflict,
      p.rental_revenue_minor, p.vehicle_expense_minor, p.rental_expense_minor,
      p.direct_expense_minor, p.operating_contribution_minor,
      p.financing_cash_minor, p.financing_cost_minor, p.financing_cost_complete,
      p.after_financing_minor, p.outstanding_minor,
      p.hires_started, p.hires_completed, p.distance_units,
      a.in_service_days, a.rented_days, a.maintenance_days, a.available_days,
      a.maintenance_jobs, a.maintenance_cost_minor
    from performance p
    join classified cl on cl.vehicle_id = p.vehicle_id
    join availability a on a.vehicle_id = p.vehicle_id
  )
  select
    j.category_id,
    j.category_name,
    j.category_code,
    j.category_display_order,
    count(*)::bigint,
    coalesce(min(j.currency), v_default)::public.currency_code,
    -- A class spanning two currencies cannot be summed honestly, and says so
    -- the same way the vehicle report does rather than quietly adding them.
    bool_or(j.currency_conflict) or count(distinct j.currency) > 1,

    coalesce(sum(j.rental_revenue_minor), 0)::bigint,
    coalesce(sum(j.vehicle_expense_minor), 0)::bigint,
    coalesce(sum(j.rental_expense_minor), 0)::bigint,
    coalesce(sum(j.direct_expense_minor), 0)::bigint,
    coalesce(sum(j.operating_contribution_minor), 0)::bigint,
    coalesce(sum(j.financing_cash_minor), 0)::bigint,
    coalesce(sum(j.financing_cost_minor), 0)::bigint,
    bool_and(j.financing_cost_complete),
    coalesce(sum(j.after_financing_minor), 0)::bigint,
    coalesce(sum(j.outstanding_minor), 0)::bigint,

    coalesce(sum(j.hires_started), 0)::bigint,
    coalesce(sum(j.hires_completed), 0)::bigint,
    coalesce(sum(j.distance_units), 0)::bigint,

    coalesce(sum(j.in_service_days), 0)::numeric,
    coalesce(sum(j.rented_days), 0)::numeric,
    coalesce(sum(j.maintenance_days), 0)::numeric,
    coalesce(sum(j.available_days), 0)::numeric,

    -- Aggregated vehicle-days, not a mean of percentages.
    case
      when coalesce(sum(j.in_service_days), 0) > 0
        then round(
          least(coalesce(sum(j.rented_days), 0) / sum(j.in_service_days), 1) * 10000
        )::integer
    end,
    case
      when coalesce(sum(j.available_days), 0) > 0
        then round(
          least(coalesce(sum(j.rented_days), 0) / sum(j.available_days), 1) * 10000
        )::integer
    end,

    coalesce(sum(j.maintenance_jobs), 0)::bigint,
    coalesce(sum(j.maintenance_cost_minor), 0)::bigint
  from joined j
  group by j.category_id, j.category_name, j.category_code, j.category_display_order
  -- Uncategorized last, after every class an agency actually named.
  order by coalesce(j.category_display_order, 2147483647), j.category_name nulls last;
end;
$fn$;

comment on function public.report_fleet_by_category(uuid, date, date) is
  'Fleet money, days and hires rolled up to the rental category, summed from report_fleet_performance and report_fleet_availability so a category total cannot disagree with the vehicle-level reports. Utilisation is weighted by vehicle-days, never an average of percentages. Vehicles with no category are reported as one row with a null id, so the totals still reconcile. Groups by the category a vehicle carries now: there is no historical category attribution, so re-classifying a vehicle moves its history with it.';

revoke all on function public.report_fleet_by_category(uuid, date, date) from public, anon;
grant execute on function public.report_fleet_by_category(uuid, date, date) to authenticated;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
begin
  if has_function_privilege('anon', 'public.report_fleet_by_category(uuid, date, date)', 'execute')
  then
    raise exception 'Fleet reporting by category is readable by anon.';
  end if;

  -- It reads. A report that could write is a report nobody can run twice.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'report_fleet_by_category'
       and p.provolatile = 'v'
  ) then
    raise exception 'The category report must be stable, not volatile.';
  end if;

  -- Invoker rights. The inner reports are too, and a definer wrapper around
  -- them would be a way around the policies they rely on.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'report_fleet_by_category'
       and p.prosecdef
  ) then
    raise exception 'The category report must not be security definer.';
  end if;

  -- It must be built on the existing engines, not on a second calculation.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'report_fleet_by_category'
       and pg_get_functiondef(p.oid) like '%report_fleet_performance%'
       and pg_get_functiondef(p.oid) like '%report_fleet_availability%'
  ) then
    raise exception 'The category report no longer reads the vehicle-level reports.';
  end if;

  -- And it must not have acquired a price of its own.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'report_fleet_by_category'
       and (pg_get_functiondef(p.oid) like '%daily_rate_minor%'
         or pg_get_functiondef(p.oid) like '%deposit_minor%'
         or pg_get_functiondef(p.oid) like '%distance_rate_minor%')
  ) then
    raise exception 'The category report reads vehicle pricing. A category carries no price.';
  end if;
end;
$assertions$;
