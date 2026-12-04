-- =============================================================================
-- 20261203101400_maintenance_cost_one_currency.sql
--
-- MP-015 -- `public.maintenance_actual_cost` added two currencies together.
--
-- WHAT THE DEFECT ACTUALLY WAS, after investigation
--
-- The function sums `amount_minor` across every linked cost and returns one
-- `bigint`. It does not group by currency, and nothing stopped the costs
-- having different ones:
--
--   * `expenses.currency` is `not null` with no tie to the agency or the
--     vehicle, and the expense form takes a free-text three-letter code;
--   * `public.maintenance_link_expense` checked agency, allocation and
--     vehicle, and said nothing about currency;
--   * `app.guard_maintenance_expense_link` re-checked those same three.
--
-- So a repair with parts bought abroad in EUR and labour paid at home in USD
-- reported one number that is neither. REACHABLE FROM THE PRODUCT'S OWN
-- SCREENS, not theoretical.
--
-- THE REQUIREMENT WAS ALREADY WRITTEN DOWN, AND WAS UNMET
--
-- `src/features/maintenance/api.ts` says, of the records list:
--
--     Totals are summed per record without regard to currency, matching
--     `maintenance_actual_cost`; a record's costs are in the record's
--     currency in every case this product can produce.
--
-- That last clause was false. This migration makes it true. It is not a new
-- feature: it is the invariant the code already documented and relied on.
--
-- WHY NOT CHANGE THE FUNCTION'S SIGNATURE
--
-- Returning one row per currency -- the shape `public.incident_cost` uses,
-- and `customer_account_balance` before it -- would also be correct, and it
-- is the bigger change: a new signature, a changed screen, a changed
-- contract, and accepted maintenance workflows to re-verify. Constraining the
-- input makes the existing `bigint` correct BY CONSTRUCTION, changes no
-- caller, and leaves every accepted workflow exactly as it was.
--
-- The difference between the two cases is real. An INCIDENT can legitimately
-- cost money in several currencies -- an excess paid abroad, a third party
-- settled at home -- and nothing about an incident says which currency it is
-- in. A MAINTENANCE RECORD declares one: `maintenance_records.currency` is
-- `not null` and defaults to the vehicle's own. Its estimated cost is already
-- in that currency, and comparing an actual to an estimate across currencies
-- would be meaningless anyway.
--
-- NO EXCHANGE RATE IS INTRODUCED, and none is wanted. A cost in the wrong
-- currency is refused, not converted: a rate needs a date and a source this
-- product does not have, and inventing one is how a reporting figure becomes
-- a fabricated one.
--
-- EXISTING ROWS ARE REPORTED, NEVER REWRITTEN, following 20261128130000
-- exactly. The migration does not fail on untidy history -- refusing to
-- deploy over it would be worse than deploying and saying so.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The trigger, rebuilt from the live definition
--
-- One block added. Everything outside it is byte-identical to the deployed
-- body, verified by diffing the rebuild against it rather than by reading --
-- which is the rule this program adopted after two earlier rebuilds silently
-- dropped behaviour.
-- -----------------------------------------------------------------------------

