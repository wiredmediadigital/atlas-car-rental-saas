-- =============================================================================
-- Archiving an occupied category: the same refusal, said usefully
-- =============================================================================
--
-- RC-UAT-005 (P3). The safeguard behaved correctly in owner UAT: archiving
-- Economy while five vehicles still carried it was refused. The sentence was
-- the problem.
--
--   "This category is still on 5 vehicle(s), so it cannot be archived yet."
--
-- It describes the obstacle and not the action, carries the "(s)" of a message
-- that never decided whether it was singular, and says nothing about the
-- retired vehicles that are also counted -- so an agency told to move five
-- vehicles can move five vehicles and still be refused.
--
-- WHAT CHANGES IS THE WORDING AND NOTHING ELSE. The refusal fires on exactly
-- the same condition as before: any vehicle carrying the category, retired or
-- not. Which categories can be archived is unchanged, the error code is
-- unchanged, and the check stays in the database so a screen that offers the
-- button anyway is still refused. The Fleet screen now disables the action
-- and explains why, which is a courtesy and not the boundary.
--
-- THE COUNT IS SPLIT because the two halves need different advice. An active
-- vehicle can be reassigned. A retired one cannot usefully be moved, and an
-- agency staring at "move 1 vehicle" with nothing visible to move is being
-- sent to look for a car that is no longer in the fleet list.
-- =============================================================================

set search_path = public, extensions, pg_temp;

create or replace function public.vehicle_category_archive(p_category_id uuid)
returns public.vehicle_categories
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.vehicle_categories;
  v_active bigint;
  v_retired bigint;
begin
  select * into v_row from public.vehicle_categories where id = p_category_id for update;
  if v_row.id is null
     or not app.is_org_member(v_row.organization_id)
     or not app.has_min_role(v_row.organization_id, 'manager'::public.org_role) then
    raise exception 'Category not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_row.organization_id);

  select
    count(*) filter (where v.archived_at is null),
    count(*) filter (where v.archived_at is not null)
    into v_active, v_retired
    from public.vehicles v
   where v.category_id = p_category_id;

  -- Same condition as before: any vehicle at all, retired included.
  if v_active + v_retired > 0 then
    if v_active > 0 then
      raise exception '%',
        format(
          'Reassign the %s in this category before archiving it.%s',
          case when v_active = 1 then '1 vehicle' else v_active || ' vehicles' end,
          case
            when v_retired = 0 then ''
            when v_retired = 1 then ' One retired vehicle also carries it.'
            else ' ' || v_retired || ' retired vehicles also carry it.'
          end
        )
        using errcode = '23514',
              hint = 'Move them to another category, or set them to Uncategorized, and archive it then.';
    else
      raise exception '%',
        format(
          '%s still carries this category, so it cannot be archived yet.',
          case when v_retired = 1 then 'A retired vehicle' else v_retired || ' retired vehicles' end
        )
        using errcode = '23514',
              hint = 'A retired vehicle keeps its category as part of the fleet record. Set it to Uncategorized to archive the category.';
    end if;
  end if;

  update public.vehicle_categories
     set archived_at = now(), archived_by = (select auth.uid())
   where id = p_category_id
  returning * into v_row;

  return v_row;
end;
$fn$;

comment on function public.vehicle_category_archive(uuid) is
  'Retires a category that no vehicle carries. Refuses one that is still in use -- retired vehicles included, because a retired vehicle keeps its category as part of the fleet record -- and says how many to move and of which kind, so the agency knows the size of the job rather than being told "no".';

revoke all on function public.vehicle_category_archive(uuid) from public, anon;
grant execute on function public.vehicle_category_archive(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- The boundary, asserted at apply time
-- -----------------------------------------------------------------------------

do $assertions$
begin
  if has_function_privilege('anon', 'public.vehicle_category_archive(uuid)', 'execute') then
    raise exception 'anon can archive a category.';
  end if;
  if not has_function_privilege('authenticated', 'public.vehicle_category_archive(uuid)', 'execute') then
    raise exception 'A signed-in manager cannot archive a category.';
  end if;
end;
$assertions$;
