-- W2-I Finding D: mandatory customer phone was enforced in the wrong place.
--
-- `20270110100000` put `phone_e164 is not null` into the `customers_insert` RLS
-- policy. That policy never runs for the only INSERT path `authenticated` can
-- still reach. `public.customers` has `relrowsecurity = true` but
-- `relforcerowsecurity = false`, and `public.customer_import_create` is
-- SECURITY DEFINER owned by the table owner, so the insert inside it is an
-- owner insert and row-level security does not apply to it at all. The
-- `authenticated` role has no INSERT grant on `public.customers`; the import
-- RPC is its one way in, and it is granted to `authenticated`. An ordinary
-- staff member could therefore call the import RPC straight from PostgREST and
-- create a customer with no phone identity, which is exactly what the policy
-- was meant to prevent.
--
-- The rule is moved to where the write actually happens: inside the definer
-- function. The RLS policy is left as it is — it is still correct for any
-- future invoker-rights path and removing it would weaken nothing-in-exchange.
--
-- BILLING GATE, for the record 20261103100200 asks every later migration to
-- keep: `customer_import_session_open` asks app.billing_require_write, because
-- opening an authorization is the act that permits a write.
-- `customer_import_session_close` deliberately does NOT, because closing one
-- only ever removes a permission. Gating the close on the subscription would
-- leave a restricted agency unable to withdraw an exception it had already
-- granted, which is the wrong way round; it can create nothing, so it cannot be
-- used to work around a lapsed subscription.
--
-- Legitimate historical import is preserved, not blocked. Every row this RPC
-- creates is phone-identity-less by design (it deliberately discards any
-- caller-supplied country/E.164 pair, because no country verification happens
-- in the database), so the authorization is attached to the import itself
-- rather than to the individual row: a manager opens a short, agency-scoped
-- import session with a reason, imports under it, and it expires on its own.
-- A phone-less customer remains possible and is never anonymous — who
-- authorized it, for which agency, why, and when are all recorded.

create table public.customer_import_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  -- Provenance, not a live membership relationship: the historical actor UUID
  -- is kept even if that login is later removed, as with deposit adjustments.
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  imported_count integer not null default 0 check (imported_count >= 0),
  constraint customer_import_sessions_window check (expires_at > opened_at),
  constraint customer_import_sessions_closed_after_open
    check (closed_at is null or closed_at >= opened_at)
);

comment on table public.customer_import_sessions is
  'Short, agency-scoped authorizations for the lenient legacy customer import. Opened by a manager with a reason, consumed by public.customer_import_create, and expiring on their own. Without an open one, an import-labelled RPC call creates nothing.';

create index customer_import_sessions_open_idx
  on public.customer_import_sessions (organization_id, opened_by, expires_at desc)
  where closed_at is null;

alter table public.customer_import_sessions enable row level security;
alter table public.customer_import_sessions force row level security;
revoke all on public.customer_import_sessions from public, anon, authenticated, service_role;

-- Staff may read which import is currently authorized so the screen can say so.
-- Nobody writes this table directly; the two RPCs below are the only writers.
create policy customer_import_sessions_select_staff on public.customer_import_sessions
  for select to authenticated
  using (app.has_min_role(organization_id, 'staff'::public.org_role));
grant select on public.customer_import_sessions to authenticated;

-- ---------------------------------------------------------------------------
-- Opening and closing an authorized import
-- ---------------------------------------------------------------------------

