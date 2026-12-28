-- =============================================================================
-- Proposed charges: what the policy calculates, before anybody agrees to it
-- =============================================================================
--
-- THE DECISION THIS IMPLEMENTS. Pevvy calculates a proposed charge where the
-- agreed policy and the recorded measurements support one, and a member of
-- staff confirms it before anything is posted. Distance is the single
-- exception and keeps posting automatically, because an odometer reading is
-- objective and the engine that does it already exists and is already trusted.
--
-- WHY A PROPOSAL IS NOT A CHARGE. `rental_line_items` is the financial ledger:
-- a row there is on the contract, in the invoice total and in the customer's
-- balance. A fuel gauge read at 3/8 and a return eleven minutes after the
-- agreed hour are observations, not obligations. Putting them straight into
-- the ledger would make the desk's job removing charges rather than agreeing
-- them, and a reversal leaves a mark on a contract the customer sees.
--
-- So a proposal lives in its own table, has no effect on any total, and
-- becomes money only by passing through `app.post_taxed_line_item` -- the same
-- path `rental_add_charge` uses, with the same tax treatment, the same
-- currency and the same refusal on a closed rental.
--
-- HOW DOUBLE CHARGING IS PREVENTED, which is the hard part of late returns.
-- Lateness is measured against `rentals.ends_at`, and `rental_extend` MOVES
-- `ends_at` when an extension is authorized -- `original_ends_at` keeps the
-- first one. So the hours an agency has already sold as an extension are not
-- also charged as lateness: the clock the penalty is measured against is the
-- one the customer most recently agreed to. No subtraction, no reconciliation
-- against extension line items, no second source of truth.
--
-- AND A SECOND TIME: one proposal per rental per source, enforced by a unique
-- index rather than by the engine remembering; confirming is refused unless the
-- proposal is still `proposed`; and the posted line item's id is recorded on
-- the proposal, so a charge and the decision that produced it are one object.
-- =============================================================================

create table if not exists public.rental_proposed_charges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rental_id uuid not null references public.rentals(id) on delete cascade,

  -- What produced it. `fuel_service_fee` is separate from `fuel_shortfall`
  -- because refuelling is labour and an agency may waive one and keep the
  -- other.
  source text not null,
  kind public.rental_charge_kind not null,
  status text not null default 'proposed',

  description text not null,
  quantity numeric not null,
  unit_amount_minor bigint not null,
  proposed_amount_minor bigint not null,
  currency public.currency_code not null,
  is_taxable boolean not null,

  -- The measurements the proposal was computed from, so the desk can see why
  -- the number is the number without re-deriving it.
  basis jsonb not null default '{}'::jsonb,

  incident_id uuid references public.incidents(id) on delete set null,

  proposed_at timestamptz not null default now(),
  proposed_by uuid references auth.users(id) on delete set null,

  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decision_reason text,

  posted_amount_minor bigint,
  line_item_id uuid references public.rental_line_items(id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rental_proposed_charges_source_check
    check (source in ('fuel_shortfall', 'fuel_service_fee', 'late_return', 'damage_assessment')),
  constraint rental_proposed_charges_status_check
    check (status in ('proposed', 'confirmed', 'waived')),
  constraint rental_proposed_charges_amount_check
    check (proposed_amount_minor > 0),
  constraint rental_proposed_charges_decision_check
    check (
      (status = 'proposed' and decided_at is null and decided_by is null
        and posted_amount_minor is null and line_item_id is null)
      or (status = 'confirmed' and decided_at is not null
        and posted_amount_minor is not null and line_item_id is not null)
      or (status = 'waived' and decided_at is not null
        and decision_reason is not null and posted_amount_minor is null
        and line_item_id is null)
    ),
  -- A waiver without a reason is an untraceable write-off.
  constraint rental_proposed_charges_waiver_reason_check
    check (status <> 'waived' or length(btrim(coalesce(decision_reason, ''))) > 0),
  -- A damage proposal is always about a specific incident; the others never are.
  constraint rental_proposed_charges_incident_check
    check (
      (source = 'damage_assessment' and incident_id is not null)
      or (source <> 'damage_assessment' and incident_id is null)
    )
);

