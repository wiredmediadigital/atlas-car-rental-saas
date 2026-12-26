-- W2-F02 and W2-F03: an archived tax made seven optional products unusable,
-- and said "You do not have permission to do that".
--
-- `app.assert_tax_selection` answers three different problems with one
-- sentence and one SQLSTATE:
--
--   'One or more selected taxes are invalid, archived or belong to another
--    agency.'  using errcode = '42501'
--
-- 42501 is the permission state, so the client mapped it to the generic
-- permission sentence. An agency administrator, who had every permission
-- there was, was told they had none. What had actually happened is that they
-- archived a tax in Settings, and `rental_optional_product_add` re-validates a
-- product's STORED tax associations every time it is added to a rental.
-- Products carrying the archived tax failed; products carrying an active tax
-- or no tax kept working. Same user, same rental, which is exactly what the
-- report described and could not explain.
--
-- Two of those three problems are not permission problems:
--
--   archived            a configuration fault the administrator can fix, and
--                       the one they actually had. 23514, naming the taxes.
--   another agency      a tenant boundary. 42501 is right, and it stays, and
--                       it deliberately does not say which id was foreign.
--   no such tax         indistinguishable from the above by design.
--
-- The archived case also gains the one fact that makes it actionable: WHICH
-- tax. Without it the administrator is told something is archived and left to
-- work out what, across every product in the agency.

create or replace function app.assert_tax_selection(
  p_organization_id uuid,
  p_tax_ids uuid[]
)
returns void
language plpgsql
-- SECURITY INVOKER, as 20261212140000 made it. Stated rather than inherited,
-- because `create or replace` resets what it is not told.
security invoker
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[] := coalesce(p_tax_ids, '{}'::uuid[]);
  v_in_agency bigint;
  v_active bigint;
  v_archived_names text;
begin
  if cardinality(v_ids) = 0 then
    return;
  end if;

  if cardinality(v_ids) <> (select count(distinct x)::integer from unnest(v_ids) as x) then
    raise exception 'A tax can only be selected once.' using errcode = '23514';
  end if;

  select count(*) into v_in_agency
    from public.organization_taxes t
   where t.organization_id = p_organization_id
     and t.id = any(v_ids);

  -- A tax this agency does not have is a tenant question, and the answer says
  -- nothing about whether it exists somewhere else.
  if v_in_agency <> cardinality(v_ids) then
    raise exception 'One or more selected taxes do not belong to this agency.'
      using errcode = '42501';
  end if;

  select count(*) into v_active
    from app.tax_selection_rows(p_organization_id, v_ids);

  if v_active <> cardinality(v_ids) then
    select string_agg(coalesce(v.display_name, t.tax_code), ', ' order by t.tax_code)
      into v_archived_names
      from public.organization_taxes t
      left join lateral (
        select x.display_name from public.organization_tax_versions x
         where x.tax_id = t.id and x.organization_id = t.organization_id
         order by x.version desc limit 1
      ) v on true
     where t.organization_id = p_organization_id
       and t.id = any(v_ids)
       and t.archived_at is not null;

    if v_archived_names is not null then
      raise exception
        '% is archived and cannot be applied to this item. Replace it with an active tax, remove it to leave the item untaxed, or restore it in Settings.',
        v_archived_names
        using errcode = '23514';
    end if;

    -- In the agency, not archived, and still not selectable: the tax has no
    -- open version. That is a configuration fault too, and it is not the
    -- administrator's permissions.
    raise exception
      'One or more selected taxes have no active rate and cannot be applied. Review the tax configuration in Settings.'
      using errcode = '23514';
  end if;
end;
$$;

revoke all on function app.assert_tax_selection(uuid, uuid[]) from public, anon;
grant execute on function app.assert_tax_selection(uuid, uuid[]) to authenticated, service_role;

comment on function app.assert_tax_selection(uuid, uuid[]) is
  'Validates a tax selection and says which of the three possible problems it is. An archived tax is a configuration fault (23514) naming the tax; a tax outside the agency is a tenant refusal (42501) that names nothing. W2-F02.';

-- -----------------------------------------------------------------------------
-- W2-F03 and the tax lifecycle: what an archive would affect, before it happens
--
-- Archiving a tax is what caused this. Nothing told the administrator that
-- seven products depended on it, and nothing told them afterwards either --
-- the product edit form showed only active taxes, so the association that was
-- refusing every save was invisible and unremovable.
--
-- This is the dependency assessment. It does not block the archive and it does
-- not substitute a replacement tax automatically: both of those would be the
-- product deciding something the administrator should decide. It makes the
-- consequence visible, which is the part that was missing.
-- -----------------------------------------------------------------------------

create or replace function public.organization_tax_dependents(p_tax_id uuid)
returns table (
  optional_product_id uuid,
  optional_product_name text,
  is_archived boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select t.organization_id into v_org
    from public.organization_taxes t
   where t.id = p_tax_id;

  if v_org is null or not app.is_org_member(v_org) then
    raise exception 'Tax not found.' using errcode = 'P0002';
  end if;

  return query
    select p.id, p.name, p.archived_at is not null
      from public.optional_product_taxes pt
      join public.optional_products p
        on p.id = pt.optional_product_id
       and p.organization_id = pt.organization_id
     where pt.tax_id = p_tax_id
       and pt.organization_id = v_org
     order by p.archived_at nulls first, p.name;
end;
$$;

revoke all on function public.organization_tax_dependents(uuid) from public, anon, service_role;
grant execute on function public.organization_tax_dependents(uuid) to authenticated;

comment on function public.organization_tax_dependents(uuid) is
  'The optional products that reference a tax, so an administrator can see what archiving it would affect and what an existing archive is already blocking. Read-only; archiving stays the administrator''s decision and no replacement tax is ever substituted automatically. W2-F03.';

do $$
begin
  if not has_function_privilege('authenticated', 'public.organization_tax_dependents(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.organization_tax_dependents(uuid)', 'EXECUTE') then
    raise exception 'The tax dependency read is not restricted to authenticated staff.';
  end if;

  -- The archived branch is the one the owner actually hit. If it ever stops
  -- naming the tax, the administrator is back to being told that something,
  -- somewhere, is archived.
  if position('is archived and cannot be applied to this item'
       in pg_get_functiondef('app.assert_tax_selection(uuid, uuid[])'::regprocedure)) = 0 then
    raise exception 'The tax selection refusal no longer names the archived tax.';
  end if;

  if exists (
    select 1 from pg_catalog.pg_proc p
     where p.oid = 'app.assert_tax_selection(uuid, uuid[])'::regprocedure
       and p.prosecdef
  ) then
    raise exception 'app.assert_tax_selection must stay SECURITY INVOKER.';
  end if;
end;
$$;
