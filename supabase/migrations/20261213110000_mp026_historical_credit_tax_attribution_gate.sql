-- Full-only historical credits keep their original document-level tax facts,
-- but aggregate invoice columns alone are not proof of that attribution.
-- Require a frozen B1/B3 tax-document component (including its original base,
-- rate, label and tax amount) before the shared credit planner permits a
-- taxed full credit. Partial credits continue to require the planner's
-- existing line-level allocation evidence.
create or replace function app.assert_invoice_full_credit_tax_attribution(
  p_invoice_id uuid,
  p_plan jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src public.rental_invoices;
  doc jsonb;
  component jsonb;
  legacy jsonb;
  components jsonb;
  component_tax bigint := 0;
  component_count integer := 0;
  original_net bigint;
  base_minor bigint;
  rate_ppm bigint;
  tax_minor bigint;
  total_tax bigint;
begin
  if p_plan->>'tax_attribution' is distinct from 'full_document_snapshot' then
    return;
  end if;

  select * into src from public.rental_invoices where id = p_invoice_id;
  if not found then
    raise exception 'Select an issued invoice in this agency.' using errcode = '23514';
  end if;

  -- No tax to attribute is a valid full correction. A non-zero frozen rate
  -- still requires its document facts, including when rounding produced zero.
  if src.tax_minor = 0 and src.tax_rate_bps = 0 then
    return;
  end if;

  doc := src.snapshot->'tax_document';
  if jsonb_typeof(doc) is distinct from 'object'
     or coalesce(doc->>'total_tax_minor', '') !~ '^[0-9]+$'
     or jsonb_typeof(coalesce(doc->'components', '[]'::jsonb)) is distinct from 'array' then
    raise exception 'Historical tax attribution unavailable. A full credit or replacement requires the original frozen tax components.'
      using errcode = '23514';
  end if;

  total_tax := (doc->>'total_tax_minor')::bigint;
  original_net := src.total_minor - src.tax_minor;
  if total_tax is distinct from src.tax_minor then
    raise exception 'Historical tax attribution unavailable. The frozen tax components do not reconcile to the issued invoice.'
      using errcode = '23514';
  end if;

  components := doc->'components';
  for component in select value from jsonb_array_elements(components) loop
    if jsonb_typeof(component) is distinct from 'object'
       or coalesce(component->>'tax_id', '') = ''
       or coalesce(component->>'tax_version_id', '') = ''
       or coalesce(component->>'tax_code', '') = ''
       or coalesce(component->>'display_name', '') = ''
       or coalesce(component->>'rate_ppm', '') !~ '^[0-9]+$'
       or coalesce(component->>'taxable_base_minor', '') !~ '^[0-9]+$'
       or coalesce(component->>'tax_minor', '') !~ '^[0-9]+$' then
      raise exception 'Historical tax attribution unavailable. A frozen tax component is incomplete.'
        using errcode = '23514';
    end if;
    rate_ppm := (component->>'rate_ppm')::bigint;
    base_minor := (component->>'taxable_base_minor')::bigint;
    tax_minor := (component->>'tax_minor')::bigint;
    if base_minor <= 0 or base_minor > original_net or tax_minor < 0 then
      raise exception 'Historical tax attribution unavailable. A frozen tax component has an invalid original base or amount.'
        using errcode = '23514';
    end if;
    component_tax := component_tax + tax_minor;
    component_count := component_count + 1;
  end loop;

  legacy := doc->'legacy';
  if jsonb_typeof(legacy) = 'object' then
    if coalesce(legacy->>'tax_code', '') = ''
       or coalesce(legacy->>'display_name', '') = ''
       or coalesce(legacy->>'rate_ppm', '') !~ '^[0-9]+$'
       or coalesce(legacy->>'taxable_base_minor', '') !~ '^[0-9]+$'
       or coalesce(legacy->>'tax_minor', '') !~ '^[0-9]+$' then
      raise exception 'Historical tax attribution unavailable. The frozen legacy tax component is incomplete.'
        using errcode = '23514';
    end if;
    rate_ppm := (legacy->>'rate_ppm')::bigint;
    base_minor := (legacy->>'taxable_base_minor')::bigint;
    tax_minor := (legacy->>'tax_minor')::bigint;
    if base_minor <= 0 or base_minor > original_net or tax_minor < 0 then
      raise exception 'Historical tax attribution unavailable. The frozen legacy tax component has an invalid original base or amount.'
        using errcode = '23514';
    end if;
    component_tax := component_tax + tax_minor;
    component_count := component_count + 1;
  end if;

  if component_count = 0 or component_tax is distinct from src.tax_minor then
    raise exception 'Historical tax attribution unavailable. A full credit or replacement requires original tax component attribution, not aggregate totals alone.'
      using errcode = '23514';
  end if;
end;
$$;

revoke all on function app.assert_invoice_full_credit_tax_attribution(uuid, jsonb) from public, anon;
grant execute on function app.assert_invoice_full_credit_tax_attribution(uuid, jsonb) to authenticated, service_role;

-- Preserve the certified allocation algorithm as the single computation.
-- The invoker wrapper gates its result, so preview, credit posting triggers,
-- and the atomic replacement RPC all receive the same eligibility decision.
alter function app.invoice_credit_plan(uuid, jsonb, bigint)
  rename to invoice_credit_plan_before_attribution_gate;

create function app.invoice_credit_plan(p_id uuid, p_net jsonb, p_gross bigint)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan jsonb;
begin
  plan := app.invoice_credit_plan_before_attribution_gate(p_id, p_net, p_gross);
  perform app.assert_invoice_full_credit_tax_attribution(p_id, plan);
  return plan;
end;
$$;

revoke all on function app.invoice_credit_plan(uuid, jsonb, bigint) from public, anon;
grant execute on function app.invoice_credit_plan(uuid, jsonb, bigint) to authenticated, service_role;

comment on function app.invoice_credit_plan(uuid, jsonb, bigint) is
  'Plans credits with the certified allocation algorithm and requires frozen original component attribution for taxed full-document credits.';
