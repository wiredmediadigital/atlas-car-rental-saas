-- RD-1 section 5.6, second pass: a document number is revealed, not served.
--
-- WHAT WAS TRUE BEFORE. The customer workspace masks an identification number
-- and reveals it on a deliberate action, which is right. But the masking was
-- entirely in the browser: `select *` on public.customer_documents returned
-- every passport, national ID and licence number in full, for every document
-- of every customer the member can see, on every visit to the tab. The mask
-- was a curtain in front of a payload that already had the number in it, and
-- a reveal left no trace.
--
-- WHAT IS TRUE NOW.
--
--   * `authenticated` no longer holds SELECT on customer_documents.document_number
--     at all. The grant is column by column and that column is not in it, so a
--     direct PostgREST request for it is refused by privilege, not by taste.
--   * A generated `document_number_masked` carries exactly what the interface
--     shows by default, computed by the database.
--   * A reveal is one deliberate call that checks membership, records who
--     asked and when, and returns the number. Automatic re-masking in the
--     browser is unchanged -- it was never the control, and it still is not.
--   * The reveal record has NO free-text column and no number column. It is
--     structurally incapable of holding the thing it is about.
--
-- WHAT IS DELIBERATELY UNCHANGED.
--
--   * The rental agreement still contains the renter's licence number,
--     because an agreement that did not would not be the agreement they
--     signed. public.rental_issue_contract reads it through an `app` helper
--     rather than through a table grant it no longer has.
--   * Expiry, qualification, classes, files, uploads, replacement and
--     deletion are untouched.
--   * No new SECURITY DEFINER function appears in `public`. The definer work
--     is in `app`, which is not exposed through PostgREST, and `public` holds
--     thin invoker wrappers -- the pattern this schema already uses.

-- -----------------------------------------------------------------------------
-- 1. The masked form, computed by the database
-- -----------------------------------------------------------------------------

alter table public.customer_documents
  add column if not exists document_number_masked text
  generated always as (
    case
      when char_length(btrim(document_number)) <= 4 then btrim(document_number)
      else '•••• ' || right(btrim(document_number), 4)
    end
  ) stored;

comment on column public.customer_documents.document_number_masked is
  'What the interface shows without a reveal: the last four characters, enough to match the document in somebody''s hand. Generated, so it cannot drift from the number it masks.';

-- -----------------------------------------------------------------------------
-- 2. The number stops being part of an ordinary read
--
-- Column-level grants replace the table-level one. A table-level SELECT would
-- override any column-level revoke, so the whole grant is reissued rather than
-- one column taken out of it.
-- -----------------------------------------------------------------------------

revoke select on table public.customer_documents from authenticated;

grant select (
  id,
  organization_id,
  customer_id,
  document_type,
  document_number_normalized,
  document_number_masked,
  issuing_country,
  issued_on,
  expires_on,
  license_classes,
  notes,
  file_path,
  file_name,
  file_mime_type,
  file_size_bytes,
  uploaded_by,
  uploaded_at,
  created_by,
  created_at,
  updated_at
) on table public.customer_documents to authenticated;

-- Recording and correcting a document is unchanged: the number can still be
-- written, it just cannot be read back without asking.
-- (insert, update and delete were granted at table level and stay there.)

-- -----------------------------------------------------------------------------
-- 3. Who may read the number, and the record that they did
-- -----------------------------------------------------------------------------

create table if not exists public.customer_document_reveals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id     uuid not null,
  document_id     uuid not null,
  -- Kept as an audit identifier, like customer_eligibility_events.actor_id:
  -- a later account deletion must not take the record of what was read.
  actor_id        uuid not null,
  revealed_at     timestamptz not null default statement_timestamp(),

  constraint customer_document_reveals_document_fk
    foreign key (document_id, organization_id)
    references public.customer_documents (id, organization_id) on delete cascade
);

comment on table public.customer_document_reveals is
  'One row per time somebody asked to see a full identification number: who, which document, when. It has no column that could hold the number itself, and no free text at all.';

create index if not exists customer_document_reveals_document_idx
  on public.customer_document_reveals (organization_id, document_id, revealed_at desc);

alter table public.customer_document_reveals enable row level security;

revoke all on table public.customer_document_reveals from public, anon, authenticated, service_role;
grant select on table public.customer_document_reveals to authenticated;

drop policy if exists customer_document_reveals_management_read on public.customer_document_reveals;
create policy customer_document_reveals_management_read
  on public.customer_document_reveals for select to authenticated
  using (app.has_min_role(organization_id, 'manager'::public.org_role));

