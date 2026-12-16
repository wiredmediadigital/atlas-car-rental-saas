-- MP026 DR-D R3: obligation-reducing customer credits have explicit intent
-- and remain distinct from invoice replacement and charge-ledger corrections.

ALTER TABLE public.rentals
  ADD COLUMN customer_obligation_credit_minor bigint NOT NULL DEFAULT 0
    CHECK (customer_obligation_credit_minor >= 0);

-- Keep the existing rental balance contract (and every dependent view) while
-- allowing the authoritative obligation to include explicitly classified
-- customer credits. These columns become trigger-maintained, not client-owned.
ALTER TABLE public.rentals
  ALTER COLUMN balance_due_minor DROP EXPRESSION,
  ALTER COLUMN payment_status DROP EXPRESSION;

ALTER TABLE public.rentals
  ALTER COLUMN balance_due_minor SET DEFAULT 0,
  ALTER COLUMN payment_status SET DEFAULT 'unpaid'::public.rental_payment_status;

UPDATE public.rentals
   SET balance_due_minor = total_minor - amount_paid_minor,
       payment_status = CASE
         WHEN amount_paid_minor = 0 THEN 'unpaid'::public.rental_payment_status
         WHEN amount_paid_minor < total_minor THEN 'partially_paid'::public.rental_payment_status
         WHEN amount_paid_minor = total_minor THEN 'paid'::public.rental_payment_status
         ELSE 'overpaid'::public.rental_payment_status
       END;

CREATE TABLE app.rental_credit_provenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  rental_id uuid NOT NULL,
  credit_note_id uuid NOT NULL,
  source_invoice_id uuid NOT NULL,
  intent text NOT NULL CHECK (intent IN (
    'standalone_customer', 'invoice_replacement', 'charge_correction', 'historical_unknown'
  )),
  reduces_obligation boolean GENERATED ALWAYS AS (intent = 'standalone_customer') STORED,
  gross_minor bigint NOT NULL CHECK (gross_minor > 0),
  obligation_reduction_minor bigint NOT NULL DEFAULT 0
    CHECK (obligation_reduction_minor >= 0 AND obligation_reduction_minor <= gross_minor),
  currency public.currency_code NOT NULL,
  source_allocation_facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  related_charge_facts jsonb NOT NULL DEFAULT '[]'::jsonb,
  reason text,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rental_credit_provenance_credit_identity
    FOREIGN KEY (credit_note_id, organization_id, rental_id)
    REFERENCES public.rental_invoices(id, organization_id, rental_id) ON DELETE CASCADE,
  CONSTRAINT rental_credit_provenance_source_identity
    FOREIGN KEY (source_invoice_id, organization_id, rental_id)
    REFERENCES public.rental_invoices(id, organization_id, rental_id) ON DELETE CASCADE,
  CONSTRAINT rental_credit_provenance_credit_unique UNIQUE (credit_note_id)
);

REVOKE ALL ON app.rental_credit_provenance FROM public, anon, authenticated, service_role;

-- Existing credits have no reliable intent field. Record them explicitly as
-- ambiguous without granting any new settlement effect or rewriting documents.
INSERT INTO app.rental_credit_provenance (
  organization_id, rental_id, credit_note_id, source_invoice_id, intent,
  gross_minor, obligation_reduction_minor, currency, source_allocation_facts, related_charge_facts,
  reason, recorded_by, recorded_at
)
SELECT c.organization_id, c.rental_id, c.id, c.credits_invoice_id, 'historical_unknown',
       c.total_minor, 0, c.currency,
       coalesce(c.snapshot->'credit_tax_document', c.snapshot->'allocations', c.snapshot),
       '[]'::jsonb, c.snapshot->>'reason', c.issued_by, coalesce(c.issued_at, c.created_at)
  FROM public.rental_invoices c
 WHERE c.kind = 'credit_note' AND c.status = 'issued'
   AND NOT EXISTS (
     SELECT 1 FROM app.rental_credit_provenance p WHERE p.credit_note_id = c.id
   );

