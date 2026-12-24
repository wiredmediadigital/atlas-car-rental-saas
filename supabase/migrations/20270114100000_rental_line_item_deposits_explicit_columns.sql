-- public.rental_line_item_deposits stops being a frozen `select *`.
--
-- THE DEFECT. 20261201100000 created the view as
--
--     select l.*, app.deposit_applied_to_line(l.id) from public.rental_line_items l
--
-- and PostgreSQL expands `*` ONCE, at creation, into the column list the table
-- had that day. The stored rewrite rule names those columns and nothing
-- revisits it. Two columns were added to public.rental_line_items afterwards
-- and are therefore absent from the view to this day:
--
--   distance_role          20261203100300_upfront_estimated_distance
--   tax_selection_recorded 20261211110000_mp026_dr_b2_charge_tax_integration
--
-- WHY IT MATTERED, in money terms. `fetchRentalLineItems` reads this view with
-- `select('*')` and hands the rows to `quoteFromRows`, which splits the
-- negative lines into DISCOUNT and REVERSAL by
--
--     reverses_line_item_id is not null
--       or (distance_role = 'reconciliation' and amount_minor < 0)
--
-- `distance_role` arrived undefined on every row, so a distance reconciliation
-- that came out BELOW the estimate -- the odometer disagreeing with a figure
-- already billed -- was reported to the agency as a discount somebody had
-- agreed to give. app.recalculate_rental_totals draws the line the other way
-- and keeps the books right: it excludes 'reconciliation' and 'correction'
-- from the discount bucket. The two totals agree to the minor unit; what the
-- agency was TOLD about its own pricing did not.
--
-- THE FIX, and why it is an explicit list rather than a re-expanded `*`.
-- Recreating with `*` would be correct today and wrong again the next time
-- public.rental_line_items gains a column, silently, with no migration naming
-- this view. The column list below is the contract: adding a column to the
-- table now requires a decision about this projection rather than producing a
-- view that quietly lags the table.
--
-- DROP AND CREATE rather than CREATE OR REPLACE. `create or replace view` may
-- only append columns to the end of the existing list, which would leave
-- distance_role and tax_selection_recorded sitting after deposit_applied_minor
-- -- the derived column in the middle of the table's own. `restrict` proves
-- nothing else in the schema depends on this view; if something ever does,
-- this migration fails rather than cascading the dependency away.
--
-- OUT OF SCOPE, deliberately: the security posture. security_invoker, the
-- comment and the grants below are reproduced exactly as 20261201100000 wrote
-- them. A drop recreates the object, and Supabase grants ALL on a new object
-- in `public` to anon, authenticated and service_role by default -- so the
-- revoke is not decoration, it is what takes the other six privileges away
-- again. The verification block at the end refuses to let this migration
-- apply if any of that came out differently.

drop view if exists public.rental_line_item_deposits restrict;

create view public.rental_line_item_deposits
with (security_invoker = true) as
select
  l.id,
  l.organization_id,
  l.rental_id,
  l.kind,
  l.description,
  l.quantity,
  l.unit_amount_minor,
  l.amount_minor,
  l.currency,
  l.is_taxable,
  l.sort_order,
  l.created_by,
  l.created_at,
  l.updated_at,
  l.reverses_line_item_id,
  l.reversal_reason,
  l.revision_no,
  l.distance_role,
  l.tax_selection_recorded,
  app.deposit_applied_to_line(l.id) as deposit_applied_minor
from public.rental_line_items l;

comment on view public.rental_line_item_deposits is
  'Rental charges with the deposit money currently applied to each, from app.deposit_applied_to_line. Lets the desk be told a charge cannot be reversed yet, and by how much, before it tries.';

revoke all on public.rental_line_item_deposits from anon, authenticated;
grant select on public.rental_line_item_deposits to authenticated;

-- -----------------------------------------------------------------------------
-- Verification
--
-- The failure this migration exists for was a view that silently returned
-- fewer columns than the table it projects. So the check is not "the two new
-- columns are there" -- that is the bug already known about -- but "every
-- column of public.rental_line_items is there", which is the property that
-- stays true the next time somebody adds one.
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_missing text;
begin
  select string_agg(c.column_name, ', ' order by c.ordinal_position)
    into v_missing
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'rental_line_items'
     and not exists (
       select 1 from information_schema.columns v
        where v.table_schema = 'public'
          and v.table_name = 'rental_line_item_deposits'
          and v.column_name = c.column_name
     );

  if v_missing is not null then
    raise exception
      'rental_line_item_deposits does not project every rental_line_items column: %.',
      v_missing;
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'rental_line_item_deposits'
       and column_name = 'deposit_applied_minor'
  ) then
    raise exception 'rental_line_item_deposits is missing deposit_applied_minor.';
  end if;

  -- The view may not invent a column either: anything it returns that the
  -- table does not have, bar the one derived figure, is a drift of its own.
  select string_agg(v.column_name, ', ' order by v.ordinal_position)
    into v_missing
    from information_schema.columns v
   where v.table_schema = 'public'
     and v.table_name = 'rental_line_item_deposits'
     and v.column_name <> 'deposit_applied_minor'
     and not exists (
       select 1 from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'rental_line_items'
          and c.column_name = v.column_name
     );

  if v_missing is not null then
    raise exception
      'rental_line_item_deposits returns columns rental_line_items does not have: %.',
      v_missing;
  end if;

  -- Security posture, unchanged from 20261201100000 and asserted rather than
  -- assumed, because a drop reinstates Supabase's default grants.
  if not exists (
    select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'rental_line_item_deposits'
       and c.reloptions @> array['security_invoker=true']
  ) then
    raise exception
      'rental_line_item_deposits is not security_invoker -- it would read past the caller''s row level security.';
  end if;

  -- Effective privilege, not a named grant. `role_table_grants` lists grants by
  -- grantee, so a grant to PUBLIC -- which every role inherits -- does not
  -- appear under 'anon' and would slip past a name lookup. The original
  -- 20261201100000 had the same gap; an independent review of this migration
  -- found it, and it is closed here rather than carried forward. A view takes
  -- no PUBLIC grant by default, so this should never fire -- which is exactly
  -- why it is cheap to assert.
  if has_table_privilege('anon', 'public.rental_line_item_deposits', 'SELECT') then
    raise exception
      'anon can read rental_line_item_deposits. The revoke did not take, or a PUBLIC grant is reaching it.';
  end if;

  if exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'rental_line_item_deposits'
       and grantee in ('anon', 'PUBLIC')
  ) then
    raise exception 'rental_line_item_deposits carries a grant to anon or to PUBLIC.';
  end if;

  if not has_table_privilege('authenticated', 'public.rental_line_item_deposits', 'SELECT') then
    raise exception 'authenticated cannot read rental_line_item_deposits.';
  end if;

  select string_agg(privilege_type, ', ' order by privilege_type)
    into v_missing
    from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'rental_line_item_deposits'
     and grantee = 'authenticated' and privilege_type <> 'SELECT';

  if v_missing is not null then
    raise exception
      'authenticated holds more than SELECT on rental_line_item_deposits: %. The revoke did not take.',
      v_missing;
  end if;

  if not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'rental_line_item_deposits'
       and grantee = 'authenticated' and privilege_type = 'SELECT'
  ) then
    raise exception 'authenticated cannot read rental_line_item_deposits.';
  end if;
end;
$verify$;
