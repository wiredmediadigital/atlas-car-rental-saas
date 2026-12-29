-- =============================================================================
-- Damage assessment: the assessment is the record, the charge is a consequence
-- =============================================================================
--
-- THE DEFECT THIS CORRECTS. Owner UAT, RNT-2026-00065 / INC-2026-00003.
-- A rental carrying *Enhanced Vehicle Protection* with an agreed customer
-- excess of $0.00 had $350.00 of damage assessed. The evidence requirement
-- correctly refused an assessment with nothing attached; once evidence was
-- attached, the assessment failed with a generic validation error.
--
-- THE ROOT CAUSE IS NOT THE CONSTRAINT THAT FIRED. It is that
-- `rental_propose_damage_charge` modelled the ASSESSMENT and the CUSTOMER
-- CHARGE as one object -- a row in `rental_proposed_charges`. The function
-- computed the customer's liability by OVERWRITING the assessed amount with
-- the excess (`v_amount := v_excess`) and then inserted a proposal
-- unconditionally. It had no representation for the commercially ordinary
-- outcome "assessed, and covered in full".
--
-- With the excess at zero -- a legitimate configuration;
-- `optional_products.customer_excess_minor` requires only `>= 0`, and a
-- zero-excess package is the premium product an agency sells -- the overwrite
-- produced a customer liability of 0 and the insert met
-- `rental_proposed_charges_amount_check (proposed_amount_minor > 0)`. That
-- check is correct and stays: a zero-amount row on a contract invites the
-- question of what it is for, and the answer is nothing. SQLSTATE 23514
-- carries only the constraint's own text, so the browser fell through to the
-- generic "some of the values entered are not valid".
--
-- So three faults compounded, and all three are fixed here:
--
--   1. STRUCTURAL. An assessment that produces no charge could not be
--      recorded at all. The $350 existed only inside the proposal's `basis`,
--      so when the proposal could not be written the assessment was lost
--      along with it -- the evidence, the notes, the protection terms in
--      force and who assessed it.
--   2. SEMANTIC. "Capped at the excess" and "covered in full" are different
--      commercial outcomes and the code had one branch for both.
--   3. DIAGNOSTIC. No domain-specific refusal existed, so a correct refusal
--      and an internal fault were indistinguishable on screen.
--
-- WHAT CHANGES, AND WHAT DELIBERATELY DOES NOT.
--
--   * `rental_damage_assessments` is new: the assessment as a record in its
--     own right, always written, whatever the customer ends up owing.
--   * A proposal is created ONLY where the customer is actually liable for
--     something. No zero-value charge is invented, and no amount is rounded
--     up to clear a constraint.
--   * The excess remains a CEILING and never an amount owed. An assessment
--     of 40 against an excess of 100 is charged at 40; against an excess of 0
--     it is charged at nothing.
--   * NOTHING TOUCHES THE SECURITY DEPOSIT. There is no deposit write in this
--     file, and the test suite asserts the deposit is untouched in every
--     scenario.
--   * The proposal's `basis` keeps every key it already carried, so the
--     return-review explanation that reads it continues to work unchanged on
--     assessments made before this migration.
--   * No applied migration is edited and no historical row is rewritten.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The assessment, as a record of its own
-- -----------------------------------------------------------------------------

