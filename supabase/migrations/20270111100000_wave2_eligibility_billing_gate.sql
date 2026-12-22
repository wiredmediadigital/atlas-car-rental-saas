-- W2-E billing boundary correction. These audited SECURITY DEFINER operations
-- change eligibility or create a contractual approval and must stop when the
-- agency is billing-restricted, like other non-exempt writes.
do $migration$
declare
  v_signature text;
  v_body text;
  v_old text;
  v_new text;
  v_replaced integer;
begin
  foreach v_signature in array array[
    'public.customer_eligibility_transition(uuid,public.customer_eligibility_state,text,text,text,uuid,uuid,date)',
    'public.customer_eligibility_reinstate(uuid,text,text,text)',
    'public.customer_eligibility_approve_commitment(uuid,uuid,text)'
  ] loop
    select pg_catalog.pg_get_functiondef(v_signature::regprocedure::oid) into v_body;
    if position('app.billing_require_write' in v_body) > 0 then
      raise exception 'Unexpected prior billing gate found in %.', v_signature;
    end if;

    if v_signature like '%customer_eligibility_transition%' then
      v_old := E'  if v_actor is null or not app.has_min_role(v_customer.organization_id, ''manager''::public.org_role) then\n    raise exception ''Manager access is required to change customer eligibility.'' using errcode = ''42501'';\n  end if;';
      v_new := v_old || E'\n  perform app.billing_require_write(v_customer.organization_id);';
    elsif v_signature like '%customer_eligibility_reinstate%' then
      v_old := E'  elsif not app.has_min_role(v_customer.organization_id, ''manager''::public.org_role) then\n    raise exception ''Manager access is required to reinstate this customer.'' using errcode = ''42501'';\n  end if;';
      v_new := v_old || E'\n  perform app.billing_require_write(v_customer.organization_id);';
    else
      v_old := E'  if (select auth.uid()) is null or not app.has_min_role(v_rental.organization_id, ''manager''::public.org_role) then\n    raise exception ''Manager access is required to approve a Restricted customer commitment.'' using errcode = ''42501'';\n  end if;';
      v_new := v_old || E'\n  perform app.billing_require_write(v_rental.organization_id);';
    end if;

    v_replaced := (length(v_body) - length(replace(v_body, v_old, ''))) / length(v_old);
    if v_replaced <> 1 then
      raise exception 'Expected one stable authorization anchor in %, found %.', v_signature, v_replaced;
    end if;
    v_body := replace(v_body, v_old, v_new);
    execute v_body;
  end loop;
end;
$migration$;

do $verify$
declare
  v_signature text;
  v_definition text;
  v_prosecdef boolean;
  v_config text[];
begin
  foreach v_signature in array array[
    'public.customer_eligibility_transition(uuid,public.customer_eligibility_state,text,text,text,uuid,uuid,date)',
    'public.customer_eligibility_reinstate(uuid,text,text,text)',
    'public.customer_eligibility_approve_commitment(uuid,uuid,text)'
  ] loop
    select pg_catalog.pg_get_functiondef(p.oid), p.prosecdef, p.proconfig
      into v_definition, v_prosecdef, v_config
      from pg_catalog.pg_proc p where p.oid = v_signature::regprocedure::oid;
    if position('app.billing_require_write' in v_definition) = 0
       or not v_prosecdef
       or not exists (select 1 from unnest(coalesce(v_config, '{}'::text[])) c where c like 'search_path=%') then
      raise exception 'Eligibility billing or security contract is incomplete for %.', v_signature;
    end if;
  end loop;
end;
$verify$;