-- One computed proposal per rental per source. The engine does not have to
-- remember what it has already done, which means it cannot forget.
create unique index if not exists rental_proposed_charges_one_per_source
  on public.rental_proposed_charges (rental_id, source)
  where source <> 'damage_assessment';

-- One assessment per incident. A second assessment of the same damage is a
-- revision of the first, not a second charge.
create unique index if not exists rental_proposed_charges_one_per_incident
  on public.rental_proposed_charges (rental_id, incident_id)
  where source = 'damage_assessment';

create index if not exists rental_proposed_charges_rental_idx
  on public.rental_proposed_charges (rental_id, status);

comment on table public.rental_proposed_charges is
  'A charge the agreed policy calculates and a member of staff has not yet agreed to. It is not money: nothing here reaches a total, an invoice or a balance until it is confirmed, which posts it through the ordinary line-item path.';

alter table public.rental_proposed_charges enable row level security;

drop policy if exists rental_proposed_charges_select on public.rental_proposed_charges;
create policy rental_proposed_charges_select
  on public.rental_proposed_charges for select
  to authenticated
  using (app.is_org_member(organization_id));

-- No INSERT, UPDATE or DELETE policy, and no grant below for them. Every write
-- goes through a function that checks the role, the billing state and the
-- rental's lifecycle. A proposal a client could edit would be a charge a client
-- could invent.
revoke all on public.rental_proposed_charges from anon, authenticated;
grant select on public.rental_proposed_charges to authenticated;

drop trigger if exists rental_proposed_charges_set_updated_at on public.rental_proposed_charges;
create trigger rental_proposed_charges_set_updated_at
  before update on public.rental_proposed_charges
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 1. Fuel.
--
--    Expected level, less what came back, less the tolerance, priced per point.
--    A missing reading on either side produces nothing at all: a charge nobody
--    can substantiate is worse than no charge.
-- -----------------------------------------------------------------------------

create or replace function app.propose_fuel_charges(p_rental public.rentals)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_terms jsonb := coalesce(p_rental.rental_policy_terms -> 'fuel', '{}'::jsonb);
  v_expected integer;
  v_shortfall integer;
  v_chargeable integer;
  v_rate bigint;
  v_fee bigint;
  v_taxable boolean;
  v_made integer := 0;
begin
  if coalesce(v_terms ->> 'method', 'not_configured') <> 'per_percentage_point' then
    return 0;
  end if;
  if p_rental.return_fuel_percent is null then
    return 0;
  end if;

  if coalesce(v_terms ->> 'return_rule', 'full_to_full') = 'same_as_pickup' then
    v_expected := p_rental.pickup_fuel_percent;
  else
    v_expected := 100;
  end if;
  if v_expected is null then
    return 0;
  end if;

  v_shortfall := v_expected - p_rental.return_fuel_percent;
  v_chargeable := greatest(0, v_shortfall - coalesce((v_terms ->> 'tolerance_percent')::integer, 0));
  if v_chargeable <= 0 then
    return 0;
  end if;

  v_rate := coalesce((v_terms ->> 'per_percent_minor')::bigint, 0);
  v_taxable := coalesce((v_terms ->> 'taxable')::boolean, true);

  -- A rate of zero is a configured decision not to charge, not a zero-value
  -- line to be agreed.
  if v_rate > 0 then
    insert into public.rental_proposed_charges (
      organization_id, rental_id, source, kind, description,
      quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable, basis
    ) values (
      p_rental.organization_id, p_rental.id, 'fuel_shortfall', 'fuel',
      'Fuel returned ' || v_chargeable || ' percentage points below the agreed level',
      v_chargeable, v_rate, v_chargeable::bigint * v_rate, p_rental.currency, v_taxable,
      jsonb_build_object(
        'return_rule', v_terms ->> 'return_rule',
        'expected_percent', v_expected,
        'pickup_percent', p_rental.pickup_fuel_percent,
        'return_percent', p_rental.return_fuel_percent,
        'shortfall_percent', v_shortfall,
        'tolerance_percent', coalesce((v_terms ->> 'tolerance_percent')::integer, 0),
        'chargeable_percent', v_chargeable,
        'per_percent_minor', v_rate
      )
    )
    on conflict do nothing;
    v_made := v_made + 1;

    -- The service fee rides on there being a shortfall to service. An agency
    -- that charges a refuelling fee for a vehicle returned full is not
    -- refuelling anything.
    v_fee := coalesce((v_terms ->> 'service_fee_minor')::bigint, 0);
    if v_fee > 0 then
      insert into public.rental_proposed_charges (
        organization_id, rental_id, source, kind, description,
        quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable, basis
      ) values (
        p_rental.organization_id, p_rental.id, 'fuel_service_fee', 'fuel',
        'Refuelling service', 1, v_fee, v_fee, p_rental.currency, v_taxable,
        jsonb_build_object('service_fee_minor', v_fee, 'chargeable_percent', v_chargeable)
      )
      on conflict do nothing;
      v_made := v_made + 1;
    end if;
  end if;

  return v_made;
