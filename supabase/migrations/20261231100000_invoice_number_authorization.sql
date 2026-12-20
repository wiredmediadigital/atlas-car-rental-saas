-- Authorization boundary for app.assign_invoice_number.
--
-- THE DEFECT. `app.assign_invoice_number(uuid, public.invoice_kind)` is
-- SECURITY DEFINER, is granted EXECUTE to `authenticated`, and its body
-- contained no authorization check of any kind -- no `app.is_org_member`, no
-- `app.has_min_role`, no `auth.uid()`, no `app.billing_require_write`. Its
-- first statement is
--
--   update public.organization_settings
--      set invoice_number_next = invoice_number_next + 1
--    where organization_id = p_organization_id
--   returning invoice_number_prefix, ...
--
-- so the organization is whatever the caller passes, and being a definer
-- function it bypasses the row-level security that otherwise keeps one agency
-- out of another's settings row. While the `app` schema was exposed through
-- PostgREST, that was a cross-tenant write primitive: any signed-in user of
-- any agency could increment another agency's statutory invoice or credit-note
-- counter and read back that agency's number prefix. `20261229100000` removed
-- the schema from the exposed list, so today this is defence in depth -- but
-- the boundary must live in the function, not in a configuration setting that
-- a later change could flip back.
--
-- No unauthorized use is evident: the counters on staging agree with the
-- documents actually issued.
--
-- WHY THE GRANT IS NOT SIMPLY REVOKED. The obvious correction -- revoke
-- EXECUTE from `authenticated` -- would break every legitimate caller. All
-- three are SECURITY INVOKER, so the privilege is checked against the signed-in
-- role and not against this function's owner:
--
--   public.rental_invoice_issue(uuid, uuid)                 -- 20261206100300
--   public.rental_credit_note_issue(uuid, text, bigint, uuid) -- 20261212150000
--   public.rental_credit_allocate(uuid, jsonb, bigint, text, uuid) -- 20261212150000
--
-- (`public.rental_invoice_reissue` reaches the first two rather than this
-- function directly, and is invoker as well.) The original grant said as much
-- in 20261203100000: "The RPCs above are SECURITY INVOKER ... the caller is
-- the one who must be allowed to execute the definer function that consumes
-- the counter." That is still true, so the grant stays and the check moves
-- inside the function.
--
-- WHAT THE CHECK IS, AND WHY IT CANNOT REFUSE A LEGITIMATE CALLER. Every path
-- that reaches this function already demands at least as much:
--
--   * rental_invoice_issue writes the invoice row through
--     `rental_invoices_insert` / `rental_invoices_update`, whose policies are
--     `app.has_min_role(organization_id, 'staff') and
--      app.billing_may_write(organization_id)`;
--   * rental_credit_note_issue, rental_credit_allocate and
--     rental_invoice_reissue each raise 42501 themselves unless the actor is a
--     `manager` with billing write access.
--
-- `staff` is the lowest rank in public.org_role, so
-- `has_min_role(..., 'staff')` is the weakest predicate that still names the
-- organization -- and naming the organization is the whole point: it ties
-- p_organization_id to the caller's own membership. `billing_may_write` is
-- added for consistency with the three siblings and with the policies above;
-- it can only ever refuse a transaction that was already going to be rolled
-- back by those policies.
--
-- The `current_setting('role', true) = 'authenticated'` guard is the
-- convention already used by public.rental_credit_note_issue,
-- public.rental_credit_allocate and public.rental_invoice_reissue. It scopes
-- the check to the browser-facing role and leaves `service_role`, `postgres`
-- and any trigger or definer context exactly as they were, so nothing internal
-- changes behaviour.
--
-- NOTHING ELSE CHANGES. Same signature, same owner, same volatility, same
-- SECURITY DEFINER, same empty search_path, same grants, same
-- `update ... returning` under the same row lock, same prefix and year
-- formatting, same P0002 when the settings row is missing. Numbering,
-- concurrency, idempotency, credit notes, replacement and every issued
-- document are untouched.

set search_path = public, extensions, pg_temp;

