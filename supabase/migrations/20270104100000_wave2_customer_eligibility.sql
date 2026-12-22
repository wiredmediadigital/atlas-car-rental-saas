-- W2-E: explicit, tenant-scoped customer eligibility and a server-side
-- commitment boundary. Existing confirmed rentals are not reclassified or
-- cancelled when a customer's eligibility is later changed.
-- The agency-closure retention/deletion decision for these two organization-
-- scoped audit tables is deferred by the owner. They are intentionally not
-- added to either closure inventory: organization_purge_lists_agree() must
-- fail closed until that policy is decided, rather than purging or retaining
-- eligibility history by assumption.

do $$ begin
  create type public.customer_eligibility_state as enum
    ('can_rent', 'flagged', 'restricted', 'do_not_rent');
exception when duplicate_object then null;
end $$;

alter table public.customers
  add column if not exists eligibility_state public.customer_eligibility_state
    not null default 'can_rent';

comment on column public.customers.eligibility_state is
  'Agency-scoped current rental eligibility. Status changes are recorded through audited management RPCs; existing reservations remain valid.';

create table if not exists public.customer_eligibility_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  event_kind text not null check (event_kind in ('status_change', 'reinstatement')),
  previous_state public.customer_eligibility_state not null,
  new_state public.customer_eligibility_state not null,
  reason_category text not null check (reason_category in
    ('safety', 'conduct', 'identity_verification', 'documentation', 'incident', 'other')),
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  confidential_explanation text check (confidential_explanation is null or char_length(confidential_explanation) <= 4000),
  related_rental_id uuid,
  related_incident_id uuid,
  review_on date,
  -- Actor UUIDs are retained as audit identifiers without blocking later Auth
  -- account deletion. They are not used as foreign-key lookups or identities.
  actor_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  applied_at timestamptz,
  constraint customer_eligibility_events_customer_fk
    foreign key (customer_id, organization_id)
    references public.customers(id, organization_id) on delete cascade,
  constraint customer_eligibility_events_related_rental_fk
    foreign key (related_rental_id, organization_id)
    references public.rentals(id, organization_id) on delete set null (related_rental_id)
);

create index if not exists customer_eligibility_events_customer_idx
  on public.customer_eligibility_events (organization_id, customer_id, created_at desc);

alter table public.customer_eligibility_events
  add constraint customer_eligibility_events_related_incident_fk
  foreign key (related_incident_id, organization_id)
  references public.incidents(id, organization_id)
  on delete set null (related_incident_id);

alter table public.customer_eligibility_events enable row level security;
revoke all on public.customer_eligibility_events from public, anon, authenticated, service_role;
grant select on public.customer_eligibility_events to authenticated;
drop policy if exists customer_eligibility_events_management_read on public.customer_eligibility_events;
create policy customer_eligibility_events_management_read
  on public.customer_eligibility_events for select to authenticated
  using (app.has_min_role(organization_id, 'manager'::public.org_role));

-- One-time, rental-and-person-bound management approval for a Restricted
-- customer. It cannot be used for another rental or another customer.
create table if not exists public.customer_eligibility_commitment_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rental_id uuid not null,
  customer_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  actor_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  consumed_at timestamptz,
  constraint customer_eligibility_approvals_rental_fk
    foreign key (rental_id, organization_id)
    references public.rentals(id, organization_id) on delete cascade,
  constraint customer_eligibility_approvals_customer_fk
    foreign key (customer_id, organization_id)
    references public.customers(id, organization_id) on delete cascade
);

create index if not exists customer_eligibility_approvals_pending_idx
  on public.customer_eligibility_commitment_approvals (organization_id, rental_id, customer_id, created_at)
  where consumed_at is null;
create unique index if not exists customer_eligibility_approvals_one_pending_idx
  on public.customer_eligibility_commitment_approvals (organization_id, rental_id, customer_id)
  where consumed_at is null;

