-- New issues only. Unmarked snapshots retain the original presentation.
create function app.mark_document_presentation() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  new.snapshot := new.snapshot || '{"presentation":"hire-unit-v1"}'::jsonb;
  return new;
end;
$$;
revoke all on function app.mark_document_presentation() from public, anon, authenticated;
create trigger zz_invoice_presentation before insert on public.rental_invoices
  for each row when (new.kind = 'invoice' and new.snapshot ? 'lines')
  execute function app.mark_document_presentation();
create trigger zz_agreement_presentation before insert on public.rental_contracts
  for each row when (new.snapshot ? 'pricing')
  execute function app.mark_document_presentation();

-- Existing issuer writes an unsigned snapshot first. A direct client cannot
-- insert a pre-signed row or pre-link evidence belonging to another version.
create policy contract_evidence_added_after_issue on public.rental_contracts
as restrictive for insert to authenticated with check (
  status = 'issued' and signed_at is null and renter_signature_name is null
  and renter_signature_path is null and agency_signature_name is null
  and agency_signature_path is null and pdf_path is null and pdf_sha256 is null
  and pdf_generated_at is null and pdf_byte_size is null
);

-- Runs after rental_contracts_immutable has restored the immutable identity.
-- The row update itself remains subject to existing tenant, role and billing RLS.
create function app.protect_contract_evidence() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  prefix constant text := old.organization_id::text || '/' || old.rental_id::text || '/';
  signing constant boolean := old.status = 'issued' and new.status = 'signed';
begin
  if new.status = 'signed' and old.status not in ('issued','signed')
     or old.status in ('superseded','voided') and new.status = 'issued' then
    raise exception 'Only an issued agreement can be signed.' using errcode = '23514';
  end if;

  if signing then
    if old.signed_at is not null or old.renter_signature_name is not null
      or old.renter_signature_path is not null or old.agency_signature_name is not null
      or old.agency_signature_path is not null or new.agency_signature_path is not null
      or nullif(btrim(new.renter_signature_name),'') is null then
      raise exception 'A signature requires a signer and an unsigned agreement.' using errcode = '23514';
    end if;
    if new.renter_signature_path is not null then
      if new.renter_signature_path !~ ('^' || prefix || 'signature-' || old.id::text || '-[a-f0-9]{64}-[a-f0-9]{12}[.]png$')
         or not exists (select 1 from storage.objects where bucket_id = 'rental-documents' and name = new.renter_signature_path) then
        raise exception 'Missing or mismatched signature image.' using errcode = '23514';
      end if;
    end if;
    new.signed_at := clock_timestamp();
  elsif row(new.signed_at,new.renter_signature_name,new.renter_signature_path,new.agency_signature_name,new.agency_signature_path)
        is distinct from row(old.signed_at,old.renter_signature_name,old.renter_signature_path,old.agency_signature_name,old.agency_signature_path) then
    raise exception 'Agreement signatures are append-only.' using errcode = '23514';
  end if;

  if row(new.pdf_path,new.pdf_generated_at,new.pdf_sha256,new.pdf_byte_size)
     is distinct from row(old.pdf_path,old.pdf_generated_at,old.pdf_sha256,old.pdf_byte_size) then
    if old.status <> 'issued' or new.status <> 'issued'
      or old.pdf_path is not null or old.pdf_generated_at is not null or old.pdf_sha256 is not null or old.pdf_byte_size is not null
      or new.pdf_path is null or new.pdf_path !~ ('^' || prefix || 'contract-v' || old.version::text || '-[a-f0-9]{12}[.]pdf$')
      or new.pdf_generated_at is null or new.pdf_byte_size is null
      or new.pdf_sha256 is null or new.pdf_sha256 !~ '^[a-f0-9]{64}$'
      or not exists (select 1 from storage.objects where bucket_id = 'rental-documents' and name = new.pdf_path) then
      raise exception 'Missing, mismatched or already recorded agreement PDF.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.protect_contract_evidence() from public, anon, authenticated;
create trigger rental_contracts_protect_evidence before update on public.rental_contracts
  for each row execute function app.protect_contract_evidence();

-- Existing tenant-scoped policies still apply. Original files and signature
-- images cannot be swapped, removed or recreated by ordinary clients.
-- Service-role final closure and unrelated condition photos are unaffected.

create policy contract_evidence_update on storage.objects
as restrictive for update to authenticated
using (
  bucket_id <> 'rental-documents' or not exists (
    select 1 from public.rental_contracts c
    where storage.objects.name in (c.pdf_path,c.renter_signature_path,c.agency_signature_path)
  )
)
with check (
  bucket_id <> 'rental-documents' or not exists (
    select 1 from public.rental_contracts c
    where storage.objects.name in (c.pdf_path,c.renter_signature_path,c.agency_signature_path)
  )
);

create policy contract_evidence_delete on storage.objects
as restrictive for delete to authenticated
using (
  bucket_id <> 'rental-documents' or not exists (
    select 1 from public.rental_contracts c
    where storage.objects.name in (c.pdf_path,c.renter_signature_path,c.agency_signature_path)
  )
);

create policy contract_evidence_insert on storage.objects
as restrictive for insert to authenticated
with check (
  bucket_id <> 'rental-documents' or not exists (
    select 1 from public.rental_contracts c
    where storage.objects.name in (c.pdf_path,c.renter_signature_path,c.agency_signature_path)
  )
);
