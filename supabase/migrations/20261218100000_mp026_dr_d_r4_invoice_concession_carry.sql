-- DR-D R4-A: carry an already recorded standalone concession into a replacement
-- invoice's collectible position without changing charge, tax, or credit-note facts.

ALTER TABLE public.rental_invoices
  ADD COLUMN customer_credit_applied_minor bigint NOT NULL DEFAULT 0
    CHECK (customer_credit_applied_minor >= 0 AND customer_credit_applied_minor <= total_minor);

CREATE OR REPLACE FUNCTION app.invoice_customer_credit_applied_minor(p_invoice_id uuid)
RETURNS bigint
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN i.kind = 'invoice' THEN i.customer_credit_applied_minor ELSE 0 END
    FROM public.rental_invoices i WHERE i.id = p_invoice_id;
$$;
REVOKE ALL ON FUNCTION app.invoice_customer_credit_applied_minor(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION app.invoice_customer_credit_applied_minor(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION app.attach_invoice_customer_credit_snapshot()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rental public.rentals;
  v_applied bigint;
  v_sources jsonb;
BEGIN
  IF NEW.kind <> 'invoice' OR NEW.status NOT IN ('draft', 'issued') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'issued' THEN
    NEW.customer_credit_applied_minor := OLD.customer_credit_applied_minor;
    RETURN NEW;
  END IF;

  SELECT * INTO v_rental FROM public.rentals r
   WHERE r.id = NEW.rental_id AND r.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rental not found.' USING ERRCODE = 'P0002';
  END IF;

  v_applied := least(greatest(v_rental.customer_obligation_credit_minor, 0), NEW.total_minor);
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'credit_note_id', p.credit_note_id,
      'source_invoice_id', p.source_invoice_id,
      'gross_minor', p.gross_minor,
      'obligation_reduction_minor', p.obligation_reduction_minor,
      'currency', p.currency,
      'allocation_facts', p.source_allocation_facts
    ) ORDER BY p.recorded_at, p.credit_note_id), '[]'::jsonb)
    INTO v_sources
    FROM app.rental_credit_provenance p
   WHERE p.organization_id = NEW.organization_id
     AND p.rental_id = NEW.rental_id
     AND p.intent = 'standalone_customer'
     AND p.obligation_reduction_minor > 0;

  NEW.customer_credit_applied_minor := v_applied;
  NEW.snapshot := jsonb_set(
    jsonb_set(coalesce(NEW.snapshot, '{}'::jsonb), '{customer_credit_applied_minor}',
      to_jsonb(v_applied), true),
    '{customer_credit_sources}', v_sources, true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app.attach_invoice_customer_credit_snapshot() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS a_r4_invoice_customer_credit_snapshot ON public.rental_invoices;
CREATE TRIGGER a_r4_invoice_customer_credit_snapshot
  BEFORE INSERT OR UPDATE OF snapshot, total_minor, status, rental_id
  ON public.rental_invoices
  FOR EACH ROW EXECUTE FUNCTION app.attach_invoice_customer_credit_snapshot();

CREATE OR REPLACE FUNCTION app.prevent_unrepresented_standalone_credit_invoice()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_expected bigint;
BEGIN
  IF NEW.kind = 'invoice' AND NEW.status IN ('draft', 'issued') THEN
    SELECT least(r.customer_obligation_credit_minor, NEW.total_minor)
      INTO v_expected
      FROM public.rentals r
     WHERE r.id = NEW.rental_id AND r.organization_id = NEW.organization_id;
    IF coalesce(v_expected, 0) <> coalesce(NEW.customer_credit_applied_minor, 0)
       OR coalesce(NEW.snapshot->>'customer_credit_applied_minor', '0')::bigint
          <> coalesce(NEW.customer_credit_applied_minor, 0) THEN
      RAISE EXCEPTION 'This invoice does not carry the current standalone customer credit. Refresh the invoice before issuing it.'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE VIEW public.invoice_ledger
WITH (security_invoker = true) AS
WITH credited AS (
  SELECT c.credits_invoice_id AS invoice_id,
         coalesce(sum(c.total_minor), 0)::bigint AS credited_minor
    FROM public.rental_invoices c
   WHERE c.credits_invoice_id IS NOT NULL AND c.status = 'issued'
   GROUP BY c.credits_invoice_id
), rental_paid AS (
  SELECT p.rental_id,
         coalesce(sum(CASE WHEN p.direction = 'inbound' THEN p.amount_minor ELSE -p.amount_minor END), 0)::bigint AS paid_minor
    FROM public.payments p
   WHERE p.purpose = 'rental_charge' AND p.voided_at IS NULL AND p.rental_id IS NOT NULL
   GROUP BY p.rental_id
), competing AS (
  SELECT i.rental_id, count(*)::int AS competing_count
    FROM public.rental_invoices i
    LEFT JOIN credited cc ON cc.invoice_id = i.id
   WHERE i.kind = 'invoice' AND i.status = 'issued'
     AND coalesce(cc.credited_minor, 0) < i.total_minor
   GROUP BY i.rental_id
), shaped AS (
  SELECT i.id, i.organization_id, i.rental_id, i.kind, i.status, i.document_number,
         i.credits_invoice_id, i.version, i.currency, i.subtotal_minor,
         i.discount_minor, i.tax_minor, i.total_minor, i.customer_credit_applied_minor,
         i.deposit_held_minor,
         i.issued_at, i.voided_at, i.void_reason, i.created_at,
         r.reference AS rental_reference, r.status AS rental_status, r.customer_id,
         c.display_name AS customer_name, c.customer_type,
         coalesce(cr.credited_minor, 0)::bigint AS credited_minor,
         app.invoice_allocated_minor(i.id)::bigint AS allocated_minor,
         coalesce(rp.paid_minor, 0)::bigint AS rental_paid_minor,
         CASE
           WHEN i.kind <> 'invoice' OR i.status <> 'issued' THEN 'none'
           WHEN coalesce(cr.credited_minor, 0) + i.customer_credit_applied_minor >= i.total_minor THEN 'none'
           WHEN coalesce(cp.competing_count, 0) <= 1 THEN 'rental_payments'
           ELSE 'allocations'
         END AS settlement_basis
    FROM public.rental_invoices i
    JOIN public.rentals r ON r.id = i.rental_id
    LEFT JOIN public.customers c ON c.id = r.customer_id
    LEFT JOIN credited cr ON cr.invoice_id = i.id
    LEFT JOIN rental_paid rp ON rp.rental_id = i.rental_id
    LEFT JOIN competing cp ON cp.rental_id = i.rental_id
), settled AS (
  SELECT s.*,
         CASE s.settlement_basis
           WHEN 'none' THEN 0::bigint
           WHEN 'rental_payments' THEN greatest(least(s.rental_paid_minor,
             greatest(s.total_minor - s.customer_credit_applied_minor - s.credited_minor, 0)), 0)::bigint
           ELSE s.allocated_minor
         END AS settled_minor
    FROM shaped s
)
SELECT q.id, q.organization_id, q.rental_id, q.kind, q.status,
       q.document_number, q.credits_invoice_id, q.version, q.currency,
       q.subtotal_minor, q.discount_minor, q.tax_minor, q.total_minor,
       q.deposit_held_minor, q.issued_at, q.voided_at, q.void_reason, q.created_at,
       q.rental_reference, q.rental_status, q.customer_id, q.customer_name,
       q.customer_type, q.credited_minor, q.allocated_minor, q.rental_paid_minor,
       q.settlement_basis, q.settled_minor,
       CASE WHEN q.settlement_basis = 'none' THEN 0::bigint
         ELSE greatest(q.total_minor - q.customer_credit_applied_minor - q.credited_minor - q.settled_minor, 0)::bigint
       END AS outstanding_minor,
       CASE WHEN q.kind = 'credit_note' THEN 'credit_note'
            WHEN q.credited_minor <= 0 THEN 'none'
            WHEN q.credited_minor >= q.total_minor THEN 'fully_credited'
            ELSE 'partly_credited' END AS credit_status,
       CASE WHEN q.kind = 'credit_note' THEN 'not_applicable'
            WHEN q.status <> 'issued' THEN 'not_applicable'
            WHEN q.credited_minor + q.customer_credit_applied_minor >= q.total_minor THEN 'not_collectible'
            WHEN q.total_minor - q.customer_credit_applied_minor - q.credited_minor - q.settled_minor <= 0 THEN 'paid'
            WHEN q.settled_minor > 0 THEN 'part_paid'
            ELSE 'unpaid' END AS settlement
  FROM settled q;
REVOKE ALL ON public.invoice_ledger FROM public, anon, authenticated;
GRANT SELECT ON public.invoice_ledger TO authenticated;

-- Keep the existing document-detail contract and subtract only the explicitly
-- carried settlement concession; gross tax and invoice facts remain unchanged.
DO $invoice_detail$
DECLARE
  v_original text := pg_get_functiondef('public.rental_invoice_detail(uuid)'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    'greatest(doc.total_minor - credited.amount, 0::bigint)',
    'greatest(doc.total_minor - doc.customer_credit_applied_minor - credited.amount, 0::bigint)');
  v_revised := replace(v_revised,
    'greatest(total_minor - credited_amount - settled_amount, 0::bigint)',
    'greatest(total_minor - customer_credit_applied_minor - credited_amount - settled_amount, 0::bigint)');
  v_revised := replace(v_revised,
    'when total_minor - credited_amount - settled_amount <= 0 then ''settled''',
    'when total_minor - customer_credit_applied_minor - credited_amount - settled_amount <= 0 then ''settled''');
  IF v_revised = v_original THEN RAISE EXCEPTION 'R4 could not bind invoice detail to carried customer credit.'; END IF;
  EXECUTE v_revised;
END;
$invoice_detail$;

-- Invoice payment allocations may consume only the net collectible amount.
DO $payment_allocation$
DECLARE
  v_original text := pg_get_functiondef('public.payment_allocate(uuid,uuid,bigint,uuid)'::regprocedure);
  v_revised text;
  v_needle text := 'v_owing := v_invoice.total_minor - v_credited - app.invoice_allocated_minor(p_invoice_id);';
BEGIN
  v_revised := replace(v_original, v_needle,
    'v_owing := v_invoice.total_minor - v_invoice.customer_credit_applied_minor - v_credited - app.invoice_allocated_minor(p_invoice_id);');
  IF v_revised = v_original THEN RAISE EXCEPTION 'R4 could not bind invoice allocations to the carried customer credit.'; END IF;
  EXECUTE v_revised;
END;
$payment_allocation$;

-- Invoice position compares effective rental obligation with the live invoice's
-- collectible position, while still returning original rental charges.
DO $invoice_position$
DECLARE
  v_original text := pg_get_functiondef('public.rental_invoice_position(uuid)'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    '(coalesce(live.total_minor, 0) - coalesce(credited.amount, 0))',
    '(coalesce(live.total_minor, 0) - coalesce(live.customer_credit_applied_minor, 0) - coalesce(credited.amount, 0))');
  IF v_revised = v_original THEN RAISE EXCEPTION 'R4 could not bind invoice position to carried customer credit.'; END IF;
  EXECUTE v_revised;
END;
$invoice_position$;

-- A preview is bound to the exact rental, issued invoice, credits, allocations,
-- payments and charge/tax facts. It is consumed atomically by confirmation.
CREATE TABLE app.rental_invoice_reissue_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  rental_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  preview jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  consumed_at timestamptz,
  FOREIGN KEY (rental_id, organization_id)
    REFERENCES public.rentals(id, organization_id) ON DELETE CASCADE
);
REVOKE ALL ON app.rental_invoice_reissue_quotes FROM public, anon, authenticated, service_role;