create or replace function app.guard_maintenance_expense_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record public.maintenance_records;
begin
  if new.maintenance_id is null then
    return new;
  end if;

  select * into v_record
    from public.maintenance_records
   where id = new.maintenance_id
     and organization_id = new.organization_id;

  if v_record.id is null then
    raise exception 'That maintenance record is not this agency''s.'
      using errcode = '23503';
  end if;

  /*
   * Reassignment has to be deliberate. The picker only offers unlinked
   * expenses, so a cost moving straight from one record to another is either a
   * stale screen or a direct call -- and in both cases the first record
   * silently loses a cost it was reporting.
   */
  if tg_op = 'UPDATE'
     and old.maintenance_id is not null
     and old.maintenance_id is distinct from new.maintenance_id then
    raise exception
      'This cost is already attached to another maintenance record. Unlink it first.'
      using errcode = '23514',
            hint = 'Use maintenance_unlink_expense, then link it to the other record.';
  end if;

  if new.allocation <> 'vehicle' then
    raise exception
      'A cost attached to maintenance has to stay a vehicle cost.'
      using errcode = '23514',
            hint = 'Unlink it from the maintenance record first, then change how it is allocated.';
  end if;

  if new.vehicle_id is distinct from v_record.vehicle_id then
    raise exception
      'A cost attached to maintenance has to stay on the vehicle that was worked on.'
      using errcode = '23514',
            hint = 'Unlink it from the maintenance record first, then move it to another vehicle.';
  end if;

  /*
   * MP-015. The record declares a currency and `maintenance_actual_cost`
   * returns a single bigint, so a cost in another currency makes that figure
   * a number that is neither amount. `src/features/maintenance/api.ts` has
   * always said "a record's costs are in the record's currency in every case
   * this product can produce" -- this is what makes that true.
   *
   * Refused rather than converted. An exchange rate would need a date and a
   * source this product does not have, and inventing one is how a reporting
   * figure becomes a fabricated one.
   */
  if new.currency is distinct from v_record.currency then
    raise exception
      'A cost attached to maintenance has to be in the record''s currency (%), not %.',
      v_record.currency, new.currency
      using errcode = '23514',
            hint = 'Record the cost in the maintenance record''s currency, or unlink it.';
  end if;

  /*
   * A cancelled record is work that did not happen. Costs attached BEFORE it
   * was cancelled are kept -- a tow that was already paid for is still a real
   * cost -- but nothing new attaches to it.
   */
  if tg_op = 'INSERT' or old.maintenance_id is distinct from new.maintenance_id then
    if v_record.status = 'cancelled' then
      raise exception 'That maintenance was cancelled, so no new costs can be attached to it.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;
comment on function app.guard_maintenance_expense_link() is
  'Holds a maintenance-linked expense to the invariants maintenance_link_expense checks at link time: same agency, allocated to a vehicle, the maintenance record''s vehicle, the record''s currency, and not newly attached to cancelled work. Refuses rather than clearing the link, so a cost is never quietly detached from the work it belongs to.';

-- -----------------------------------------------------------------------------
-- 2. The link function, rebuilt from the DEPLOYED body
--
-- The trigger alone would make the data correct. The function checks it too so
-- the refusal arrives with a message about currency rather than as an error
-- from a layer the caller did not call.
--
-- READ FROM `pg_get_functiondef()` ON STAGING, not from the migration that
-- created it, and the difference is not academic. `20261128110000` text-patches
-- this function at runtime to insert
--
--     perform app.billing_require_write(v_m.organization_id);
--
-- after its first role check. That line exists in no migration file. A rebuild
-- from `20261125110000` drops it -- and `20261128110000` skips any function
-- that already mentions `billing_require_write`, so it would never be put back
-- and attaching a cost would stop asking whether the agency may write at all.
--
-- The first attempt at this migration did exactly that. It was caught by
-- `billing-restricted-access.test.ts`, which enumerates every SECURITY DEFINER
-- write path that neither calls the gate nor appears in its exemption list.
-- This is the third time in this programme a rebuild has silently dropped
-- behaviour, and the second time a test rather than a reading found it.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.maintenance_link_expense(p_maintenance_id uuid, p_expense_id uuid)
 RETURNS expenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_m public.maintenance_records; v_e public.expenses;
begin
  select * into v_m from public.maintenance_records where id=p_maintenance_id;
  if v_m.id is null or not app.has_min_role(v_m.organization_id,'manager') then raise exception 'Maintenance record not found.' using errcode='P0002'; end if; perform app.billing_require_write(v_m.organization_id);
  select * into v_e from public.expenses where id=p_expense_id and organization_id=v_m.organization_id for update;
  if v_e.id is null or v_e.vehicle_id <> v_m.vehicle_id or v_e.allocation <> 'vehicle' then raise exception 'Expense must be a vehicle expense for the same vehicle.' using errcode='22023'; end if;
  -- MP-015: and in the record's currency, so maintenance_actual_cost's single
  -- bigint is one amount rather than two added together.
  if v_e.currency is distinct from v_m.currency then raise exception 'Expense must be in the maintenance record''s currency (%), not %.', v_m.currency, v_e.currency using errcode='22023'; end if;
  update public.expenses set maintenance_id=p_maintenance_id where id=p_expense_id returning * into v_e;
  return v_e;