CREATE OR REPLACE FUNCTION app.guard_rental_derived_amounts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_obligation bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.customer_obligation_credit_minor := 0;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.amount_paid_minor IS DISTINCT FROM OLD.amount_paid_minor
       AND coalesce(current_setting('app.payment_sync', true), '') <> 'on' THEN
      NEW.amount_paid_minor := OLD.amount_paid_minor;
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

DROP TRIGGER IF EXISTS rentals_guard_derived_amounts ON public.rentals;
CREATE TRIGGER rentals_guard_derived_amounts
  BEFORE INSERT OR UPDATE ON public.rentals
  FOR EACH ROW EXECUTE FUNCTION app.guard_rental_derived_amounts();

CREATE OR REPLACE FUNCTION app.record_rental_credit_provenance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_intent text;
  v_related jsonb := '[]'::jsonb;
  v_obligation_remaining bigint := 0;
  v_obligation_reduction bigint := 0;
BEGIN
  IF NEW.kind <> 'credit_note' OR NEW.status <> 'issued' THEN
    RETURN NEW;
  END IF;

  v_intent := coalesce(nullif(current_setting('app.dr_d_r3_credit_intent', true), ''),
                       'standalone_customer');
  IF v_intent NOT IN ('standalone_customer', 'invoice_replacement', 'charge_correction') THEN
    RAISE EXCEPTION 'Unsupported credit intent.' USING ERRCODE = '23514';
  END IF;

  IF v_intent = 'charge_correction' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'line_item_id', l.id,
             'reverses_line_item_id', l.reverses_line_item_id,
             'amount_minor', l.amount_minor,
             'reason', l.reversal_reason
           ) ORDER BY l.created_at, l.id), '[]'::jsonb)
      INTO v_related
      FROM public.rental_line_items l
     WHERE l.rental_id = NEW.rental_id
       AND l.reverses_line_item_id IS NOT NULL
       AND EXISTS (
         SELECT 1
           FROM public.rental_invoices source,
                LATERAL jsonb_array_elements(coalesce(source.snapshot->'lines', '[]'::jsonb)) line
          WHERE source.id = NEW.credits_invoice_id
            AND line->>'line_item_id' = l.reverses_line_item_id::text
       );
    IF v_related = '[]'::jsonb THEN
      RAISE EXCEPTION 'A charge-correction credit requires a recorded charge reversal.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF v_intent = 'standalone_customer' THEN
    SELECT greatest(r.total_minor - r.customer_obligation_credit_minor, 0)
      INTO v_obligation_remaining
      FROM public.rentals r
     WHERE r.id = NEW.rental_id AND r.organization_id = NEW.organization_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Rental not found.' USING ERRCODE = 'P0002';
    END IF;
    -- A valid historical invoice credit may exceed today's recorded rental
    -- obligation. Record its document amount, but never create a negative
    -- obligation or refundable entitlement from the excess.
    v_obligation_reduction := least(v_obligation_remaining, NEW.total_minor);
  END IF;

  INSERT INTO app.rental_credit_provenance (
    organization_id, rental_id, credit_note_id, source_invoice_id, intent,
    gross_minor, obligation_reduction_minor, currency, source_allocation_facts, related_charge_facts,
    reason, recorded_by
  ) VALUES (
    NEW.organization_id, NEW.rental_id, NEW.id, NEW.credits_invoice_id, v_intent,
    NEW.total_minor, v_obligation_reduction, NEW.currency,
    coalesce(NEW.snapshot->'credit_tax_document', NEW.snapshot->'allocations', NEW.snapshot),
    v_related, NEW.snapshot->>'reason', NEW.issued_by
  );

  IF v_intent = 'standalone_customer' THEN
    PERFORM set_config('app.r3_credit_sync', 'on', true);
    UPDATE public.rentals
       SET customer_obligation_credit_minor = customer_obligation_credit_minor + v_obligation_reduction
     WHERE id = NEW.rental_id AND organization_id = NEW.organization_id;
    PERFORM set_config('app.r3_credit_sync', 'off', true);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.record_rental_credit_provenance() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS rental_credit_record_provenance ON public.rental_invoices;