-- R4-C/R4-B quote records are private, actor-bound and consumed in the same
-- transaction as the operation they authorize.
CREATE TABLE app.rental_extension_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  rental_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  requested_ends_at timestamptz NOT NULL,
  charge_minor bigint NOT NULL CHECK (charge_minor >= 0),
  description text NOT NULL,
  preview jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  consumed_at timestamptz,
  FOREIGN KEY (rental_id, organization_id) REFERENCES public.rentals(id, organization_id) ON DELETE CASCADE
);
CREATE TABLE app.rental_early_handover_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  rental_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  handover_at timestamptz NOT NULL,
  reprice boolean NOT NULL,
  odometer integer NOT NULL CHECK (odometer >= 0),
  fuel_percent smallint,
  notes text,
  issue_agreement boolean NOT NULL DEFAULT false,
  preview jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  consumed_at timestamptz,
  FOREIGN KEY (rental_id, organization_id) REFERENCES public.rentals(id, organization_id) ON DELETE CASCADE
);
REVOKE ALL ON app.rental_extension_quotes, app.rental_early_handover_quotes FROM public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app.r4_rental_fingerprint(p_rental_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(concat_ws('|', to_jsonb(r)::text, coalesce(lines.facts, '[]'::jsonb)::text,
    coalesce(assignments.facts, '[]'::jsonb)::text,
    coalesce(documents.facts, '[]'::jsonb)::text,
    coalesce(settlement.facts, '[]'::jsonb)::text))
    FROM public.rentals r
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('line', l.id, 'amount', l.amount_minor,
        'reverses', l.reverses_line_item_id, 'product', to_jsonb(op),
        'taxes', (SELECT jsonb_agg(jsonb_build_array(t.tax_version_id,t.taxable_base_minor,t.tax_minor)
          ORDER BY t.component_order) FROM public.rental_line_item_tax_snapshots t
          WHERE t.rental_line_item_id=l.id)) ORDER BY l.created_at,l.id) facts
        FROM public.rental_line_items l LEFT JOIN public.rental_line_item_optional_products op ON op.line_item_id=l.id
       WHERE l.rental_id=r.id) lines ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_array(a.id,a.vehicle_id,a.state,a.scheduled_starts_at,a.scheduled_ends_at,a.blocks_availability)
        ORDER BY a.sequence_no) facts FROM public.rental_vehicle_assignments a WHERE a.rental_id=r.id) assignments ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_array(i.id,i.kind,i.status,i.version,i.total_minor,
        i.customer_credit_applied_minor,i.snapshot,i.credits_invoice_id,i.issued_at,i.voided_at)
        ORDER BY i.version,i.id) facts
        FROM public.rental_invoices i WHERE i.rental_id=r.id) documents ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object(
        'payments', coalesce((SELECT jsonb_agg(jsonb_build_array(p.id,p.direction,p.amount_minor,p.currency,p.paid_at)
          ORDER BY p.created_at,p.id) FROM public.payments p WHERE p.rental_id=r.id),'[]'::jsonb),
        'allocations', coalesce((SELECT jsonb_agg(jsonb_build_array(a.id,a.payment_id,a.invoice_id,a.amount_minor,a.currency,
          a.reverses_allocation_id) ORDER BY a.created_at,a.id)
          FROM public.payment_allocations a JOIN public.rental_invoices i ON i.id=a.invoice_id WHERE i.rental_id=r.id),'[]'::jsonb)
      ) facts
    ) settlement ON true
   WHERE r.id=p_rental_id;
