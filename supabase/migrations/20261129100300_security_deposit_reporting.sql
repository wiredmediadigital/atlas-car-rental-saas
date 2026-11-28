-- =============================================================================
-- WP5 — an internal transfer is not cash
--
-- THE PROBLEM THE PAIR DESIGN CREATES, AND WHY IT IS STILL THE RIGHT DESIGN
--
-- Recording a deduction as two linked payment rows makes every RENTAL-level
-- figure correct without touching it: the held deposit falls and the charge is
-- settled, both through aggregates that already existed.
--
-- The same rows are wrong for every ORGANIZATION-level cash figure, because no
-- cash moved. The money arrived when the deposit was collected. Counting the
-- outbound leg again would report a customer refund that never happened, and
-- counting the inbound leg would report cash received twice.
--
-- So deposit_transfer_id is excluded from the cash and revenue aggregates
-- below. It is NOT excluded from the rental-level sums, which is the whole
-- point of the design.
--
-- THE JUDGEMENT, STATED
--
-- Applying a deposit to a charge does convert a liability into money the agency
-- keeps, and an accrual view would call that revenue. Pevvy's period reports
-- are explicitly a CASH measure -- "revenue is rental-charge cash net of
-- refunds" -- and no cash moved here, so these reports exclude it. The applied
-- figure is reported separately, per rental through
-- app.rental_deposit_position and across the agency through the overview added
-- below, so nothing is hidden; it is classified, and the accrual question is
-- left to WP8 rather than silently answered here.
--
-- HOW THE PATCHES ARE MADE
--
-- Each function is rewritten from its LIVE definition with a targeted,
-- verified replacement, and the migration fails if any anchor is missing.
-- These are large reporting functions that several migrations have already
-- shaped; restating them in full here would silently revert whatever the most
-- recent one did.
-- =============================================================================

set search_path = public, extensions, pg_temp;

do $exclude_transfers$
declare
  v_fn text;
  v_definition text;
  v_patched text;
  v_count integer;
begin
  /*
   * Anchored on `p.voided_at is null`, which every one of these payment
   * predicates carries and which pg_get_functiondef renders consistently.
   * Matching the surrounding whitespace was tried first and is wrong: the
   * catalog re-indents the body, so an anchor copied from the migration file
   * never matches what is actually stored.
   *
   * `p` is the payments alias in each of these predicates. Where a function
   * aggregates payments more than once, every one of those aggregates is an
   * organization-level cash figure and every one of them should exclude
   * internal transfers, so patching them all is the intended outcome.
   */
  foreach v_fn in array array[
    'report_business_summary', 'report_financial_series', 'report_fleet_performance',
    'report_rental_values', 'report_customer_revenue',
    'organization_overview', 'organization_financial_series'
  ] loop
    select count(*) into v_count
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if v_count <> 1 then
      raise exception 'Transfer exclusion: expected exactly one public.%, found %.', v_fn, v_count;
    end if;

    select pg_get_functiondef(p.oid) into v_definition
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if position('p.voided_at is null' in v_definition) = 0 then
      raise exception
        'Transfer exclusion: no payments predicate found in public.%. It was NOT patched.', v_fn;
    end if;

    v_patched := replace(
      v_definition,
      'and p.voided_at is null',
      'and p.deposit_transfer_id is null and p.voided_at is null');

    if v_patched = v_definition then
      raise exception 'Transfer exclusion: public.% came out unchanged.', v_fn;
    end if;

    execute v_patched;
  end loop;
end;
$exclude_transfers$;

/*
 * The catalog is asked whether it worked, because a replace that silently does
 * not match recreates the function as it was and would leave an internal
 * transfer counted as cash.
 */
do $verify_transfers$
declare
  v_fn text;
  v_definition text;
begin
  foreach v_fn in array array[
    'report_business_summary', 'report_financial_series', 'report_fleet_performance',
    'report_rental_values', 'report_customer_revenue',
    'organization_overview', 'organization_financial_series'
  ] loop
    select pg_get_functiondef(p.oid) into v_definition
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;

    if position('deposit_transfer_id is null' in v_definition) = 0 then
      raise exception 'Transfer exclusion: public.% does not exclude internal transfers.', v_fn;
    end if;
  end loop;
end;
$verify_transfers$;

-- -----------------------------------------------------------------------------
-- The customer ledger shows transfers, and labels them
--
-- A deduction belongs in the customer's financial history -- it is their money
-- being used. What it must not do is read as a refund they received or a
-- payment they made, so the marker is exposed and the interface can say which
-- it is.
-- -----------------------------------------------------------------------------

create or replace view public.customer_payment_ledger
with (security_invoker = true) as
select
  p.id,
  p.organization_id,
  p.customer_id,
  p.rental_id,

  p.direction,
  p.purpose,
  p.method,
  p.amount_minor,
  p.currency,
  p.paid_at,
  p.reference,
  p.notes,

  p.voided_at,
  p.void_reason,

  r.reference as rental_reference,
  r.status    as rental_status,

  p.deposit_transfer_id,
  p.settles_line_item_id
from public.payments p
left join public.rentals r on r.id = p.rental_id;

comment on view public.customer_payment_ledger is
  'Every payment and refund on one customer''s record, across all of their contracts, with the booking each one belongs to. Voided entries are included and marked. A non-null deposit_transfer_id marks an internal deposit transfer, which is neither a payment the customer made nor a refund they received.';

revoke all on public.customer_payment_ledger from anon, authenticated;
grant select on public.customer_payment_ledger to authenticated;

-- -----------------------------------------------------------------------------
-- Agency-level visibility of unsettled deposits
--
-- §10 asks, at minimum, that an agency can identify rentals with unsettled held
-- deposits. The period reports already carry deposit flows and a held total;
-- what was missing was the per-rental list behind that number.
-- -----------------------------------------------------------------------------

create or replace view public.rental_deposit_overview
with (security_invoker = true) as
select
  r.id   as rental_id,
  r.organization_id,
  r.reference,
  r.status,
  r.currency,
  r.customer_id,
  pos.required_minor,
  pos.collected_minor,
  pos.applied_minor,
  pos.refunded_minor,
  pos.held_minor,
  pos.outstanding_minor,
  pos.release_pending_minor,
  pos.available_minor,
  pos.settlement
from public.rentals r
cross join lateral app.rental_deposit_position(r.id) pos
where pos.held_minor > 0
   or pos.release_pending_minor > 0
   or pos.outstanding_minor > 0;

comment on view public.rental_deposit_overview is
  'One row per rental that still has a deposit question outstanding: money held, money authorized for release but not paid, or a deposit that was required and never fully collected. Settled rentals drop out.';

revoke all on public.rental_deposit_overview from anon;
grant select on public.rental_deposit_overview to authenticated;
