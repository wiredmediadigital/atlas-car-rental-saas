-- Wave 1 follow-up: session GUCs are not proof of trusted derived-state writes.
-- A caller with an authenticated database role can set custom GUCs itself.
-- The payment and credit synchronizers update rentals from nested table
-- triggers; require both their existing transaction-local marker and the
-- expected nested trigger depth so a direct rental UPDATE cannot spoof them.
-- No data is rewritten by this migration.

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
    IF current_user IN ('authenticated', 'service_role') THEN
      NEW.amount_paid_minor := 0;
      NEW.deposit_held_minor := 0;
      NEW.customer_obligation_credit_minor := 0;
    ELSE
      NEW.customer_obligation_credit_minor := 0;
    END IF;
  ELSE
    IF NEW.amount_paid_minor IS DISTINCT FROM OLD.amount_paid_minor
       AND (
         current_user IN ('authenticated', 'service_role')
         OR NOT (
           coalesce(current_setting('app.payment_sync', true), '') = 'on'
           AND pg_trigger_depth() > 1
         )
       ) THEN
      NEW.amount_paid_minor := OLD.amount_paid_minor;
    END IF;
    IF NEW.deposit_held_minor IS DISTINCT FROM OLD.deposit_held_minor
       AND (
         current_user IN ('authenticated', 'service_role')
         OR NOT (
           coalesce(current_setting('app.payment_sync', true), '') = 'on'
           AND pg_trigger_depth() > 1
         )
       ) THEN
      NEW.deposit_held_minor := OLD.deposit_held_minor;
    END IF;
    IF NEW.customer_obligation_credit_minor IS DISTINCT FROM OLD.customer_obligation_credit_minor
       AND (
         current_user IN ('authenticated', 'service_role')
         OR NOT (
           coalesce(current_setting('app.r3_credit_sync', true), '') = 'on'
           AND pg_trigger_depth() > 1
         )
       ) THEN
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

REVOKE ALL ON FUNCTION app.guard_rental_derived_amounts()
  FROM public, anon, authenticated, service_role;

DO $verify$
DECLARE
  v_guard text;
BEGIN
  SELECT pg_get_functiondef('app.guard_rental_derived_amounts()'::regprocedure)
    INTO v_guard;
  IF position('pg_trigger_depth() > 1' IN v_guard) = 0
     OR position('app.payment_sync' IN v_guard) = 0
     OR position('app.r3_credit_sync' IN v_guard) = 0
     OR position('NEW.deposit_held_minor := OLD.deposit_held_minor' IN v_guard) = 0 THEN
    RAISE EXCEPTION 'Wave 1 derived amount guard lacks nested-trigger authorization.';
  END IF;
END;
$verify$;

