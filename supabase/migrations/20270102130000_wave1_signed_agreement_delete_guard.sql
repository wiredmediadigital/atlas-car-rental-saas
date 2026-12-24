-- A signed rental agreement is evidence, and deleting the rental used to take
-- it with it.
--
-- 20270102120000 made signatures append-only, made the PDF record write-once,
-- and stopped an authenticated user deleting a storage object that a contract
-- still references. All of that guards the row and the file while the row
-- exists. None of it survives the row going away: public.rental_contracts
-- carries `on delete cascade` to public.rentals, and rentals_delete lets any
-- manager of the agency delete any rental whatever its status. The cascade
-- removes the contract, and the stored PDF and signature image are then
-- referenced by nothing, so the restrictive storage policies stop protecting
-- them too and a manager can delete those as well.
--
-- Verified rather than assumed: with a signed contract in place, a delete as a
-- signed-in owner removed the rental and left zero contract rows behind.
--
-- The guard is deliberately narrow. It refuses only when a contract has
-- actually been SIGNED -- an agency must still be able to delete a reservation
-- raised in error, including one that reached an issued but unsigned agreement.
--
-- The account purge is unaffected. app.organization_purge_tables() empties
-- children before parents and lists rental_contracts ahead of rentals, so by
-- the time it deletes a rental no contract rows remain and this trigger finds
-- nothing to object to. The guard therefore needs no service_role exemption,
-- and is not given one: a closure that legitimately removes the agency's data
-- still works, while nothing else can quietly erase a signature.
create function app.protect_signed_agreements() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if exists (
    select 1 from public.rental_contracts c
     where c.rental_id = old.id
       and c.organization_id = old.organization_id
       and c.signed_at is not null
  ) then
    raise exception 'This rental has a signed agreement and cannot be deleted.'
      using errcode = '23504',
            hint = 'Void or supersede the agreement instead; a signed agreement is kept as evidence.';
  end if;
  return old;
end;
$$;

revoke all on function app.protect_signed_agreements() from public, anon, authenticated;

create trigger rentals_protect_signed_agreements before delete on public.rentals
  for each row execute function app.protect_signed_agreements();
