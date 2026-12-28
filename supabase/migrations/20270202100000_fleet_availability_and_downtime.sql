-- =============================================================================
-- F-6 and F-7: how much of the time a car could earn, and what kept it off
-- =============================================================================
--
-- THE TWO GAPS, WHICH ARE ONE MEASUREMENT FROM TWO SIDES.
--
--   F-6 utilisation. `report_fleet_performance` already measures days on hire
--   against days the vehicle existed, and says in its own comment that the
--   denominator "is NOT reduced by maintenance or off-road time. The schema
--   keeps no history of vehicle status, so subtracting historical downtime
--   would be inventing it."
--
--   That was true of vehicle STATUS and is not true of maintenance.
--   `maintenance_records` keeps `actual_start` and `actual_completion`: real
--   history, recorded by the people who did the work. A car off the road for
--   nine days of a thirty-day month was available for twenty-one, and
--   reporting 40% utilisation against thirty days understates a fleet that
--   was actually working.
--
--   F-7 downtime and maintenance cost. `maintenance_fleet_downtime` returns
--   one number for the whole fleet, which answers "how bad is it" and not
--   "which car". There is no per-vehicle surface at all, and the cost side --
--   the expenses an agency actually recorded against the work -- has never
--   been reported beside the time.
--
-- SO THIS IS ONE FUNCTION. Per vehicle: days in service, days on hire, days
-- out for maintenance, days actually available, both utilisation figures, and
-- what the maintenance cost.
--
-- TWO THINGS IT DOES NOT DO.
--
--   * It does not count SCHEDULED work that never started. A job in the diary
--     is not a car in the workshop, and `maintenance_fleet_downtime` has
--     always taken the same view.
--   * It does not count off-road time. `vehicles.off_road_at` records when a
--     vehicle went off the road and nothing records when it came back, so a
--     history of off-road periods does not exist and would have to be
--     invented. The interface says so rather than quietly leaving a gap.
--
-- AND F-8's LAST MISSING FIGURE. The fleet performance report measures a
-- vehicle against its revenue, its direct expenses and its financing. What it
-- has never carried is what the car COST TO BUY, which is recorded on the
-- vehicle and has had nowhere to be read beside the rest. It is returned here
-- rather than added to the performance report for one reason: that report
-- measures a PERIOD, and the acquisition price is not a figure about a period.
-- Putting it in a column beside three months of revenue would invite exactly
-- the subtraction nobody should make.
--
-- COST IS WHAT WAS SPENT, NOT WHAT WAS ESTIMATED. `maintenance_records
-- .estimated_cost_minor` is an estimate and is reported as one, separately,
-- because an agency comparing the two is doing something useful and an agency
-- shown one labelled as the other is being misled.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function public.report_fleet_availability(
  p_organization_id uuid,
  p_from date,
  p_to   date
)
returns table (
  vehicle_id            uuid,
  registration_plate    text,
  make                  text,
  model                 text,
  archived_at           timestamptz,
  acquired_on           date,
  /** What the vehicle cost to buy. A lifetime figure, never a period one. */
  acquisition_price_minor bigint,
  acquisition_currency  public.currency_code,
  /** Days the vehicle existed inside the window, bounded by acquisition and archiving. */
  in_service_days       numeric,
  /** Days committed to hires, as the union of their intervals. */
  rented_days           numeric,
  /** Days actually in the workshop, overlapping jobs merged. */
  maintenance_days      numeric,
  /** In service, less the workshop. Never below zero. */
  available_days        numeric,
  /** On hire against days in service. The figure the fleet report already shows. */
  calendar_utilisation_bps integer,
  /** On hire against days it could actually have been hired. */
  available_utilisation_bps integer,
  maintenance_jobs      bigint,
  /** What the agency recorded as spent on that work. */
  maintenance_cost_minor bigint,
  /** What it expected to spend. Not a cost, and never added to one. */
  maintenance_estimate_minor bigint,
  currency              public.currency_code
)
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_default public.currency_code;
  v_zone    text;
  v_from_ts timestamptz;
  v_to_ts   timestamptz;