alter table public.customer_eligibility_commitment_approvals enable row level security;
revoke all on public.customer_eligibility_commitment_approvals from public, anon, authenticated, service_role;
grant select on public.customer_eligibility_commitment_approvals to authenticated;
drop policy if exists customer_eligibility_approvals_management_read on public.customer_eligibility_commitment_approvals;
create policy customer_eligibility_approvals_management_read
  on public.customer_eligibility_commitment_approvals for select to authenticated
  using (app.has_min_role(organization_id, 'manager'::public.org_role));

create or replace function app.guard_customer_eligibility_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  if new.eligibility_state is not distinct from old.eligibility_state then
    return new;
  end if;

  select e.id into v_event_id
    from public.customer_eligibility_events e
   where e.organization_id = old.organization_id
     and e.customer_id = old.id
     and e.previous_state = old.eligibility_state
     and e.new_state = new.eligibility_state
     and e.actor_id = (select auth.uid())
     and e.applied_at is null
   order by e.created_at desc, e.id
   limit 1
   for update;
  if v_event_id is null then
    raise exception 'Use the authorized customer eligibility action to change this status.'
      using errcode = '42501';
  end if;

  update public.customer_eligibility_events set applied_at = statement_timestamp()
   where id = v_event_id;
  return new;
end;
$$;

-- Eligibility can only be changed through the audited management transition.
-- A customer creation/import path may create the normal Can rent default, but
-- direct authenticated INSERTs cannot mint Restricted or DNR state.
create or replace function app.guard_customer_eligibility_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.eligibility_state is distinct from 'can_rent'::public.customer_eligibility_state then
    raise exception 'Customer eligibility must start as Can rent and can only be changed through the audited management action.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function app.guard_customer_eligibility_state() from public, anon, authenticated, service_role;
revoke all on function app.guard_customer_eligibility_insert() from public, anon, authenticated, service_role;
drop trigger if exists customers_guard_eligibility_state on public.customers;
create trigger customers_guard_eligibility_state
  before update of eligibility_state on public.customers
  for each row execute function app.guard_customer_eligibility_state();
drop trigger if exists customers_guard_eligibility_insert on public.customers;
create trigger customers_guard_eligibility_insert
  before insert on public.customers
  for each row execute function app.guard_customer_eligibility_insert();

-- Column-level grants provide an additional boundary for PostgREST and direct
-- SQL callers. The audited SECURITY DEFINER RPCs own the only supported write.
revoke update (eligibility_state) on public.customers from public, anon, authenticated, service_role;

create or replace function public.customer_eligibility_transition(
  p_customer_id uuid,
  p_new_state public.customer_eligibility_state,
  p_reason_category text,
  p_reason text,
  p_confidential_explanation text default null,
  p_related_rental_id uuid default null,
  p_related_incident_id uuid default null,
  p_review_on date default null
)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_actor uuid := (select auth.uid());
begin
  select c.* into v_customer
    from public.customers c where c.id = p_customer_id for update;
  if not found then raise exception 'Customer not found.' using errcode = 'P0002'; end if;
  if v_actor is null or not app.has_min_role(v_customer.organization_id, 'manager'::public.org_role) then
    raise exception 'Manager access is required to change customer eligibility.' using errcode = '42501';
  end if;
  if p_new_state not in ('flagged'::public.customer_eligibility_state,
                          'restricted'::public.customer_eligibility_state,
                          'do_not_rent'::public.customer_eligibility_state) then
    raise exception 'Use the reinstatement action to restore Can rent status.' using errcode = '23514';
  end if;
  if v_customer.eligibility_state = 'do_not_rent' then
    raise exception 'A Do not rent status can only be changed by an owner or agency admin using reinstatement.' using errcode = '42501';
  end if;
  if p_new_state = 'do_not_rent'
     and not app.has_min_role(v_customer.organization_id, 'admin'::public.org_role) then
    raise exception 'Owner or agency admin access is required to set Do not rent.' using errcode = '42501';
  end if;
  if p_reason_category not in ('safety','conduct','identity_verification','documentation','incident','other')
     or nullif(btrim(p_reason), '') is null then
    raise exception 'Select a reason category and record a reason.' using errcode = '23514';
  end if;
  if p_related_rental_id is not null and not exists (
    select 1 from public.rentals r where r.id = p_related_rental_id and r.organization_id = v_customer.organization_id
  ) then raise exception 'Related rental not found in this agency.' using errcode = 'P0002'; end if;
  if p_related_incident_id is not null and not exists (
    select 1 from public.incidents i where i.id = p_related_incident_id and i.organization_id = v_customer.organization_id
  ) then raise exception 'Related incident not found in this agency.' using errcode = 'P0002'; end if;

  insert into public.customer_eligibility_events (
    organization_id, customer_id, event_kind, previous_state, new_state,
    reason_category, reason, confidential_explanation, related_rental_id,
    related_incident_id, review_on, actor_id
  ) values (
    v_customer.organization_id, v_customer.id, 'status_change', v_customer.eligibility_state, p_new_state,
    p_reason_category, btrim(p_reason), nullif(btrim(p_confidential_explanation), ''),
    p_related_rental_id, p_related_incident_id, p_review_on, v_actor
  );
  update public.customers set eligibility_state = p_new_state where id = v_customer.id returning * into v_customer;
  return v_customer;
