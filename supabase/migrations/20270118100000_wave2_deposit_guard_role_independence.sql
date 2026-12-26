-- D-28, after measurement: the bypass does not reproduce, and this is the one
-- thing still worth changing.
--
-- WHAT WAS BELIEVED. The deposit requirement is enforced by
-- `rentals_require_deposit_before_checkout`, declared `before update of
-- status`, while `authenticated` holds table-level INSERT on public.rentals.
-- The pre-existing lifecycle guard has the same shape. Read together, those
-- facts say a member of staff could INSERT a rental already at 'active' and
-- fire neither guard. That is what D-28 recorded, and it is what the owner
-- accepted before the Wave 2 release.
--
-- WHAT IS TRUE. It does not reproduce. `app.guard_rental_insert_lifecycle`,
-- added by Wave 1 in 20270101100000, fires BEFORE INSERT on this table and
-- refuses any insert whose status is not draft or reserved. Measured against
-- the deployed baseline, every door is already shut:
--
--   staff INSERT at active or completed        refused, lifecycle guard
--   staff INSERT at reserved, deposit stated 0 accepted, and the freeze trigger
--                                              writes the agency amount anyway
--   staff UPDATE status -> active              refused, status is set by the
--                                              action that changes it
--   staff UPDATE deposit_minor                 refused, needs the authorized
--                                              adjustment and a reason
--   staff UPDATE deposit_held_minor            written back to 0 by the derived
--                                              amounts guard
--   service_role INSERT at active              refused
--   service_role UPDATE status -> active       refused
--
-- So the control covers the paths it was said not to cover. D-28's technical
-- disposition is NOT REPRODUCED, and the evidence is in the remediation
-- register rather than in a claim.
--
-- WHAT IS STILL WORTH DOING, AND IT IS SMALL. The guard that actually holds
-- the line is scoped `IF current_user IN ('authenticated', 'service_role')`.
-- Inside a SECURITY DEFINER function owned by postgres, `current_user` is
-- postgres, so that guard does not run. Today every definer function that
-- inserts a rental hard-codes 'draft', so nothing exploits it. But it means the
-- deposit requirement depends on who is calling, and a requirement about money
-- should not.
--
-- The deposit guard therefore extends to INSERT, where it is role-independent
-- by construction. It is defence in depth against a path that does not exist
-- yet, not a fix for one that does, and it is written here plainly as that.
--
-- Scope is deliberately 'active' and nothing else, mirroring the UPDATE arm
-- exactly. A rental created at 'completed' is not covered, because by
-- completion a deposit has normally been refunded and the held balance is
-- legitimately zero: requiring funds there would refuse honest historical data,
-- which three existing fixtures demonstrate.

create or replace function app.require_deposit_before_rental_checkout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available bigint;
  v_required  bigint;
  v_default   bigint;
begin
  if tg_op = 'INSERT' then
    -- A rental cannot be born with the vehicle already out unless the deposit
    -- behind it is already shown. No payment can reference a rental that does
    -- not exist yet, so the only funds that can be demonstrated are the held
    -- balance stated on the row itself.
    --
    -- The requirement is the greater of what was stated and what the agency
    -- currently requires, so understating it buys nothing. It is not written
    -- back: rewriting a stated amount would rewrite a historical requirement
    -- decision, which the deposit policy forbids.
    if new.status = 'active'::public.rental_status then
      select coalesce(s.default_deposit_minor, 0)
        into v_default
        from public.organization_settings s
       where s.organization_id = new.organization_id
       for share;

      v_required := greatest(coalesce(new.deposit_minor, 0), coalesce(v_default, 0));
      v_available := coalesce(new.deposit_held_minor, 0);

      if v_required > 0 and v_available < v_required then
        raise exception
          'Collect the full required deposit before handing over the vehicle. % of % is currently available.',
          v_available, v_required
          using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  if old.status = 'reserved'::public.rental_status
     and new.status = 'active'::public.rental_status
     and new.deposit_minor > 0 then
    select p.available_minor into v_available
      from app.rental_deposit_position(old.id) p;
    if coalesce(v_available, 0) < new.deposit_minor then
      raise exception 'Collect the full required deposit before handing over the vehicle. % of % is currently available.',
        coalesce(v_available, 0), new.deposit_minor
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app.require_deposit_before_rental_checkout() from public, anon, authenticated, service_role;

drop trigger if exists rentals_require_deposit_before_checkout on public.rentals;
create trigger rentals_require_deposit_before_checkout
before insert or update of status on public.rentals
for each row execute function app.require_deposit_before_rental_checkout();

comment on function app.require_deposit_before_rental_checkout() is
  'Refuses a handover the deposit does not cover, on checkout and on a rental created already active. Role-independent on both arms, unlike app.guard_rental_insert_lifecycle, which is scoped to current_user and so does not run inside a SECURITY DEFINER function. On INSERT the requirement is the greater of the stated amount and the agency default, and the only funds that can be shown are the held balance on the row.';

do $$
declare
  v_tgtype smallint;
begin
  select t.tgtype into v_tgtype
    from pg_catalog.pg_trigger t
   where t.tgrelid = 'public.rentals'::regclass
     and t.tgname = 'rentals_require_deposit_before_checkout'
     and not t.tgisinternal;
  if v_tgtype is null or (v_tgtype & 4) <> 4 or (v_tgtype & 16) <> 16 then
    raise exception 'The deposit requirement guard does not cover both INSERT and UPDATE.';
  end if;

  -- The Wave 1 guard is what actually refuses a committed INSERT today. If it
  -- is ever removed or loses its status check, the note above stops being true
  -- and the deposit trigger becomes the boundary rather than the second lock.
  if position('NEW.status NOT IN' in pg_get_functiondef('app.guard_rental_insert_lifecycle()'::regprocedure)) = 0 then
    raise exception 'The Wave 1 insert lifecycle guard no longer refuses a committed status.';
  end if;

  if has_function_privilege('authenticated',
       'app.require_deposit_before_rental_checkout()', 'EXECUTE')
     or has_function_privilege('anon',
       'app.require_deposit_before_rental_checkout()', 'EXECUTE') then
    raise exception 'The deposit requirement trigger must not be directly callable.';
  end if;
end;
$$;