end $function$;

-- -----------------------------------------------------------------------------
-- 3. What the existing data says
--
-- The anomalies view gains one case. It answers exactly one question -- "which
-- linked costs would the trigger now refuse" -- and rewrites nothing, because
-- what an inconsistent financial record should have said is the owner's
-- decision and not a migration's.
-- -----------------------------------------------------------------------------

create or replace view app.maintenance_expense_anomalies as
  select e.organization_id,
         e.id            as expense_id,
         e.maintenance_id,
         e.allocation,
         e.vehicle_id    as expense_vehicle_id,
         m.vehicle_id    as maintenance_vehicle_id,
         m.status        as maintenance_status,
         e.amount_minor,
         e.currency,
         case
           when m.id is null                      then 'maintenance record missing'
           when e.allocation <> 'vehicle'         then 'not a vehicle cost'
           when e.vehicle_id is distinct from m.vehicle_id then 'wrong vehicle'
           when e.currency is distinct from m.currency then 'wrong currency'
         end as anomaly
    from public.expenses e
    left join public.maintenance_records m
      on m.id = e.maintenance_id and m.organization_id = e.organization_id
   where e.maintenance_id is not null
     and (m.id is null
          or e.allocation <> 'vehicle'
          or e.vehicle_id is distinct from m.vehicle_id
          or e.currency is distinct from m.currency);

comment on view app.maintenance_expense_anomalies is
  'Linked maintenance costs that the integrity trigger would now refuse, including any in a currency other than the record''s. Reporting only: nothing is rewritten, because what an inconsistent financial record should have said is the owner''s decision.';

revoke all on app.maintenance_expense_anomalies from public, anon, authenticated;

do $report$
declare
  v_count bigint;
begin
  select count(*) into v_count
    from app.maintenance_expense_anomalies
   where anomaly = 'wrong currency';
  if v_count > 0 then
    raise warning
      'MP-015: % existing linked cost(s) are not in their maintenance record''s currency. They are listed in app.maintenance_expense_anomalies and have NOT been changed. Owner decision required.',
      v_count;
  end if;
end;
$report$;

-- -----------------------------------------------------------------------------
-- 4. Why the figure is now a figure
-- -----------------------------------------------------------------------------

comment on function public.maintenance_actual_cost(uuid) is
  'What a maintenance record has actually cost, in the record''s own currency. A single bigint is correct because every linked cost is held to that currency at link time and afterwards -- see app.guard_maintenance_expense_link. Voided costs count nowhere.';

-- -----------------------------------------------------------------------------
-- Self-check
--
-- The new invariant, and the three that were already there: a rebuild that
-- added one check and lost another would pass every test about currency and
-- quietly undo 20261128130000.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_guard text;
  v_link  text;
begin
  select prosrc into v_guard from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'guard_maintenance_expense_link';
  select prosrc into v_link from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'maintenance_link_expense';

  if position('v_record.currency' in v_guard) = 0 then
    raise exception 'MP-015: the trigger does not check currency.';
  end if;
  if position('v_m.currency' in v_link) = 0 then
    raise exception 'MP-015: the link function does not check currency.';
  end if;
  if position('v_record.vehicle_id' in v_guard) = 0 then
    raise exception 'MP-015: the rebuild dropped the vehicle check.';
  end if;
  if position('cancelled' in v_guard) = 0 then
    raise exception 'MP-015: the rebuild dropped the cancelled-work check.';
  end if;
  if position('Unlink it first' in v_guard) = 0 then
    raise exception 'MP-015: the rebuild dropped the reassignment check.';
  end if;

  /*
   * And the one that is in no migration file.
   *
   * 20261128110000 inserts app.billing_require_write into this function at
   * runtime, so a rebuild from 20261125110000 silently removes it -- and that
   * migration skips anything already gated, so it would never go back. The
   * first attempt at this migration did exactly that.
   */
  if position('billing_require_write' in v_link) = 0 then
    raise exception
      'MP-015: the rebuild dropped the billing gate that 20261128110000 injected.';
  end if;
end
$verify$;