end;
$$;

create or replace function public.customer_eligibility_reinstate(
  p_customer_id uuid,
  p_reason_category text,
  p_reason text,
  p_confidential_explanation text default null
)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_actor uuid := (select auth.uid());
begin
  select c.* into v_customer
    from public.customers c where c.id = p_customer_id for update;
  if not found then raise exception 'Customer not found.' using errcode = 'P0002'; end if;
  if v_actor is null or v_customer.eligibility_state = 'can_rent' then
    raise exception 'Customer is already marked Can rent.' using errcode = '23514';
  end if;
  if v_customer.eligibility_state = 'do_not_rent' then
    if not app.has_min_role(v_customer.organization_id, 'admin'::public.org_role) then
      raise exception 'Only an owner or agency admin may reinstate a Do not rent customer.' using errcode = '42501';
    end if;
  elsif not app.has_min_role(v_customer.organization_id, 'manager'::public.org_role) then
    raise exception 'Manager access is required to reinstate this customer.' using errcode = '42501';
  end if;
  if p_reason_category not in ('safety','conduct','identity_verification','documentation','incident','other')
     or nullif(btrim(p_reason), '') is null then
    raise exception 'Select a reason category and record a reinstatement reason.' using errcode = '23514';
  end if;
  insert into public.customer_eligibility_events (
    organization_id, customer_id, event_kind, previous_state, new_state,
    reason_category, reason, confidential_explanation, actor_id
  ) values (
    v_customer.organization_id, v_customer.id, 'reinstatement', v_customer.eligibility_state,
    'can_rent'::public.customer_eligibility_state, p_reason_category, btrim(p_reason),
    nullif(btrim(p_confidential_explanation), ''), v_actor
  );
  update public.customers set eligibility_state = 'can_rent'::public.customer_eligibility_state
   where id = v_customer.id returning * into v_customer;
  return v_customer;
end;
$$;