CREATE TRIGGER rental_credit_record_provenance
  AFTER INSERT ON public.rental_invoices
  FOR EACH ROW EXECUTE FUNCTION app.record_rental_credit_provenance();

-- A replacement invoice cannot safely carry an earlier standalone concession
-- with the current immutable invoice snapshot contract. Fail closed rather
-- than silently restoring the original charge amount.
CREATE OR REPLACE FUNCTION app.prevent_unrepresented_standalone_credit_invoice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.kind = 'invoice' AND NEW.status IN ('draft', 'issued')
     AND EXISTS (
       SELECT 1 FROM public.rentals r
        WHERE r.id = NEW.rental_id
          AND r.organization_id = NEW.organization_id
          AND r.customer_obligation_credit_minor > 0
     ) THEN
    RAISE EXCEPTION 'This rental has a standalone customer credit. The current invoice snapshot cannot carry that concession forward safely; do not replace or reissue this invoice.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.prevent_unrepresented_standalone_credit_invoice() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS rental_invoice_standalone_credit_guard ON public.rental_invoices;
CREATE TRIGGER rental_invoice_standalone_credit_guard
  BEFORE INSERT OR UPDATE ON public.rental_invoices
  FOR EACH ROW EXECUTE FUNCTION app.prevent_unrepresented_standalone_credit_invoice();

-- Replacement-generated credits receive their intent from the trusted
-- replacement operation, never from a customer-facing credit form.
DO $replacement_intent$
DECLARE
  v_original text := pg_get_functiondef('public.rental_invoice_reissue(uuid,text,uuid)'::regprocedure);
  v_needle text := '  if v_credited < v_live.total_minor then' || E'\n' ||
                   '    perform public.rental_credit_note_issue(v_live.id, p_reason, null, null);';
  v_revised text;
