-- =============================================================================
-- Damage assessment: the record exists, and now it can be read back
-- =============================================================================
--
-- THE DEFECT THIS CORRECTS. Owner UAT, RNT-2026-00065 / INC-2026-00003.
-- A $350 assessment against an agreed excess of $0.00 was submitted and then
-- could not be found anywhere: not on the rental overview, not in the charges
-- from the return, not in the rental financials, not on the incident.
--
-- THE ROOT CAUSE IS NOT IN THIS LAYER, AND IT IS NOT A WRITE FAILURE.
-- 20270206100000 records the assessment correctly and `fetchDamageAssessments`
-- in `src/features/rentals/api.ts` reads it correctly. NOTHING CALLED THAT
-- FUNCTION. The read path was written, typed, covered by database tests and
-- then never wired to a screen, so a zero-liability assessment -- which by
-- design raises no proposal and therefore appears in no charge review -- had
-- no surface anywhere in the application. The correction is overwhelmingly in
-- the frontend, and it is recorded there.
--
-- WHAT IS MISSING AT THIS LAYER is narrower: `rental_damage_assessment_list`
-- returns the incident's REFERENCE but not its DESCRIPTION, and returns the
-- proposal's ID but not its STATUS. The acceptance surface has to show
-- "Scratch on rear passenger door" beside INC-2026-00003, and has to say
-- whether a charge an assessment raised is still awaiting confirmation,
-- confirmed or waived. Both are one join away and neither is derivable in the
-- browser from what the function returns today.
--
-- WHAT DELIBERATELY DOES NOT CHANGE.
--
--   * `rental_damage_assessments` is untouched. No column is added, no
--     constraint is relaxed, and no row is rewritten. Assessments already
--     recorded -- including the owner's, if it is there -- are read by the new
--     signature exactly as they stand.
--   * No zero-value financial line is invented to make an assessment visible.
--     `rental_proposed_charges_amount_check (proposed_amount_minor > 0)`
--     stays, and is asserted below.
--   * `rental_propose_damage_charge` is NOT redefined. The write path is
--     correct; touching it would move an authorization surface this
--     correction has no mandate to move.
--   * The function stays SECURITY DEFINER, member-gated and ungranted to anon,
--     exactly as 20270206100000 left it.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- The return type gains two columns, so the old signature is dropped rather
-- than replaced. This drops a function this migration did not write; it does
-- not edit the applied migration that created it.
drop function if exists public.rental_damage_assessment_list(uuid);

create or replace function public.rental_damage_assessment_list(p_rental_id uuid)
returns table (
  id uuid,
  incident_id uuid,
  incident_reference text,
  incident_description text,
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
  proposed_charge_status text,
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
    i.description,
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
    -- NULL where the assessment raised no charge. That is an outcome, not a
    -- missing value, and the screen says so in words rather than leaving a
    -- blank where a status would go.
    pc.status,
    a.currency
  from public.rental_damage_assessments a
  join public.incidents i on i.id = a.incident_id
  left join public.rental_proposed_charges pc on pc.id = a.proposed_charge_id
  left join lateral (
    select coalesce(nullif(btrim(pr.full_name), ''), pr.email) as name
      from public.profiles pr where pr.id = a.assessed_by
  ) actor on true
  where a.rental_id = p_rental_id
  order by a.assessed_at desc;
end;
$fn$;

comment on function public.rental_damage_assessment_list(uuid) is
  'Every damage assessment on one rental, including those covered in full by protection and therefore carrying no charge: the assessed figure, the incident assessed and its description, the protection terms it was decided under, the split between customer and cover, who assessed it, and the status of the charge it raised where it raised one. Read-only, member-gated, and the one authoritative source both the rental overview and the incident detail read.';

revoke all on function public.rental_damage_assessment_list(uuid) from public, anon;
grant execute on function public.rental_damage_assessment_list(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- The boundaries, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
begin
  if has_function_privilege('anon', 'public.rental_damage_assessment_list(uuid)', 'execute') then
    raise exception 'anon can read damage assessments.';
  end if;
  if not has_function_privilege('authenticated', 'public.rental_damage_assessment_list(uuid)', 'execute') then
    raise exception 'A signed-in member cannot read damage assessments.';
  end if;

  -- The assessment table is still not writable from a client, and still not
  -- readable by anon. Restated here because this migration is the one that
  -- makes assessments visible, and visibility is where a grant slips.
  if has_table_privilege('anon', 'public.rental_damage_assessments', 'select') then
    raise exception 'anon can read damage assessments.';
  end if;
  if has_table_privilege('authenticated', 'public.rental_damage_assessments', 'insert')
     or has_table_privilege('authenticated', 'public.rental_damage_assessments', 'update')
     or has_table_privilege('authenticated', 'public.rental_damage_assessments', 'delete') then
    raise exception 'A damage assessment is writable from a client.';
  end if;

  -- No zero-value charge was invented to make assessments visible.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.rental_proposed_charges'::regclass
       and conname = 'rental_proposed_charges_amount_check'
  ) then
    raise exception 'The proposal amount guard was removed.';
  end if;

  -- One assessment per incident per rental is still enforced by the database
  -- and not merely by the screen that now hides the button.
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'rental_damage_assessments_one_per_incident'
  ) then
    raise exception 'The one-assessment-per-incident guard was removed.';
  end if;
end;
$assertions$;
