-- Preserve the server-validated identity attached by public booking. Staff may
-- continue editing ordinary lead fields, but cannot mint or stale the country
-- and E.164 pair through direct PostgREST writes.
create or replace function app.guard_booking_lead_phone_identity_write()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if current_user not in ('postgres', 'service_role') then
    if tg_op = 'INSERT' then
      if new.phone_country_code is not null or new.phone_e164 is not null then
        raise exception 'Booking telephone identity must be validated through the approved booking workflow.'
          using errcode = '42501';
      end if;
    elsif new.phone_country_code is distinct from old.phone_country_code
       or new.phone_e164 is distinct from old.phone_e164
       or (old.phone_e164 is not null and new.phone is distinct from old.phone) then
      raise exception 'Booking telephone identity must be validated through the approved booking workflow.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$fn$;

revoke all on function app.guard_booking_lead_phone_identity_write() from public, anon, authenticated, service_role;
drop trigger if exists booking_leads_phone_identity_write_guard on public.booking_leads;
create trigger booking_leads_phone_identity_write_guard
before insert or update of phone, phone_country_code, phone_e164 on public.booking_leads
for each row execute function app.guard_booking_lead_phone_identity_write();

comment on function app.guard_booking_lead_phone_identity_write() is
  'Prevents authenticated direct lead writes from forging or staling the phone identity established at the trusted public booking Edge boundary. Other lead fields retain their existing staff workflow.';

do $check$
begin
  if not exists (
    select 1 from pg_catalog.pg_trigger t
    where t.tgrelid = 'public.booking_leads'::regclass
      and t.tgname = 'booking_leads_phone_identity_write_guard'
      and not t.tgisinternal
  ) then
    raise exception 'The booking lead phone identity write guard is missing.';
  end if;
  if has_function_privilege('authenticated', 'app.guard_booking_lead_phone_identity_write()', 'EXECUTE')
     or has_function_privilege('anon', 'app.guard_booking_lead_phone_identity_write()', 'EXECUTE') then
    raise exception 'The booking lead phone identity trigger must not be callable by API roles.';
  end if;
end;
$check$;
