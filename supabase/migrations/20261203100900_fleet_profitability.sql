-- =============================================================================
-- 20261203100900_fleet_profitability.sql
--
-- WP8 — Fleet Profitability and Reporting. Two gaps, both of which made a
-- report quietly incomplete rather than visibly wrong, which is worse.
--
-- 1. DISTANCE REVENUE COULD NOT BE SEEN AT ALL
--
-- `report_fleet_performance` measures revenue from PAYMENTS, which is the
-- right basis for cash but cannot be split by what was charged: a payment
-- carries an amount, not a reason. So an agency hiring on a rate per
-- kilometre could see how much money arrived and had no way to ask how much
-- of it was distance.
--
-- The charge ledger can answer it, and `rental_line_items` is the only place
-- that can. The subtlety is WP5A's: a rental billed up front carries an
-- `estimate` line AND, after return, a `reconciliation` line for the
-- difference. Those are two rows of one charge. Summing them is correct and
-- summing the estimate alongside a full actual figure would double count —
-- which is exactly the $214.50 the work package forbids. A reversal and its
-- mirror cancel for the same reason.
--
-- 2. MP-006 — AN INCIDENT COST COULD NOT BE ATTRIBUTED
--
-- `expenses` carried `vehicle_id`, `rental_id` and `maintenance_id` and no
-- `incident_id`. The only route from an incident to money was through a
-- maintenance record, so a cost that never became maintenance work — an
-- excess paid on a claim, a fine, a third party settled with directly —
-- could not be attributed to the incident at all.
--
-- The defect register offered two answers: say plainly that the link is the
-- maintenance path only, or add the column deliberately. This adds it. An
-- agency that cannot see what an incident cost it cannot decide whether its
-- excess is set correctly, and a report that silently omits those costs reads
-- as though they do not exist.
--
-- DOUBLE COUNTING IS THE REAL RISK HERE. A cost can now reach one incident by
-- two routes at once: directly, and through a maintenance record raised from
-- the same incident. `incident_cost_minor` therefore counts EXPENSES, not
-- paths — a union of ids, counted once each.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. MP-006 — a cost can name the incident it came from
--
-- Tenant-scoped foreign key, the same shape as `expenses_maintenance_fkey`:
-- the pair (incident_id, organization_id) cannot reference another agency's
-- incident, so cross-tenant association is impossible rather than merely
-- refused somewhere. `on delete set null` for the reason the maintenance link
-- uses it: the account purge empties these tables in one statement, and a
-- restrict here would make the order load-bearing.
-- -----------------------------------------------------------------------------

alter table public.expenses add column if not exists incident_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'expenses_incident_fkey'
  ) then
    alter table public.expenses
      add constraint expenses_incident_fkey
      foreign key (incident_id, organization_id)
      references public.incidents (id, organization_id)
      on delete set null;
  end if;
end;
$$;

create index if not exists expenses_incident_idx
  on public.expenses (organization_id, incident_id)
  where incident_id is not null;

comment on column public.expenses.incident_id is
  'The incident this cost came from, where it did not become maintenance work. A cost may also reach an incident through maintenance_id; incident_cost_minor counts each expense once however many routes reach it.';

/*
 * The invariant, enforced where it cannot be edited around.
 *
 * A trigger rather than a check constraint, because the rule spans two
 * tables: the expense's vehicle has to equal the incident's vehicle, and a
 * check constraint cannot see the other row. This mirrors
 * `app.guard_maintenance_expense_link`, deliberately — two link columns with
 * two different ideas of what a valid link is would be worse than either.
 *
 * It REFUSES rather than silently clearing the link, for the same reason that
 * one does: detaching a cost from the event it belongs to without telling
 * anybody is the silent financial edit this release exists to stop.
 */
create or replace function app.guard_incident_expense_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_incident public.incidents;
  v_vehicle  uuid;
