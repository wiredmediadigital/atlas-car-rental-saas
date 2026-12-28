-- =============================================================================
-- Completing a rental does not throw away the charges nobody decided
-- =============================================================================
--
-- `20270127100000` made the return compute proposals. Nothing yet stopped a
-- rental being completed while they sat there, and a completed rental is
-- closed to charges: `rental_proposed_charge_confirm` refuses a rental whose
-- status is `completed`. So an undecided proposal on a completed rental is
-- unreachable money -- the agency's, the customer's, or neither, and nobody
-- can tell which afterwards.
--
-- The rule is therefore: a proposal is charged, or it is waived with a reason.
-- "Forgotten" is not a third state, and completion is where that is enforced.
--
-- WHY A TRIGGER AND NOT A LINE IN `rental_complete`. That function's body is
-- not written in any migration any more: `20261128100000` rewrote it in place
-- out of `pg_get_functiondef`, inserting the membership, role and billing
-- guards after the row lock. Restating it here would mean reproducing that
-- rewrite's output by hand and silently losing whatever it inserted. A trigger
-- on the transition is independent of the function's shape, and it also covers
-- every other way a rental could reach `completed` -- which is the point: this
-- is a financial invariant, not a button's behaviour.
--
-- IT DOES NOT BLOCK THE RETURN. Recording that the vehicle is back is a
-- physical fact and has never waited for money; `rental_check_in` is
-- untouched. This guards only the financial close.
-- =============================================================================

create or replace function app.guard_rental_completion_proposals()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_pending integer;
begin
  if new.status is not distinct from old.status or new.status <> 'completed' then
    return new;
  end if;

  select count(*) into v_pending
    from public.rental_proposed_charges p
   where p.rental_id = new.id and p.status = 'proposed';

  if v_pending > 0 then
    raise exception
      '% charge% proposed by the agreed policy % still undecided on this rental.',
      v_pending,
      case when v_pending = 1 then '' else 's' end,
      case when v_pending = 1 then 'is' else 'are' end
      using errcode = '23514',
            hint = 'Confirm each one, adjust it with a reason, or waive it with a reason. A completed rental takes no further charges, so an undecided proposal would simply be lost.';
  end if;

  return new;
end;
$fn$;

comment on function app.guard_rental_completion_proposals() is
  'Refuses to complete a rental while the agreed policy has proposed charges nobody has decided. A completed rental accepts no charges, so completing over a proposal discards it silently.';

revoke all on function app.guard_rental_completion_proposals() from public, anon, authenticated;

drop trigger if exists rentals_guard_completion_proposals on public.rentals;
create trigger rentals_guard_completion_proposals
  before update of status on public.rentals
  for each row execute function app.guard_rental_completion_proposals();

-- -----------------------------------------------------------------------------
-- The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_def text;
begin
  if not exists (
    select 1 from pg_trigger t
     where t.tgrelid = 'public.rentals'::regclass
       and t.tgname = 'rentals_guard_completion_proposals'
       and not t.tgisinternal
  ) then
    raise exception 'The completion guard is not installed on public.rentals.';
  end if;

  -- It must not be security definer: it runs inside whatever call is updating
  -- the rental and has no need of privileges of its own.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.proname = 'guard_rental_completion_proposals'
       and p.prosecdef
  ) then
    raise exception 'The completion guard must not be security definer.';
  end if;

  -- And it must not be callable by a browser role.
  if has_function_privilege('authenticated', 'app.guard_rental_completion_proposals()', 'execute')
  then
    raise exception 'The completion guard is client-callable.';
  end if;

  -- `rental_check_in` records a physical return and must not have acquired a
  -- financial precondition from this migration.
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_check_in'
   order by p.oid desc limit 1;
  if v_def is null then
    raise exception 'public.rental_check_in is absent.';
  end if;
  if position('rental_proposed_charges' in v_def) > 0 then
    raise exception 'Recording a return must not depend on the charge review.';
  end if;
end;
$verify$;

-- -----------------------------------------------------------------------------
-- What the desk reads when it closes a rental
--
-- One read, so the figures on the screen cannot disagree with each other, and
-- no tax arithmetic in the browser.
--
-- It returns two kinds of row:
--
--   * `proposal` -- what the agreed policy calculated. Undecided, confirmed
--     (at the proposed amount or an adjusted one) or waived. An undecided
--     proposal's tax is PROJECTED onto the taxes this rental already carries,
--     because the real selection is made when it is confirmed. A confirmed
--     one's tax is read from the snapshots of the line it became, so the
--     screen shows what was actually posted rather than what was estimated.
--
--   * `posted` -- the distance charges the engine posted by itself at the
--     return. They need no decision and are shown so the desk can see what has
--     ALREADY happened to the money; nothing here offers to charge them again.
--
-- Everything else on the contract -- the hire, the extras, a manual charge --
-- stays in the Financials charges panel. This is the return review, not a
-- second ledger.
-- -----------------------------------------------------------------------------

