-- =============================================================================
-- P-7: an agency can take its own data with it
-- =============================================================================
--
-- THE GAP. Pevvy exports a CSV per screen. An agency that wants everything it
-- holds -- to move platform, to answer a subject access request, or simply
-- because it is their data -- has no way to get it, and no way to know what
-- "everything" even is.
--
-- THE DESIGN DECISION WORTH STATING. The export inventory IS the purge
-- inventory: `app.organization_purge_tables()`, the list the final account
-- closure deletes. That is not a convenience. It means "what we hold about
-- you" and "what we delete when you leave" are the same list by construction,
-- and they cannot drift -- the account-closure suite already asserts that list
-- against the schema in both directions, so it asserts this one too.
--
-- A table added to the schema and forgotten in the purge is caught today. It
-- is now also a table missing from the export, caught by the same assertion.
--
-- WHAT IS NOT EXPORTED, and why.
--
--   * **Secrets.** `gps_provider_credentials.secret_ref` points at a Vault
--     entry the browser can never read; exporting the pointer would be
--     exporting an identifier that is useless to the agency and useful to
--     nobody else either. Any column named `secret_ref`, ending `_secret` or
--     `_token`, or beginning `password`, is removed from every exported row.
--   * **Other agencies' anything.** Every query is filtered on
--     `organization_id`, and the table name is checked against the inventory
--     before it reaches dynamic SQL, so a caller cannot name a table of their
--     own choosing.
--   * **Platform billing records.** `billing_customers`,
--     `billing_subscriptions` and `billing_events` are deliberately retained
--     through an account closure -- they are the platform's commercial record,
--     not the agency's operational data -- and `app.organization_retained_tables()`
--     already names them. They are listed in the manifest as retained, with
--     their counts, so the agency is told they exist rather than left to
--     discover it.
--
-- NO BILLING GATE. `app.billing_require_write` is NOT called here, and that is
-- deliberate: an agency whose subscription has lapsed still owns its data, and
-- a product that withheld it until an invoice was paid would be holding
-- somebody's records to ransom. Reading is never gated on paying.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The columns that never leave.
-- -----------------------------------------------------------------------------

create or replace function app.export_redacted_columns(p_relation regclass)
returns text[]
language sql
stable
set search_path = ''
as $fn$
  select coalesce(array_agg(a.attname::text), '{}'::text[])
    from pg_catalog.pg_attribute a
   where a.attrelid = p_relation
     and a.attnum > 0
     and not a.attisdropped
     and (
       a.attname::text = 'secret_ref'
       or a.attname::text like '%\_secret'
       or a.attname::text like '%\_token'
       or a.attname::text like 'password%'
     );
$fn$;

comment on function app.export_redacted_columns(regclass) is
  'Column names removed from every exported row: Vault references and anything secret-shaped. An agency gets its records, never its credentials.';

revoke all on function app.export_redacted_columns(regclass) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. A deterministic order, so paging cannot skip or repeat a row.
--
--    Every table here has a primary key. Ordering by it, whatever its shape,
--    makes offset paging safe within one export.
-- -----------------------------------------------------------------------------

create or replace function app.export_order_by(p_relation regclass)
returns text
language sql
stable
set search_path = ''
as $fn$
  select string_agg(pg_catalog.quote_ident(a.attname), ', ' order by k.ord)
    from pg_catalog.pg_index i
    join pg_catalog.pg_attribute a on a.attrelid = i.indrelid
    cross join lateral unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
   where i.indrelid = p_relation
     and i.indisprimary
     and a.attnum = k.attnum;
$fn$;

comment on function app.export_order_by(regclass) is
  'The primary-key column list of a table, quoted, for a deterministic export order.';

revoke all on function app.export_order_by(regclass) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. What there is to take.
-- -----------------------------------------------------------------------------

