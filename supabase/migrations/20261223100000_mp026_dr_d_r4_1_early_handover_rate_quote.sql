-- Carry an explicitly accepted daily hire rate through the existing atomic
-- early-handover quote. The quote remains the sole preview/commit contract.

ALTER TABLE app.rental_early_handover_quotes
  ADD COLUMN base_daily_rate_minor bigint;

DO $migration$
DECLARE
  v_definition text;
  v_before text;
BEGIN
  -- Keep one repricing engine. The public operation supplies the vehicle rate;
  -- the private helper accepts the rate already bound to an authorized quote.
  v_definition := pg_get_functiondef('public.rental_reprice(uuid)'::regprocedure);
  v_before := v_definition;
  v_definition := replace(v_definition,
    'FUNCTION public.rental_reprice(p_rental_id uuid)',
    'FUNCTION app.rental_reprice_at_rate(p_rental_id uuid, p_daily_rate_minor bigint)');
  v_definition := replace(v_definition,
    'v_amount := v_vehicle.daily_rate_minor * v_days;',
    'IF p_daily_rate_minor IS NULL OR p_daily_rate_minor < 0 OR (p_daily_rate_minor::numeric * v_days) > 9223372036854775807 THEN
    RAISE EXCEPTION ''Enter a valid daily hire amount within the supported monetary range.'' USING ERRCODE = ''22003'';
  END IF;
  v_amount := p_daily_rate_minor * v_days;');
  v_definition := replace(v_definition, 'v_vehicle.daily_rate_minor', 'p_daily_rate_minor');
  IF v_definition = v_before
     OR position('FUNCTION app.rental_reprice_at_rate(p_rental_id uuid, p_daily_rate_minor bigint)' IN v_definition) = 0
     OR position('v_amount := p_daily_rate_minor * v_days' IN v_definition) = 0
     OR array_length(regexp_split_to_array(v_definition, 'p_daily_rate_minor'), 1) < 5
     OR position('v_vehicle.daily_rate_minor' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'Could not safely parameterize rental repricing (name %, amount %, stored rate %, catalog reference %).',
      position('FUNCTION app.rental_reprice_at_rate(p_rental_id uuid, p_daily_rate_minor bigint)' IN v_definition),
      position('v_amount := p_daily_rate_minor * v_days' IN v_definition),
      position('set daily_rate_minor = p_daily_rate_minor' IN v_definition),
      position('v_vehicle.daily_rate_minor' IN v_definition);
  END IF;
  EXECUTE v_definition;
  EXECUTE 'REVOKE ALL ON FUNCTION app.rental_reprice_at_rate(uuid,bigint) FROM public, anon, authenticated, service_role';

  EXECUTE $wrapper$
    CREATE OR REPLACE FUNCTION public.rental_reprice(p_rental_id uuid)
    RETURNS public.rentals
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app, pg_temp AS $body$
    DECLARE v_vehicle public.vehicles;
    BEGIN
      SELECT v.* INTO v_vehicle FROM public.vehicles v
       JOIN public.rentals r ON r.vehicle_id = v.id
       WHERE r.id = p_rental_id;
      IF v_vehicle.id IS NULL THEN RAISE EXCEPTION 'That vehicle is no longer in the fleet.' USING ERRCODE='P0002'; END IF;
      RETURN app.rental_reprice_at_rate(p_rental_id, v_vehicle.daily_rate_minor);
    END;
    $body$
  $wrapper$;
  EXECUTE 'REVOKE ALL ON FUNCTION public.rental_reprice(uuid) FROM public, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.rental_reprice(uuid) TO authenticated, service_role';

  -- The original signature is removed so no caller can obtain an early
  -- handover quote without explicitly supplying a rate when repricing.
  v_definition := pg_get_functiondef(
    'public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean)'::regprocedure
  );
  v_definition := regexp_replace(v_definition,
    'p_fuel_percent smallint DEFAULT [^,]+,[[:space:]]*p_notes text DEFAULT [^,]+,[[:space:]]*p_issue_agreement boolean DEFAULT [^)]+',
    'p_fuel_percent smallint, p_notes text, p_issue_agreement boolean, p_base_daily_rate_minor bigint');
  v_before := v_definition;
  v_definition := replace(v_definition, 'v_vehicle public.vehicles;',
    'v_vehicle public.vehicles; v_old_tax jsonb; v_new_tax jsonb; v_old_deposit jsonb; v_old_products jsonb; v_credit_tax_facts jsonb; v_old_base bigint; v_new_base bigint; v_old_subtotal bigint; v_old_tax_minor bigint;');
  v_definition := replace(v_definition,
    '''line_id'',l.id,''description'',l.description,''amount_minor'',l.amount_minor,''pricing_basis'',f.pricing_basis',
    '''line_id'',l.id,''product_id'',f.product_id,''description'',l.description,''amount_minor'',l.amount_minor,''pricing_basis'',f.pricing_basis');
  v_definition := replace(v_definition,
    'IF r.status<>''reserved'' OR p_handover_at IS NULL OR p_handover_at>=r.starts_at OR p_handover_at>clock_timestamp()
     OR p_odometer IS NULL OR p_odometer<0 THEN',
    'IF r.status<>''reserved'' OR p_handover_at IS NULL OR p_handover_at>=r.starts_at OR p_handover_at>clock_timestamp()
     OR p_odometer IS NULL OR p_odometer<0 THEN');
  v_definition := replace(v_definition,
    '  v_fingerprint:=app.r4_rental_fingerprint(r.id); v_old_total:=r.total_minor; v_old_days:=r.billable_days;',
    '  IF (p_reprice AND (p_base_daily_rate_minor IS NULL OR p_base_daily_rate_minor < 0)) OR (NOT p_reprice AND p_base_daily_rate_minor IS NOT NULL) THEN
' ||
    '    RAISE EXCEPTION ''Choose to keep the agreed hire or enter a valid daily rate to reprice.'' USING ERRCODE=''22023'';
  END IF;
' ||
    '  v_old_tax:=app.rental_tax_document_facts(r.id);
' ||
    '  SELECT coalesce(sum(l.amount_minor),0)::bigint INTO v_old_base FROM public.rental_line_items l
' ||
    '   WHERE l.rental_id=r.id AND l.kind=''base_rental'' AND NOT EXISTS (SELECT 1 FROM public.rental_line_items x WHERE x.reverses_line_item_id=l.id);
' ||
    '  SELECT coalesce(jsonb_agg(jsonb_build_object(''line_id'',l.id,''product_id'',f.product_id,''description'',l.description,''amount_minor'',l.amount_minor,
' ||
    '    ''pricing_basis'',f.pricing_basis,''unit_price_minor'',f.unit_price_minor,''quantity'',f.quantity,''billable_days'',f.billable_days) ORDER BY l.created_at),''[]''::jsonb)
' ||
    '    INTO v_old_products FROM public.rental_line_items l JOIN public.rental_line_item_optional_products f ON f.line_item_id=l.id
' ||
    '   WHERE f.rental_id=r.id AND NOT EXISTS (SELECT 1 FROM public.rental_line_items rev WHERE rev.reverses_line_item_id=l.id);
' ||
    '  SELECT to_jsonb(d) INTO v_old_deposit FROM app.rental_deposit_position(r.id) d;
' ||
    '  SELECT coalesce(jsonb_agg(jsonb_build_object(''document_number'',i.document_number,''gross_minor'',p.gross_minor,
' ||
    '    ''tax_minor'',nullif(p.source_allocation_facts->>''tax_minor'','''')::bigint,
' ||
    '    ''tax_attribution'',p.source_allocation_facts->>''tax_attribution'',
' ||
    '    ''allocations'',coalesce(p.source_allocation_facts->''allocations'',''[]''::jsonb),
' ||
    '    ''tax_document'',p.source_allocation_facts->''tax_document'') ORDER BY p.recorded_at),''[]''::jsonb)
' ||
    '    INTO v_credit_tax_facts FROM app.rental_credit_provenance p JOIN public.rental_invoices i ON i.id=p.credit_note_id
' ||
    '   WHERE p.rental_id=r.id;
' ||
    '  v_fingerprint:=app.r4_rental_fingerprint(r.id); v_old_total:=r.total_minor; v_old_days:=r.billable_days; v_old_subtotal:=r.subtotal_minor; v_old_tax_minor:=r.tax_minor;');
  v_definition := replace(v_definition,
    '    PERFORM set_config(''app.r4_handover_quote_verified'',''on'',true);',
    '    PERFORM set_config(''app.r4_handover_quote_verified'',''on'',true);
' ||
    '    PERFORM set_config(''app.r4_handover_daily_rate_minor'',coalesce(p_base_daily_rate_minor::text,''''),true);');
  v_definition := replace(v_definition,
    'IF p_reprice THEN PERFORM public.rental_reprice(r.id); END IF;',
    'IF p_reprice THEN PERFORM app.rental_reprice_at_rate(r.id,p_base_daily_rate_minor); END IF;');
  v_definition := replace(v_definition,
    '    RAISE EXCEPTION ''R4_SIM_ROLLBACK'' USING ERRCODE=''P0001'';',
    '    SELECT app.rental_tax_document_facts(r.id) INTO v_new_tax;
' ||
    '    IF r.total_minor IS DISTINCT FROM v_old_total
' ||
    '       AND EXISTS (SELECT 1 FROM public.rental_invoices i WHERE i.rental_id=r.id AND i.kind=''invoice'' AND i.status=''issued'')
' ||
    '       AND coalesce((v_new_tax->>''allocation_available'')::boolean,false)=false THEN
' ||
    '      RAISE EXCEPTION ''This issued invoice lacks supported tax attribution for the amended charges. Complete an authorized invoice correction before changing the financial terms.'' USING ERRCODE=''23514'';
' ||
    '    END IF;
' ||    '    SELECT coalesce(sum(l.amount_minor),0)::bigint INTO v_new_base FROM public.rental_line_items l
' ||
    '     WHERE l.rental_id=r.id AND l.kind=''base_rental'' AND NOT EXISTS (SELECT 1 FROM public.rental_line_items x WHERE x.reverses_line_item_id=l.id);
' ||
    '    v_preview:=v_preview || jsonb_build_object(
' ||
    '      ''base_daily_rate_minor'',p_base_daily_rate_minor,''original_base_hire_minor'',v_old_base,''revised_base_hire_minor'',v_new_base,
      ''original_subtotal_minor'',v_old_subtotal,''revised_subtotal_minor'',r.subtotal_minor,''original_tax_minor'',v_old_tax_minor,''revised_tax_minor'',r.tax_minor,
' ||
    '      ''original_tax_facts'',v_old_tax,''revised_tax_facts'',v_new_tax,''credit_note_tax_facts'',v_credit_tax_facts,''original_optional_products'',v_old_products,
' ||
    '      ''original_settlement'',jsonb_build_object(''rental_charges_minor'',v_old_total,''customer_credit_minor'',r.customer_obligation_credit_minor,
' ||
    '        ''adjusted_obligation_minor'',greatest(v_old_total-r.customer_obligation_credit_minor,0),''payments_minor'',r.amount_paid_minor,
' ||
    '        ''outstanding_minor'',greatest(v_old_total-r.customer_obligation_credit_minor-r.amount_paid_minor,0),
' ||
    '        ''available_customer_credit_minor'',greatest(r.amount_paid_minor-(v_old_total-r.customer_obligation_credit_minor),0)),
' ||
    '      ''revised_settlement'',jsonb_build_object(''rental_charges_minor'',r.total_minor,''customer_credit_minor'',r.customer_obligation_credit_minor,
' ||
    '        ''adjusted_obligation_minor'',greatest(r.total_minor-r.customer_obligation_credit_minor,0),''payments_minor'',r.amount_paid_minor,
' ||
    '        ''outstanding_minor'',greatest(r.total_minor-r.customer_obligation_credit_minor-r.amount_paid_minor,0),
' ||
    '        ''available_customer_credit_minor'',greatest(r.amount_paid_minor-(r.total_minor-r.customer_obligation_credit_minor),0)),
' ||
    '      ''deposit_position'',v_old_deposit,
' ||
    '      ''current_invoice'',(SELECT jsonb_build_object(''invoice_id'',i.id,''document_number'',i.document_number,''status'',i.status)
' ||
    '        FROM public.rental_invoices i WHERE i.rental_id=r.id AND i.kind=''invoice'' AND i.status=''issued'' ORDER BY i.version DESC LIMIT 1),
' ||
    '      ''invoice_guidance'',CASE WHEN EXISTS (SELECT 1 FROM public.rental_invoices i WHERE i.rental_id=r.id AND i.kind=''invoice'' AND i.status=''issued'')
' ||
    '        THEN ''The issued invoice remains unchanged. Use the supported invoice replacement workflow if the amended charges require a new invoice.'' ELSE NULL END);
' ||
    '    RAISE EXCEPTION ''R4_SIM_ROLLBACK'' USING ERRCODE=''P0001'';');
  v_definition := replace(v_definition,
    'INSERT INTO app.rental_early_handover_quotes(organization_id,rental_id,actor_id,fingerprint,handover_at,reprice,odometer,fuel_percent,notes,issue_agreement,preview)
' ||
    '  VALUES(r.organization_id,r.id,auth.uid(),v_fingerprint,p_handover_at,p_reprice,p_odometer,p_fuel_percent,p_notes,p_issue_agreement,v_preview) RETURNING id INTO q;',
    'INSERT INTO app.rental_early_handover_quotes(organization_id,rental_id,actor_id,fingerprint,handover_at,reprice,base_daily_rate_minor,odometer,fuel_percent,notes,issue_agreement,preview)
' ||
    '  VALUES(r.organization_id,r.id,auth.uid(),v_fingerprint,p_handover_at,p_reprice,p_base_daily_rate_minor,p_odometer,p_fuel_percent,p_notes,p_issue_agreement,v_preview) RETURNING id INTO q;');
  IF position('p_base_daily_rate_minor bigint' IN v_definition)=0
     OR position('v_old_tax:=app.rental_tax_document_facts' IN v_definition)=0
     OR position('original_settlement' IN v_definition)=0
     OR position('p_base_daily_rate_minor,p_odometer' IN v_definition)=0
     OR v_definition=v_before THEN
    RAISE EXCEPTION 'Could not safely extend the early-handover preview contract.';
  END IF;
  EXECUTE 'DROP FUNCTION public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean)';
  EXECUTE v_definition;
  EXECUTE 'REVOKE ALL ON FUNCTION public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean,bigint) FROM public,anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean,bigint) TO authenticated';

  v_definition := pg_get_functiondef('public.rental_early_handover_confirm(uuid)'::regprocedure);
  v_before := v_definition;
  v_definition := replace(v_definition,
    'PERFORM set_config(''app.r4_handover_quote_verified'',''on'',true);',
    'PERFORM set_config(''app.r4_handover_quote_verified'',''on'',true);
  PERFORM set_config(''app.r4_handover_daily_rate_minor'',coalesce(q.base_daily_rate_minor::text,''''),true);');
  v_definition := replace(v_definition,
    'IF q.reprice THEN PERFORM public.rental_reprice(q.rental_id); END IF;',
    'IF q.reprice THEN PERFORM app.rental_reprice_at_rate(q.rental_id,q.base_daily_rate_minor); END IF;');
  IF v_definition=v_before OR position('rental_reprice_at_rate(q.rental_id,q.base_daily_rate_minor)' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Could not bind the accepted hire rate into atomic early-handover confirmation.';
  END IF;
  EXECUTE v_definition;
END;
$migration$;

COMMENT ON COLUMN app.rental_early_handover_quotes.base_daily_rate_minor IS
  'The explicitly accepted daily base-hire rate for repriced early handover; NULL means the agreed hire was retained.';