create function public.customer_import_session_open(
  p_organization_id uuid,
  p_reason text,
  p_minutes integer default 60
)
returns public.customer_import_sessions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session public.customer_import_sessions;
  v_actor uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  -- `app.has_min_role` also requires a verified second factor, so an aal1
  -- session cannot authorize an exception to the mandatory-phone rule.
  if v_actor is null
     or not app.has_min_role(p_organization_id, 'manager'::public.org_role) then
    raise exception 'Only a manager can authorize a customer import.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);

  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 500 then
    raise exception 'Give a reason between 3 and 500 characters for this import.'
      using errcode = '23514';
  end if;
  if p_minutes is null or p_minutes < 1 or p_minutes > 480 then
    raise exception 'An import authorization lasts between 1 and 480 minutes.'
      using errcode = '23514';
  end if;

  -- One open authorization per person per agency: re-opening supersedes rather
  -- than accumulating windows nobody closed.
  update public.customer_import_sessions s
     set closed_at = now()
   where s.organization_id = p_organization_id
     and s.opened_by = v_actor
     and s.closed_at is null;

  insert into public.customer_import_sessions (
    organization_id, reason, opened_by, expires_at
  ) values (
    p_organization_id, v_reason, v_actor, now() + make_interval(mins => p_minutes)
  )
  returning * into v_session;
  return v_session;
end;
$$;

revoke all on function public.customer_import_session_open(uuid, text, integer)
  from public, anon, service_role;
grant execute on function public.customer_import_session_open(uuid, text, integer) to authenticated;

create function public.customer_import_session_close(p_session_id uuid)
returns public.customer_import_sessions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session public.customer_import_sessions;
  v_actor uuid := (select auth.uid());
begin
  select * into v_session
    from public.customer_import_sessions s
   where s.id = p_session_id
   for update;

  -- A session in another agency is reported the same way as one that does not
  -- exist: membership is not a thing a caller gets to probe for.
  if v_session.id is null
     or v_actor is null
     or not app.has_min_role(v_session.organization_id, 'manager'::public.org_role)
     or (v_session.opened_by <> v_actor
         and not app.has_min_role(v_session.organization_id, 'admin'::public.org_role)) then
    raise exception 'That customer import authorization was not found.' using errcode = '42501';
  end if;

  if v_session.closed_at is null then
    update public.customer_import_sessions
       set closed_at = now()
     where id = v_session.id
    returning * into v_session;
  end if;
  return v_session;
end;
$$;

revoke all on function public.customer_import_session_close(uuid) from public, anon, service_role;
grant execute on function public.customer_import_session_close(uuid) to authenticated;