begin
  perform app.assert_report_access(p_organization_id);
  select w.currency, w.time_zone, w.from_ts, w.to_ts
    into v_default, v_zone, v_from_ts, v_to_ts
  from app.report_window(p_organization_id, p_from, p_to) w;

  return query
  with fleet as (
    /*
     * The same denominator `report_fleet_performance` uses, written the same
     * way. `fleet-availability.test.ts` asserts the two agree for the same
     * window on the same fixture, which is a stronger guarantee than a shared
     * helper would give: it checks the answers rather than the code.
     */
    select
      v.id, v.registration_plate, v.make, v.model, v.archived_at,
      v.acquired_on, v.acquisition_price_minor, v.acquisition_currency,
      greatest(
        0,
        extract(epoch from (
          least(v_to_ts, coalesce(v.archived_at, v_to_ts))
          - greatest(
              v_from_ts,
              coalesce((v.acquired_on::timestamp) at time zone coalesce(v_zone, 'UTC'), v_from_ts)
            )
        )) / 86400.0
      )::numeric as service_days
    from public.vehicles v
    where v.organization_id = p_organization_id
  ),
  hired as (
    -- Union of committed intervals, so an early return followed by a re-hire
    -- is one occupancy and not two.
    select r.vehicle_id as vid,
           range_agg(tstzrange(
             greatest(r.starts_at, v_from_ts),
             least(r.ends_at, v_to_ts),
             '[)'
           )) as spans
    from public.rentals r
    where r.organization_id = p_organization_id
      and r.status in ('reserved', 'active', 'completed')
      and r.starts_at < v_to_ts
      and r.ends_at   > v_from_ts
    group by r.vehicle_id
  ),
  occupancy as (
    select h.vid,
           sum(extract(epoch from (upper(span) - lower(span))) / 86400.0)::numeric as days
    from hired h
    cross join lateral unnest(h.spans) as span
    group by h.vid
  ),
  workshop as (
    -- Work that actually happened. A job still running is counted up to now,
    -- or to the end of the window, whichever comes first.
    select m.vehicle_id as vid,
           range_agg(tstzrange(
             greatest(m.actual_start, v_from_ts),
             least(coalesce(m.actual_completion, now()), v_to_ts),
             '[)'
           )) as spans,
           count(*)::bigint as jobs
    from public.maintenance_records m
    where m.organization_id = p_organization_id
      and m.status in ('in_progress', 'completed')
      and m.actual_start is not null
      and m.actual_start < v_to_ts
      and coalesce(m.actual_completion, now()) > v_from_ts
    group by m.vehicle_id
  ),
  downtime as (
    select w.vid, w.jobs,
           sum(extract(epoch from (upper(span) - lower(span))) / 86400.0)::numeric as days
    from workshop w
    cross join lateral unnest(w.spans) as span
    group by w.vid, w.jobs
  ),
  estimates as (
    select m.vehicle_id as vid, m.currency as cur,
           coalesce(sum(m.estimated_cost_minor), 0)::bigint as estimated
    from public.maintenance_records m
    where m.organization_id = p_organization_id
      and m.status in ('in_progress', 'completed')
      and m.actual_start is not null
      and m.actual_start < v_to_ts
      and coalesce(m.actual_completion, now()) > v_from_ts
    group by m.vehicle_id, m.currency
  ),
  spend as (
    /*
     * What was actually recorded against the work, through
     * `expenses.maintenance_id`. Financing instalments are excluded exactly as
     * the fleet performance report excludes them: a loan payment is not a
     * repair.
     */
    select m.vehicle_id as vid, e.currency as cur,
           coalesce(sum(e.amount_minor), 0)::bigint as spent
    from public.expenses e
    join public.maintenance_records m
      on m.id = e.maintenance_id and m.organization_id = e.organization_id
    where e.organization_id = p_organization_id
      and e.status = 'recorded'
      and e.financing_plan_id is null
      and e.incurred_on >= p_from
      and e.incurred_on <  p_to
    group by m.vehicle_id, e.currency
  )
  select
    f.id,
    f.registration_plate,
    f.make,
    f.model,
    f.archived_at,
    f.acquired_on,
    f.acquisition_price_minor,
    f.acquisition_currency,
    f.service_days,
    coalesce(occ.days, 0)::numeric,
    coalesce(dt.days, 0)::numeric,
    greatest(f.service_days - coalesce(dt.days, 0), 0)::numeric,
    case
      when f.service_days > 0
        then round(least(coalesce(occ.days, 0) / f.service_days, 1) * 10000)::integer
    end,
    case
      when greatest(f.service_days - coalesce(dt.days, 0), 0) > 0
        then round(
          least(coalesce(occ.days, 0) / greatest(f.service_days - coalesce(dt.days, 0), 0), 1)
          * 10000
        )::integer
    end,
    coalesce(dt.jobs, 0),
    coalesce(sp.spent, 0)::bigint,
    coalesce(est.estimated, 0)::bigint,
    coalesce(sp.cur, est.cur, v_default)
  from fleet f
  left join occupancy occ on occ.vid = f.id
  left join downtime  dt  on dt.vid  = f.id
  left join spend     sp  on sp.vid  = f.id
  left join estimates est on est.vid = f.id
  order by f.registration_plate;
end;
$fn$;

comment on function public.report_fleet_availability(uuid, date, date) is
  'Per vehicle: what it cost to buy, days in service, days on hire, days in the workshop, days actually available, utilisation against each denominator, and what the maintenance cost. Counts work that actually started, never work merely scheduled, and does not count off-road time because no history of it exists.';

revoke all on function public.report_fleet_availability(uuid, date, date) from public, anon;
grant execute on function public.report_fleet_availability(uuid, date, date) to authenticated;

do $verify$
begin
  if has_function_privilege('anon', 'public.report_fleet_availability(uuid, date, date)', 'execute')
  then
    raise exception 'Fleet availability is readable by anon.';
  end if;

  -- It reads. A report that could write would be a report nobody could trust
  -- to run twice.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'report_fleet_availability'
       and p.provolatile = 'v'
  ) then
    raise exception 'The availability report must be stable, not volatile.';
  end if;

  -- Scheduled-but-not-started work must not be counted as downtime.
  if (select pg_get_functiondef(p.oid)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'report_fleet_availability'
       limit 1) !~ 'actual_start is not null' then
    raise exception 'Downtime must be measured from work that actually started.';
  end if;
end;
$verify$;
