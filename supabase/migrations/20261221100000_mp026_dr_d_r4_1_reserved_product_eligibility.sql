-- A historical scheduled start does not prove that a reserved rental has
-- commenced. Reserved rentals may receive eligible products until handover;
-- new facts must still begin prospectively when their scheduled start is past.
do $migration$
declare
  v_definition text;
  v_before text;
  v_position integer;
begin
  v_definition := pg_get_functiondef(
    'public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid)'::regprocedure
  );

  v_before := v_definition;
  v_definition := replace(
    v_definition,
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or v_at >= v_rental.starts_at) then',
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and v_at >= v_rental.starts_at)) then'
  );
  v_definition := replace(
    v_definition,
    'if v_rental.status <> ''active'' and v_at >= v_rental.starts_at then',
    'if v_rental.status not in (''active'', ''reserved'') and v_at >= v_rental.starts_at then'
  );
  v_definition := replace(
    v_definition,
    'if v_product.pricing_basis = ''per_day'' then' || E'\n' ||
    '    if v_rental.status = ''active'' then' || E'\n' ||
    '      v_starts := v_at;' || E'\n' ||
    '      v_ends := v_rental.ends_at;' || E'\n' ||
    '    else' || E'\n' ||
    '      v_starts := v_rental.starts_at;',
    'if v_product.pricing_basis = ''per_day'' then' || E'\n' ||
    '    if v_rental.status = ''active'' or (v_rental.status = ''reserved'' and v_rental.starts_at <= v_at) then' || E'\n' ||
    '      v_starts := v_at;' || E'\n' ||
    '      v_ends := v_rental.ends_at;' || E'\n' ||
    '    else' || E'\n' ||
    '      v_starts := v_rental.starts_at;'
  );
  v_definition := replace(
    v_definition,
    'v_starts := case when v_rental.status = ''active'' then v_at else v_rental.starts_at end;',
    'v_starts := case when v_rental.status = ''active'' or (v_rental.status = ''reserved'' and v_rental.starts_at <= v_at) then v_at else v_rental.starts_at end;'
  );
  if v_definition = v_before then
    raise exception 'Could not identify the expected Optional Product posting definition; refusing partial migration.';
  end if;
  if position('v_rental.status not in (''active'', ''reserved'')' in v_definition) = 0
     or position('v_rental.status = ''reserved'' and v_rental.starts_at <= v_at' in v_definition) = 0 then
    raise exception 'Optional Product posting correction was incomplete; refusing partial migration.';
  end if;
  execute v_definition;

  v_definition := pg_get_functiondef(
    'public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid)'::regprocedure
  );
  v_definition := replace(v_definition, '  v_order integer;', '  v_order integer;' || E'\n  v_tax_facts jsonb;');
  v_definition := replace(
    v_definition,
    '  select coalesce(max(sort_order), 0) + 1 into v_order',
    '  if exists (select 1 from public.rental_invoices i where i.rental_id = p_rental_id and i.kind = ''invoice'' and i.status = ''issued'') then' || E'\n' ||
    '    v_tax_facts := app.rental_tax_document_facts(p_rental_id);' || E'\n' ||
    '    if coalesce((v_tax_facts ->> ''allocation_available'')::boolean, false) = false then' || E'\n' ||
    '      raise exception ''This rental has an issued invoice without line-level tax attribution. Optional Products cannot be added until a supported invoice correction is available.'' using errcode = ''23514'';' || E'\n' ||
    '    end if;' || E'\n' ||
    '  end if;' || E'\n' ||
    '  select coalesce(max(sort_order), 0) + 1 into v_order'
  );
  if position('v_tax_facts jsonb' in v_definition) = 0
     or position('Optional Products cannot be added until a supported invoice correction is available.' in v_definition) = 0 then
    raise exception 'Optional Product invoice compatibility guard was incomplete; refusing partial migration.';
  end if;
  execute v_definition;

  v_definition := pg_get_functiondef('app.capture_optional_product_line()'::regprocedure);
  v_before := v_definition;
  v_position := position('if v_lifecycle = ''full_duration_protection''' in v_definition);
  if v_position > 0 then
    v_definition := substring(v_definition from 1 for v_position - 1) ||
      replace(
        substring(v_definition from v_position),
        'v_rental.status = ''active'' or clock_timestamp() >= v_rental.starts_at',
        'v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and clock_timestamp() >= v_rental.starts_at)'
      );
  end if;
  if v_definition = v_before
     or position('v_rental.status <> ''reserved'' and clock_timestamp() >= v_rental.starts_at' in v_definition) = 0 then
    raise exception 'Optional Product capture lifecycle correction was incomplete; refusing partial migration.';
  end if;
  execute v_definition;

  v_definition := pg_get_functiondef(
    'public.rental_optional_product_preview(uuid,uuid,integer)'::regprocedure
  );
  v_before := v_definition;
  v_definition := replace(v_definition, '  v_tax_ids uuid[];', '  v_tax_ids uuid[];' || E'\n  v_tax_facts jsonb;');
  v_definition := replace(
    v_definition,
    '  select * into v_product from public.optional_products',
    '  if exists (select 1 from public.rental_invoices i where i.rental_id = p_rental_id and i.kind = ''invoice'' and i.status = ''issued'') then' || E'\n' ||
    '    v_tax_facts := app.rental_tax_document_facts(p_rental_id);' || E'\n' ||
    '    if coalesce((v_tax_facts ->> ''allocation_available'')::boolean, false) = false then' || E'\n' ||
    '      raise exception ''This rental has an issued invoice without line-level tax attribution. Optional Products cannot be added until a supported invoice correction is available.'' using errcode = ''23514'';' || E'\n' ||
    '    end if;' || E'\n' ||
    '  end if;' || E'\n' ||
    '  select * into v_product from public.optional_products'
  );
  v_definition := replace(
    v_definition,
    'if v_rental.status <> ''active'' and clock_timestamp() >= v_rental.starts_at then',
    'if v_rental.status not in (''active'', ''reserved'') and clock_timestamp() >= v_rental.starts_at then'
  );
  v_definition := replace(
    v_definition,
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or clock_timestamp() >= v_rental.starts_at) then',
    'if v_product.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '     and (v_rental.status = ''active'' or (v_rental.status <> ''reserved'' and clock_timestamp() >= v_rental.starts_at)) then'
  );
  v_definition := replace(
    v_definition,
    'v_start := case when v_rental.status = ''active'' then clock_timestamp() else v_rental.starts_at end;',
    'v_start := case when v_rental.status = ''active'' or (v_rental.status = ''reserved'' and v_rental.starts_at <= clock_timestamp()) then clock_timestamp() else v_rental.starts_at end;'
  );
  if v_definition = v_before
     or position('v_rental.status not in (''active'', ''reserved'')' in v_definition) = 0
     or position('v_rental.status = ''reserved'' and v_rental.starts_at <= clock_timestamp()' in v_definition) = 0
     or position('Optional Products cannot be added until a supported invoice correction is available.' in v_definition) = 0 then
    raise exception 'Optional Product preview correction was incomplete; refusing partial migration.';
  end if;
  execute v_definition;
end;
$migration$;
