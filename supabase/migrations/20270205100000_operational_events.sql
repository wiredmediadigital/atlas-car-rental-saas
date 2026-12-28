-- =============================================================================
-- P-9: when something fails, somebody finds out
-- =============================================================================
--
-- THE GAP, as the register put it: no error reporting, no uptime signal, no
-- runtime metric. ID-05 is partly a consequence -- a question about what
-- happened on a particular afternoon could not be answered because nothing
-- was watching.
--
-- WHAT THIS BUILDS, and what it deliberately does not.
--
--   * **Error reporting: yes.** When an operation fails in a way the person
--     could not have caused -- a refusal nobody asked for, a network failure,
--     a function that is not there -- the agency's own record of it is kept.
--     An agency whose booking page refused fourteen enquiries yesterday can
--     see that it did.
--   * **Uptime signal and runtime metrics: no, and not by omission.** Both
--     need something running on a schedule. `pg_cron` and `pg_net` are not
--     installed on this project and the `cron` schema does not exist, which
--     this programme established by looking; installing either, or attaching
--     an external monitor, is an infrastructure decision that belongs to the
--     owner. It is recorded as outstanding rather than half-built.
--
-- WHY A COUNTER AND NOT A LOG. A failing page in a retry loop can produce
-- thousands of identical events a minute. One row per agency, per hour, per
-- surface, per code, with a count, is the same information and cannot be used
-- to fill the database. The unique index is the rate limit.
--
-- IT IS NOT GATED ON BILLING, and that is deliberate.
-- `public.record_operational_event` is SECURITY DEFINER and writes a table,
-- so the derivation in `20261103100200` would ordinarily expect it to call
-- `app.billing_require_write`. It does not, for the same reason the
-- second-factor and terms-acceptance functions do not: an agency behind on
-- payment is an agency whose failures still need recording, and a product
-- that stopped watching when an invoice lapsed would go blind exactly when
-- somebody is most likely to be ringing about it. The function writes no
-- money, reaches no ledger, and can only ever increment a counter the agency
-- itself reads.
--
-- WHAT NEVER GOES IN. No customer name, no identifier, no payload. The
-- surface is a fixed code the product chooses, the error code is a SQLSTATE
-- or a known failure kind, and the message is capped and stripped of
-- newlines. A field a client can write is a field a client can abuse, so each
-- one is checked rather than trusted.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create table if not exists public.operational_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,

  /** The hour it happened in. One row per hour, per surface, per code. */
  occurred_hour timestamptz not null,

  /** Which part of the product. A fixed code the product chooses, never free text from a person. */
  surface text not null check (surface ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  /** A SQLSTATE, or one of the failure kinds the client maps to. */
  code text not null check (code ~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,39}$'),
  /** Capped, single-line, and never a payload. */
  message text check (message is null or char_length(message) <= 500),

  occurrences integer not null default 1 check (occurrences > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint operational_events_one_per_hour
    unique (organization_id, occurred_hour, surface, code)
);

create index if not exists operational_events_org_recent_idx
  on public.operational_events (organization_id, occurred_hour desc);

comment on table public.operational_events is
  'Failures an agency could not have caused, counted by hour, surface and code. Never a payload and never a person: the surface is a fixed code the product chooses and the message is capped and single-line.';

alter table public.operational_events enable row level security;

drop policy if exists operational_events_select on public.operational_events;
create policy operational_events_select
  on public.operational_events for select
  to authenticated
  using (app.has_min_role(organization_id, 'admin'::public.org_role));

-- No insert, update or delete policy. The one write path is the function
-- below, which checks membership and shapes everything it stores.
revoke all on public.operational_events from anon, authenticated;
grant select on public.operational_events to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Recording one.
-- -----------------------------------------------------------------------------

create or replace function public.record_operational_event(
  p_organization_id uuid,
  p_surface text,
  p_code text,
  p_message text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_surface text := lower(btrim(coalesce(p_surface, '')));
  v_code text := btrim(coalesce(p_code, ''));
  v_message text;
begin
  -- Membership, and nothing more. Recording that something failed is not a
  -- privileged act, and requiring a rank would mean the failures that matter
  -- most -- the ones at the desk -- were the ones never recorded.
  if not app.is_org_member(p_organization_id) then
    raise exception 'Organization not found.' using errcode = 'P0002';
  end if;

  if v_surface !~ '^[a-z0-9][a-z0-9._:-]{0,79}$' or v_code !~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,39}$'
  then
    -- Refused quietly rather than raised: a malformed report is the reporting
    -- path's own problem and must never become a second failure in front of
    -- somebody who is already looking at the first one.
    return;
  end if;

  v_message := nullif(btrim(left(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g'), 500)), '');

  insert into public.operational_events (
    organization_id, occurred_hour, surface, code, message
  ) values (
    p_organization_id, date_trunc('hour', now()), v_surface, v_code, v_message
  )
  on conflict (organization_id, occurred_hour, surface, code) do update
    set occurrences = public.operational_events.occurrences + 1,
        last_seen_at = now(),
        -- The first message of the hour is kept. A later one is the same
        -- failure, and replacing it would make the record churn.
        message = coalesce(public.operational_events.message, excluded.message);
end;
$fn$;

comment on function public.record_operational_event(uuid, text, text, text) is
  'Counts one failure against an agency, by hour, surface and code. Any member may report; a malformed report is dropped rather than raised, because a reporting path that fails in front of somebody looking at a failure is worse than no report.';

revoke all on function public.record_operational_event(uuid, text, text, text) from public, anon;
grant execute on function public.record_operational_event(uuid, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Reading them.
-- -----------------------------------------------------------------------------

create or replace function public.organization_operational_summary(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  surface text,
  code text,
  occurrences bigint,
  hours_affected bigint,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  message text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not app.is_org_member(p_organization_id)
     or not app.has_min_role(p_organization_id, 'admin'::public.org_role) then
    raise exception 'Organization not found.' using errcode = 'P0002';
  end if;
  if p_to <= p_from then
    raise exception 'The period must end after it starts.' using errcode = '22023';
  end if;

  return query
  select e.surface,
         e.code,
         sum(e.occurrences)::bigint,
         count(*)::bigint,
         min(e.first_seen_at),
         max(e.last_seen_at),
         (array_agg(e.message order by e.first_seen_at) filter (where e.message is not null))[1]
    from public.operational_events e
   where e.organization_id = p_organization_id
     and e.occurred_hour >= p_from
     and e.occurred_hour < p_to
   group by e.surface, e.code
   order by sum(e.occurrences) desc, e.surface;
end;
$fn$;

comment on function public.organization_operational_summary(uuid, timestamptz, timestamptz) is
  'What has been failing in this agency, by surface and code, with how often and over how many hours.';

revoke all on function public.organization_operational_summary(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.organization_operational_summary(uuid, timestamptz, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. They do not accumulate forever.
--
--    Ninety days, fixed. These are operational signals rather than records of
--    anything anybody agreed to, so there is no retention decision for an
--    agency to make -- and a counter table that grew without limit would be
--    the kind of thing that fills a database quietly.
-- -----------------------------------------------------------------------------

create or replace function app.purge_expired_operational_events(p_limit integer default 5000)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_removed integer;
begin
  with gone as (
    delete from public.operational_events e
     where e.id in (
       select id from public.operational_events
        where occurred_hour < now() - interval '90 days'
        order by occurred_hour
        limit p_limit
     )
     returning 1
  )
  select count(*) into v_removed from gone;
  return coalesce(v_removed, 0);
end;
$fn$;

comment on function app.purge_expired_operational_events(integer) is
  'Removes operational events older than ninety days. A fixed period: these are signals, not records of anything agreed, and there is nothing for an agency to decide.';

revoke all on function app.purge_expired_operational_events(integer) from public, anon, authenticated;
grant execute on function app.purge_expired_operational_events(integer) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Purge. Operational events are tenant-owned.
-- -----------------------------------------------------------------------------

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
    'operational_events',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    -- A proposed damage charge points at an incident, so it goes before one.
    'rental_proposed_charges',
    'incident_attachments', 'incidents',
    -- A condition photo holds its inspection and assignment with `on delete
    -- restrict`, so it goes before both.
    'rental_condition_photos',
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
    'customer_documents', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    -- Half of a deposit deduction is a payment pointing at the charge it
    -- settles, with `on delete restrict`.
    'payments',
    'rental_line_items', 'rental_drivers',
    'rentals', 'customers',
    -- A disposal holds its vehicle with `on delete restrict`.
    'vehicle_disposals',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order, verified against every restricting foreign key in the catalog. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 5. The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_tables text[];
  v_expected text[] := array[
    'booking_leads', 'customer_documents', 'customer_eligibility_commitment_approvals',
    'customer_eligibility_events', 'customer_identity_decisions', 'customer_import_sessions',
    'customer_messages', 'customers', 'expense_attachments', 'expense_categories',
    'expense_change_events', 'expense_vendors', 'expenses', 'financing_agreements',
    'financing_change_events', 'financing_documents', 'financing_installments',
    'financing_payments', 'gps_positions', 'gps_provider_connections',
    'gps_provider_credentials', 'gps_sync_runs', 'gps_unit_assignments', 'gps_units',
    'incident_attachments', 'incidents', 'lenders', 'maintenance_documents',
    'maintenance_records', 'notification_events', 'notification_preferences',
    'notification_states', 'operational_events', 'optional_product_taxes',
    'optional_product_vehicles', 'optional_products', 'organization_invitations',
    'organization_members', 'organization_settings', 'organization_tax_versions',
    'organization_taxes', 'organization_team_events', 'payment_allocations', 'payments',
    'rental_assignment_backfill_anomalies', 'rental_assignment_corrections',
    'rental_condition_photos', 'rental_contracts', 'rental_deposit_releases',
    'rental_deposit_requirement_adjustments', 'rental_drivers', 'rental_invoices',
    'rental_line_item_optional_products', 'rental_line_items',
    'rental_odometer_corrections', 'rental_pricing_amendments',
    'rental_proposed_charges', 'rental_protection_decision_events',
    'rental_vehicle_assignments', 'rental_vehicle_inspections', 'rentals',
    'security_events', 'vehicle_disposals', 'vehicle_documents', 'vehicle_images',
    'vehicles'
  ];
  v_violation text;
begin
  v_tables := app.organization_purge_tables();

  if array_length(v_tables, 1) <> array_length(v_expected, 1) then
    raise exception 'The purge list is % entries; % were expected.',
      array_length(v_tables, 1), array_length(v_expected, 1);
  end if;

  /*
   * Identity in both directions, as SET MEMBERSHIP. A count alone would let
   * one table be swapped for another and still pass, which is why this is
   * spelled out rather than counted.
   *
   * It is deliberately NOT a comparison of two sorted arrays. That is what
   * this block did first, and it passed on PGlite and failed on real
   * PostgreSQL: `order by` uses the database's collation, and under
   * `en_US.UTF-8` the underscore is ignored at the primary level, so
   * `optional_products` sorts BEFORE `optional_product_taxes` while under C
   * collation it sorts after. The assertion then reported "Added: none.
   * Missing: none" and refused the migration anyway -- a failure that would
   * have stopped `supabase db push` halfway through a staging apply.
   *
   * Membership asks the question the assertion is actually about, and asks it
   * the same way whatever the database is collating with.
   */
  if exists (select 1 from unnest(v_tables) x where not (x = any(v_expected)))
     or exists (select 1 from unnest(v_expected) x where not (x = any(v_tables)))
  then
    raise exception 'The purge list no longer names the same tables. Added: %. Missing: %.',
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_tables) x where not (x = any(v_expected))),
      (select coalesce(string_agg(x, ', '), 'none')
         from unnest(v_expected) x where not (x = any(v_tables)));
  end if;

  -- And no name appears twice, which a membership check on its own would miss.
  if array_length(v_tables, 1) <> (select count(distinct t) from unnest(v_tables) as t) then
    raise exception 'The purge list names the same table more than once.';
  end if;

  select cc.relname || ' is purged after ' || pc.relname || ', which refuses the delete'
    into v_violation
    from pg_constraint c
    join pg_class cc on cc.oid = c.conrelid
    join pg_class pc on pc.oid = c.confrelid
    join pg_namespace cn on cn.oid = cc.relnamespace
    join pg_namespace pn on pn.oid = pc.relnamespace
   where c.contype = 'f'
     and c.confdeltype in ('a', 'r')
     and cn.nspname = 'public' and pn.nspname = 'public'
     and cc.relname <> pc.relname
     and cc.relname = any(v_tables)
     and pc.relname = any(v_tables)
     and array_position(v_tables, cc.relname) > array_position(v_tables, pc.relname)
   limit 1;
  if v_violation is not null then
    raise exception 'The purge order would fail: %', v_violation;
  end if;

  if has_function_privilege('anon', 'public.record_operational_event(uuid, text, text, text)', 'execute')
  then
    raise exception 'Operational reporting is reachable by anon.';
  end if;
  if has_function_privilege('authenticated', 'app.purge_expired_operational_events(integer)', 'execute')
  then
    raise exception 'The operational sweep is client-callable.';
  end if;

  -- A client must not be able to write the table directly, whatever it names.
  if has_table_privilege('authenticated', 'public.operational_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.operational_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.operational_events', 'DELETE')
  then
    raise exception 'A client can write operational events directly.';
  end if;
end;
$verify$;