$$;
REVOKE ALL ON FUNCTION app.r4_rental_fingerprint(uuid) FROM public, anon, authenticated;

-- The quote path simulates rental_extend in a rollback-only subtransaction.
-- This captures the actual existing triggers, frozen product facts and tax
-- rounding, without a browser calculation or a parallel pricing engine.
CREATE OR REPLACE FUNCTION public.rental_extension_preview(
  p_rental_id uuid, p_new_ends_at timestamptz, p_charge_minor bigint, p_description text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $$
DECLARE r public.rentals; v_vehicle public.vehicles; q uuid; v_fingerprint text; v_preview jsonb; v_before_tax jsonb; v_after_tax jsonb;
  v_old_ends_at timestamptz; v_old_total bigint; v_before_lines uuid[];
BEGIN
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
  IF r.id IS NULL OR NOT app.is_org_member(r.organization_id)
     OR NOT app.has_min_role(r.organization_id,'staff'::public.org_role)
     OR NOT app.billing_may_write(r.organization_id) THEN
    RAISE EXCEPTION 'Rental extension access denied.' USING ERRCODE='42501';
  END IF;
  PERFORM app.billing_require_write(r.organization_id);
  IF p_new_ends_at IS NULL OR p_charge_minor IS NULL OR p_charge_minor < 0 OR btrim(coalesce(p_description,''))='' THEN
    RAISE EXCEPTION 'Enter a valid return time and non-negative hire amount.' USING ERRCODE='23514';
  END IF;
  IF p_new_ends_at <= r.ends_at THEN
    RAISE EXCEPTION 'The extended rental must end after the current return time.' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rental_period_conflicts(r.vehicle_id,r.ends_at,p_new_ends_at,r.id))
     OR EXISTS (SELECT 1 FROM public.maintenance_records m WHERE m.organization_id=r.organization_id AND m.vehicle_id=r.vehicle_id
       AND (m.status='in_progress' OR (m.status='scheduled' AND m.scheduled_start IS NOT NULL AND m.expected_completion IS NOT NULL
         AND m.scheduled_start<p_new_ends_at AND m.expected_completion>r.ends_at))) THEN
    RAISE EXCEPTION 'The vehicle is not available for the proposed extension period.' USING ERRCODE='23514';
  END IF;
  v_fingerprint := app.r4_rental_fingerprint(r.id);
  v_old_ends_at := r.ends_at;
  v_old_total := r.total_minor;
  SELECT coalesce(array_agg(l.id),'{}'::uuid[]) INTO v_before_lines FROM public.rental_line_items l WHERE l.rental_id=r.id;
  v_before_tax := app.rental_tax_document_facts(r.id);
  BEGIN
    PERFORM set_config('app.r4_extension_quote_verified','on',true);
    PERFORM public.rental_extend(r.id,p_new_ends_at,p_charge_minor,p_description,NULL);
    SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
    SELECT app.rental_tax_document_facts(r.id) INTO v_after_tax;
    v_after_tax := jsonb_build_object(
      'total_tax_minor',(v_after_tax->>'total_tax_minor')::bigint-(v_before_tax->>'total_tax_minor')::bigint,
      'components',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'tax_id',n->>'tax_id','tax_version_id',n->>'tax_version_id','tax_code',n->>'tax_code',
          'display_name',n->>'display_name','rate_ppm',n->>'rate_ppm',
          'taxable_base_minor',(n->>'taxable_base_minor')::bigint-coalesce((o->>'taxable_base_minor')::bigint,0),
          'tax_minor',(n->>'tax_minor')::bigint-coalesce((o->>'tax_minor')::bigint,0)) ORDER BY ord)
        FROM jsonb_array_elements(coalesce(v_after_tax->'components','[]'::jsonb)) WITH ORDINALITY AS a(n,ord)
        LEFT JOIN LATERAL (
          SELECT old_rows.old_comp AS o FROM jsonb_array_elements(coalesce(v_before_tax->'components','[]'::jsonb)) AS old_rows(old_comp)
           WHERE old_rows.old_comp->>'tax_version_id'=n->>'tax_version_id' LIMIT 1) old ON true
      ),'[]'::jsonb));
    v_preview := jsonb_build_object('rental_id',r.id,'old_ends_at', v_old_ends_at,
      'proposed_ends_at',p_new_ends_at,'revised_total_minor',r.total_minor,'currency',r.currency,
      'additional_hire_minor',p_charge_minor,'tax_components',v_after_tax,
      'additional_gross_minor',r.total_minor-v_old_total,
      'additional_products',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'line_id',l.id,'description',l.description,'amount_minor',l.amount_minor,'pricing_basis',f.pricing_basis,
        'unit_price_minor',f.unit_price_minor,'quantity',f.quantity,'billable_days',f.billable_days,
        'taxes',(SELECT jsonb_agg(jsonb_build_object('display_name',t.display_name,'taxable_base_minor',t.taxable_base_minor,'tax_minor',t.tax_minor)
          ORDER BY t.component_order) FROM public.rental_line_item_tax_snapshots t WHERE t.rental_line_item_id=l.id)) ORDER BY l.created_at)
        FROM public.rental_line_items l JOIN public.rental_line_item_optional_products f ON f.line_item_id=l.id
        WHERE l.rental_id=r.id AND NOT(l.id=ANY(v_before_lines))),'[]'::jsonb));
    RAISE EXCEPTION 'R4_SIM_ROLLBACK' USING ERRCODE='P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'R4_SIM_ROLLBACK' THEN RAISE; END IF;
  END;
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
  v_preview := coalesce(v_preview,'{}'::jsonb) || jsonb_build_object(
    'current_starts_at',r.starts_at,'current_ends_at',v_old_ends_at,'current_total_minor',v_old_total,
    'additional_billable_days',greatest(public.rental_billable_days(v_old_ends_at,p_new_ends_at),0),
    'additional_tax_facts',v_after_tax,'old_tax_facts',v_before_tax);
  INSERT INTO app.rental_extension_quotes(organization_id,rental_id,actor_id,fingerprint,requested_ends_at,charge_minor,description,preview)
  VALUES(r.organization_id,r.id,auth.uid(),v_fingerprint,p_new_ends_at,p_charge_minor,btrim(p_description),v_preview) RETURNING id INTO q;
  RETURN v_preview || jsonb_build_object('quote_id',q);
