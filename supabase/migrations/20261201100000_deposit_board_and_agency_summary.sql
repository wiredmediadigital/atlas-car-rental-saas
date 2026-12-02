-- =============================================================================
-- WP5 — the deposit book, at agency level
--
-- WHAT OWNER ACCEPTANCE SCENARIO 9 FOUND
--
-- There is no way to see the agency's deposit position. Every figure exists
-- per rental, on the rental's own screen, and nothing adds them up: a manager
-- cannot answer "how much customer money are we holding" without opening every
-- contract one at a time.
--
-- WHY THIS NEEDS THE DATABASE
--
-- public.rental_deposit_overview was built in 20261129100300 and nothing has
-- ever queried it. It is the right idea and the wrong shape for this job: it
-- drops a rental the moment its deposit is finished, so it cannot answer
-- "fully settled" or "no deposit required", and it cannot be joined to the
-- rentals board for filtering, sorting, counting and paging without the
-- frontend re-deriving settlement for itself.
--
-- Re-deriving it in the browser is the one thing that must not happen. The
-- settlement state is a derivation over payment rows with six distinctions in
-- it, and a second implementation of that -- in TypeScript, over a paged
-- subset -- is how a screen ends up telling a manager one number while the
-- books say another.
--
-- So the projection is extended where it is authoritative, and the browser
-- filters and sums what the database already decided.
--
-- WHAT THIS ADDS
--
--   1. public.rental_board_deposits -- the rentals board with every deposit
--      figure beside each contract, so the existing filtering, search, sort,
--      pagination and export paths work on deposits with no new machinery.
--   2. public.organization_deposit_summary -- the agency totals, per currency,
--      across every rental rather than the page on screen.
--
-- Both read app.rental_deposit_position, which stays the single definition of
-- what a deposit is doing. Nothing here recalculates it.
--
-- WHAT THIS DOES NOT DO
--
-- It writes no row, changes no existing view, function, policy or grant, and
-- touches no rental lifecycle rule. public.rental_board is left exactly as it
-- is, so every existing caller is unaffected.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. The rentals board, with the deposit beside each contract
--
-- Built ON TOP of public.rental_board rather than replacing it. The board has
-- a long column list that several screens depend on, and restating it here to
-- append four columns would be a second copy of it to keep in step. Selecting
-- from it means this view inherits every future change to it for free.
--
-- `security_invoker` so the agency's own row level security on public.rentals
-- decides what is visible, exactly as it does for the board itself. A manager
-- of one agency cannot see another's deposits through this.
--
-- The lateral calls a SECURITY DEFINER function once per row, which Postgres
-- cannot inline. That is a deliberate trade: the alternative is restating the
-- settlement derivation inline here, which would be a second copy of the thing
-- this whole migration exists to avoid having two of. The function is three
-- indexed lookups, and an agency with thousands of contracts pays tens of
-- milliseconds for a correct answer.
-- -----------------------------------------------------------------------------

create or replace view public.rental_board_deposits
with (security_invoker = true) as
select
  b.*,
  pos.required_minor        as deposit_required_minor,
  pos.collected_minor       as deposit_collected_minor,
  pos.applied_minor         as deposit_applied_minor,
  pos.refunded_minor        as deposit_refunded_minor,
  pos.outstanding_minor     as deposit_outstanding_minor,
  pos.release_pending_minor as deposit_release_pending_minor,
  pos.available_minor       as deposit_available_minor,
  pos.settlement            as deposit_settlement
from public.rental_board b
cross join lateral app.rental_deposit_position(b.id) pos;

comment on view public.rental_board_deposits is
  'The rentals board with every deposit figure beside each contract, derived by app.rental_deposit_position. Every rental appears, including those whose deposit is finished or never required -- which is what lets the desk filter for a settled deposit as well as an unsettled one. Reads through public.rental_board, so it inherits its columns and its row level security.';

/*
 * REVOKE FROM authenticated TOO, not only anon.
 *
 * Supabase's default privileges grant ALL on a new object in `public` to
 * anon, authenticated and service_role -- and that applies to VIEWS, not just
 * tables. Granting SELECT adds nothing; it is the revoke that takes the other
 * six away. public.rental_deposit_releases shipped without this exact line and
 * carried INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER for
 * authenticated until 20261130100000 removed them.
 */
revoke all on public.rental_board_deposits from anon, authenticated;
grant select on public.rental_board_deposits to authenticated;

-- -----------------------------------------------------------------------------
-- 2. The agency's deposit position, in one row per currency
--
-- PER CURRENCY, and not negotiable. An agency trading in two currencies has
-- two deposit liabilities, and one number adding them together would be a
-- figure that is true of nothing. The caller gets the rows and shows them
-- separately; it never gets a single total it could print by accident.
--
-- Every rental in the agency is counted, not a page of them. That is the whole
-- point: "how much are we holding" is a question about the agency, and an
-- answer computed from twenty-five rows on a screen would be wrong in a way
-- nobody would notice until it mattered.
--
-- A rental contributes to this only if it has money held, money promised, or a
-- deposit still to collect. Every other rental contributes zero to all four
-- sums by definition, so filtering them out changes no total -- it only keeps
-- the counts meaningful.
-- -----------------------------------------------------------------------------