create or replace function public.organization_export_manifest(p_organization_id uuid)
returns table (
  table_name text,
  /** 'exported' is in the file. 'retained' is the platform's record, named so the agency knows. */
  disposition text,
  row_count bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_table text;
  v_count bigint;
begin
  if not app.is_org_member(p_organization_id)
     or not app.has_min_role(p_organization_id, 'admin'::public.org_role) then
    raise exception 'Organization not found.' using errcode = 'P0002';
  end if;

  -- The organization's own record comes first: it is the thing everything
  -- else hangs off, and an export without it is a pile of foreign keys.
  return query select 'organizations'::text, 'exported'::text, 1::bigint;

  foreach v_table in array app.organization_purge_tables() loop
    execute format('select count(*) from public.%I where organization_id = $1', v_table)
      into v_count using p_organization_id;
    return query select v_table, 'exported'::text, v_count;
  end loop;

  foreach v_table in array app.organization_retained_tables() loop
    execute format('select count(*) from public.%I where organization_id = $1', v_table)
      into v_count using p_organization_id;
    return query select v_table, 'retained'::text, v_count;
  end loop;
end;
$fn$;

comment on function public.organization_export_manifest(uuid) is
  'Every table holding this agency''s data, with its row count, and whether it is in the export or retained by the platform. Built from the same inventory the account purge deletes, so the two cannot disagree.';

revoke all on function public.organization_export_manifest(uuid) from public, anon;
grant execute on function public.organization_export_manifest(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. One page of one table.
-- -----------------------------------------------------------------------------

create or replace function public.organization_export_page(
  p_organization_id uuid,
  p_table_name text,
  p_offset integer default 0,
  p_limit integer default 500
)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_relation regclass;
  v_redact text[];
  v_order text;
begin
  if not app.is_org_member(p_organization_id)
     or not app.has_min_role(p_organization_id, 'admin'::public.org_role) then
    raise exception 'Organization not found.' using errcode = 'P0002';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Ask for between 1 and 1000 rows at a time.' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'The offset cannot be negative.' using errcode = '22023';
  end if;

  /*
   * The name is checked against the inventory BEFORE it reaches `format`.
   * `%I` would quote it safely in any case, but a caller naming
   * `auth.users` and getting "relation does not exist" has still learned
   * something about the schema; a caller naming anything outside the
   * inventory gets the same refusal whatever they name.
   */
  if p_table_name = 'organizations' then
    v_relation := 'public.organizations'::regclass;
    v_redact := app.export_redacted_columns(v_relation);
    v_order := app.export_order_by(v_relation);
    return query execute format(
      'select to_jsonb(t) - $1 from public.organizations t where t.id = $2 order by %s offset $3 limit $4',
      v_order
    ) using v_redact, p_organization_id, p_offset, p_limit;
    return;
  end if;

  if not (p_table_name = any(app.organization_purge_tables())) then
    raise exception 'That is not part of this agency''s export.'
      using errcode = '22023',
            hint = 'Ask organization_export_manifest for the list.';
  end if;

  v_relation := format('public.%I', p_table_name)::regclass;
  v_redact := app.export_redacted_columns(v_relation);
  v_order := app.export_order_by(v_relation);

  return query execute format(
    'select to_jsonb(t) - $1 from public.%I t where t.organization_id = $2 order by %s offset $3 limit $4',
    p_table_name, v_order
  ) using v_redact, p_organization_id, p_offset, p_limit;
end;
$fn$;

comment on function public.organization_export_page(uuid, text, integer, integer) is
  'One page of one table of an agency''s own data, as JSON. The table must be named in the export inventory; secret-shaped columns are removed from every row; the order is the primary key, so paging neither skips nor repeats.';

revoke all on function public.organization_export_page(uuid, text, integer, integer) from public, anon;
grant execute on function public.organization_export_page(uuid, text, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_table text;
  v_missing text[] := '{}';
begin
  if has_function_privilege('anon', 'public.organization_export_manifest(uuid)', 'execute')
     or has_function_privilege('anon', 'public.organization_export_page(uuid, text, integer, integer)', 'execute')
  then
    raise exception 'The export is reachable by anon.';
  end if;

  -- Every table in the inventory must actually carry organization_id, or the
  -- export would silently return another agency's rows.
  foreach v_table in array app.organization_purge_tables() loop
    if not exists (
      select 1 from pg_attribute a
       where a.attrelid = format('public.%I', v_table)::regclass
         and a.attname = 'organization_id'
         and a.attnum > 0 and not a.attisdropped
    ) then
      v_missing := v_missing || v_table;
    end if;
    -- And must have a primary key, or paging has no stable order.
    if app.export_order_by(format('public.%I', v_table)::regclass) is null then
      v_missing := v_missing || (v_table || ' (no primary key)');
    end if;
  end loop;

  if array_length(v_missing, 1) is not null then
    raise exception 'These tables cannot be exported safely: %',
      array_to_string(v_missing, ', ');
  end if;

  -- The Vault reference must be redacted. This is the one column the export
  -- would most obviously be wrong to include.
  if not ('secret_ref' = any(
    app.export_redacted_columns('public.gps_provider_credentials'::regclass)
  )) then
    raise exception 'The export would include a Vault reference.';
  end if;

  -- And the export must not be gated on billing: reading your own data is
  -- never conditional on paying for the product.
  if (select pg_get_functiondef(p.oid)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'organization_export_page'
       limit 1) ~ 'billing_require_write' then
    raise exception 'The export must not be gated on billing state.';
  end if;
end;
$verify$;