end;
$fn$;

comment on function app.propose_fuel_charges(public.rentals) is
  'Proposes a fuel shortfall charge, and a refuelling service fee where one is configured and there is a shortfall to service. Produces nothing when either reading is missing: percentages are all this schema records and a charge nobody can substantiate is worse than no charge.';

revoke all on function app.propose_fuel_charges(public.rentals) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Late return.
--
--    Measured against `ends_at`, which an authorized extension has already
--    moved. That is the whole of the double-charging prevention and it is why
--    there is no arithmetic here that looks at extension line items.
-- -----------------------------------------------------------------------------

create or replace function app.propose_late_return_charge(p_rental public.rentals)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_terms jsonb := coalesce(p_rental.rental_policy_terms -> 'late_return', '{}'::jsonb);
  v_method text := coalesce(v_terms ->> 'method', 'not_configured');
  v_grace integer := coalesce((v_terms ->> 'grace_minutes')::integer, 0);
  v_hourly bigint := coalesce((v_terms ->> 'hourly_minor')::bigint, 0);
  v_daily bigint := coalesce((v_terms ->> 'daily_minor')::bigint, 0);
  v_cap bigint := nullif(v_terms ->> 'cap_minor', '')::bigint;
  v_late integer;
  v_chargeable integer;
  v_full_days integer;
  v_rem_hours integer;
  v_hours integer;
  v_days integer;
  v_amount bigint := 0;
  v_qty numeric;
  v_unit bigint;
  v_desc text;