create or replace function public.organization_deposit_summary(p_organization_id uuid)
returns table (
  currency              public.currency_code,
  held_minor            bigint,
  release_pending_minor bigint,
  outstanding_minor     bigint,
  available_minor       bigint,
  rentals_holding       integer,
  rentals_awaiting_return integer,
  rentals_to_collect    integer,
  rentals_unsettled     integer
)
language plpgsql
stable
security invoker
set search_path = public, extensions, pg_temp
as $$
begin
  /*
   * An explicit refusal rather than an empty result. Row level security would
   * already return nothing to a non-member, and nothing is indistinguishable
   * from "this agency holds no deposits" -- which is a dangerous thing for a
   * screen to be told by accident.
   */
  if not app.is_org_member(p_organization_id) then
    raise exception 'Not a member of this organization.' using errcode = '42501';
  end if;

  return query
  select
    r.currency,
    coalesce(sum(pos.held_minor), 0)::bigint,
    coalesce(sum(pos.release_pending_minor), 0)::bigint,
    coalesce(sum(pos.outstanding_minor), 0)::bigint,
    coalesce(sum(pos.available_minor), 0)::bigint,
    count(*) filter (where pos.held_minor > 0)::integer,
    count(*) filter (where pos.release_pending_minor > 0)::integer,
    count(*) filter (where pos.outstanding_minor > 0)::integer,
    count(*)::integer
  from public.rentals r
  cross join lateral app.rental_deposit_position(r.id) pos
  where r.organization_id = p_organization_id
    and (pos.held_minor > 0
      or pos.release_pending_minor > 0
      or pos.outstanding_minor > 0)
  group by r.currency
  order by r.currency;
end;
$$;

comment on function public.organization_deposit_summary(uuid) is
  'The agency deposit position, one row per currency, across every rental rather than a page of them. Currencies are never added together: two currencies are two liabilities and one total would be true of neither. Refuses a non-member rather than answering with zeros.';

revoke all on function public.organization_deposit_summary(uuid) from public, anon;
grant execute on function public.organization_deposit_summary(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Charges, with the deposit money applied to each one
--
-- A charge carrying an effective deposit deduction cannot be reversed --
-- app.guard_charge_reversal_deposit refuses it, because reversing the charge
-- would leave deposit money spent on something that no longer exists. The
-- refusal is correct and arrives too late: the desk has already decided to
-- reverse, written a reason and pressed the button.
--
-- This lets the screen say so BEFORE the attempt, with the actual figure. The
-- alternative was summing the payment rows in the browser, which is this
-- function's definition written a second time in another language -- and the
-- two would drift the first time either changed.
-- -----------------------------------------------------------------------------

create or replace view public.rental_line_item_deposits
with (security_invoker = true) as
select
  l.*,
  app.deposit_applied_to_line(l.id) as deposit_applied_minor
from public.rental_line_items l;

comment on view public.rental_line_item_deposits is
  'Rental charges with the deposit money currently applied to each, from app.deposit_applied_to_line. Lets the desk be told a charge cannot be reversed yet, and by how much, before it tries.';

revoke all on public.rental_line_item_deposits from anon, authenticated;
grant select on public.rental_line_item_deposits to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Verification
--
-- A view that silently came out without its deposit columns, or a function
-- that is not callable by the role that needs it, would leave the agency
-- summary showing zeros -- which is the one failure mode this must not have.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_missing text;
begin
  select string_agg(expected, ', ' order by expected) into v_missing
    from unnest(array[
      'deposit_required_minor','deposit_collected_minor','deposit_applied_minor',
      'deposit_refunded_minor','deposit_outstanding_minor','deposit_release_pending_minor',
      'deposit_available_minor','deposit_settlement'
    ]) as expected
   where not exists (
     select 1 from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = 'rental_board_deposits'
        and c.column_name = expected
   );

  if v_missing is not null then
    raise exception 'rental_board_deposits is missing: %.', v_missing;
  end if;

  -- The board's own columns have to survive, or every existing screen breaks.
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'rental_board_deposits'
       and column_name = 'balance_due_minor'
  ) then
    raise exception 'rental_board_deposits did not inherit the board columns.';
  end if;

  if not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'rental_board_deposits'
       and grantee = 'authenticated' and privilege_type = 'SELECT'
  ) then
    raise exception 'authenticated cannot read rental_board_deposits.';
  end if;

  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'rental_board_deposits'
       and grantee = 'anon'
  ) then
    raise exception 'anon can read rental_board_deposits.';
  end if;

  select string_agg(table_name || ':' || privilege_type, ', ' order by table_name)
    into v_missing
    from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name in ('rental_board_deposits', 'rental_line_item_deposits')
     and grantee = 'authenticated'
     and privilege_type <> 'SELECT';

  if v_missing is not null then
    raise exception
      'authenticated holds more than SELECT on the new projections: %. Supabase grants ALL on a new object by default and the revoke did not take.',
      v_missing;
  end if;

  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'organization_deposit_summary'
       and p.prosecdef = false
  ) then
    raise exception
      'public.organization_deposit_summary is missing, or is SECURITY DEFINER when it must be INVOKER so row level security decides what it can see.';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'rental_line_item_deposits'
       and column_name = 'deposit_applied_minor'
  ) then
    raise exception 'rental_line_item_deposits is missing deposit_applied_minor.';
  end if;

  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'rental_line_item_deposits'
       and grantee = 'anon'
  ) then
    raise exception 'anon can read rental_line_item_deposits.';
  end if;
end;
$verify$;