END;
$$;
REVOKE ALL ON FUNCTION public.rental_extension_preview(uuid,timestamptz,bigint,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rental_extension_preview(uuid,timestamptz,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.rental_extension_confirm(p_quote_id uuid)
RETURNS public.rentals LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $$
DECLARE q app.rental_extension_quotes; r public.rentals; v_vehicle public.vehicles;
BEGIN
  SELECT * INTO q FROM app.rental_extension_quotes WHERE id=p_quote_id FOR UPDATE;
  IF q.id IS NULL OR q.actor_id<>auth.uid() OR q.consumed_at IS NOT NULL OR q.created_at<clock_timestamp()-interval '15 minutes'
     OR NOT app.is_org_member(q.organization_id) OR NOT app.has_min_role(q.organization_id,'staff'::public.org_role)
     OR NOT app.billing_may_write(q.organization_id) THEN
    RAISE EXCEPTION 'Extension quote expired or access denied. Refresh the preview.' USING ERRCODE='42501';
  END IF;
  PERFORM app.billing_require_write(q.organization_id);
  SELECT * INTO r FROM public.rentals WHERE id=q.rental_id FOR UPDATE;
  IF r.id IS NULL OR r.organization_id<>q.organization_id THEN RAISE EXCEPTION 'Rental not found.' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id=r.vehicle_id FOR UPDATE;
  IF v_vehicle.id IS NULL OR EXISTS (SELECT 1 FROM public.rental_period_conflicts(r.vehicle_id,r.ends_at,q.requested_ends_at,r.id))
     OR EXISTS (SELECT 1 FROM public.maintenance_records m WHERE m.organization_id=r.organization_id AND m.vehicle_id=r.vehicle_id
       AND (m.status='in_progress' OR (m.status='scheduled' AND m.scheduled_start IS NOT NULL AND m.expected_completion IS NOT NULL
         AND m.scheduled_start<q.requested_ends_at AND m.expected_completion>r.ends_at))) THEN
    RAISE EXCEPTION 'The vehicle is no longer available for the proposed extension.' USING ERRCODE='23514';
  END IF;
  IF app.r4_rental_fingerprint(q.rental_id) IS DISTINCT FROM q.fingerprint THEN
    RAISE EXCEPTION 'Rental or financial facts changed after preview. Refresh and confirm the extension again.' USING ERRCODE='40001';
  END IF;
  UPDATE app.rental_extension_quotes SET consumed_at=clock_timestamp() WHERE id=q.id;
  PERFORM set_config('app.r4_extension_quote_verified','on',true);
  r := public.rental_extend(q.rental_id,q.requested_ends_at,q.charge_minor,q.description,NULL);
  RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.rental_extension_confirm(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rental_extension_confirm(uuid) TO authenticated;

-- An early handover is an explicit schedule amendment plus the existing
-- checkout operation. Both preview and confirmation use the existing triggers;
-- preview rolls back the entire simulation before returning its quote.
CREATE OR REPLACE FUNCTION public.rental_early_handover_preview(
  p_rental_id uuid,p_handover_at timestamptz,p_reprice boolean,p_odometer integer,
  p_fuel_percent smallint DEFAULT NULL,p_notes text DEFAULT NULL,p_issue_agreement boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $$
DECLARE r public.rentals; q uuid; v_fingerprint text; v_preview jsonb; v_old_total bigint; v_old_days integer; v_vehicle public.vehicles;
BEGIN
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
  IF r.id IS NULL OR NOT app.is_org_member(r.organization_id)
     OR NOT app.has_min_role(r.organization_id,'staff'::public.org_role)
     OR NOT app.billing_may_write(r.organization_id) THEN RAISE EXCEPTION 'Early handover access denied.' USING ERRCODE='42501'; END IF;
  PERFORM app.billing_require_write(r.organization_id);
  IF r.status<>'reserved' OR p_handover_at IS NULL OR p_handover_at>=r.starts_at OR p_handover_at>clock_timestamp()
     OR p_odometer IS NULL OR p_odometer<0 THEN RAISE EXCEPTION 'This is not a valid early handover amendment.' USING ERRCODE='23514'; END IF;
  IF EXISTS (SELECT 1 FROM public.rental_period_conflicts(r.vehicle_id,p_handover_at,r.ends_at,r.id))
     OR EXISTS (SELECT 1 FROM public.maintenance_records m WHERE m.organization_id=r.organization_id AND m.vehicle_id=r.vehicle_id
       AND (m.status='in_progress' OR (m.status='scheduled' AND m.scheduled_start IS NOT NULL AND m.expected_completion IS NOT NULL
         AND m.scheduled_start<r.ends_at AND m.expected_completion>p_handover_at))) THEN
    RAISE EXCEPTION 'The vehicle is not available for the revised handover period.' USING ERRCODE='23514';
  END IF;
  v_fingerprint:=app.r4_rental_fingerprint(r.id); v_old_total:=r.total_minor; v_old_days:=r.billable_days;
  BEGIN
    PERFORM set_config('app.r4_handover_quote_verified','on',true);
    UPDATE public.rentals SET starts_at=p_handover_at,billable_days=public.rental_billable_days(p_handover_at,ends_at)
      WHERE id=r.id;
    IF p_reprice THEN PERFORM public.rental_reprice(r.id); END IF;
    PERFORM public.rental_check_out(r.id,p_odometer,p_fuel_percent,p_notes,p_handover_at);
    SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
    v_preview:=jsonb_build_object('scheduled_start', (SELECT starts_at FROM public.rentals WHERE id=p_rental_id),
      'actual_handover_at',p_handover_at,'revised_billable_days',r.billable_days,'revised_total_minor',r.total_minor,
      'financial_change_minor',r.total_minor-v_old_total,'reprice',p_reprice,'currency',r.currency,
      'vehicle_id',r.vehicle_id,'optional_products',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'line_id',l.id,'description',l.description,'amount_minor',l.amount_minor,'pricing_basis',f.pricing_basis,
        'unit_price_minor',f.unit_price_minor,'quantity',f.quantity,'billable_days',f.billable_days,
        'service_starts_at',f.service_starts_at,'service_ends_at',f.service_ends_at,
        'taxes',(SELECT jsonb_agg(jsonb_build_object('tax_version_id',t.tax_version_id,'display_name',t.display_name,
          'taxable_base_minor',t.taxable_base_minor,'tax_minor',t.tax_minor) ORDER BY t.component_order)
          FROM public.rental_line_item_tax_snapshots t WHERE t.rental_line_item_id=l.id)) ORDER BY l.created_at)
        FROM public.rental_line_items l JOIN public.rental_line_item_optional_products f ON f.line_item_id=l.id
        WHERE f.rental_id=r.id AND NOT EXISTS (SELECT 1 FROM public.rental_line_items rev WHERE rev.reverses_line_item_id=l.id)),'[]'::jsonb),
      'protection_accepted',EXISTS(SELECT 1 FROM public.rental_line_item_optional_products f
        WHERE f.rental_id=r.id AND f.lifecycle_class='full_duration_protection'
          AND NOT EXISTS(SELECT 1 FROM public.rental_line_items rev WHERE rev.reverses_line_item_id=f.line_item_id)));
    RAISE EXCEPTION 'R4_SIM_ROLLBACK' USING ERRCODE='P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'R4_SIM_ROLLBACK' THEN RAISE; END IF;
  END;
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
  v_preview:=coalesce(v_preview,'{}'::jsonb)||jsonb_build_object('scheduled_start',r.starts_at,'scheduled_end',r.ends_at,
    'original_billable_days',v_old_days,'original_total_minor',v_old_total,'agreed_hire_rate_minor',r.daily_rate_minor);
  INSERT INTO app.rental_early_handover_quotes(organization_id,rental_id,actor_id,fingerprint,handover_at,reprice,odometer,fuel_percent,notes,issue_agreement,preview)
  VALUES(r.organization_id,r.id,auth.uid(),v_fingerprint,p_handover_at,p_reprice,p_odometer,p_fuel_percent,p_notes,p_issue_agreement,v_preview) RETURNING id INTO q;
  RETURN v_preview||jsonb_build_object('quote_id',q);