begin
  if v_method = 'not_configured' then
    return 0;
  end if;
  if p_rental.returned_at is null or p_rental.ends_at is null then
    return 0;
  end if;

  v_late := floor(extract(epoch from (p_rental.returned_at - p_rental.ends_at)) / 60)::integer;
  if v_late <= v_grace then
    return 0;
  end if;
  v_chargeable := v_late - v_grace;

  if v_method = 'hourly' then
    v_hours := ceil(v_chargeable::numeric / 60)::integer;
    v_amount := v_hours::bigint * v_hourly;
    v_qty := v_hours; v_unit := v_hourly;
    v_desc := 'Returned late: ' || v_hours || ' hour' || case when v_hours = 1 then '' else 's' end || ' beyond the agreed return';
  elsif v_method = 'daily' then
    v_days := ceil(v_chargeable::numeric / 1440)::integer;
    v_amount := v_days::bigint * v_daily;
    v_qty := v_days; v_unit := v_daily;
    v_desc := 'Returned late: ' || v_days || ' day' || case when v_days = 1 then '' else 's' end || ' beyond the agreed return';
  else
    -- hourly_then_daily. Whole extra days at the daily rate; the remainder
    -- hourly, but never more than one more day -- an agency charging by the
    -- hour does not want hour 23 to cost more than a day.
    v_full_days := floor(v_chargeable::numeric / 1440)::integer;
    v_rem_hours := ceil((v_chargeable - v_full_days * 1440)::numeric / 60)::integer;
    v_amount := v_full_days::bigint * v_daily + least(v_rem_hours::bigint * v_hourly, v_daily);
    v_qty := 1; v_unit := v_amount;
    v_desc := 'Returned late: ' || v_full_days || ' day' || case when v_full_days = 1 then '' else 's' end
              || ' and ' || v_rem_hours || ' hour' || case when v_rem_hours = 1 then '' else 's' end
              || ' beyond the agreed return';
  end if;

  if v_cap is not null and v_amount > v_cap then
    v_amount := v_cap;
    v_qty := 1; v_unit := v_cap;
    v_desc := v_desc || ', capped';
  end if;

  if v_amount <= 0 then
    return 0;
  end if;

  insert into public.rental_proposed_charges (
    organization_id, rental_id, source, kind, description,
    quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable, basis
  ) values (
    p_rental.organization_id, p_rental.id, 'late_return', 'late_return', v_desc,
    v_qty, v_unit, v_amount, p_rental.currency,
    coalesce((v_terms ->> 'taxable')::boolean, true),
    jsonb_build_object(
      'method', v_method,
      'agreed_return_at', p_rental.ends_at,
      'original_return_at', p_rental.original_ends_at,
      'extension_count', p_rental.extension_count,
      'returned_at', p_rental.returned_at,
      'late_minutes', v_late,
      'grace_minutes', v_grace,
      'chargeable_minutes', v_chargeable,
      'hourly_minor', v_hourly,
      'daily_minor', v_daily,
      'cap_minor', v_cap
    )
  )
  on conflict do nothing;

  return 1;
end;
$fn$;

comment on function app.propose_late_return_charge(public.rentals) is
  'Proposes a late-return charge measured against rentals.ends_at, which an authorized extension has already moved. Hours an agency has sold as an extension are therefore never also charged as lateness.';

revoke all on function app.propose_late_return_charge(public.rentals) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. The transition that computes them. One, and only on a return.
-- -----------------------------------------------------------------------------

create or replace function app.propose_return_charges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.returned_at is null or old.returned_at is not null then
    return null;
  end if;
  -- A rental created before structured policies existed has no snapshot, and
  -- an agency that has configured nothing has an inert one. Both produce
  -- nothing, which is what "financially neutral until configured" means in
  -- practice.
  if new.rental_policy_terms is null then
    return null;
  end if;

  perform app.propose_fuel_charges(new);
  perform app.propose_late_return_charge(new);
  return null;
end;
$fn$;

comment on function app.propose_return_charges() is
  'Computes the proposals a return makes possible, once, on the transition that records it. Damage is deliberately absent: it needs an authorized assessment of a specific vehicle, not a calculation.';

revoke all on function app.propose_return_charges() from public, anon, authenticated;

drop trigger if exists rentals_propose_return_charges on public.rentals;
create trigger rentals_propose_return_charges
  after update of returned_at on public.rentals
  for each row execute function app.propose_return_charges();

-- -----------------------------------------------------------------------------
-- 4. Reading them.
-- -----------------------------------------------------------------------------

create or replace function public.rental_proposed_charges_list(p_rental_id uuid)
returns setof public.rental_proposed_charges
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select p.* from public.rental_proposed_charges p
   join public.rentals r on r.id = p.rental_id
   where p.rental_id = p_rental_id and app.is_org_member(r.organization_id)
   order by p.source, p.proposed_at;
$fn$;

comment on function public.rental_proposed_charges_list(uuid) is
  'Every proposal on a rental, decided or not, so the desk can see what was charged, what was waived and why.';