begin
  if new.incident_id is null then
    return new;
  end if;

  select * into v_incident
    from public.incidents
   where id = new.incident_id
     and organization_id = new.organization_id;

  if v_incident.id is null then
    raise exception 'That incident is not this agency''s.' using errcode = '23503';
  end if;

  -- The vehicle the cost lands on: its own, or its rental's.
  if new.allocation = 'vehicle' then
    v_vehicle := new.vehicle_id;
  elsif new.allocation = 'rental' then
    select r.vehicle_id into v_vehicle from public.rentals r where r.id = new.rental_id;
  else
    raise exception
      'An incident cost belongs to the vehicle it happened to. Allocate it to the vehicle or to the hire, not to overhead.'
      using errcode = '23514';
  end if;

  if v_vehicle is null or v_vehicle is distinct from v_incident.vehicle_id then
    raise exception 'That cost is not against the vehicle the incident happened to.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app.guard_incident_expense_link() from public, anon, authenticated;

drop trigger if exists expenses_incident_link on public.expenses;
create trigger expenses_incident_link
  before insert or update of incident_id, allocation, vehicle_id, rental_id
  on public.expenses
  for each row execute function app.guard_incident_expense_link();

-- -----------------------------------------------------------------------------
-- What an incident has cost, counted once
--
-- Both routes, unioned on the EXPENSE, so a cost that is both linked directly
-- and raised as maintenance work from the same incident is one figure and not
-- two. Voided costs count nowhere, as everywhere else.
-- -----------------------------------------------------------------------------

/*
 * ONE ROW PER CURRENCY. This product never adds two together, and an incident
 * is a case where it would be easy to: a hire-car excess paid in euros and a
 * third party settled in dirhams are both costs of the same accident, and a
 * single figure made by adding them is not a number anybody can use.
 *
 * It costs the caller a loop and buys an answer that is true. The alternative
 * -- summing into the agency's default currency -- would need a rate, on a
 * date, from a source this product does not have.
 */
create or replace function public.incident_cost(p_incident_id uuid)
returns table (
  currency     char(3),
  amount_minor bigint
)
language sql
stable
set search_path = ''
as $$
  select e.currency, coalesce(sum(e.amount_minor), 0)::bigint
  from public.expenses e
  where e.status <> 'voided'
    and (
      -- Counted by EXPENSE, not by route. A cost linked directly AND raised
      -- as maintenance work from the same incident is one cost; an `or` over
      -- the same row gives one row, where a union of two queries would give
      -- two.
      e.incident_id = p_incident_id
      or e.maintenance_id in (
        select m.id from public.maintenance_records m where m.incident_id = p_incident_id
      )
    )
  group by e.currency
  having coalesce(sum(e.amount_minor), 0) <> 0
  order by e.currency;
$$;

comment on function public.incident_cost(uuid) is
  'What one incident has cost, one row per currency: costs linked to it directly and costs on maintenance work raised from it, each expense counted once. Voided costs count nowhere.';