create or replace function public.rental_charge_review(p_rental_id uuid)
returns table (
  entry_id uuid,
  entry_kind text,
  proposal_id uuid,
  line_item_id uuid,
  source text,
  kind public.rental_charge_kind,
  status text,
  description text,
  quantity numeric,
  unit_amount_minor bigint,
  amount_minor bigint,
  tax_minor bigint,
  total_minor bigint,
  currency public.currency_code,
  is_taxable boolean,
  basis jsonb,
  taxes jsonb,
  incident_id uuid,
  occurred_at timestamptz,
  decided_at timestamptz,
  decided_by_name text,
  decision_reason text,
  is_adjusted boolean,
  is_automatic boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if v_rental.id is null or not app.is_org_member(v_rental.organization_id) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;

  return query
  select
    p.id,
    'proposal'::text,
    p.id,
    p.line_item_id,
    p.source,
    p.kind,
    p.status,
    p.description,
    p.quantity,
    p.unit_amount_minor,
    coalesce(p.posted_amount_minor, p.proposed_amount_minor),
    coalesce(tax.tax_minor, 0::bigint),
    coalesce(p.posted_amount_minor, p.proposed_amount_minor) + coalesce(tax.tax_minor, 0::bigint),
    p.currency,
    p.is_taxable,
    p.basis,
    coalesce(tax.taxes, '[]'::jsonb),
    p.incident_id,
    p.proposed_at,
    p.decided_at,
    actor.name,
    p.decision_reason,
    (p.status = 'confirmed' and p.posted_amount_minor is distinct from p.proposed_amount_minor),
    false
  from public.rental_proposed_charges p
  left join lateral (
    select
      coalesce(sum(s.tax_minor), 0)::bigint as tax_minor,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'display_name', s.display_name,
            'rate_ppm', s.rate_ppm,
            'tax_minor', s.tax_minor
          ) order by s.ord
        ),
        '[]'::jsonb
      ) as taxes
    from (
      -- Undecided: projected onto the taxes this rental carries.
      select t.display_name, t.rate_ppm,
             app.tax_component_minor(p.proposed_amount_minor, t.rate_ppm) as tax_minor,
             t.ord
        from app.tax_selection_rows(p.organization_id, v_rental.tax_default_ids)
             with ordinality as t(tax_id, tax_code, display_name, rate_ppm,
                                  registration_identifier, tax_version_id, version, ord)
       where p.status = 'proposed' and p.is_taxable
      union all
      -- Confirmed: what was actually posted, from the line's own snapshots.
      select n.display_name, n.rate_ppm, n.tax_minor, n.component_order::bigint
        from public.rental_line_item_tax_snapshots n
       where n.rental_line_item_id = p.line_item_id
    ) s
  ) tax on true
  left join lateral (
    select coalesce(nullif(btrim(pr.full_name), ''), pr.email) as name
      from public.profiles pr where pr.id = p.decided_by
  ) actor on true
  where p.rental_id = p_rental_id

  union all

  select
    l.id,
    'posted'::text,
    null::uuid,
    l.id,
    case when l.kind = 'distance' then 'distance' else 'other' end,
    l.kind,
    'posted'::text,
    l.description,
    l.quantity,
    l.unit_amount_minor,
    l.amount_minor,
    coalesce(lt.tax_minor, 0::bigint),
    l.amount_minor + coalesce(lt.tax_minor, 0::bigint),
    l.currency,
    l.is_taxable,
    jsonb_build_object(
      'distance_role', l.distance_role,
      'reverses_line_item_id', l.reverses_line_item_id,
      'posted_at', l.created_at
    ),
    coalesce(lt.taxes, '[]'::jsonb),
    null::uuid,
    l.created_at,
    null::timestamptz,
    null::text,
    l.reversal_reason,
    false,
    (l.kind = 'distance')
  from public.rental_line_items l
  left join lateral (
    select
      coalesce(sum(n.tax_minor), 0)::bigint as tax_minor,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'display_name', n.display_name,
            'rate_ppm', n.rate_ppm,
            'tax_minor', n.tax_minor
          ) order by n.component_order
        ),
        '[]'::jsonb
      ) as taxes
    from (
      select n1.display_name, n1.rate_ppm, n1.tax_minor, n1.component_order
        from public.rental_line_item_tax_snapshots n1
       where n1.rental_line_item_id = l.id
      union all
      -- A line posted before charge-level tax existed carries no components of
      -- its own; its tax is the rental's frozen legacy rate, which is exactly
      -- what app.recalculate_rental_totals charges for it. Showing nothing
      -- here would understate what the customer owes on an older rental.
      select coalesce(v_rental.tax_label, 'Tax'),
             (v_rental.tax_rate_bps * 100)::bigint,
             round(l.amount_minor::numeric * v_rental.tax_rate_bps / 10000.0)::bigint,
             0
       where l.is_taxable
         and not l.tax_selection_recorded
         and coalesce(v_rental.tax_rate_bps, 0) > 0
         and not exists (
           select 1 from public.rental_line_item_tax_snapshots n2
            where n2.rental_line_item_id = l.id
         )
    ) n
  ) lt on true
  where l.rental_id = p_rental_id
    -- The distance engine's own postings, whatever role they carry, and
    -- anything else charged from the moment the vehicle came back. A line a
    -- confirmed proposal became is already above and must not appear twice.
    and (
      l.kind = 'distance'
      or (v_rental.returned_at is not null and l.created_at >= v_rental.returned_at)
    )
    and not exists (
      select 1 from public.rental_proposed_charges d where d.line_item_id = l.id
    )

  order by 2, 5, 19;
end;
$fn$;

comment on function public.rental_charge_review(uuid) is
  'Everything the desk decides at a return, in one read: the policy proposals with their tax and their decision, and the distance charges the engine posted by itself. Computes no tax in the browser and offers no way to charge an automatic posting twice.';

revoke all on function public.rental_charge_review(uuid) from public, anon;
grant execute on function public.rental_charge_review(uuid) to authenticated;

do $review_verify$
begin
  if has_function_privilege('anon', 'public.rental_charge_review(uuid)', 'execute') then
    raise exception 'The charge review is readable by anon.';
  end if;
  -- It reads; it must never write.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rental_charge_review'
       and p.provolatile = 'v'
  ) then
    raise exception 'The charge review must be stable, not volatile.';
  end if;
end;
$review_verify$;
