-- =============================================================================
-- WP5 — a deduction is bounded by the charge it names, and a charge carrying
-- one cannot be reversed out from under it
--
-- WHAT THIS IS NOT
--
-- This is not per-charge payment allocation. Pevvy still cannot say how much of
-- an ordinary card payment settled which line, and building that is WP7. What
-- it CAN say, exactly, is how much DEPOSIT money has been applied to a given
-- line, because every deduction records settles_line_item_id at the moment it
-- is made.
--
-- So the limit below is specific and honest: a deposit deduction cannot exceed
-- the charge's remaining DEDUCTIBLE value -- its amount less the deposit
-- deductions already effective against it. It says nothing about what the
-- customer has otherwise paid toward that line, and it must not be read as
-- though it did.
--
-- THE REVERSE DEPENDENCY
--
-- A charge that has had deposit money applied to it cannot simply be reversed.
-- Doing so would leave the deduction pointing at a line that is owed nothing,
-- with the held deposit already reduced -- money off the deposit settling a
-- charge that no longer exists. The required sequence is the other way round:
-- reverse the deduction first, which restores the held deposit and reopens the
-- balance, then reverse the charge.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. How much deposit money is effective against one charge
-- -----------------------------------------------------------------------------

create or replace function app.deposit_applied_to_line(p_line_item_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_minor), 0)::bigint
    from public.payments p
   where p.settles_line_item_id = p_line_item_id
     and p.purpose = 'deposit'
     and p.direction = 'outbound'
     and p.deposit_transfer_id is not null
     and p.voided_at is null;
$$;

comment on function app.deposit_applied_to_line(uuid) is
  'Deposit money currently applied to one charge line, counting only the outbound leg of non-reversed deductions. This is a deposit figure, NOT a statement about how ordinary payments were allocated.';

revoke all on function app.deposit_applied_to_line(uuid) from public, anon;
grant execute on function app.deposit_applied_to_line(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. The per-charge ceiling, added to the deduction
-- -----------------------------------------------------------------------------

do $add_limit$
declare
  v_definition text;
  v_anchor     text :=
    '  -- Held to the rental''s outstanding balance, because per-charge allocation';
  v_guard      text;
begin
  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_apply_deposit';

  if v_definition is null then
    raise exception 'Charge ceiling: public.rental_apply_deposit does not exist.';
  end if;

  v_guard :=
    '  -- The charge''s own remaining deductible value. Recomputed under the' || E'\n' ||
    '  -- rental lock taken above, so two deductions against the same charge' || E'\n' ||
    '  -- cannot both see the full amount.' || E'\n' ||
    '  v_line_applied := app.deposit_applied_to_line(v_line.id);' || E'\n' ||
    '  if p_amount_minor > greatest(v_line.amount_minor - v_line_applied, 0) then' || E'\n' ||
    '    raise exception' || E'\n' ||
    '      ''Only % of that charge is left to settle from the deposit.'',' || E'\n' ||
    '      greatest(v_line.amount_minor - v_line_applied, 0)' || E'\n' ||
    '      using errcode = ''23514'',' || E'\n' ||
    '            hint = ''Deposit money already applied to this charge does not count twice.'';' || E'\n' ||
    '  end if;' || E'\n' || E'\n';

  if position(v_anchor in v_definition) = 0 then
    raise exception 'Charge ceiling: the outstanding-balance comment is not where expected.';
  end if;

  -- Declare the working variable alongside the others.
  v_definition := replace(
    v_definition,
    '  v_actor    uuid := (select auth.uid());',
    '  v_actor    uuid := (select auth.uid());' || E'\n' ||
    '  v_line_applied bigint;');

  v_definition := replace(v_definition, v_anchor, v_guard || v_anchor);

  execute v_definition;
end;
$add_limit$;

do $verify_limit$
declare
  v_definition text;
begin
  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_apply_deposit';

  if position('deposit_applied_to_line' in v_definition) = 0 then
    raise exception 'Charge ceiling: public.rental_apply_deposit came out without it.';
  end if;
end;
$verify_limit$;

-- -----------------------------------------------------------------------------
-- 3. A charge carrying a deduction cannot be reversed
--
-- The message names the sequence rather than just refusing, because an
-- operator who is told "no" and not told "do this first" will look for another
-- way round.
-- -----------------------------------------------------------------------------

create or replace function app.guard_charge_reversal_deposit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_applied bigint;
begin
  if new.reverses_line_item_id is null then
    return new;
  end if;

  v_applied := app.deposit_applied_to_line(new.reverses_line_item_id);

  if v_applied > 0 then
    raise exception
      'Deposit money of % has been applied to that charge, so it cannot be reversed yet.',
      v_applied
      using errcode = '23514',
            hint = 'Reverse the deposit deduction first, which puts the money back on the deposit, then reverse the charge.';
  end if;

  return new;
end;
$$;

comment on function app.guard_charge_reversal_deposit() is
  'Refuses reversing a charge that still carries an effective deposit deduction. Reversing it would leave deposit money spent on a charge that no longer exists.';

revoke all on function app.guard_charge_reversal_deposit() from public, anon, authenticated;

drop trigger if exists rental_line_items_guard_deposit_reversal on public.rental_line_items;
create trigger rental_line_items_guard_deposit_reversal
  before insert on public.rental_line_items
  for each row
  execute function app.guard_charge_reversal_deposit();