revoke all on function public.incident_cost(uuid) from public, anon;
grant execute on function public.incident_cost(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- The read model has to show the attachment it is now enforcing
--
-- The same lesson 20261128130000 learned about maintenance, applied before it
-- has to be learned twice. `public.expense_ledger` is what every expense list
-- and the detail page read; a link it does not select is a link the interface
-- cannot show, and the first a user hears of it is a refusal on save from a
-- screen that gave them no way to know the cost was attached to anything.
--
-- Appended, which is all `create or replace view` permits and all that is
-- wanted: every existing consumer keeps the shape it reads today.
-- security_invoker is restated rather than assumed, because losing it would
-- silently turn a tenant-scoped read model into a leak.
-- -----------------------------------------------------------------------------

create or replace view public.expense_ledger
with (security_invoker = true) as
SELECT e.id,
    e.organization_id,
    e.incurred_on,
    e.description,
    e.amount_minor,
    e.tax_amount_minor,
    e.amount_minor - e.tax_amount_minor AS net_amount_minor,
    e.tax_rate_bps,
    e.tax_label,
    e.currency,
    e.status,
    e.source,
    e.allocation,
    e.payment_method,
    e.reference,
    e.notes,
    e.odometer,
    e.category_id,
    c.name AS category_name,
    c.system_key AS category_system_key,
    c.archived_at IS NOT NULL AS category_archived,
    e.vendor_id,
    v.name AS vendor_name,
    v.archived_at IS NOT NULL AS vendor_archived,
    COALESCE(e.vehicle_id, r.vehicle_id) AS effective_vehicle_id,
    COALESCE(direct_vehicle.registration_plate, rental_vehicle.registration_plate) AS vehicle_plate,
    COALESCE(direct_vehicle.make, rental_vehicle.make) AS vehicle_make,
    COALESCE(direct_vehicle.model, rental_vehicle.model) AS vehicle_model,
    COALESCE(direct_vehicle.archived_at, rental_vehicle.archived_at) IS NOT NULL AS vehicle_archived,
    e.rental_id,
    r.reference AS rental_reference,
    attachments.total AS attachment_count,
    e.voided_at,
    e.void_reason,
    e.created_by,
    e.created_at,
    e.updated_by,
    e.updated_at,
    e.maintenance_id,
    e.incident_id,
    incident.reference AS incident_reference
   FROM public.expenses e
     JOIN public.expense_categories c ON c.id = e.category_id
     LEFT JOIN public.expense_vendors v ON v.id = e.vendor_id
     LEFT JOIN public.rentals r ON r.id = e.rental_id
     LEFT JOIN public.vehicles direct_vehicle ON direct_vehicle.id = e.vehicle_id
     LEFT JOIN public.vehicles rental_vehicle ON rental_vehicle.id = r.vehicle_id
     LEFT JOIN public.incidents incident ON incident.id = e.incident_id
     LEFT JOIN LATERAL ( SELECT count(*) AS total
           FROM public.expense_attachments a
          WHERE a.expense_id = e.id) attachments ON true;

comment on view public.expense_ledger is
  'One row per cost with its category, vendor, vehicle, contract, maintenance attachment and incident already resolved. A rental cost reads its vehicle through the contract, so the two can never disagree. security_invoker, so RLS applies to every source table.';

-- -----------------------------------------------------------------------------
-- 2. Distance revenue, per vehicle
--
-- From the charge ledger, because only the charge ledger knows what a figure
-- was FOR. The three roles net to what was actually billed:
--
--   on_return      one `actual` line
--   upfront        one `estimate` line, plus a signed `reconciliation` line
--                  for the difference at return
--
-- Summing them is the whole charge, once. This is the same rule the rental's
-- own totals use; stated here rather than re-derived differently.
--
-- Reversals cancel: a reversal line carries the negative of what it reverses
-- and the pair sums to nothing, so no filter is needed and none is used — a
-- filter would be a second rule to keep in step.
-- -----------------------------------------------------------------------------

create or replace function public.report_distance_revenue(
  p_organization_id uuid,
  p_from date,
  p_to   date
)
returns table (
  vehicle_id            uuid,
  registration_plate    text,
  make                  text,
  model                 text,
  currency              public.currency_code,
  pricing_model         public.rental_pricing_model,
  distance_unit         text,
  /** What was charged for distance, net of reconciliations and reversals. */
  distance_revenue_minor bigint,
  /** The hire charge over the same contracts, for comparison. */
  hire_revenue_minor    bigint,
  /** Units billed, which is not the same as units driven when an allowance applies. */
  billed_units          bigint,
  estimated_minor       bigint,
  reconciled_minor      bigint,
  /** How many of the contracts billed their distance up front. */
  upfront_contracts     bigint,
  contracts             bigint
)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_zone    text;
  v_from_ts timestamptz;
  v_to_ts   timestamptz;
begin
  perform app.assert_report_access(p_organization_id);
  select w.time_zone, w.from_ts, w.to_ts
    into v_zone, v_from_ts, v_to_ts
  from app.report_window(p_organization_id, p_from, p_to) w;

  return query
  with contracts as (
    /*
     * A contract counts in the window it STARTED in.
     *
     * Not when its distance line was written: the reconciliation lands at
     * return, which can be in a later month than the hire, and splitting one
     * contract's distance across two periods would make neither period's
     * figure mean anything on its own.
     */
    select r.id, r.vehicle_id as vid, r.currency as cur, r.pricing_model,
           r.distance_unit, r.distance_billing
    from public.rentals r
    where r.organization_id = p_organization_id
      and r.status in ('reserved', 'active', 'completed')
      and r.starts_at >= v_from_ts
      and r.starts_at <  v_to_ts
  ),
  charges as (
    select
      c.vid,
      c.cur,
      coalesce(sum(l.amount_minor) filter (where l.kind = 'distance'), 0)::bigint as distance,
      coalesce(sum(l.amount_minor) filter (where l.kind = 'base_rental'), 0)::bigint as hire,
      coalesce(sum(l.quantity) filter (
        where l.kind = 'distance' and l.distance_role in ('actual', 'estimate')
      ), 0)::bigint as units,
      coalesce(sum(l.amount_minor) filter (
        where l.kind = 'distance' and l.distance_role = 'estimate'
      ), 0)::bigint as estimated,
      coalesce(sum(l.amount_minor) filter (
        where l.kind = 'distance' and l.distance_role = 'reconciliation'
      ), 0)::bigint as reconciled
    from contracts c
    left join public.rental_line_items l on l.rental_id = c.id
    group by c.vid, c.cur
  ),
  counted as (
    select c.vid, c.cur,
           count(*)::bigint as total,
           count(*) filter (where c.distance_billing = 'upfront_estimate')::bigint as upfront,
           -- One vehicle can carry contracts on different models inside a
           -- window. The commonest is reported; the figures above are the sum
           -- either way.
           mode() within group (order by c.pricing_model) as model,
           mode() within group (order by c.distance_unit) as unit
    from contracts c
    group by c.vid, c.cur
  )
  select
    v.id,
    v.registration_plate,
    v.make,
    v.model,
    counted.cur,
    counted.model,
    counted.unit,
    charges.distance,
    charges.hire,
    charges.units,
    charges.estimated,
    charges.reconciled,
    counted.upfront,
    counted.total
  from public.vehicles v
  join counted on counted.vid = v.id
  join charges on charges.vid = v.id and charges.cur = counted.cur
  where v.organization_id = p_organization_id
  order by charges.distance desc, v.registration_plate;
end;
$$;

comment on function public.report_distance_revenue(uuid, date, date) is
  'What each vehicle earned from distance, from the charge ledger. An up-front estimate and its reconciliation at return are two rows of one charge and are summed, never added as though they were separate charges.';

revoke all on function public.report_distance_revenue(uuid, date, date) from public, anon;
grant execute on function public.report_distance_revenue(uuid, date, date) to authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
-- -----------------------------------------------------------------------------

do $verify$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'expenses' and column_name = 'incident_id'
  ) then
    raise exception 'WP8: expenses.incident_id is missing.';
  end if;

  if not exists (select 1 from pg_constraint where conname = 'expenses_incident_fkey') then
    raise exception 'WP8: the incident link is not tenant scoped.';
  end if;

  if not exists (
    select 1 from pg_trigger where tgname = 'expenses_incident_link' and not tgisinternal
  ) then
    raise exception 'WP8: nothing guards the incident link.';
  end if;

  if has_function_privilege(
       'anon', 'public.report_distance_revenue(uuid, date, date)', 'execute'
     ) then
    raise exception 'WP8: anon can read distance revenue.';
  end if;
end
$verify$;