create or replace function app.assign_invoice_number(
  p_organization_id uuid,
  p_kind public.invoice_kind
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix       text;
  v_next         bigint;
  v_include_year boolean;
  v_year         text;
begin
  -- The boundary. A definer function does not consult the policies on
  -- organization_settings, so the tenant check has to be written out.
  if current_setting('role', true) = 'authenticated'
     and (not app.has_min_role(p_organization_id, 'staff'::public.org_role)
          or not app.billing_may_write(p_organization_id)) then
    raise exception 'You cannot issue a document for this agency.'
      using errcode = '42501';
  end if;

  if p_kind = 'credit_note' then
    update public.organization_settings
       set credit_note_next = credit_note_next + 1
     where organization_id = p_organization_id
    returning credit_note_prefix, credit_note_next - 1, invoice_number_include_year
      into v_prefix, v_next, v_include_year;
  else
    update public.organization_settings
       set invoice_number_next = invoice_number_next + 1
     where organization_id = p_organization_id
    returning invoice_number_prefix, invoice_number_next - 1, invoice_number_include_year
      into v_prefix, v_next, v_include_year;
  end if;

  if v_next is null then
    raise exception 'This agency has no settings row, so no invoice number can be issued.'
      using errcode = 'P0002';
  end if;

  if v_include_year then
    v_year := to_char(now() at time zone 'utc', 'YYYY') || '-';
  else
    v_year := '';
  end if;

  return v_prefix || '-' || v_year || lpad(v_next::text, 5, '0');
end;
$$;

comment on function app.assign_invoice_number(uuid, public.invoice_kind) is
  'Consumes the agency own numbering counter under a row lock, for a caller who is at least staff in that agency and whose billing permits writing. Called at issue, never at draft.';

-- The privileges are restated rather than assumed. `authenticated` must keep
-- EXECUTE or invoice issuance stops; `anon` and PUBLIC must not have it.
revoke all on function app.assign_invoice_number(uuid, public.invoice_kind) from public, anon;
grant execute on function app.assign_invoice_number(uuid, public.invoice_kind) to authenticated;

/*
 * The assertion that matters.
 *
 * Three things have to hold together, and any one of them alone is a trap:
 * the function must still be reachable by `authenticated` (or every agency
 * loses the ability to raise an invoice), it must still be SECURITY DEFINER
 * (or staff who may not write organization_settings can no longer be issued a
 * number), and its body must carry the tenant check (or the grant is the
 * cross-tenant primitive again). The migration refuses to apply unless all
 * three do -- and unless the invoker callers that depend on the grant are
 * still present and still invoker, which is the premise the grant rests on.
 */
do $verify$
declare
  v_fn      text := 'app.assign_invoice_number(uuid, public.invoice_kind)';
  v_src     text;
  v_definer boolean;
  v_caller  text;
begin
  select p.prosrc, p.prosecdef
    into v_src, v_definer
    from pg_proc p
   where p.oid = to_regprocedure(v_fn);

  if v_src is null then
    raise exception 'Invoice numbering: app.assign_invoice_number is missing.';
  end if;
  if not v_definer then
    raise exception 'Invoice numbering: app.assign_invoice_number is no longer SECURITY DEFINER.';
  end if;
  if v_src not like '%app.has_min_role(p_organization_id%' then
    raise exception 'Invoice numbering: app.assign_invoice_number carries no tenant check.';
  end if;
  if v_src not like '%app.billing_may_write(p_organization_id)%' then
    raise exception 'Invoice numbering: app.assign_invoice_number carries no billing write check.';
  end if;

  if not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception 'Invoice numbering: authenticated cannot execute %, so no invoice can be issued.', v_fn;
  end if;
  if has_function_privilege('anon', v_fn, 'EXECUTE') then
    raise exception 'Invoice numbering: anon can execute %.', v_fn;
  end if;

  -- The grant exists only because these callers run as the signed-in role.
  -- If one of them ever becomes SECURITY DEFINER, the grant should be
  -- reconsidered rather than silently kept.
  foreach v_caller in array array[
    'public.rental_invoice_issue(uuid, uuid)',
    'public.rental_credit_note_issue(uuid, text, bigint, uuid)',
    'public.rental_credit_allocate(uuid, jsonb, bigint, text, uuid)'
  ]
  loop
    if to_regprocedure(v_caller) is null then
      raise exception 'Invoice numbering: caller % no longer exists.', v_caller;
    end if;
    if (select p.prosecdef from pg_proc p where p.oid = to_regprocedure(v_caller)) then
      raise exception 'Invoice numbering: caller % is SECURITY DEFINER; revisit the authenticated grant.', v_caller;
    end if;
  end loop;

  -- And the schema stays unexposed, which is the other half of the defence.
  if exists (
    select 1 from pg_namespace n
     where n.nspname = 'app'
       and has_schema_privilege('anon', n.nspname, 'USAGE')
  ) then
    raise exception 'Invoice numbering: anon has USAGE on the app schema.';
  end if;
end
$verify$;