END;
$$;
REVOKE ALL ON FUNCTION public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.rental_early_handover_confirm(p_quote_id uuid)
RETURNS public.rentals LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,app,pg_temp AS $$
DECLARE q app.rental_early_handover_quotes; r public.rentals; v_vehicle public.vehicles;
BEGIN
  SELECT * INTO q FROM app.rental_early_handover_quotes WHERE id=p_quote_id FOR UPDATE;
  IF q.id IS NULL OR q.actor_id<>auth.uid() OR q.consumed_at IS NOT NULL OR q.created_at<clock_timestamp()-interval '15 minutes'
     OR NOT app.is_org_member(q.organization_id) OR NOT app.has_min_role(q.organization_id,'staff'::public.org_role)
     OR NOT app.billing_may_write(q.organization_id) THEN RAISE EXCEPTION 'Handover preview expired or access denied. Refresh the amendment.' USING ERRCODE='42501'; END IF;
  PERFORM app.billing_require_write(q.organization_id);
  SELECT * INTO r FROM public.rentals WHERE id=q.rental_id FOR UPDATE;
  IF r.id IS NULL OR r.organization_id<>q.organization_id THEN RAISE EXCEPTION 'Rental not found.' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id=r.vehicle_id FOR UPDATE;
  IF v_vehicle.id IS NULL OR v_vehicle.organization_id<>r.organization_id OR v_vehicle.archived_at IS NOT NULL OR v_vehicle.status<>'available' THEN
    RAISE EXCEPTION 'The assigned vehicle is no longer available for handover.' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.rental_period_conflicts(r.vehicle_id,q.handover_at,r.ends_at,r.id))
     OR EXISTS (SELECT 1 FROM public.maintenance_records m WHERE m.organization_id=r.organization_id AND m.vehicle_id=r.vehicle_id
       AND (m.status='in_progress' OR (m.status='scheduled' AND m.scheduled_start IS NOT NULL AND m.expected_completion IS NOT NULL
         AND m.scheduled_start<r.ends_at AND m.expected_completion>q.handover_at))) THEN
    RAISE EXCEPTION 'The vehicle is no longer available for the revised handover period.' USING ERRCODE='23514';
  END IF;
  IF app.r4_rental_fingerprint(q.rental_id) IS DISTINCT FROM q.fingerprint THEN RAISE EXCEPTION 'Rental, availability or financial facts changed after preview. Refresh the amendment.' USING ERRCODE='40001'; END IF;
  UPDATE app.rental_early_handover_quotes SET consumed_at=clock_timestamp() WHERE id=q.id;
  PERFORM set_config('app.r4_handover_quote_verified','on',true);
  UPDATE public.rentals SET starts_at=q.handover_at,billable_days=public.rental_billable_days(q.handover_at,ends_at) WHERE id=q.rental_id;
  IF q.reprice THEN PERFORM public.rental_reprice(q.rental_id); END IF;
  r:=public.rental_check_out(q.rental_id,q.odometer,q.fuel_percent,q.notes,q.handover_at);
  IF q.issue_agreement THEN PERFORM public.rental_issue_contract(q.rental_id,'Early handover schedule amendment'); END IF;
  RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.rental_early_handover_confirm(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rental_early_handover_confirm(uuid) TO authenticated;

-- Authenticated callers must use a fresh quote. Internal simulation and commit
-- paths carry a transaction-local marker after actor and fingerprint checks.
DO $gate_operations$
DECLARE v_def text; v_new text;
BEGIN
  v_def:=pg_get_functiondef('app.reprice_optional_products_before_commencement()'::regprocedure);
  v_new:=replace(v_def,
    'if new.starts_at <= clock_timestamp() and exists (',
    'if new.starts_at <= clock_timestamp() and coalesce(current_setting(''app.r4_handover_quote_verified'',true),'''')<>''on'' and exists (');
  IF v_new=v_def THEN RAISE EXCEPTION 'R4 could not allow explicit quoted early-handover product repricing.'; END IF;
  EXECUTE v_new;
  v_def:=pg_get_functiondef('public.rental_extend(uuid,timestamptz,bigint,text,integer)'::regprocedure);
  v_new:=replace(v_def,
    'if p_new_ends_at <= v_rental.ends_at then',
    'if current_setting(''role'',true)=''authenticated'' and coalesce(current_setting(''app.r4_extension_quote_verified'',true),'''')<>''on'' then raise exception ''Confirm a current server extension preview before extending this rental.'' using errcode=''23514''; end if;'||E'\n  if p_new_ends_at <= v_rental.ends_at then');
  IF v_new=v_def THEN RAISE EXCEPTION 'R4 could not protect rental extension from unquoted direct calls.'; END IF;
  EXECUTE v_new;
  v_def:=pg_get_functiondef('public.rental_check_out(uuid,integer,smallint,text,timestamptz)'::regprocedure);
  v_new:=replace(v_def,
    'if p_odometer is null or p_odometer < 0 then',
    'if v_at < v_rental.starts_at and coalesce(current_setting(''app.r4_handover_quote_verified'',true),'''')<>''on'' then raise exception ''An early handover requires an explicit schedule and pricing amendment preview.'' using errcode=''23514''; end if;'||E'\n  if p_odometer is null or p_odometer < 0 then');
  IF v_new=v_def THEN RAISE EXCEPTION 'R4 could not require quoted amendments for early handover.'; END IF;
  EXECUTE v_new;
END;
$gate_operations$;

CREATE OR REPLACE FUNCTION app.rental_invoice_reissue_fingerprint(p_rental_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(concat_ws('|', r.id, r.total_minor, r.customer_obligation_credit_minor,
    r.amount_paid_minor, r.currency, i.id, i.total_minor, i.customer_credit_applied_minor,
    i.snapshot::text, coalesce(cr.amount,0), coalesce(al.amount,0), coalesce(pay.amount,0),
    coalesce(lines.facts,'[]'::jsonb)::text))
    FROM public.rentals r
    LEFT JOIN LATERAL (
      SELECT x.* FROM public.rental_invoices x WHERE x.rental_id=r.id AND x.kind='invoice' AND x.status='issued'
      ORDER BY x.version DESC LIMIT 1
    ) i ON true
    LEFT JOIN LATERAL (SELECT sum(c.total_minor)::bigint amount FROM public.rental_invoices c WHERE c.credits_invoice_id=i.id AND c.status='issued') cr ON true
    LEFT JOIN LATERAL (SELECT sum(a.amount_minor)::bigint amount FROM public.payment_allocations a WHERE a.invoice_id=i.id) al ON true
    LEFT JOIN LATERAL (SELECT sum(CASE WHEN p.direction='inbound' THEN p.amount_minor ELSE -p.amount_minor END)::bigint amount
      FROM public.payments p WHERE p.rental_id=r.id AND p.purpose='rental_charge' AND p.voided_at IS NULL) pay ON true
    LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',l.id,'amount',l.amount_minor,'tax',
      (SELECT jsonb_agg(jsonb_build_array(t.tax_version_id,t.taxable_base_minor,t.tax_minor) ORDER BY t.component_order)
       FROM public.rental_line_item_tax_snapshots t WHERE t.rental_line_item_id=l.id)) ORDER BY l.created_at,l.id) facts
      FROM public.rental_line_items l WHERE l.rental_id=r.id) lines ON true
   WHERE r.id=p_rental_id;
$$;
REVOKE ALL ON FUNCTION app.rental_invoice_reissue_fingerprint(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rental_invoice_reissue_preview(p_rental_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $$
DECLARE r public.rentals; i public.rental_invoices; q uuid; v_preview jsonb; v_credited bigint; v_tax_facts jsonb;
BEGIN
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id;
  IF r.id IS NULL OR NOT app.is_org_member(r.organization_id)
     OR NOT app.has_min_role(r.organization_id,'manager'::public.org_role)
     OR NOT app.billing_may_write(r.organization_id) THEN
    RAISE EXCEPTION 'Invoice correction access denied.' USING ERRCODE='42501';
  END IF;
  PERFORM app.billing_require_write(r.organization_id);
  SELECT * INTO i FROM public.rental_invoices WHERE rental_id=r.id AND kind='invoice' AND status='issued'
    ORDER BY version DESC LIMIT 1;
  IF i.id IS NULL THEN RAISE EXCEPTION 'This rental has no issued invoice to replace.' USING ERRCODE='23514'; END IF;
  SELECT coalesce(sum(total_minor),0)::bigint INTO v_credited FROM public.rental_invoices
    WHERE credits_invoice_id=i.id AND status='issued';
  v_tax_facts:=app.rental_tax_document_facts(r.id);
  v_preview := jsonb_build_object(
    'invoice_id',i.id,'invoice_number',i.document_number,'invoice_total_minor',i.total_minor,
    'existing_credits_minor',v_credited,'carried_customer_credit_minor',r.customer_obligation_credit_minor,
    'invoice_snapshot_credit_minor',i.customer_credit_applied_minor,
    'remaining_amount_credit_minor',greatest(i.total_minor-v_credited,0),
    'current_rental_charges_minor',r.total_minor,
    'replacement_invoice_total_minor',r.total_minor,'replacement_subtotal_minor',r.subtotal_minor,
    'replacement_tax_minor',r.tax_minor,'replacement_tax_facts',v_tax_facts,
    'revised_collectible_minor',greatest(r.total_minor-r.customer_obligation_credit_minor,0),
    'customer_payments_minor',r.amount_paid_minor,
    'outstanding_minor',greatest(r.total_minor-r.customer_obligation_credit_minor-r.amount_paid_minor,0),
    'available_customer_credit_minor',greatest(r.amount_paid_minor-(r.total_minor-r.customer_obligation_credit_minor),0),
    'currency',r.currency);
  INSERT INTO app.rental_invoice_reissue_quotes(organization_id,rental_id,actor_id,fingerprint,preview)
  VALUES(r.organization_id,r.id,auth.uid(),app.rental_invoice_reissue_fingerprint(r.id),v_preview) RETURNING id INTO q;
  RETURN v_preview || jsonb_build_object('quote_id',q);
END;
$$;
REVOKE ALL ON FUNCTION public.rental_invoice_reissue_preview(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rental_invoice_reissue_preview(uuid) TO authenticated;

-- Retain the existing function signature. Its caller must enter through the
-- quote confirmation function, which sets the transaction-local verification
-- marker after checking ownership, expiry, freshness and one-use state.
CREATE OR REPLACE FUNCTION public.rental_invoice_reissue(
  p_rental_id uuid, p_reason text, p_idempotency_key uuid DEFAULT NULL
)
RETURNS public.rental_invoices LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE r public.rentals; live public.rental_invoices; out_doc public.rental_invoices; credited bigint;
BEGIN
  IF coalesce(current_setting('app.r4_reissue_quote_verified',true),'') <> 'on' THEN
    RAISE EXCEPTION 'Refresh and confirm the replacement invoice preview before issuing documents.' USING ERRCODE='23514';
  END IF;
  SELECT * INTO r FROM public.rentals WHERE id=p_rental_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Rental not found.' USING ERRCODE='P0002'; END IF;
  IF current_setting('role',true)='authenticated' AND
     (NOT app.has_min_role(r.organization_id,'manager'::public.org_role) OR NOT app.billing_may_write(r.organization_id)) THEN
    RAISE EXCEPTION 'Only a manager with billing access can replace an invoice.' USING ERRCODE='42501';
  END IF;
  IF btrim(coalesce(p_reason,''))='' THEN RAISE EXCEPTION 'Replacing an invoice requires a reason.' USING ERRCODE='22004'; END IF;
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO out_doc FROM public.rental_invoices WHERE organization_id=r.organization_id AND issue_idempotency_key=p_idempotency_key;
    IF FOUND THEN RETURN out_doc; END IF;
  END IF;
  SELECT * INTO live FROM public.rental_invoices WHERE rental_id=r.id AND kind='invoice' AND status='issued' ORDER BY version DESC LIMIT 1;
  IF live.id IS NULL THEN RAISE EXCEPTION 'This rental has no issued invoice to replace.' USING ERRCODE='23514'; END IF;
  SELECT coalesce(sum(total_minor),0)::bigint INTO credited FROM public.rental_invoices WHERE credits_invoice_id=live.id AND status='issued';
  IF greatest(r.total_minor-r.customer_obligation_credit_minor,0)=greatest(live.total_minor-live.customer_credit_applied_minor-credited,0) THEN
    RAISE EXCEPTION 'Invoice % already states this rental''s position.', live.document_number USING ERRCODE='23514';
  END IF;
  IF credited < live.total_minor THEN
    PERFORM set_config('app.dr_d_r3_credit_intent',
      CASE WHEN EXISTS(SELECT 1 FROM public.rental_line_items l WHERE l.rental_id=r.id AND l.reverses_line_item_id IS NOT NULL AND l.created_at>live.issued_at)
        THEN 'charge_correction' ELSE 'invoice_replacement' END, true);
    PERFORM public.rental_credit_note_issue(live.id,p_reason,NULL,NULL);
    PERFORM set_config('app.dr_d_r3_credit_intent','',true);
  END IF;
  out_doc := public.rental_invoice_issue(p_rental_id,p_idempotency_key);
  RETURN out_doc;
END;
$$;
REVOKE ALL ON FUNCTION public.rental_invoice_reissue(uuid,text,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rental_invoice_reissue(uuid,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.rental_invoice_reissue_confirm(
  p_rental_id uuid, p_reason text, p_idempotency_key uuid, p_quote_id uuid
)
RETURNS public.rental_invoices LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $$
DECLARE q app.rental_invoice_reissue_quotes; result public.rental_invoices; v_rental public.rentals;
BEGIN
  SELECT * INTO q FROM app.rental_invoice_reissue_quotes WHERE id=p_quote_id FOR UPDATE;
  IF q.id IS NULL OR q.rental_id<>p_rental_id OR q.actor_id<>auth.uid() OR q.consumed_at IS NOT NULL
     OR q.created_at < clock_timestamp()-interval '15 minutes' THEN
    RAISE EXCEPTION 'This replacement preview expired. Refresh and review the current amounts.' USING ERRCODE='23514';
  END IF;
  IF NOT app.is_org_member(q.organization_id) OR NOT app.has_min_role(q.organization_id,'manager'::public.org_role)
     OR NOT app.billing_may_write(q.organization_id) THEN RAISE EXCEPTION 'Invoice correction access denied.' USING ERRCODE='42501'; END IF;
  PERFORM app.billing_require_write(q.organization_id);
  SELECT * INTO v_rental FROM public.rentals WHERE id=p_rental_id AND organization_id=q.organization_id FOR UPDATE;
  IF v_rental.id IS NULL THEN RAISE EXCEPTION 'Rental not found.' USING ERRCODE='P0002'; END IF;
  IF app.rental_invoice_reissue_fingerprint(p_rental_id) IS DISTINCT FROM q.fingerprint THEN
    RAISE EXCEPTION 'Rental finances changed after preview. Refresh and review the replacement amounts.' USING ERRCODE='40001';
  END IF;
  UPDATE app.rental_invoice_reissue_quotes SET consumed_at=clock_timestamp() WHERE id=q.id;
  PERFORM set_config('app.r4_reissue_quote_verified','on',true);
  result := public.rental_invoice_reissue(p_rental_id,p_reason,p_idempotency_key);
  PERFORM set_config('app.r4_reissue_quote_verified','off',true);
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.rental_invoice_reissue_confirm(uuid,text,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rental_invoice_reissue_confirm(uuid,text,uuid,uuid) TO authenticated;

COMMENT ON COLUMN public.rental_invoices.customer_credit_applied_minor IS
  'Frozen settlement credit carried from existing standalone customer credit facts; does not alter gross charges or tax.';