create table if not exists public.rental_damage_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rental_id uuid not null references public.rentals(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,

  -- What the damage was assessed at. The whole figure, always, whoever ends
  -- up paying it.
  assessed_amount_minor bigint not null,
  currency public.currency_code not null,

  -- The protection terms IN FORCE ON THIS RENTAL at the moment of assessment,
  -- copied rather than referenced. A package reconfigured next month must not
  -- change what this assessment was decided under.
  protection_decision text,
  excess_caps_liability boolean not null,
  excess_minor bigint,

  -- The split. These two always add up to the assessment.
  customer_liable_minor bigint not null,
  covered_by_protection_minor bigint not null,
  capped_at_excess boolean not null,

  assessment_notes text not null,
  assessed_by uuid references auth.users(id) on delete set null,
  assessed_at timestamptz not null default now(),

  -- The charge this assessment produced, where it produced one. NULL means
  -- the customer owed nothing, which is an outcome and not a failure.
  proposed_charge_id uuid references public.rental_proposed_charges(id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rental_damage_assessments_tenant_key unique (id, organization_id),
  constraint rental_damage_assessments_assessed_check
    check (assessed_amount_minor > 0),
  constraint rental_damage_assessments_split_check
    check (
      customer_liable_minor >= 0
      and covered_by_protection_minor >= 0
      and customer_liable_minor + covered_by_protection_minor = assessed_amount_minor
    ),
  constraint rental_damage_assessments_excess_check
    check (excess_minor is null or excess_minor >= 0),
  constraint rental_damage_assessments_notes_check
    check (length(btrim(assessment_notes)) > 0),
  constraint rental_damage_assessments_rental_fkey foreign key (rental_id, organization_id)
    references public.rentals(id, organization_id) on delete cascade,
  constraint rental_damage_assessments_incident_fkey foreign key (incident_id, organization_id)
    references public.incidents(id, organization_id) on delete cascade
);

-- One assessment per incident per rental. A revised figure is a revision of
-- this record, not a second assessment of the same damage -- which is how a
-- customer ends up charged twice for one dent.
create unique index if not exists rental_damage_assessments_one_per_incident
  on public.rental_damage_assessments (rental_id, incident_id);

create index if not exists rental_damage_assessments_rental_idx
  on public.rental_damage_assessments (rental_id, assessed_at desc);

comment on table public.rental_damage_assessments is
  'A manager assessment of the damage from one incident, recorded whatever the customer ends up owing: the assessed figure, the protection terms it was decided under, the split between customer and cover, and who assessed it. An assessment covered in full by protection is recorded here and produces no charge.';
comment on column public.rental_damage_assessments.assessed_amount_minor is
  'The full assessed cost of the damage. Never reduced by the excess: the split is recorded separately so the assessment survives the commercial outcome.';
comment on column public.rental_damage_assessments.customer_liable_minor is
  'What the customer is liable for after the agreed protection is applied. Zero is a valid and common answer, and produces no charge at all.';
comment on column public.rental_damage_assessments.proposed_charge_id is
  'The proposal this assessment raised, where the customer was liable for something. NULL means the damage was covered in full.';

alter table public.rental_damage_assessments enable row level security;

drop policy if exists rental_damage_assessments_select on public.rental_damage_assessments;
create policy rental_damage_assessments_select
  on public.rental_damage_assessments for select
  to authenticated
  using (app.is_org_member(organization_id));

-- No INSERT, UPDATE or DELETE policy and no write grant. An assessment a
-- client could write is a charge a client could invent.
revoke all on public.rental_damage_assessments from anon, authenticated;
grant select on public.rental_damage_assessments to authenticated;

drop trigger if exists rental_damage_assessments_set_updated_at on public.rental_damage_assessments;
create trigger rental_damage_assessments_set_updated_at
  before update on public.rental_damage_assessments
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. The assessment function
--
--    The name is unchanged. It is the authorization surface the permission
--    matrix and the analytics-security suite already assert on, and renaming
--    it would move a boundary this correction has no mandate to move. What it
--    returns changes, because what it produces changes: the assessment is the
--    record, and the proposal is one possible consequence of it.
-- -----------------------------------------------------------------------------

-- The return type changes, so the old signature is dropped rather than
-- replaced. This is a new migration dropping a function it did not write --
-- not an edit to an applied one.
drop function if exists public.rental_propose_damage_charge(uuid, uuid, bigint, text);

create or replace function public.rental_propose_damage_charge(
  p_rental_id uuid,
  p_incident_id uuid,
  p_assessed_amount_minor bigint,
  p_assessment_notes text
)
returns public.rental_damage_assessments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
  v_incident public.incidents;
  v_terms jsonb;
  v_caps boolean;
  v_excess bigint;
  v_liable bigint;
  v_covered bigint;
  v_capped boolean := false;
  v_proposal public.rental_proposed_charges;
  v_assessment public.rental_damage_assessments;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null
     or not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'manager'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  v_terms := coalesce(v_rental.rental_policy_terms -> 'damage', '{}'::jsonb);
  if coalesce(v_terms ->> 'method', 'not_configured') <> 'assessed' then
    raise exception 'This agency has not configured a structured damage policy.'
      using errcode = '42501',
            hint = 'Set it in Settings, Rental policies. Until then, damage is charged by adding a charge directly.';
  end if;

  select * into v_incident from public.incidents
   where id = p_incident_id and organization_id = v_rental.organization_id;
  if v_incident.id is null then
    raise exception 'Incident not found.' using errcode = 'P0002';
  end if;
  if v_incident.rental_id is distinct from p_rental_id then
    raise exception 'That incident does not belong to this rental.' using errcode = '23514';
  end if;

  -- Duplicate assessment. Checked explicitly so the refusal is a sentence
  -- rather than a unique-index violation, and checked before the work so a
  -- second attempt cannot half-succeed.
  if exists (
    select 1 from public.rental_damage_assessments a
     where a.rental_id = p_rental_id and a.incident_id = p_incident_id
  ) then
    raise exception 'This incident has already been assessed.'
      using errcode = '23505',
            hint = 'A revised figure is a revision of that assessment, not a second one. Open the existing assessment to change it.';
  end if;

  if coalesce((v_terms ->> 'requires_evidence')::boolean, true)
     and not exists (
       select 1 from public.incident_attachments a where a.incident_id = p_incident_id
     ) then
    raise exception 'This agency requires evidence before damage is charged, and this incident has none attached.'
      using errcode = '23514';
  end if;

  if p_assessed_amount_minor is null or p_assessed_amount_minor <= 0 then
    raise exception 'State the assessed amount.' using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_assessment_notes, ''))) = 0 then
    raise exception 'Record what the assessment found.' using errcode = '23514';
  end if;

  /*
   * THE SPLIT. An accepted protection package caps the customer's exposure
   * where the agency says it does. The excess is a CEILING and never itself
   * an amount owed:
   *
   *   assessed 350, excess   0  ->  customer 0,   covered 350  (capped)
   *   assessed 350, excess 100  ->  customer 100, covered 250  (capped)
   *   assessed  40, excess 100  ->  customer 40,  covered   0  (not capped)
   *   assessed 350, no cover    ->  customer 350, covered   0
   *
   * The assessed figure is never overwritten. That is the whole correction:
   * the previous implementation destroyed it in the act of applying the cap.
   */
  v_caps := coalesce((v_terms ->> 'excess_caps_liability')::boolean, true)
            and v_rental.protection_decision = 'accepted';

  if v_caps then
    v_excess := nullif(v_rental.protection_terms ->> 'customer_excess_minor', '')::bigint;
  end if;

  if v_caps and v_excess is not null then
    v_liable := least(p_assessed_amount_minor, v_excess);
    v_capped := p_assessed_amount_minor > v_excess;
  else
    v_liable := p_assessed_amount_minor;
  end if;

  v_covered := p_assessed_amount_minor - v_liable;

  /*
   * A charge only where the customer actually owes something. Zero liability
   * is a commercial outcome -- the cover the customer bought doing its job --
   * and not an error to be worked around by inventing a charge for nothing.
   */
  if v_liable > 0 then
    insert into public.rental_proposed_charges (
      organization_id, rental_id, source, kind, description,
      quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable,
      incident_id, proposed_by, basis
    ) values (
      v_rental.organization_id, p_rental_id, 'damage_assessment', 'damage',
      case when v_capped
        then 'Damage, limited to the protection excess'
        else 'Damage, as assessed' end,
      1, v_liable, v_liable, v_rental.currency,
      coalesce((v_terms ->> 'taxable')::boolean, true),
      p_incident_id, (select auth.uid()),
      -- Every key the previous version wrote is still written, so the return
      -- review explains an assessment made before this migration and one made
      -- after it with the same code path.
      jsonb_build_object(
        'incident_id', p_incident_id,
        'assessed_amount_minor', p_assessed_amount_minor,
        'assessment_notes', btrim(p_assessment_notes),
        'protection_decision', v_rental.protection_decision,
        'excess_minor', v_excess,
        'capped_at_excess', v_capped,
        'customer_liable_minor', v_liable,
        'covered_by_protection_minor', v_covered
      )
    )
    returning * into v_proposal;
  end if;

  insert into public.rental_damage_assessments (
    organization_id, rental_id, incident_id,
    assessed_amount_minor, currency,
    protection_decision, excess_caps_liability, excess_minor,
    customer_liable_minor, covered_by_protection_minor, capped_at_excess,
    assessment_notes, assessed_by, proposed_charge_id
  ) values (
    v_rental.organization_id, p_rental_id, p_incident_id,
    p_assessed_amount_minor, v_rental.currency,
    v_rental.protection_decision::text,
    coalesce((v_terms ->> 'excess_caps_liability')::boolean, true),
    v_excess,
    v_liable, v_covered, v_capped,
    btrim(p_assessment_notes), (select auth.uid()), v_proposal.id
  )
  returning * into v_assessment;

  return v_assessment;