BEGIN
  v_revised := replace(v_original, v_needle,
    '  if v_credited < v_live.total_minor then' || E'\n' ||
    '    perform set_config(''app.dr_d_r3_credit_intent'', case when exists (' || E'\n' ||
    '      select 1 from public.rental_line_items l where l.rental_id = p_rental_id' || E'\n' ||
    '        and l.reverses_line_item_id is not null and l.created_at > v_live.issued_at' || E'\n' ||
    '    ) then ''charge_correction'' else ''invoice_replacement'' end, true);' || E'\n' ||
    '    perform public.rental_credit_note_issue(v_live.id, p_reason, null, null);' || E'\n' ||
    '    perform set_config(''app.dr_d_r3_credit_intent'', '''', true);');
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'R3 could not bind replacement credit intent to the authoritative invoice replacement operation.';
  END IF;
  EXECUTE v_revised;
END;
$replacement_intent$;

-- Keep the customer-level read model on the same adjusted-obligation basis as
-- rental settlement. Deposit position remains a separate liability.
CREATE OR REPLACE FUNCTION public.customer_financial_summary(p_customer_id uuid)
RETURNS TABLE (
  currency public.currency_code,
  rental_count bigint,
  charged_minor bigint,
  paid_minor bigint,
  outstanding_minor bigint,
  deposits_held_minor bigint,
  cancelled_count bigint,
  to_refund_minor bigint
)
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_organization_id uuid;
BEGIN
  SELECT c.organization_id INTO v_organization_id FROM public.customers c WHERE c.id = p_customer_id;
  IF v_organization_id IS NULL OR NOT app.is_org_member(v_organization_id) THEN
    RAISE EXCEPTION 'Customer not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  WITH booking AS (
    SELECT r.currency, r.status, greatest(r.total_minor - r.customer_obligation_credit_minor, 0) AS obligation_minor,
           r.amount_paid_minor, position.held_minor,
           CASE WHEN r.status <> 'cancelled' THEN greatest(r.total_minor - r.customer_obligation_credit_minor, 0)
                WHEN EXISTS (SELECT 1 FROM public.rental_line_items l
                              WHERE l.rental_id = r.id AND l.kind = 'cancellation_fee')
                  THEN greatest(r.total_minor - r.customer_obligation_credit_minor, 0)
                ELSE 0 END AS charge_minor
      FROM public.rentals r
      CROSS JOIN LATERAL app.rental_deposit_position(r.id) position
     WHERE r.customer_id = p_customer_id AND r.status <> 'draft'
  )
  SELECT b.currency, count(*), coalesce(sum(b.charge_minor),0)::bigint,
         coalesce(sum(b.amount_paid_minor),0)::bigint,
         coalesce(sum(greatest(b.charge_minor - b.amount_paid_minor,0)),0)::bigint,
         coalesce(sum(b.held_minor),0)::bigint,
         count(*) FILTER (WHERE b.status = 'cancelled'),
         coalesce(sum(greatest(b.amount_paid_minor - b.charge_minor,0)),0)::bigint
    FROM booking b GROUP BY b.currency ORDER BY b.currency;
END;
$$;

REVOKE ALL ON FUNCTION public.customer_financial_summary(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.customer_financial_summary(uuid) TO authenticated;

-- The existing allocation planner is also the server-side credit preview.
-- Extend its preview response with the exact resulting settlement projection.
DO $credit_settlement_preview$
DECLARE
  v_original text := pg_get_functiondef(
    'public.rental_credit_allocate(uuid,jsonb,bigint,text,uuid)'::regprocedure
  );
  v_revised text;
  v_needle text := 'if p_key is null and p_reason is null then return plan; end if;';
BEGIN
  v_revised := replace(v_original, '  plan jsonb;',
    '  plan jsonb;' || E'\n' ||
    '  v_rental public.rentals;' || E'\n' ||
    '  v_after_obligation bigint;' || E'\n' ||
    '  v_after_balance bigint;');
  v_revised := replace(v_revised, v_needle,
    'if p_key is null and p_reason is null then' || E'\n' ||
    '  select * into v_rental from public.rentals where id = src.rental_id;' || E'\n' ||
    '  gross := (plan->>''gross_minor'')::bigint;' || E'\n' ||
    '  v_after_obligation := greatest(v_rental.total_minor - v_rental.customer_obligation_credit_minor - least(gross, greatest(v_rental.total_minor - v_rental.customer_obligation_credit_minor, 0)), 0);' || E'\n' ||
    '  v_after_balance := v_after_obligation - v_rental.amount_paid_minor;' || E'\n' ||
    '  plan := plan || jsonb_build_object(''settlement_preview'', jsonb_build_object(' || E'\n' ||
    '    ''original_charges_minor'', v_rental.total_minor,' || E'\n' ||
    '    ''existing_customer_credits_minor'', v_rental.customer_obligation_credit_minor,' || E'\n' ||
    '    ''current_obligation_minor'', greatest(v_rental.total_minor - v_rental.customer_obligation_credit_minor, 0),' || E'\n' ||
    '    ''credit_minor'', gross,' || E'\n' ||
    '    ''revised_obligation_minor'', v_after_obligation,' || E'\n' ||
    '    ''payments_minor'', v_rental.amount_paid_minor,' || E'\n' ||
    '    ''outstanding_minor'', greatest(v_after_balance, 0),' || E'\n' ||
    '    ''customer_credit_minor'', greatest(-v_after_balance, 0)' || E'\n' ||
    '  ));' || E'\n' ||
    '  return plan;' || E'\n' ||
    'end if;');
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'R3 could not bind customer-credit preview to authoritative settlement facts.';
  END IF;
  EXECUTE v_revised;
END;
$credit_settlement_preview$;

-- Outbound rental-charge refunds may consume only the authoritative surplus.
-- Keep the pre-existing received-payment ceiling as well, and exempt only the
-- trusted internal allocation reversal that moves existing money back to the
-- customer account instead of disbursing it.
DO $refund_cap$
DECLARE
  v_original text := pg_get_functiondef('public.rental_record_payment(uuid,bigint,public.payment_direction,public.payment_purpose,public.payment_method,timestamptz,text,text,uuid)'::regprocedure);
  v_needle text := '  insert into public.payments (';
  v_revised text;
BEGIN
  v_revised := replace(v_original, v_needle,
    '  if p_direction = ''outbound'' and p_purpose = ''rental_charge''' || E'\n' ||
    '     and coalesce(current_setting(''app.dr_d_r3_internal_allocation_reversal'', true), '''') <> ''on''' || E'\n' ||
    '     and p_amount_minor > greatest(-v_rental.balance_due_minor, 0) then' || E'\n' ||
    '    raise exception ''Only % is available as customer credit on this contract.'',' || E'\n' ||
    '      greatest(-v_rental.balance_due_minor, 0) using errcode = ''23514'';' || E'\n' ||
    '  end if;' || E'\n' || v_needle);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'R3 could not bind rental refunds to adjusted customer credit.';
  END IF;
  EXECUTE v_revised;
