-- =============================================================================
-- Financial integrity: table UPDATE is not a second void/reversal API
-- =============================================================================
--
-- The controlled RPCs already protect allocation, reversal and deposit-transfer
-- pairs. Authenticated managers/admins could still UPDATE the base payment
-- tables directly, bypassing those checks. Financial history is therefore
-- writable only through the existing RPCs; service_role remains the trusted
-- maintenance boundary.

revoke update on public.payments from authenticated;
revoke update on public.financing_payments from authenticated;

-- The old invoker functions relied on the table UPDATE policies for both
-- tenancy and role checks. They now run with the table owner only because the
-- authenticated UPDATE privilege is removed, so retain those checks explicitly.
alter function public.rental_void_payment(uuid, text) security definer;
alter function public.financing_void_payment(uuid, text) security definer;
alter function public.payment_allocate(uuid, uuid, bigint, uuid) security definer;

do $patch_void_authorization$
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
    '  if v_payment.voided_at is not null then',
    $$  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_payment.organization_id, 'manager'::public.org_role) then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;

  if v_payment.voided_at is not null then$$
  );

  if v_patched = v_definition then
    raise exception 'Could not add rental void authorization check.';
  end if;

  execute v_patched;
end;
$patch_void_authorization$;

do $patch_financing_authorization$
declare
  v_definition text;
  v_patched text;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'financing_void_payment'
    and p.pronargs = 2;

  if v_definition is null then
    raise exception 'financing_void_payment is missing.';
  end if;

  v_patched := replace(
    v_definition,
    '  if v_payment.status = ''voided'' then',
    $$  if current_setting('role', true) = 'authenticated'
     and (not app.has_min_role(v_payment.organization_id, 'admin'::public.org_role)
       or not app.billing_may_write(v_payment.organization_id)) then
    raise exception 'Financing payment not found.' using errcode = 'P0002';
  end if;

  if v_payment.status = 'voided' then$$
  );

  if v_patched = v_definition then
    raise exception 'Could not add financing void authorization check.';
  end if;

  execute v_patched;
end;
$patch_financing_authorization$;

do $patch_allocation_authorization$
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
    raise exception 'payment_allocate(uuid, uuid, bigint, uuid) is missing.';
  end if;

  v_patched := replace(
    v_definition,
    '  if not app.billing_may_write(v_payment.organization_id) then',
    $$  if current_setting('role', true) = 'authenticated'
     and not app.has_min_role(v_payment.organization_id, 'staff'::public.org_role) then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;

  if not app.billing_may_write(v_payment.organization_id) then$$
  );

  if v_patched = v_definition then
    raise exception 'Could not add payment allocation authorization check.';
  end if;

  execute v_patched;
end;
$patch_allocation_authorization$;

do $verify_financial_boundary$
begin
  if has_table_privilege('authenticated', 'public.payments', 'UPDATE') then
    raise exception 'authenticated can still UPDATE public.payments.';
  end if;
  if has_table_privilege('authenticated', 'public.financing_payments', 'UPDATE') then
    raise exception 'authenticated can still UPDATE public.financing_payments.';
  end if;
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'payment_allocate'
      and p.pronargs = 4
      and p.prosecdef
  ) then
    raise exception 'payment_allocate is not a security-definer controlled write path.';
  end if;
end;
$verify_financial_boundary$;