end;
$fn$;

comment on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) is
  'Records a manager assessment of one incident and, where the customer is liable for something after the agreed protection, raises a proposal that still has to be confirmed before it is money. The assessed figure is always preserved in full; a zero customer liability is a valid outcome and produces no charge. Never touches the security deposit.';

revoke all on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Reading assessments back
--
--    An assessment covered in full raises no proposal, so it would not appear
--    in `rental_charge_review`, which lists what the desk has to DECIDE. It
--    still has to be visible: an agency that assessed $350 of damage and
--    charged nothing needs to be able to show that it did so, to the customer
--    and to its insurer.
-- -----------------------------------------------------------------------------

create or replace function public.rental_damage_assessment_list(p_rental_id uuid)
returns table (
  id uuid,
  incident_id uuid,
  incident_reference text,
  assessed_amount_minor bigint,
  customer_liable_minor bigint,
  covered_by_protection_minor bigint,
  excess_minor bigint,
  capped_at_excess boolean,
  protection_decision text,
  assessment_notes text,
  assessed_at timestamptz,
  assessed_by_name text,
  proposed_charge_id uuid,
  currency public.currency_code
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid;
begin
  select r.organization_id into v_org from public.rentals r where r.id = p_rental_id;
  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  return query
  select
    a.id,
    a.incident_id,
    i.reference,
    a.assessed_amount_minor,
    a.customer_liable_minor,
    a.covered_by_protection_minor,
    a.excess_minor,
    a.capped_at_excess,
    a.protection_decision,
    a.assessment_notes,
    a.assessed_at,
    actor.name,
    a.proposed_charge_id,
    a.currency
  from public.rental_damage_assessments a
  join public.incidents i on i.id = a.incident_id
  left join lateral (
    select coalesce(nullif(btrim(pr.full_name), ''), pr.email) as name
      from public.profiles pr where pr.id = a.assessed_by
  ) actor on true
  where a.rental_id = p_rental_id
  order by a.assessed_at desc;
end;
$fn$;

comment on function public.rental_damage_assessment_list(uuid) is
  'Every damage assessment on one rental, including those covered in full by protection and therefore carrying no charge. Read-only.';

revoke all on function public.rental_damage_assessment_list(uuid) from public, anon;
grant execute on function public.rental_damage_assessment_list(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Purge. An assessment is tenant-owned and goes with the rental.
--
--    The WHOLE list is restated, in the order 20270205100000 left it, with one
--    entry added. It has to be the whole list: the function returns an array
--    and there is no way to append to it from here.
--
--    `rental_damage_assessments` points at `rental_proposed_charges`, at
--    `incidents` and at `rentals`, so it goes before all three.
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
    -- An assessment points at the proposal it raised and at the incident it
    -- assessed, so it goes before both.
    'rental_damage_assessments',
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
-- 5. The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_tables text[];
begin
  -- The new table is in the purge inventory exactly once.
  v_tables := app.organization_purge_tables();
  if not ('rental_damage_assessments' = any (v_tables)) then
    raise exception 'The damage assessment table is not in the purge inventory.';
  end if;
  if (select count(*) from unnest(v_tables) t) <> (select count(distinct t) from unnest(v_tables) t) then
    raise exception 'The purge inventory contains a duplicate.';
  end if;

  -- It is purged before every table it points at.
  if array_position(v_tables, 'rental_damage_assessments')
     > array_position(v_tables, 'rental_proposed_charges') then
    raise exception 'A damage assessment would outlive the proposal it points at.';
  end if;
  if array_position(v_tables, 'rental_damage_assessments')
     > array_position(v_tables, 'incidents') then
    raise exception 'A damage assessment would outlive the incident it assessed.';
  end if;

  -- Nothing was granted to anon, and nothing is writable from a client.
  if has_table_privilege('anon', 'public.rental_damage_assessments', 'select') then
    raise exception 'anon can read damage assessments.';
  end if;
  if has_table_privilege('authenticated', 'public.rental_damage_assessments', 'insert')
     or has_table_privilege('authenticated', 'public.rental_damage_assessments', 'update')
     or has_table_privilege('authenticated', 'public.rental_damage_assessments', 'delete') then
    raise exception 'A damage assessment is writable from a client.';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'rental_damage_assessments'
       and c.relrowsecurity
  ) then
    raise exception 'Row level security is not enabled on damage assessments.';
  end if;

  -- The assessment function is still manager-gated and still not public.
  if has_function_privilege('anon', 'public.rental_propose_damage_charge(uuid, uuid, bigint, text)', 'execute') then
    raise exception 'anon can assess damage.';
  end if;
  if has_function_privilege('anon', 'public.rental_damage_assessment_list(uuid)', 'execute') then
    raise exception 'anon can read damage assessments.';
  end if;

  -- The zero-amount guard on proposals is NOT relaxed. The correction is that
  -- no zero-amount proposal is attempted, not that one is now allowed.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.rental_proposed_charges'::regclass
       and conname = 'rental_proposed_charges_amount_check'
  ) then
    raise exception 'The proposal amount guard was removed.';
  end if;
end;
$assertions$;
