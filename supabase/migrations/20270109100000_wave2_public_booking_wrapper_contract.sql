-- W2-I contract correction: keep a single service-only PostgREST wrapper for
-- public booking lead creation. The app-schema 9-argument pricing contract is
-- retained for internal compatibility; the public Edge boundary uses the
-- country-qualified 11-argument wrapper.

drop function public.public_booking_create_lead(
  uuid, uuid, timestamptz, timestamptz, text, text, text, text, integer
);

do $$
declare
  v_count integer;
begin
  select count(*)::integer into v_count
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'public_booking_create_lead';

  if v_count <> 1
     or not has_function_privilege('service_role',
       'public.public_booking_create_lead(uuid,uuid,timestamptz,timestamptz,text,text,text,text,integer,text,text)',
       'EXECUTE')
     or has_function_privilege('authenticated',
       'public.public_booking_create_lead(uuid,uuid,timestamptz,timestamptz,text,text,text,text,integer,text,text)',
       'EXECUTE')
     or has_function_privilege('anon',
       'public.public_booking_create_lead(uuid,uuid,timestamptz,timestamptz,text,text,text,text,integer,text,text)',
       'EXECUTE') then
    raise exception 'The public booking boundary must expose exactly one service-only lead wrapper.';
  end if;
end;
$$;