-- No INSERT grant and no INSERT policy, deliberately. The only writer is the
-- reveal function below, which runs as the table owner.

-- -----------------------------------------------------------------------------
-- 4. The reveal itself
--
-- SECURITY DEFINER, in `app`, because it reads a column the caller no longer
-- holds. `app` is not exposed through PostgREST, so the only way to reach it
-- is the thin invoker wrapper in `public` beneath it.
-- -----------------------------------------------------------------------------

create or replace function app.reveal_customer_document_number(p_document_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.customer_documents;
  v_actor    uuid := (select auth.uid());
begin
  select * into v_document
  from public.customer_documents d
  where d.id = p_document_id;

  -- A document in another agency and one that never existed answer
  -- identically. The caller must not learn that an id belongs to somebody.
  if v_document.id is null
     or not app.has_min_role(v_document.organization_id, 'staff'::public.org_role) then
    raise exception 'Document not found.' using errcode = 'P0002';
  end if;

  if v_actor is null then
    raise exception 'A reveal has to be attributable to somebody.' using errcode = '42501';
  end if;

  insert into public.customer_document_reveals
    (organization_id, customer_id, document_id, actor_id)
  values
    (v_document.organization_id, v_document.customer_id, v_document.id, v_actor);

  return v_document.document_number;
end;
$$;

comment on function app.reveal_customer_document_number(uuid) is
  'Returns one full identification number and records who asked. Definer because the caller does not hold SELECT on the column; membership is checked here instead of relying on a grant.';

revoke all on function app.reveal_customer_document_number(uuid) from public, anon;
grant execute on function app.reveal_customer_document_number(uuid) to authenticated;

create or replace function public.customer_document_reveal(p_document_id uuid)
returns text
language sql
volatile
set search_path = ''
as $$
  select app.reveal_customer_document_number(p_document_id);
$$;

comment on function public.customer_document_reveal(uuid) is
  'Shows one identification number in full, and records the fact. Invoker rights: the authorization and the record are in the app function behind it, so public gains no SECURITY DEFINER.';

revoke all on function public.customer_document_reveal(uuid) from public, anon;
grant execute on function public.customer_document_reveal(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. The agreement keeps the licence number it has always carried
--
-- public.rental_issue_contract runs with invoker rights and reads the number
-- straight off the table. It no longer can, so it asks through an `app`
-- helper that checks membership for itself. The snapshot is byte-identical:
-- the same keys, the same values, the same contract.
--
-- Patched from the catalog rather than restated, because the body is three
-- hundred lines of contract terms that have nothing to do with this change.
-- -----------------------------------------------------------------------------

create or replace function app.customer_document_number(p_document_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.document_number
  from public.customer_documents d
  where d.id = p_document_id
    and app.has_min_role(d.organization_id, 'staff'::public.org_role);
$$;

comment on function app.customer_document_number(uuid) is
  'The full identification number, for server-side use where the document is part of what is being produced -- the rental agreement. Checks membership itself. Not audited: it is not a reveal to a person, it is a field of a contract.';

revoke all on function app.customer_document_number(uuid) from public, anon;
grant execute on function app.customer_document_number(uuid) to authenticated;

do $patch_contract$
declare
  v_definition text;
  v_patched    text;
  v_count      integer;
begin
  select count(*) into v_count
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_issue_contract';
  if v_count <> 1 then
    raise exception 'Agreement patch: expected exactly one public.rental_issue_contract, found %.', v_count;
  end if;

  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_issue_contract';

  if position('d.document_number' in v_definition) = 0 then
    raise exception 'Agreement patch: rental_issue_contract does not read a document number.';
  end if;

  /*
   * Two shapes, and the order matters. The lateral subquery names its column
   * `document_number` and the row above reads `licence.document_number`, so
   * that one is replaced WITH AN ALIAS first; the plain read in the identity
   * document list is replaced after. Doing it the other way round would
   * rename the lateral's column and leave licence.document_number pointing at
   * nothing.
   */
  v_patched := replace(
    v_definition,
    'select d.document_number, d.issuing_country, d.expires_on, d.license_classes',
    'select app.customer_document_number(d.id) as document_number, d.issuing_country, d.expires_on, d.license_classes');

  if v_patched = v_definition then
    raise exception 'Agreement patch: the licence lateral did not match.';
  end if;

  v_definition := v_patched;
  v_patched := replace(v_definition, 'd.document_number', 'app.customer_document_number(d.id)');

  if v_patched = v_definition then
    raise exception 'Agreement patch: the identity document list did not match.';
  end if;

  execute v_patched;
end;
$patch_contract$;

do $verify_contract$
declare
  v_definition text;
begin
  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_issue_contract';

  if position('app.customer_document_number' in v_definition) = 0 then
    raise exception 'Agreement patch: the helper is not in rental_issue_contract.';
  end if;
  if position('d.document_number' in v_definition) <> 0 then
    raise exception 'Agreement patch: a direct column read survives in rental_issue_contract.';
  end if;
end;
$verify_contract$;

-- -----------------------------------------------------------------------------
-- 6. Ask the database whether all of that is true
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_count integer;
begin
  -- The number is not in the grant.
  select count(*) into v_count
    from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'customer_documents'
     and grantee = 'authenticated' and privilege_type = 'SELECT'
     and column_name = 'document_number';
  if v_count <> 0 then
    raise exception 'authenticated can still read customer_documents.document_number.';
  end if;

  -- The masked form is.
  select count(*) into v_count
    from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'customer_documents'
     and grantee = 'authenticated' and privilege_type = 'SELECT'
     and column_name = 'document_number_masked';
  if v_count <> 1 then
    raise exception 'authenticated cannot read the masked identification number.';
  end if;

  -- And so is everything the workspace needs, so no workflow lost a column.
  select count(*) into v_count
    from unnest(array[
      'id','organization_id','customer_id','document_type','document_number_normalized',
      'issuing_country','issued_on','expires_on','license_classes','notes',
      'file_path','file_name','file_mime_type','file_size_bytes','uploaded_at','updated_at'
    ]) as needed(column_name)
   where not exists (
     select 1 from information_schema.column_privileges cp
      where cp.table_schema = 'public' and cp.table_name = 'customer_documents'
        and cp.grantee = 'authenticated' and cp.privilege_type = 'SELECT'
        and cp.column_name = needed.column_name
   );
  if v_count <> 0 then
    raise exception '% column(s) the workspace reads are no longer granted.', v_count;
  end if;

  -- Recording a document still works.
  select count(*) into v_count
    from information_schema.table_privileges
   where table_schema = 'public' and table_name = 'customer_documents'
     and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE');
  if v_count <> 3 then
    raise exception 'Writing a document is no longer possible: % of 3 privileges.', v_count;
  end if;

  -- Nothing may write a reveal record except the function.
  select count(*) into v_count
    from information_schema.table_privileges
   where table_schema = 'public' and table_name = 'customer_document_reveals'
     and grantee in ('authenticated', 'anon') and privilege_type <> 'SELECT';
  if v_count <> 0 then
    raise exception 'A client can write the reveal record.';
  end if;

  -- The reveal record cannot hold what it is about.
  select count(*) into v_count
    from information_schema.columns
   where table_schema = 'public' and table_name = 'customer_document_reveals'
     and data_type in ('text', 'character varying');
  if v_count <> 0 then
    raise exception 'The reveal record has a text column and should not.';
  end if;

  -- No new SECURITY DEFINER in public.
  select count(*) into v_count
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and p.proname in ('customer_document_reveal');
  if v_count <> 0 then
    raise exception 'public.customer_document_reveal is SECURITY DEFINER and must not be.';
  end if;
end;
$verify$;

-- -----------------------------------------------------------------------------
-- 7. The reveal record leaves with the agency it belongs to
--
-- The purge inventory is checked against the catalog and fails closed: adding
-- an organization-scoped table without listing it stops every purge, which is
-- exactly what happened when this one was added and is exactly what that gate
-- is for.
--
-- It goes BEFORE customer_documents, because a reveal points at the document
-- it was about.
-- -----------------------------------------------------------------------------

do $purge_inventory$
declare
  v_definition text;
  v_patched    text;
begin
  select pg_get_functiondef(p.oid) into v_definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'organization_purge_tables';

  if v_definition is null then
    raise exception 'Purge inventory: app.organization_purge_tables() is missing.';
  end if;
  if position('''customer_documents''' in v_definition) = 0 then
    raise exception 'Purge inventory: customer_documents is not listed, so there is nothing to sit before.';
  end if;

  v_patched := replace(
    v_definition,
    '''customer_documents''',
    '''customer_document_reveals'', ''customer_documents''');

  if v_patched = v_definition then
    raise exception 'Purge inventory: the list came out unchanged.';
  end if;

  execute v_patched;
end;
$purge_inventory$;

do $verify_purge$
begin
  if not ('customer_document_reveals' = any(app.organization_purge_tables())) then
    raise exception 'Purge inventory: the reveal record is still unlisted.';
  end if;
  if not app.organization_purge_lists_agree() then
    raise exception 'Purge inventory: the lists and the schema still disagree.';
  end if;
end;
$verify_purge$;