END;
$refund_cap$;

-- An allocation reversal returns an existing transfer to customer account;
-- it is not an external refund and must preserve the established reversal flow.
DO $allocation_reversal_refund$
DECLARE
  v_original text := pg_get_functiondef('public.payment_allocation_reverse(uuid,text)'::regprocedure);
  v_needle text := '  perform public.rental_record_payment(' || E'\n' ||
    '    v_rental.id, v_original.amount_minor, ''outbound'', ''rental_charge'', ''other'',' || E'\n' ||
    '    now(), null, ''Allocation reversed''' || E'\n' ||
    '  );';
  v_revised text;
BEGIN
  v_revised := replace(v_original, v_needle,
    '  perform set_config(''app.dr_d_r3_internal_allocation_reversal'', ''on'', true);' || E'\n' ||
    v_needle || E'\n' ||
    '  perform set_config(''app.dr_d_r3_internal_allocation_reversal'', ''off'', true);');
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'R3 could not preserve the authorized internal allocation-reversal path.';
  END IF;
  EXECUTE v_revised;
END;
$allocation_reversal_refund$;

-- The one existing invoice-position projection uses adjusted obligation for
-- discrepancy decisions while still returning the original rental charge total.
DO $invoice_position$
DECLARE
  v_original text := pg_get_functiondef('public.rental_invoice_position(uuid)'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    '(rental.total_minor - (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0)))::bigint',
    '((rental.total_minor - rental.customer_obligation_credit_minor) - (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0)))::bigint');
  v_revised := replace(v_revised,
    'when rental.total_minor' || E'\n             = (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))',
    'when (rental.total_minor - rental.customer_obligation_credit_minor)' || E'\n             = (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))');
  v_revised := replace(v_revised,
    'when rental.total_minor' || E'\n             > (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))',
    'when (rental.total_minor - rental.customer_obligation_credit_minor)' || E'\n             > (coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))');
  v_revised := replace(v_revised,
    'when coalesce(credited.amount, 0) >= live.total_minor and rental.total_minor > 0',
    'when coalesce(credited.amount, 0) >= live.total_minor and' ||
    ' greatest(rental.total_minor - rental.customer_obligation_credit_minor, 0) > 0');
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'R3 could not bind invoice position to adjusted customer obligation.';
  END IF;
  EXECUTE v_revised;
END;
$invoice_position$;
