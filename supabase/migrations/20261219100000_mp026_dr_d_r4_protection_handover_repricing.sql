-- Permit exact frozen-line repricing only inside a validated early-handover
-- quote. The ordinary protection reversal guard remains unchanged for all
-- other callers and lifecycle operations.
DO $early_handover_protection$
DECLARE
  v_original text := pg_get_functiondef('app.reprice_optional_products_before_commencement()'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$  for v_root in$before$,
    $after$  if coalesce(current_setting('app.r4_handover_quote_verified', true), '') = 'on' then
    perform set_config('app.optional_product_correction', 'true', true);
  end if;
  for v_root in$after$);
  v_revised := replace(v_revised,
    $before$  perform set_config('app.optional_product_frozen_snapshot', 'false', true);$before$,
    $after$  if coalesce(current_setting('app.r4_handover_quote_verified', true), '') = 'on' then
    perform set_config('app.optional_product_correction', 'false', true);
  end if;
  perform set_config('app.optional_product_frozen_snapshot', 'false', true);$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 protection handover quote could not be bound to pre-service product repricing.';
  END IF;
  EXECUTE v_revised;
END;
$early_handover_protection$;

-- The same validated quote marks the replacement line as an immutable frozen
-- snapshot. Permit that internal protection snapshot to reflect the revised
-- full duration even though the quote has moved starts_at to handover time.
DO $early_handover_snapshot$
DECLARE
  v_original text := pg_get_functiondef('app.capture_optional_product_line()'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$    if v_lifecycle = 'full_duration_protection'
       and (v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at) then$before$,
    $after$    if v_lifecycle = 'full_duration_protection'
       and (v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at)
       and not (
         coalesce(current_setting('app.r4_handover_quote_verified', true), '') = 'on'
         and coalesce(current_setting('app.optional_product_frozen_snapshot', true), '') = 'true'
       ) then$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 protection snapshot could not be bound to the validated early-handover quote.';
  END IF;
  EXECUTE v_revised;
END;
$early_handover_snapshot$;
