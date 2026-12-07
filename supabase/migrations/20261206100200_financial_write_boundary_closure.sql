-- =============================================================================
-- Financial write-boundary closure: preserve tenant and billing checks
-- =============================================================================
--
-- 20261206100100 moved controlled payment writes behind SECURITY DEFINER so
-- authenticated callers no longer need table UPDATE privilege for row locks.
-- This follow-up keeps the original invoker/RLS contract explicit at the
-- definer boundary and makes the restricted-agency behavior auditable.

do $patch_rental_void_billing$
declare
  v_definition text;
  v_patched text;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'rental_void_payment'
    and p.pronargs = 2;

  if v_definition is null then
    raise exception 'rental_void_payment is missing.';
  end if;

  v_patched := replace(
    v_definition,
    $$  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_payment.organization_id, 'manager'::public.org_role) then$$,
    $$  if current_setting('role', true) = 'authenticated'
     and (not app.has_min_role(v_payment.organization_id, 'manager'::public.org_role)
       or not app.billing_may_write(v_payment.organization_id)) then$$
  );

  if v_patched = v_definition then
    raise exception 'Could not add the rental void billing gate.';
  end if;

  execute v_patched;
end;
$patch_rental_void_billing$;

do $patch_payment_allocate_tenant_boundary$
declare
  v_definition text;
  v_patched text;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'payment_allocate'
    and p.pronargs = 4;

  if v_definition is null then
    raise exception 'payment_allocate is missing.';
  end if;

  v_patched := replace(
    v_definition,
    '  if v_payment.organization_id is distinct from v_invoice.organization_id then',
    $$  if current_setting('role', true) = 'authenticated'
     and (not app.is_org_member(v_payment.organization_id)
       or not app.is_org_member(v_invoice.organization_id)) then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;

  if v_payment.organization_id is distinct from v_invoice.organization_id then$$
  );

  if v_patched = v_definition then
    raise exception 'Could not add the payment allocation tenant boundary.';
  end if;

  execute v_patched;
end;
$patch_payment_allocate_tenant_boundary$;

do $verify_financial_write_boundary_closure$
declare
  v_rental_void text;
  v_financing_void text;
  v_allocate text;
begin
  select pg_get_functiondef(p.oid) into v_rental_void
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'rental_void_payment' and p.pronargs = 2;

  select pg_get_functiondef(p.oid) into v_financing_void
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'financing_void_payment' and p.pronargs = 2;

  select pg_get_functiondef(p.oid) into v_allocate
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'payment_allocate' and p.pronargs = 4;

  if position('app.billing_may_write' in coalesce(v_rental_void, '')) = 0
     or position('app.billing_may_write' in coalesce(v_financing_void, '')) = 0
     or position('app.billing_may_write' in coalesce(v_allocate, '')) = 0
     or position('app.is_org_member' in coalesce(v_allocate, '')) = 0 then
    raise exception 'Financial write-boundary authorization is incomplete.';
  end if;
end;
$verify_financial_write_boundary_closure$;