-- The claim is internal: it is how the import RPC consumes an authorization,
-- and it is reachable from nowhere else.
create function app.customer_import_session_claim(p_organization_id uuid, p_actor uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_organization_id is null or p_actor is null then
    return null;
  end if;
  select s.id into v_id
    from public.customer_import_sessions s
   where s.organization_id = p_organization_id
     and s.opened_by = p_actor
     and s.closed_at is null
     and s.expires_at > now()
   order by s.opened_at desc
   limit 1
   for update;
  if v_id is null then
    return null;
  end if;
  update public.customer_import_sessions
     set imported_count = imported_count + 1
   where id = v_id;
  return v_id;
end;
$$;

revoke all on function app.customer_import_session_claim(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The import itself
-- ---------------------------------------------------------------------------

create or replace function public.customer_import_create(
  p_organization_id uuid,
  p_customer jsonb
)
returns public.customers
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_session uuid;
  v_actor uuid := (select auth.uid());
begin
  if not app.has_min_role(p_organization_id, 'staff'::public.org_role) then
    raise exception 'You do not have permission to import customers.' using errcode = '42501';
  end if;
  perform app.billing_require_write(p_organization_id);

  -- This is the boundary the RLS policy could not be. Every customer this
  -- function creates has a null phone identity, so the authorization is
  -- required for the call and not conditioned on what the payload happens to
  -- carry: a caller cannot buy an exception by including a phone string.
  v_session := app.customer_import_session_claim(p_organization_id, v_actor);
  if v_session is null then
    raise exception 'A country-qualified phone is required. Have a manager authorize a customer import before adding records without one.'
      using errcode = '42501',
            hint = 'Open an import authorization for this agency, then import again.';
  end if;

  insert into public.customers(
    organization_id, customer_type, first_name, last_name, company_name, email,
    phone, secondary_phone, date_of_birth, nationality_country_code, preferred_locale,
    address_line1, address_line2, city, region, postal_code, country_code, notes,
    phone_country_code, phone_e164
  )
  -- The country/E.164 pair is discarded, not trusted: nothing here verifies a
  -- country, and a country is never inferred from nationality, address, locale
  -- or the agency. An imported number stays exactly as it was imported.
  select p_organization_id, coalesce(x.customer_type, 'individual')::public.customer_type, x.first_name,
    x.last_name, x.company_name, x.email::public.email_address, x.phone,
    x.secondary_phone, x.date_of_birth, x.nationality_country_code::public.country_code,
    x.preferred_locale::public.locale_tag, x.address_line1, x.address_line2,
    x.city, x.region, x.postal_code, x.country_code::public.country_code, x.notes,
    null, null
  from jsonb_to_record(coalesce(p_customer, '{}'::jsonb)) as x(
    customer_type text, first_name text, last_name text, company_name text,
    email text, phone text, secondary_phone text, date_of_birth date,
    nationality_country_code text, preferred_locale text, address_line1 text,
    address_line2 text, city text, region text, postal_code text, country_code text,
    notes text
  )
  returning * into v_customer;
  return v_customer;
end;
$$;

revoke all on function public.customer_import_create(uuid, jsonb) from public, anon, service_role;
grant execute on function public.customer_import_create(uuid, jsonb) to authenticated;

comment on function public.customer_import_create(uuid, jsonb) is
  'Lenient historical customer import. Requires staff role, billing write, and an open agency-scoped import authorization opened by the same person; without one it creates nothing. Records already imported are never revisited.';

-- ---------------------------------------------------------------------------
-- Account closure inventory
-- ---------------------------------------------------------------------------

-- The purge claim is fail-closed on any public table carrying organization_id
-- that neither list names. The authorizations are tenant-owned and leave with
-- the agency; they reference no customer, so their position is not load-bearing.
create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    'notification_preferences', 'notification_states', 'notification_events',
    'customer_messages',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_item_optional_products', 'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- ---------------------------------------------------------------------------
-- The boundary this migration exists for, asserted rather than described
-- ---------------------------------------------------------------------------

do $$
declare
  v_forced boolean;
begin
  if has_function_privilege('anon', 'public.customer_import_create(uuid,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.customer_import_create(uuid,jsonb)', 'EXECUTE') then
    raise exception 'The customer import RPC grants are not restricted to authenticated staff.';
  end if;

  if has_table_privilege('authenticated', 'public.customers', 'insert')
     or has_table_privilege('anon', 'public.customers', 'insert') then
    raise exception 'A direct client INSERT path to customers has reappeared.';
  end if;

  if has_function_privilege('authenticated', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE') then
    raise exception 'The import authorization claim must not be callable by a client.';
  end if;

  if not has_function_privilege('authenticated',
       'public.customer_import_session_open(uuid,text,integer)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.customer_import_session_open(uuid,text,integer)', 'EXECUTE') then
    raise exception 'The import authorization grants are not restricted to authenticated managers.';
  end if;

  for v_forced in
    select c.relrowsecurity and c.relforcerowsecurity
      from pg_catalog.pg_class c
     where c.oid = 'public.customer_import_sessions'::regclass
  loop
    if not v_forced then
      raise exception 'Import authorizations must be read through row-level security.';
    end if;
  end loop;

  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'customer_import_sessions'
       and grantee in ('anon', 'authenticated')
       and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
  ) then
    raise exception 'Import authorizations must not be writable by a client.';
  end if;

  if not ('customer_import_sessions' = any(app.organization_purge_tables()))
     or not app.organization_purge_lists_agree() then
    raise exception 'Import authorizations are missing from the account-closure purge inventory.';
  end if;
end;
$$;
