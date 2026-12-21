-- Wave 1: restore guards for derived deposit and rental lifecycle facts.
--
-- C1/R3 replaced app.guard_rental_derived_amounts() and stopped restoring
-- deposit_held_minor on direct client writes. Deposit position, release
-- authorization, refund caps and deposit application all rely on that value.
--
-- Rental lifecycle protections already guard client updates. This adds the
-- matching insert boundary without changing ordinary draft/reservation creation
-- paths. Authorized SECURITY DEFINER lifecycle/creation functions run as their
-- owner and retain their established transaction contract.

CREATE OR REPLACE FUNCTION app.guard_rental_derived_amounts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_obligation bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A browser or service-role table insert cannot manufacture settlement,
    -- deposit or customer-credit balances. Trusted creation/synchronization
    -- operations execute under their existing SECURITY DEFINER owner.
    IF current_user IN ('authenticated', 'service_role') THEN
      NEW.amount_paid_minor := 0;
      NEW.deposit_held_minor := 0;
      NEW.customer_obligation_credit_minor := 0;
    ELSE
      NEW.customer_obligation_credit_minor := 0;
    END IF;
  ELSE
    IF NEW.amount_paid_minor IS DISTINCT FROM OLD.amount_paid_minor
       AND coalesce(current_setting('app.payment_sync', true), '') <> 'on' THEN
      NEW.amount_paid_minor := OLD.amount_paid_minor;
    END IF;
    IF NEW.deposit_held_minor IS DISTINCT FROM OLD.deposit_held_minor
       AND (
         current_user IN ('authenticated', 'service_role')
         OR coalesce(current_setting('app.payment_sync', true), '') <> 'on'
       ) THEN
      NEW.deposit_held_minor := OLD.deposit_held_minor;
    END IF;
    IF NEW.customer_obligation_credit_minor IS DISTINCT FROM OLD.customer_obligation_credit_minor
       AND coalesce(current_setting('app.r3_credit_sync', true), '') <> 'on' THEN
      NEW.customer_obligation_credit_minor := OLD.customer_obligation_credit_minor;
    END IF;
  END IF;

  v_obligation := greatest(NEW.total_minor - NEW.customer_obligation_credit_minor, 0);
  NEW.balance_due_minor := v_obligation - NEW.amount_paid_minor;
  NEW.payment_status := CASE
    WHEN NEW.amount_paid_minor = 0 THEN 'unpaid'::public.rental_payment_status
    WHEN NEW.amount_paid_minor < v_obligation THEN 'partially_paid'::public.rental_payment_status
    WHEN NEW.amount_paid_minor = v_obligation THEN 'paid'::public.rental_payment_status
    ELSE 'overpaid'::public.rental_payment_status
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.guard_rental_derived_amounts() FROM public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app.guard_rental_insert_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'service_role') THEN
    IF NEW.status NOT IN ('draft'::public.rental_status, 'reserved'::public.rental_status)
       OR NEW.confirmed_at IS NOT NULL
       OR NEW.cancelled_at IS NOT NULL
       OR NEW.cancelled_by IS NOT NULL
       OR NEW.cancellation_reason IS NOT NULL
       OR NEW.picked_up_at IS NOT NULL
       OR NEW.returned_at IS NOT NULL
       OR NEW.completed_at IS NOT NULL
       OR NEW.no_show_at IS NOT NULL
       OR NEW.pickup_odometer IS NOT NULL
       OR NEW.pickup_condition_notes IS NOT NULL
       OR NEW.return_odometer IS NOT NULL
       OR NEW.pickup_fuel_percent IS NOT NULL
       OR NEW.return_fuel_percent IS NOT NULL
       OR NEW.return_condition_notes IS NOT NULL
       OR NEW.pickup_recorded_by IS NOT NULL
       OR NEW.return_recorded_by IS NOT NULL
       OR NEW.original_ends_at IS NOT NULL
       OR coalesce(NEW.extension_count, 0) <> 0 THEN
      RAISE EXCEPTION 'Rental lifecycle facts must be recorded through the authorized rental operation.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.guard_rental_insert_lifecycle() FROM public, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS rentals_guard_insert_lifecycle ON public.rentals;
CREATE TRIGGER rentals_guard_insert_lifecycle
  BEFORE INSERT ON public.rentals
  FOR EACH ROW
  EXECUTE FUNCTION app.guard_rental_insert_lifecycle();

DO $verify$
DECLARE
  v_guard text;
  v_lifecycle text;
  v_trigger_count integer;
BEGIN
  SELECT pg_get_functiondef('app.guard_rental_derived_amounts()'::regprocedure)
    INTO v_guard;
  IF position('NEW.deposit_held_minor := OLD.deposit_held_minor' IN v_guard) = 0
     OR position('NEW.deposit_held_minor := 0' IN v_guard) = 0 THEN
    RAISE EXCEPTION 'Wave 1 deposit integrity: derived deposit write guard is incomplete.';
  END IF;

  SELECT pg_get_functiondef('app.guard_rental_insert_lifecycle()'::regprocedure)
    INTO v_lifecycle;
  IF position('NEW.status NOT IN' IN v_lifecycle) = 0
     OR position('NEW.picked_up_at IS NOT NULL' IN v_lifecycle) = 0
     OR position('NEW.confirmed_at IS NOT NULL' IN v_lifecycle) = 0
     OR position('NEW.no_show_at IS NOT NULL' IN v_lifecycle) = 0
     OR position('NEW.original_ends_at IS NOT NULL' IN v_lifecycle) = 0
     OR position('coalesce(NEW.extension_count, 0) <> 0' IN v_lifecycle) = 0
     OR position('NEW.cancellation_reason IS NOT NULL' IN v_lifecycle) = 0
     OR position('NEW.pickup_recorded_by IS NOT NULL' IN v_lifecycle) = 0
     OR position('NEW.pickup_condition_notes IS NOT NULL' IN v_lifecycle) = 0
     OR position('current_user IN' IN v_lifecycle) = 0 THEN
    RAISE EXCEPTION 'Wave 1 deposit integrity: rental insert lifecycle guard is incomplete.';
  END IF;

  SELECT count(*)::integer INTO v_trigger_count
    FROM pg_trigger
   WHERE tgrelid = 'public.rentals'::regclass
     AND tgname = 'rentals_guard_insert_lifecycle'
     AND NOT tgisinternal;
  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Wave 1 deposit integrity: rental insert lifecycle trigger is missing.';
  END IF;
END;
$verify$;
