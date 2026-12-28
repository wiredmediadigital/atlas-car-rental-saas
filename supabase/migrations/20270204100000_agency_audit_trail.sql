-- =============================================================================
-- P-8: an agency can read its own audit trail
-- =============================================================================
--
-- THE GAP. Pevvy records a great deal: team changes, protection decisions,
-- expense corrections, financing corrections, eligibility decisions,
-- assignment corrections, second-factor changes, charge decisions and vehicle
-- disposals. Every one of those lives in its own table with its own column
-- names, and there has never been a way for an agency to ask the only
-- question anybody actually asks: **what happened here, in order?**
--
-- Ten sources, ten shapes, one read.
--
-- =============================================================================
-- RETENTION, AND WHY THIS MIGRATION DOES NOT IMPLEMENT ANY
-- =============================================================================
--
-- The register's P-8 line asks for "retention, and a way for an agency to read
-- its own audit trail". A first draft of this migration added an
-- `audit_retention_months` setting and a sweep that deleted team and
-- second-factor events past it.
--
-- **The database refused it, and the database is right.**
-- `app.team_events_are_immutable` raises *"Team history cannot be deleted once
-- written"* for every delete except the one that happens when the agency
-- itself is being removed. That rule was written in `20260821100100` and it is
-- a deliberate decision, not an oversight: a record of who was given access to
-- an agency, and who took it away, is exactly the record somebody wants
-- deleted when it matters most.
--
-- So this product's answer to "how long do you keep our audit trail" is not a
-- number an agency configures. It is:
--
--   * **For the life of the agency**, for everything that records a decision
--     somebody made -- team changes, financial corrections, eligibility
--     rulings, protection decisions, charge decisions, disposals.
--   * **Until the agency is closed**, at which point `app.account_purge`
--     removes all of it with everything else, which the account-closure suite
--     proves table by table.
--   * **Ninety days**, for operational signals, which are not a record of
--     anything anybody agreed to -- `20270205100000`.
--
-- That is a stronger answer than a configurable period, and it is the one the
-- schema already gives. Shipping a setting that could not be honoured would
-- have been a promise in the interface and a refusal in the database.
--
-- The assertions at the bottom pin the invariant that produced this decision,
-- so that a future change which quietly made team history deletable is caught
-- here rather than discovered by somebody looking for a record that is gone.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function public.organization_audit_trail(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  occurred_at timestamptz,
  category text,
  summary text,
  actor_name text,
  reason text,
  detail jsonb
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
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Ask for between 1 and 500 entries at a time.' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'The offset cannot be negative.' using errcode = '22023';
  end if;

  return query
  with actor as (
    select pr.id, coalesce(nullif(btrim(pr.full_name), ''), pr.email) as name
      from public.profiles pr
  ),
  entries (at, kind, line, who, why, facts) as (
    -- Team
    select t.occurred_at,
           'team'::text,
           (t.event::text || ' · '
             || coalesce(nullif(t.target_name, ''), coalesce(t.target_email, 'a member')))::text,
           nullif(t.actor_name, '')::text,
           null::text,
           jsonb_build_object('event', t.event, 'target', t.target_name)
      from public.organization_team_events t
     where t.organization_id = p_organization_id

    union all
    -- Protection decisions on a rental
    select e.recorded_at,
           'protection',
           'Protection ' || e.from_decision || ' → ' || e.to_decision,
           a.name,
           -- This table records what changed, not why. The reason a decision
           -- was taken lives on the rental's own protection terms.
           null,
           jsonb_build_object('rental_id', e.rental_id, 'from', e.from_decision, 'to', e.to_decision)
      from public.rental_protection_decision_events e
      left join actor a on a.id = e.recorded_by
     where e.organization_id = p_organization_id

    union all
    -- Expense corrections
    select e.changed_at,
           'expense',
           'Expense ' || e.kind::text,
           a.name,
           e.reason,
           e.changes
      from public.expense_change_events e
      left join actor a on a.id = e.changed_by
     where e.organization_id = p_organization_id

    union all
    -- Financing corrections
    select f.changed_at,
           'financing',
           'Financing ' || f.kind::text,
           a.name,
           f.reason,
           f.changes
      from public.financing_change_events f
      left join actor a on a.id = f.changed_by
     where f.organization_id = p_organization_id

    union all
    /*
     * Customer eligibility. The STATED reason only.
     * `confidential_explanation` is the private note behind a decision to
     * refuse somebody, held apart from the stated reason on purpose, and a
     * trail that merged the two would undo that separation.
     */
    select c.created_at,
           'eligibility',
           'Customer ' || c.previous_state::text || ' → ' || c.new_state::text,
           a.name,
           c.reason,
           jsonb_build_object(
             'customer_id', c.customer_id,
             'reason_category', c.reason_category,
             'review_on', c.review_on
           )
      from public.customer_eligibility_events c
      left join actor a on a.id = c.actor_id
     where c.organization_id = p_organization_id

    union all
    -- Assignment corrections
    select r.created_at,
           'assignment',
           'Corrected ' || r.field_name || ' on a vehicle assignment',
           a.name,
           r.reason,
           jsonb_build_object('from', r.original_value, 'to', r.proposed_value)
      from public.rental_assignment_corrections r
      left join actor a on a.id = r.recorded_by
     where r.organization_id = p_organization_id

    union all
    -- Second factor
    select s.created_at,
           'security',
           s.event_type::text,
           a.name,
           null,
           s.detail
      from public.security_events s
      left join actor a on a.id = s.actor_user_id
     where s.organization_id = p_organization_id

    union all
    -- Charges the policy proposed and a person decided
    select p.decided_at,
           'charges',
           case p.status
             when 'confirmed' then 'Confirmed a ' || p.source || ' charge'
             else 'Waived a ' || p.source || ' charge'
           end,
           a.name,
           p.decision_reason,
           jsonb_build_object(
             'rental_id', p.rental_id,
             'source', p.source,
             'proposed_minor', p.proposed_amount_minor,
             'posted_minor', p.posted_amount_minor
           )
      from public.rental_proposed_charges p
      left join actor a on a.id = p.decided_by
     where p.organization_id = p_organization_id and p.decided_at is not null

    union all
    -- Vehicles leaving, and coming back
    select d.recorded_at,
           'fleet',
           'Vehicle retired: ' || d.method::text,
           a.name,
           null,
           jsonb_build_object(
             'vehicle_id', d.vehicle_id,
             'method', d.method,
             'proceeds_minor', d.proceeds_minor
           )
      from public.vehicle_disposals d
      left join actor a on a.id = d.recorded_by
     where d.organization_id = p_organization_id

    union all
    select d.reversed_at,
           'fleet',
           'Vehicle disposal reversed',
           a.name,
           d.reversal_reason,
           jsonb_build_object('vehicle_id', d.vehicle_id)
      from public.vehicle_disposals d
      left join actor a on a.id = d.reversed_by
     where d.organization_id = p_organization_id and d.reversed_at is not null
  )
  select e.at, e.kind, e.line, e.who, e.why, e.facts
    from entries e
   where e.at >= p_from and e.at < p_to
   order by e.at desc
   offset p_offset
   limit p_limit;
end;
$fn$;

comment on function public.organization_audit_trail(uuid, timestamptz, timestamptz, integer, integer) is
  'Everything recorded about one agency, from ten sources, in one time-ordered read. Administrators only. The confidential explanation behind an eligibility decision is deliberately not included.';

revoke all on function public.organization_audit_trail(uuid, timestamptz, timestamptz, integer, integer) from public, anon;
grant execute on function public.organization_audit_trail(uuid, timestamptz, timestamptz, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_def text;
begin
  if has_function_privilege('anon', 'public.organization_audit_trail(uuid, timestamptz, timestamptz, integer, integer)', 'execute')
  then
    raise exception 'The audit trail is readable by anon.';
  end if;

  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'organization_audit_trail'
   limit 1;

  /*
   * The confidential explanation must never reach the trail. Matched on the
   * column being SELECTED, not on the word appearing: the function's own
   * comment explains why it is absent, and an assertion that failed because
   * the explanation exists would be an assertion that punished explaining.
   */
  if v_def ~* '(select|,)[[:space:]]*c\.confidential_explanation' then
    raise exception 'The audit trail selects the confidential explanation.';
  end if;

  /*
   * The invariant that decided this migration's shape. Team history is
   * deletable only as part of its agency disappearing; if that ever stops
   * being true, the reasoning at the top of this file is stale and somebody
   * should read it before relying on it.
   */
  if not exists (
    select 1 from pg_trigger t
     where t.tgrelid = 'public.organization_team_events'::regclass
       and not t.tgisinternal
       and pg_get_triggerdef(t.oid) ~* 'team_events_are_immutable'
  ) then
    raise exception 'Team history is no longer append-only; the retention reasoning in this migration is stale.';
  end if;

  -- And no retention setting was introduced, because none can be honoured.
  if exists (
    select 1 from pg_attribute a
     where a.attrelid = 'public.organization_settings'::regclass
       and a.attname = 'audit_retention_months'
       and a.attnum > 0 and not a.attisdropped
  ) then
    raise exception 'An audit retention setting exists that the schema cannot honour.';
  end if;
end;
$verify$;