revoke all on function public.rental_proposed_charges_list(uuid) from public, anon;
grant execute on function public.rental_proposed_charges_list(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Confirming one. This is where a proposal becomes money.
-- -----------------------------------------------------------------------------

create or replace function public.rental_proposed_charge_confirm(
  p_proposal_id uuid,
  p_amount_minor bigint default null,
  p_reason text default null,
  p_tax_ids uuid[] default null
)
returns public.rental_proposed_charges
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_proposal public.rental_proposed_charges;
  v_rental public.rentals;
  v_line public.rental_line_items;
  v_amount bigint;
  v_tax_ids uuid[];
  v_qty numeric;
  v_unit bigint;
begin
  select * into v_proposal from public.rental_proposed_charges
   where id = p_proposal_id for update;
  if v_proposal.id is null
     or not app.is_org_member(v_proposal.organization_id)
     or not app.has_min_role(v_proposal.organization_id, 'staff'::public.org_role) then
    raise exception 'Proposed charge not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_proposal.organization_id);

  if v_proposal.status <> 'proposed' then
    raise exception 'This charge was already %. It cannot be decided twice.', v_proposal.status
      using errcode = '23514',
            hint = 'Reverse the posted charge instead, which leaves both the charge and its reversal on the contract.';
  end if;

  select * into v_rental from public.rentals where id = v_proposal.rental_id for update;
  if v_rental.status in ('completed', 'cancelled') then
    raise exception 'This rental is closed; post no more charges.' using errcode = '42501';
  end if;

  v_amount := coalesce(p_amount_minor, v_proposal.proposed_amount_minor);
  if v_amount <= 0 then
    raise exception 'A charge of nothing is a waiver. Waive it, and say why.'
      using errcode = '23514';
  end if;

  -- An adjustment is a different number from the one the policy produced, and
  -- the reason it differs is the only record of why.
  if v_amount <> v_proposal.proposed_amount_minor
     and length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why this differs from the % the policy calculated.',
      v_proposal.proposed_amount_minor
      using errcode = '23514';
  end if;

  -- Null means "the taxes this rental already carries"; an empty array means
  -- "no tax", deliberately. They are different answers and the caller gets to
  -- give either.
  v_tax_ids := coalesce(p_tax_ids, v_rental.tax_default_ids, '{}'::uuid[]);

  if v_amount = v_proposal.proposed_amount_minor then
    v_qty := v_proposal.quantity;
    v_unit := v_proposal.unit_amount_minor;
  else
    -- An adjusted charge is one agreed amount, not a re-derived quantity at a
    -- rate nobody agreed to.
    v_qty := 1;
    v_unit := v_amount;
  end if;

  v_line := app.post_taxed_line_item(
    v_proposal.organization_id, v_proposal.rental_id, v_proposal.kind, null,
    v_proposal.description, v_qty, v_unit, v_amount,
    v_proposal.currency, v_proposal.is_taxable, 120, v_tax_ids
  );

  update public.rental_proposed_charges set
    status = 'confirmed',
    decided_at = now(),
    decided_by = (select auth.uid()),
    decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
    posted_amount_minor = v_amount,
    line_item_id = v_line.id
  where id = p_proposal_id
  returning * into v_proposal;

  return v_proposal;
end;
$fn$;

comment on function public.rental_proposed_charge_confirm(uuid, bigint, text, uuid[]) is
  'Posts a proposed charge through the ordinary taxed line-item path, at the proposed amount or at an adjusted one with a reason. Refused once the proposal has been decided, so a charge cannot be posted twice.';

revoke all on function public.rental_proposed_charge_confirm(uuid, bigint, text, uuid[]) from public, anon;
grant execute on function public.rental_proposed_charge_confirm(uuid, bigint, text, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Waiving one. Always with a reason.
-- -----------------------------------------------------------------------------

create or replace function public.rental_proposed_charge_waive(
  p_proposal_id uuid,
  p_reason text
)
returns public.rental_proposed_charges
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_proposal public.rental_proposed_charges;
begin
  select * into v_proposal from public.rental_proposed_charges
   where id = p_proposal_id for update;
  if v_proposal.id is null
     or not app.is_org_member(v_proposal.organization_id)
     or not app.has_min_role(v_proposal.organization_id, 'staff'::public.org_role) then
    raise exception 'Proposed charge not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_proposal.organization_id);

  if v_proposal.status <> 'proposed' then
    raise exception 'This charge was already %. It cannot be decided twice.', v_proposal.status
      using errcode = '23514';
  end if;

  if length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why this charge is being waived.'
      using errcode = '23514',
            hint = 'A waiver without a reason is a write-off nobody can account for later.';
  end if;

  update public.rental_proposed_charges set
    status = 'waived',
    decided_at = now(),
    decided_by = (select auth.uid()),
    decision_reason = btrim(p_reason)
  where id = p_proposal_id
  returning * into v_proposal;

  return v_proposal;
end;
$fn$;

comment on function public.rental_proposed_charge_waive(uuid, text) is
  'Closes a proposal without charging, recording who waived it and why. The reason is required and is not optional anywhere in the product.';

revoke all on function public.rental_proposed_charge_waive(uuid, text) from public, anon;
grant execute on function public.rental_proposed_charge_waive(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Damage. An assessment, not a calculation.
--
--    Nothing here turns a reported incident into a proposal by itself. A
--    manager states an assessed amount for a specific incident, and that
--    becomes a proposal that still has to be confirmed. Two people can be
--    involved and the record says which did what.
--
--    The protection excess is a CEILING on what the customer owes when they
--    accepted cover, never an amount owed. An assessment above the excess is
--    capped and says so; an assessment below it is charged at the assessment.
-- -----------------------------------------------------------------------------

create or replace function public.rental_propose_damage_charge(
  p_rental_id uuid,
  p_incident_id uuid,
  p_assessed_amount_minor bigint,
  p_assessment_notes text
)
returns public.rental_proposed_charges
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
  v_incident public.incidents;
  v_terms jsonb;
  v_excess bigint;
  v_amount bigint;
  v_capped boolean := false;
  v_proposal public.rental_proposed_charges;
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

  v_amount := p_assessed_amount_minor;

  -- An accepted protection package caps the customer's exposure, if the agency
  -- says it does. The excess is never itself the amount owed: an assessment of
  -- 40 against an excess of 100 is charged at 40.
  if coalesce((v_terms ->> 'excess_caps_liability')::boolean, true)
     and v_rental.protection_decision = 'accepted' then
    v_excess := nullif(v_rental.protection_terms ->> 'customer_excess_minor', '')::bigint;
    if v_excess is not null and v_amount > v_excess then
      v_amount := v_excess;
      v_capped := true;
    end if;
  end if;

  insert into public.rental_proposed_charges (
    organization_id, rental_id, source, kind, description,
    quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable,
    incident_id, proposed_by, basis
  ) values (
    v_rental.organization_id, p_rental_id, 'damage_assessment', 'damage',
    case when v_capped
      then 'Damage, limited to the protection excess'
      else 'Damage, as assessed' end,
    1, v_amount, v_amount, v_rental.currency,
    coalesce((v_terms ->> 'taxable')::boolean, true),
    p_incident_id, (select auth.uid()),
    jsonb_build_object(
      'incident_id', p_incident_id,
      'assessed_amount_minor', p_assessed_amount_minor,
      'assessment_notes', btrim(p_assessment_notes),
      'protection_decision', v_rental.protection_decision,
      'excess_minor', v_excess,
      'capped_at_excess', v_capped
    )
  )
  returning * into v_proposal;

  return v_proposal;
end;
$fn$;

comment on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) is
  'An authorized damage assessment, by a manager, against a specific incident. It produces a proposal that still has to be confirmed before it is money. A reported incident never becomes a charge on its own, and a protection excess is a ceiling rather than an amount owed.';

revoke all on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.rental_propose_damage_charge(uuid, uuid, bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Purge. A proposal is tenant-owned and goes with the rental.
--
--    The WHOLE list is restated, in the order 20270123100000 left it, with one
--    entry added. It has to be the whole list: the function returns an array
--    and there is no way to append to it from here, so a partial restatement
--    silently drops every table it leaves out. An earlier draft of this
--    migration did exactly that -- rebuilt the array from a fragment of the
--    previous definition and lost 46 tables -- and the account-closure suite
--    caught it by comparing the list against the schema, which is precisely
--    the check that exists because this function is easy to get wrong.
--
--    `rental_proposed_charges` references both `rentals` and
--    `rental_line_items`, so it goes before both.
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
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 9. The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_tables text[];
  v_parent text;
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'rental_proposed_charges'
       and c.relrowsecurity
  ) then
    raise exception 'Proposed charges are not protected by row level security.';
  end if;

  -- A client may read its own agency's proposals and may not write one.
  if not has_table_privilege('authenticated', 'public.rental_proposed_charges', 'SELECT') then
    raise exception 'Staff cannot read the proposals they are meant to decide.';
  end if;
  if has_table_privilege('authenticated', 'public.rental_proposed_charges', 'INSERT')
     or has_table_privilege('authenticated', 'public.rental_proposed_charges', 'UPDATE')
     or has_table_privilege('authenticated', 'public.rental_proposed_charges', 'DELETE') then
    raise exception 'A client can write a proposed charge directly.';
  end if;
  if has_table_privilege('anon', 'public.rental_proposed_charges', 'SELECT') then
    raise exception 'Proposed charges are readable by anon.';
  end if;

  -- The computation functions are not a client surface.
  if has_function_privilege('authenticated', 'app.propose_fuel_charges(public.rentals)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.propose_late_return_charge(public.rentals)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.propose_return_charges()', 'EXECUTE')
     or has_function_privilege('anon', 'app.propose_return_charges()', 'EXECUTE') then
    raise exception 'A proposal computation function became client-callable.';
  end if;

  -- The distance engine still posts distance, and this release did not take
  -- that over.
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'rentals' and t.tgname = 'rentals_post_distance_charge'
       and not t.tgisinternal
  ) then
    raise exception 'The automatic distance charge trigger is gone.';
  end if;
  if exists (
    select 1 from public.rental_proposed_charges where kind = 'distance'
  ) then
    raise exception 'Distance is being proposed rather than posted.';
  end if;

  -- Nothing was proposed by this migration. The engine runs on a return, and
  -- no return happens while a migration is applying.
  if exists (select 1 from public.rental_proposed_charges) then
    raise exception 'This migration created a proposed charge.';
  end if;

  -- And nothing became a charge.
  if exists (
    select 1 from public.rental_line_items
     where kind in ('fuel', 'late_return', 'damage')
       and created_at > now() - interval '1 minute'
  ) then
    raise exception 'This migration posted a financial line item.';
  end if;

  -- The purge list must still name every table it named before, plus the new
  -- one, and must still remove a child before its parents. Restating an array
  -- is how tables get silently dropped from it, so this is checked here rather
  -- than only by the account-closure suite.
  v_tables := app.organization_purge_tables();
  if array_length(v_tables, 1) <> 64 then
    raise exception 'The purge list is % entries; 64 were expected.', array_length(v_tables, 1);
  end if;
  if not ('rental_proposed_charges' = any(v_tables)) then
    raise exception 'Proposed charges are not removed by the agency purge.';
  end if;
  foreach v_parent in array array['rentals', 'rental_line_items', 'incidents'] loop
    if array_position(v_tables, 'rental_proposed_charges') > array_position(v_tables, v_parent) then
      raise exception 'The purge order removes % before the proposals that reference it.', v_parent;
    end if;
  end loop;
end
$assertions$;