create or replace function public.customer_eligibility_approve_commitment(
  p_rental_id uuid,
  p_customer_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
  v_customer public.customers;
  v_approval_id uuid;
begin
  select r.* into v_rental from public.rentals r where r.id = p_rental_id for update;
  if not found or v_rental.status not in ('draft'::public.rental_status, 'reserved'::public.rental_status, 'active'::public.rental_status) then
    raise exception 'A draft, reserved, or active rental is required.' using errcode = 'P0002';
  end if;
  if (select auth.uid()) is null or not app.has_min_role(v_rental.organization_id, 'manager'::public.org_role) then
    raise exception 'Manager access is required to approve a Restricted customer commitment.' using errcode = '42501';
  end if;
  select c.* into v_customer from public.customers c
   where c.id = p_customer_id and c.organization_id = v_rental.organization_id for update;
  if not found then raise exception 'Customer not found in this agency.' using errcode = 'P0002'; end if;
  if v_customer.eligibility_state <> 'restricted'::public.customer_eligibility_state then
    raise exception 'Only a Restricted customer requires commitment approval.' using errcode = '23514';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Record the reason for approving this Restricted customer commitment.' using errcode = '23514';
  end if;
  begin
    insert into public.customer_eligibility_commitment_approvals (
      organization_id, rental_id, customer_id, reason, actor_id
    ) values (v_rental.organization_id, v_rental.id, v_customer.id, btrim(p_reason), (select auth.uid()))
    returning id into v_approval_id;
  exception when unique_violation then
    raise exception 'A manager approval is already recorded for this customer and rental.' using errcode = '23505';
  end;
  return v_approval_id;
end;
$$;

create or replace function app.assert_customer_eligible_for_commitment(
  p_organization_id uuid,
  p_rental_id uuid,
  p_customer_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.customer_eligibility_state;
  v_approval_id uuid;
begin
  select c.eligibility_state into v_state
    from public.customers c where c.id = p_customer_id and c.organization_id = p_organization_id for update;
  if not found then raise exception 'Customer not found in this agency.' using errcode = 'P0002'; end if;
  if v_state = 'do_not_rent'::public.customer_eligibility_state then
    raise exception 'This customer is marked Do not rent. An owner or agency admin must reinstate the customer before a new rental commitment.' using errcode = '42501';
  end if;
  if v_state = 'restricted'::public.customer_eligibility_state then
    select a.id into v_approval_id
      from public.customer_eligibility_commitment_approvals a
     where a.organization_id = p_organization_id and a.rental_id = p_rental_id
       and a.customer_id = p_customer_id and a.consumed_at is null
     order by a.created_at desc, a.id
     limit 1 for update;
    if v_approval_id is null then
      raise exception 'Manager approval is required for this Restricted customer before confirming the rental.' using errcode = '42501';
    end if;
    update public.customer_eligibility_commitment_approvals
       set consumed_at = statement_timestamp() where id = v_approval_id;
  end if;
end;
$$;

create or replace function app.guard_customer_eligibility_rental_commitment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver record;
  v_check_commitment boolean := false;
begin
  if tg_op = 'INSERT' then
    v_check_commitment := new.status in ('reserved'::public.rental_status, 'active'::public.rental_status);
  else
    v_check_commitment :=
      (new.status = 'reserved'::public.rental_status
        and old.status is distinct from 'reserved'::public.rental_status)
      or (new.status = 'active'::public.rental_status
        and old.status not in ('reserved'::public.rental_status, 'active'::public.rental_status))
      or (new.customer_id is distinct from old.customer_id and new.status in ('reserved'::public.rental_status, 'active'::public.rental_status));
  end if;
  if not v_check_commitment then return new; end if;

  perform app.assert_customer_eligible_for_commitment(new.organization_id, new.id, new.customer_id);
  if tg_op = 'INSERT' or old.status is distinct from 'reserved'::public.rental_status then
    for v_driver in
      select distinct d.customer_id from public.rental_drivers d
       where d.organization_id = new.organization_id and d.rental_id = new.id
         and d.customer_id <> new.customer_id
    loop
      perform app.assert_customer_eligible_for_commitment(new.organization_id, new.id, v_driver.customer_id);
    end loop;
  end if;
  return new;
end;
$$;

create or replace function app.guard_customer_eligibility_driver_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
begin
  if tg_op = 'UPDATE' and new.customer_id is not distinct from old.customer_id then return new; end if;
  select r.* into v_rental from public.rentals r where r.id = new.rental_id and r.organization_id = new.organization_id;
  if not found then raise exception 'Rental not found.' using errcode = 'P0002'; end if;
  if v_rental.status in ('reserved'::public.rental_status, 'active'::public.rental_status) then
    if new.customer_id = v_rental.customer_id then
      return new;
    end if;
    perform app.assert_customer_eligible_for_commitment(new.organization_id, new.rental_id, new.customer_id);
  end if;
  return new;
end;
$$;

revoke all on function public.customer_eligibility_transition(uuid,public.customer_eligibility_state,text,text,text,uuid,uuid,date) from public, anon;
revoke all on function public.customer_eligibility_reinstate(uuid,text,text,text) from public, anon;
revoke all on function public.customer_eligibility_approve_commitment(uuid,uuid,text) from public, anon;
revoke all on function app.assert_customer_eligible_for_commitment(uuid,uuid,uuid) from public, anon, authenticated, service_role;
revoke all on function app.guard_customer_eligibility_state() from public, anon, authenticated, service_role;
revoke all on function app.guard_customer_eligibility_rental_commitment() from public, anon, authenticated, service_role;
revoke all on function app.guard_customer_eligibility_driver_assignment() from public, anon, authenticated, service_role;

grant execute on function public.customer_eligibility_transition(uuid,public.customer_eligibility_state,text,text,text,uuid,uuid,date) to authenticated;
grant execute on function public.customer_eligibility_reinstate(uuid,text,text,text) to authenticated;
grant execute on function public.customer_eligibility_approve_commitment(uuid,uuid,text) to authenticated;

drop trigger if exists rentals_guard_customer_eligibility_commitment on public.rentals;
create trigger rentals_guard_customer_eligibility_commitment
  before insert or update on public.rentals
  for each row execute function app.guard_customer_eligibility_rental_commitment();

drop trigger if exists rental_drivers_guard_customer_eligibility on public.rental_drivers;
create trigger rental_drivers_guard_customer_eligibility
  before insert or update on public.rental_drivers
  for each row execute function app.guard_customer_eligibility_driver_assignment();

-- A hard delete must not erase an eligibility restriction or its audit trail.
-- Archiving and explicit management reinstatement remain available.
create or replace function app.guard_customer_delete_with_eligibility_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.eligibility_state <> 'can_rent'::public.customer_eligibility_state
     or exists (
       select 1 from public.customer_eligibility_events e
        where e.organization_id = old.organization_id and e.customer_id = old.id
     ) then
    raise exception 'This customer has an eligibility record. Archive the profile; eligibility history cannot be removed by deleting the customer.'
      using errcode = '23514';
  end if;
  return old;
end;
$$;

revoke all on function app.guard_customer_delete_with_eligibility_history() from public, anon, authenticated, service_role;
drop trigger if exists customers_guard_eligibility_delete on public.customers;
create trigger customers_guard_eligibility_delete
  before delete on public.customers
  for each row execute function app.guard_customer_delete_with_eligibility_history();

-- Keep the existing profile-delete affordance aligned with the new guard. The
-- return shape is unchanged; only customers with retained eligibility history
-- are newly classified as not deletable.
create or replace function public.customer_usage(p_customer_id uuid)
returns table (
  rentals_count bigint,
  driver_on_count bigint,
  payments_count bigint,
  documents_count bigint,
  can_delete boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_eligibility_state public.customer_eligibility_state;
begin
  select c.organization_id, c.eligibility_state
    into v_organization_id, v_eligibility_state
    from public.customers c where c.id = p_customer_id;
  if v_organization_id is null or not app.is_org_member(v_organization_id) then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;
  return query
  with counts as (
    select
      (select count(*) from public.rentals r where r.organization_id = v_organization_id and r.customer_id = p_customer_id) as rentals,
      (select count(*) from public.rental_drivers d where d.organization_id = v_organization_id and d.customer_id = p_customer_id) as driver_on,
      (select count(*) from public.payments p where p.organization_id = v_organization_id and p.customer_id = p_customer_id) as payments,
      (select count(*) from public.customer_documents d where d.organization_id = v_organization_id and d.customer_id = p_customer_id) as documents,
      exists (select 1 from public.customer_eligibility_events e where e.organization_id = v_organization_id and e.customer_id = p_customer_id) as has_eligibility_history
  )
  select counts.rentals, counts.driver_on, counts.payments, counts.documents,
    counts.rentals = 0 and counts.driver_on = 0 and counts.payments = 0
      and not counts.has_eligibility_history and v_eligibility_state = 'can_rent'::public.customer_eligibility_state
  from counts;
end;
$$;

revoke all on function public.customer_usage(uuid) from public, anon;
grant execute on function public.customer_usage(uuid) to authenticated;

