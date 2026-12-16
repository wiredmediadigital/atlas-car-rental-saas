-- Preserve an Optional Product's stable selection identity when a pre-service
-- repricing has reversed its original line and recorded a replacement line.
-- Later duration amendments and extensions must follow the active frozen line,
-- not the historical line that was correctly reversed.
DO $reprice_current_product_line$
DECLARE
  v_original text := pg_get_functiondef('app.reprice_optional_products_before_commencement()'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$where f.rental_id = new.id and f.line_item_id = f.selection_id
       and not f.is_extension and f.pricing_basis = 'per_day'
       and not exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = f.line_item_id)$before$,
    $after$where f.rental_id = new.id
       and not f.is_extension and f.pricing_basis = 'per_day'
       and not exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = f.line_item_id)$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 could not bind pre-service repricing to the active Optional Product line.';
  END IF;
  EXECUTE v_revised;
END;
$reprice_current_product_line$;

DO $post_extension_from_current_facts$
DECLARE
  v_original text := pg_get_functiondef('app.post_optional_product_extension(uuid,uuid,timestamptz,timestamptz,integer)'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$  select * into v_fact from public.rental_line_item_optional_products
   where line_item_id = p_product_selection_id and rental_id = p_rental_id and not is_extension;$before$,
    $after$  select f.* into v_fact
    from public.rental_line_item_optional_products f
    join public.rental_line_items l on l.id = f.line_item_id
   where f.selection_id = p_product_selection_id and f.rental_id = p_rental_id and not f.is_extension
     and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = l.id)
   order by l.created_at desc, l.id desc
   limit 1;$after$);
  v_revised := replace(v_revised,
    $before$  if exists (select 1 from public.rental_line_items r where r.reverses_line_item_id = p_product_selection_id) then$before$,
    $after$  if v_fact.line_item_id is null then$after$);
  v_revised := replace(v_revised,
    $before$  select * into v_source from public.rental_line_items where id = p_product_selection_id;$before$,
    $after$  select * into v_source from public.rental_line_items where id = v_fact.line_item_id;$after$);
  v_revised := replace(v_revised,
    $before$where s.rental_line_item_id = p_product_selection_id;$before$,
    $after$where s.rental_line_item_id = v_fact.line_item_id;$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 could not bind product extension to current frozen facts.';
  END IF;
  IF position('f.selection_id = p_product_selection_id' in v_revised) = 0
     OR position('where s.rental_line_item_id = v_fact.line_item_id' in v_revised) = 0 THEN
    RAISE EXCEPTION 'DR-D R4 product extension patch is incomplete.';
  END IF;
  EXECUTE v_revised;
END;
$post_extension_from_current_facts$;

DO $allow_verified_protection_extension_snapshot$
DECLARE
  v_original text := pg_get_functiondef('app.capture_optional_product_line()'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$       and not (
         coalesce(current_setting('app.r4_handover_quote_verified', true), '') = 'on'
         and coalesce(current_setting('app.optional_product_frozen_snapshot', true), '') = 'true'
       ) then$before$,
    $after$       and not (
         coalesce(current_setting('app.optional_product_frozen_snapshot', true), '') = 'true'
         and (
           coalesce(current_setting('app.r4_handover_quote_verified', true), '') = 'on'
           or (
             coalesce(current_setting('app.r4_extension_quote_verified', true), '') = 'on'
             and coalesce(current_setting('app.optional_product_is_extension', true), '') = 'true'
           )
         )
       ) then$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 could not bind protection extension snapshots to a verified quote.';
  END IF;
  EXECUTE v_revised;
END;
$allow_verified_protection_extension_snapshot$;

DO $extend_active_product_selections$
DECLARE
  v_original text := pg_get_functiondef('app.extend_selected_optional_products()'::regprocedure);
  v_revised text;
BEGIN
  v_revised := replace(v_original,
    $before$       and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.selection_id)$before$,
    $after$       and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = l.id)$after$);
  IF v_revised = v_original THEN
    RAISE EXCEPTION 'DR-D R4 could not bind extension trigger to active Optional Product lines.';
  END IF;
  EXECUTE v_revised;
END;
$extend_active_product_selections$;
