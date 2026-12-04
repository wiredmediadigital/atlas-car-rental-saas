-- =============================================================================
-- 20261203101200_customer_communications.sql
--
-- WP10 — Customer Communications. A durable queue, and the events that fill
-- it.
--
-- WHAT WAS ALREADY HERE
--
-- A working email transport (`_shared/team-email.ts`), a rendering layout, a
-- verified provider and three messages that use them: a team invitation, an
-- account closure notice and a booking acknowledgement. None of those is a
-- CUSTOMER communication about a hire, and none of them is queued — each is
-- sent inline by the request that caused it, which is right for three
-- messages and wrong for eleven.
--
-- WHY A QUEUE AND NOT INLINE SENDS
--
-- Three reasons, in the order they bite.
--
-- A send that happens inside the transaction that issued an invoice makes the
-- provider's availability a condition of invoicing. The right failure for a
-- mail provider being down is a message that goes late, not a document that
-- cannot be raised.
--
-- A send that happens after the transaction has no record if the process
-- dies, and an agency asked "did the customer get the invoice?" has nothing
-- to look at.
--
-- And a retry needs somewhere to retry FROM. Without a row, the second
-- attempt is a second message.
--
-- THE QUEUE IS ALSO THE HISTORY
--
-- Deliberately one table, not two. A separate "delivery log" fed from a queue
-- that deletes what it sends is two records of the same fact, and the first
-- time they disagree nobody can say what was sent. A row here is created when
-- the event happens and keeps its outcome forever.
--
-- DUPLICATE SUPPRESSION IS STRUCTURAL
--
-- Every enqueue carries a `dedupe_key` derived from the thing that happened —
-- `invoice:<id>`, `payment:<id>`, `overdue:<rental>:<date>` — and the key is
-- unique per agency. A retried transaction, a trigger that fires twice, a
-- scheduler run twice in one day: all produce one row. This is the same
-- mechanism `booking_leads` uses, for the same reason.
--
-- WHAT A CUSTOMER MAY DECLINE, AND WHAT THEY MAY NOT
--
-- Reminders are a courtesy and can be switched off. An invoice, a receipt and
-- a completion record are what the agency owes them and are not marketing; a
-- preference that silenced those would make the product a way to bill people
-- without telling them. The split is one function, so it is one decision in
-- one place.
--
-- A SUPPRESSED MESSAGE IS STILL A ROW. Silently not sending is how an agency
-- ends up believing a customer was told something.
-- =============================================================================

set search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. What can be said, and what can happen to it
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'customer_message_kind') then
    create type public.customer_message_kind as enum (
      'booking_confirmed',
      'rental_started',
      'pickup_reminder',
      'return_reminder',
      'rental_overdue',
      'rental_extended',
      'invoice_issued',
      'payment_receipt',
      'balance_reminder',
      'deposit_released',
      'rental_completed'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'customer_message_state') then
    create type public.customer_message_state as enum (
      -- Waiting to be sent, or waiting to be tried again.
      'pending',
      -- The provider accepted it. Receipt is not confirmed and is not claimed.
      'sent',
      -- The last attempt failed and another is due.
      'failed',
      -- Never sent, on purpose, with the reason recorded.
      'suppressed',
      -- Tried enough times. A person has to decide what happens now.
      'abandoned'
    );
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. What a customer may decline
-- -----------------------------------------------------------------------------

alter table public.customers
  add column if not exists reminders_opted_out_at timestamptz;

comment on column public.customers.reminders_opted_out_at is
  'When this customer asked not to receive reminders. Reminders only: an invoice, a receipt and a completion record are what the agency owes them, and a preference that silenced those would make the product a way to bill people without telling them.';

/** Whether a kind is a courtesy the customer may switch off. */
create or replace function app.customer_message_is_reminder(p_kind public.customer_message_kind)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_kind in (
    'pickup_reminder', 'return_reminder', 'rental_overdue', 'balance_reminder'
  );
$$;

comment on function app.customer_message_is_reminder(public.customer_message_kind) is
  'Which messages a customer may decline. One function so the split between a courtesy and an obligation is one decision in one place.';

revoke all on function app.customer_message_is_reminder(public.customer_message_kind)
  from public, anon;
grant execute on function app.customer_message_is_reminder(public.customer_message_kind)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. The queue, which is also the history
-- -----------------------------------------------------------------------------

create table if not exists public.customer_messages (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,

  customer_id uuid,
  rental_id   uuid,

  kind  public.customer_message_kind not null,
  state public.customer_message_state not null default 'pending',

  /*
   * The address as it was when the event happened.
   *
   * Snapshotted rather than joined for the same reason an invoice snapshots
   * its customer: an address corrected next March must not change what last
   * October's history says a message was sent to.
   */
  to_email text not null check (char_length(to_email) <= 320),
  to_name  text not null default '' check (char_length(to_name) <= 200),

  /*
   * What the message is about, as facts rather than as prose. The wording
   * lives in the Edge Function, so a change to the words is a deploy and not
   * a migration, and a message queued before the change still renders.
   */
  context jsonb not null default '{}'::jsonb,

  /*
   * Derived from the thing that happened: `invoice:<id>`, `payment:<id>`,
   * `overdue:<rental>:<date>`. Unique per agency, so a retried transaction, a
   * trigger that fires twice and a scheduler run twice in one day all produce
   * one row.
   */
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),

  attempts        integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  /** A short category, never a provider payload and never a key. */
  last_detail     text check (last_detail is null or char_length(last_detail) <= 500),

  created_at timestamptz not null default now(),
  sent_at    timestamptz,

  /*
   * Tenant-scoped, so a message cannot name another agency's customer or
   * booking, and the COLUMN LIST on `set null` is not decoration.
   *
   * Without it PostgreSQL nulls every referencing column, and
   * `organization_id` is `not null` — so deleting a customer would fail with a
   * constraint violation from a table nobody was looking at. Naming the column
   * keeps the agency on the row, which is what row level security reads.
   */
  constraint customer_messages_customer_fkey
    foreign key (customer_id, organization_id)
    references public.customers (id, organization_id) on delete set null (customer_id),
  constraint customer_messages_rental_fkey
    foreign key (rental_id, organization_id)
    references public.rentals (id, organization_id) on delete set null (rental_id),

  -- Sent means sent. A row claiming both at once is a row nobody can read.
  constraint customer_messages_sent_coherent check ((state = 'sent') = (sent_at is not null))
);

comment on table public.customer_messages is
  'Every message the agency owes a customer, from the moment the event happened to the outcome of the last attempt. The queue and the delivery history in one table: two records of the same fact would eventually disagree, and then nobody could say what was sent.';

create unique index if not exists customer_messages_dedupe_idx
  on public.customer_messages (organization_id, dedupe_key);

create index if not exists customer_messages_due_idx
  on public.customer_messages (next_attempt_at)
  where state in ('pending', 'failed');

create index if not exists customer_messages_rental_idx
  on public.customer_messages (rental_id, created_at desc)
  where rental_id is not null;

create index if not exists customer_messages_customer_idx
  on public.customer_messages (customer_id, created_at desc)
  where customer_id is not null;

alter table public.customer_messages enable row level security;

drop policy if exists customer_messages_select on public.customer_messages;
create policy customer_messages_select on public.customer_messages
  for select to authenticated
  using (app.is_org_member(organization_id));

/*
 * `authenticated` is revoked first, not only `anon`. Supabase's default
 * privileges grant insert, update and delete on every new table to both, so
 * granting select alone would leave the other three standing -- and "the only
 * writer is the enqueue function" would be a claim rather than a fact.
 */
revoke all on table public.customer_messages from anon, authenticated;
grant select on table public.customer_messages to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Putting something in the queue
--
-- SECURITY DEFINER because every caller is a trigger running inside somebody
-- else's transaction, and none of them should need a write grant on this
-- table. It takes no decisions of its own beyond the two below.
-- -----------------------------------------------------------------------------

create or replace function app.enqueue_customer_message(
  p_organization_id uuid,
  p_customer_id     uuid,
  p_rental_id       uuid,
  p_kind            public.customer_message_kind,
  p_dedupe_key      text,
  p_context         jsonb default '{}'::jsonb
)
returns public.customer_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_message  public.customer_messages;
  v_state    public.customer_message_state := 'pending';
  v_detail   text;
begin
  select * into v_customer from public.customers c where c.id = p_customer_id;

  /*
   * A message with nowhere to go is still recorded.
   *
   * The alternative -- returning quietly -- is how an agency ends up
   * believing a customer was told something. The row says it was not, and
   * why, and the history can be read.
   */
  if v_customer.id is null or coalesce(btrim(v_customer.email), '') = '' then
    v_state := 'suppressed';
    v_detail := 'No email address on the customer record.';
  elsif app.customer_message_is_reminder(p_kind)
        and v_customer.reminders_opted_out_at is not null then
    v_state := 'suppressed';
    v_detail := 'The customer has asked not to receive reminders.';
  end if;

  insert into public.customer_messages (
    organization_id, customer_id, rental_id, kind, state,
    to_email, to_name, context, dedupe_key, last_detail
  )
  values (
    p_organization_id,
    p_customer_id,
    p_rental_id,
    p_kind,
    v_state,
    coalesce(nullif(btrim(v_customer.email), ''), 'unknown@invalid'),
    coalesce(v_customer.display_name, ''),
    coalesce(p_context, '{}'::jsonb),
    p_dedupe_key,
    v_detail
  )
  on conflict (organization_id, dedupe_key) do nothing
  returning * into v_message;

  -- The conflict path: somebody got there first, which is the point.
  if v_message.id is null then
    select * into v_message
    from public.customer_messages m
    where m.organization_id = p_organization_id and m.dedupe_key = p_dedupe_key;
  end if;

  return v_message;
end;
$$;

comment on function app.enqueue_customer_message(uuid, uuid, uuid, public.customer_message_kind, text, jsonb) is
  'Queues one message, once. A duplicate key returns the message already queued rather than raising; a customer with no address, or who has declined reminders, gets a suppressed row saying so.';

revoke all on function app.enqueue_customer_message(uuid, uuid, uuid, public.customer_message_kind, text, jsonb)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. The events that fill it
--
-- Triggers rather than calls inside each operation, so a message cannot be
-- forgotten by a future caller that posts a payment a new way. Each one runs
-- in the transaction that caused it: the event and the obligation to say so
-- commit together or neither does.
-- -----------------------------------------------------------------------------

create or replace function app.queue_rental_lifecycle_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.customer_message_kind;
begin
  if new.status is not distinct from old.status then
    return null;
  end if;

  v_kind := case new.status
    when 'reserved'  then 'booking_confirmed'::public.customer_message_kind
    when 'active'    then 'rental_started'::public.customer_message_kind
    when 'completed' then 'rental_completed'::public.customer_message_kind
    else null
  end;

  if v_kind is null then
    return null;
  end if;

  perform app.enqueue_customer_message(
    new.organization_id, new.customer_id, new.id, v_kind,
    v_kind::text || ':' || new.id::text,
    jsonb_build_object(
      'reference', new.reference,
      'starts_at', new.starts_at,
      'ends_at', new.ends_at,
      'currency', new.currency,
      'total_minor', new.total_minor,
      'balance_due_minor', new.balance_due_minor
    )
  );

  return null;
end;
$$;

revoke all on function app.queue_rental_lifecycle_message() from public, anon, authenticated;

drop trigger if exists rentals_queue_lifecycle_message on public.rentals;
create trigger rentals_queue_lifecycle_message
  after update of status on public.rentals
  for each row execute function app.queue_rental_lifecycle_message();

create or replace function app.queue_rental_extension_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.extension_count <= coalesce(old.extension_count, 0) then
    return null;
  end if;

  perform app.enqueue_customer_message(
    new.organization_id, new.customer_id, new.id, 'rental_extended',
    -- The count is in the key, so a second extension is a second message.
    'rental_extended:' || new.id::text || ':' || new.extension_count::text,
    jsonb_build_object(
      'reference', new.reference,
      'ends_at', new.ends_at,
      'currency', new.currency,
      'total_minor', new.total_minor
    )
  );

  return null;
end;
$$;

revoke all on function app.queue_rental_extension_message() from public, anon, authenticated;

drop trigger if exists rentals_queue_extension_message on public.rentals;
create trigger rentals_queue_extension_message
  after update of extension_count on public.rentals
  for each row execute function app.queue_rental_extension_message();

create or replace function app.queue_invoice_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
begin
  if new.status <> 'issued' or old.status = 'issued' then
    return null;
  end if;

  select * into v_rental from public.rentals r where r.id = new.rental_id;
  if v_rental.id is null then
    return null;
  end if;

  perform app.enqueue_customer_message(
    new.organization_id, v_rental.customer_id, new.rental_id,
    'invoice_issued', 'invoice_issued:' || new.id::text,
    jsonb_build_object(
      'document_number', new.document_number,
      'kind', new.kind,
      'reference', v_rental.reference,
      'currency', new.currency,
      'total_minor', new.total_minor
    )
  );

  return null;
end;
$$;

revoke all on function app.queue_invoice_message() from public, anon, authenticated;

drop trigger if exists rental_invoices_queue_message on public.rental_invoices;
create trigger rental_invoices_queue_message
  after update of status on public.rental_invoices
  for each row execute function app.queue_invoice_message();

create or replace function app.queue_payment_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.rentals;
begin
  /*
   * Money RECEIVED against a booking, and nothing else.
   *
   * Not a refund, which is a conversation the desk is already having; not a
   * deposit, which is the customer's own money being held and is not a
   * payment they made; and not an internal deposit transfer, which is not a
   * customer event at all.
   */
  if new.direction <> 'inbound'
     or new.purpose <> 'rental_charge'
     or new.rental_id is null
     or new.voided_at is not null
     or new.deposit_transfer_id is not null then
    return null;
  end if;

  select * into v_rental from public.rentals r where r.id = new.rental_id;
  if v_rental.id is null then
    return null;
  end if;

  perform app.enqueue_customer_message(
    new.organization_id, coalesce(new.customer_id, v_rental.customer_id), new.rental_id,
    'payment_receipt', 'payment_receipt:' || new.id::text,
    jsonb_build_object(
      'reference', v_rental.reference,
      'currency', new.currency,
      'amount_minor', new.amount_minor,
      'method', new.method,
      'paid_at', new.paid_at,
      'balance_due_minor', v_rental.balance_due_minor
    )
  );

  return null;
end;
$$;

revoke all on function app.queue_payment_receipt() from public, anon, authenticated;

drop trigger if exists payments_queue_receipt on public.payments;
create trigger payments_queue_receipt
  after insert on public.payments
  for each row execute function app.queue_payment_receipt();

-- -----------------------------------------------------------------------------
-- 6. The messages that are due because of the clock
--
-- These have no event to hang on: nothing happens when a hire is twenty-four
-- hours from its return. A scheduled caller asks this function what is due,
-- and the dedupe keys make asking twice harmless.
--
-- `service_role` only. It is the scheduler's job, not a signed-in user's, and
-- a per-agency loop run by anybody who happened to be logged in would send a
-- different set of messages depending on who was at their desk.
-- -----------------------------------------------------------------------------

create or replace function app.enqueue_due_customer_reminders(
  p_organization_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental record;
  v_queued integer := 0;
begin
  -- Pick-up tomorrow.
  for v_rental in
    select r.* from public.rentals r
    where (p_organization_id is null or r.organization_id = p_organization_id)
      and r.status = 'reserved'
      and r.starts_at > now()
      and r.starts_at <= now() + interval '24 hours'
  loop
    perform app.enqueue_customer_message(
      v_rental.organization_id, v_rental.customer_id, v_rental.id, 'pickup_reminder',
      'pickup_reminder:' || v_rental.id::text,
      jsonb_build_object('reference', v_rental.reference, 'starts_at', v_rental.starts_at));
    v_queued := v_queued + 1;
  end loop;

  -- Due back tomorrow.
  for v_rental in
    select r.* from public.rentals r
    where (p_organization_id is null or r.organization_id = p_organization_id)
      and r.status = 'active'
      and r.ends_at > now()
      and r.ends_at <= now() + interval '24 hours'
  loop
    perform app.enqueue_customer_message(
      v_rental.organization_id, v_rental.customer_id, v_rental.id, 'return_reminder',
      'return_reminder:' || v_rental.id::text,
      jsonb_build_object('reference', v_rental.reference, 'ends_at', v_rental.ends_at));
    v_queued := v_queued + 1;
  end loop;

  -- Overdue, once a day. The date is in the key, so a scheduler run hourly
  -- does not send twenty-four of them.
  for v_rental in
    select r.* from public.rentals r
    where (p_organization_id is null or r.organization_id = p_organization_id)
      and public.rental_is_overdue(r.status, r.ends_at, r.returned_at)
  loop
    perform app.enqueue_customer_message(
      v_rental.organization_id, v_rental.customer_id, v_rental.id, 'rental_overdue',
      'rental_overdue:' || v_rental.id::text || ':' || (now() at time zone 'UTC')::date::text,
      jsonb_build_object('reference', v_rental.reference, 'ends_at', v_rental.ends_at));
    v_queued := v_queued + 1;
  end loop;

  /*
   * Money still owed on a finished hire, once a week.
   *
   * Finished deliberately: an outstanding balance never blocks a return, so a
   * completed hire can still owe money, and that is the case most likely to
   * go uncollected. A week in the key rather than a day, because a daily
   * reminder about a bill is not a reminder.
   */
  for v_rental in
    select r.* from public.rentals r
    where (p_organization_id is null or r.organization_id = p_organization_id)
      and r.status = 'completed'
      and r.balance_due_minor > 0
      and r.ends_at < now() - interval '7 days'
  loop
    perform app.enqueue_customer_message(
      v_rental.organization_id, v_rental.customer_id, v_rental.id, 'balance_reminder',
      'balance_reminder:' || v_rental.id::text || ':' ||
        to_char(now() at time zone 'UTC', 'IYYY-IW'),
      jsonb_build_object(
        'reference', v_rental.reference,
        'currency', v_rental.currency,
        'balance_due_minor', v_rental.balance_due_minor));
    v_queued := v_queued + 1;
  end loop;

  return v_queued;
end;
$$;

comment on function app.enqueue_due_customer_reminders(uuid) is
  'Queues the reminders the clock has made due. Safe to call repeatedly: every key is derived from the booking and, where the message repeats, the day or the week it belongs to.';

revoke all on function app.enqueue_due_customer_reminders(uuid) from public, anon, authenticated;
grant execute on function app.enqueue_due_customer_reminders(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 7. Sending, and trying again
-- -----------------------------------------------------------------------------

/**
 * Takes the next messages to send, and marks them taken.
 *
 * `for update skip locked` so two senders running at once take different
 * work rather than one of them waiting. The attempt is counted here, before
 * the send: a process that dies mid-send must not leave a row that looks
 * untried, because that row would be sent forever.
 */
create or replace function app.customer_messages_claim(p_limit integer default 25)
returns setof public.customer_messages
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select m.id
    from public.customer_messages m
    where m.state in ('pending', 'failed')
      and m.next_attempt_at <= now()
    order by m.next_attempt_at
    limit greatest(1, least(coalesce(p_limit, 25), 200))
    for update skip locked
  )
  update public.customer_messages m
     set attempts = m.attempts + 1,
         -- Pushed out of the way of the next claim, so a sender that dies
         -- does not have its work picked up a second later.
         next_attempt_at = now() + interval '5 minutes'
   from due
   where m.id = due.id
  returning m.*;
end;
$$;

revoke all on function app.customer_messages_claim(integer) from public, anon, authenticated;
grant execute on function app.customer_messages_claim(integer) to service_role;

/**
 * What happened to one attempt.
 *
 * Five attempts and then a person has to decide. A queue that retries forever
 * is a queue nobody looks at, and the failures worth knowing about are the
 * ones that will not fix themselves.
 */
create or replace function app.customer_message_record_outcome(
  p_message_id uuid,
  p_sent       boolean,
  p_detail     text
)
returns public.customer_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.customer_messages;
begin
  select * into v_message from public.customer_messages m where m.id = p_message_id for update;
  if v_message.id is null then
    raise exception 'That message does not exist.' using errcode = 'P0002';
  end if;

  if p_sent then
    update public.customer_messages
       set state = 'sent', sent_at = now(), last_detail = left(coalesce(p_detail, ''), 500)
     where id = p_message_id
    returning * into v_message;
    return v_message;
  end if;

  update public.customer_messages
     set state = case
                   when attempts >= 5 then 'abandoned'::public.customer_message_state
                   else 'failed'::public.customer_message_state
                 end,
         -- Backing off: five minutes, then twenty, then an hour and a quarter.
         next_attempt_at = now() + (interval '5 minutes' * power(3, least(attempts, 3))),
         last_detail = left(coalesce(p_detail, ''), 500)
   where id = p_message_id
  returning * into v_message;

  return v_message;
end;
$$;

revoke all on function app.customer_message_record_outcome(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function app.customer_message_record_outcome(uuid, boolean, text) to service_role;

-- -----------------------------------------------------------------------------
-- 7b. The three the sender can actually reach
--
-- PostgREST exposes `public` and `graphql_public` and nothing else, so an Edge
-- Function calling `app.customer_messages_claim` through supabase-js gets a
-- 404 from the API rather than a permission error from the database. These are
-- thin wrappers and nothing more: no logic, no second copy of a rule, and
-- SECURITY INVOKER, so the definer functions underneath still decide
-- everything. `service_role` holds execute on them and nobody else does, which
-- is the same boundary as before -- a signed-in member who could claim work
-- would take it away from the sender.
-- -----------------------------------------------------------------------------

create or replace function public.enqueue_due_customer_reminders(
  p_organization_id uuid default null
)
returns integer
language sql
set search_path = ''
as $$
  select app.enqueue_due_customer_reminders(p_organization_id);
$$;

create or replace function public.customer_messages_claim(p_limit integer default 25)
returns setof public.customer_messages
language sql
set search_path = ''
as $$
  select * from app.customer_messages_claim(p_limit);
$$;

create or replace function public.customer_message_record_outcome(
  p_message_id uuid,
  p_sent       boolean,
  p_detail     text
)
returns public.customer_messages
language sql
set search_path = ''
as $$
  select app.customer_message_record_outcome(p_message_id, p_sent, p_detail);
$$;

revoke all on function public.enqueue_due_customer_reminders(uuid)
  from public, anon, authenticated;
revoke all on function public.customer_messages_claim(integer)
  from public, anon, authenticated;
revoke all on function public.customer_message_record_outcome(uuid, boolean, text)
  from public, anon, authenticated;

grant execute on function public.enqueue_due_customer_reminders(uuid) to service_role;
grant execute on function public.customer_messages_claim(integer) to service_role;
grant execute on function public.customer_message_record_outcome(uuid, boolean, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- 8. What the agency can see
-- -----------------------------------------------------------------------------

create or replace view public.customer_message_log
with (security_invoker = true) as
select
  m.id,
  m.organization_id,
  m.customer_id,
  c.display_name as customer_name,
  m.rental_id,
  r.reference as rental_reference,
  m.kind,
  m.state,
  m.to_email,
  m.to_name,
  m.context,
  m.attempts,
  m.next_attempt_at,
  m.last_detail,
  m.created_at,
  m.sent_at,
  app.customer_message_is_reminder(m.kind) as is_reminder
from public.customer_messages m
left join public.customers c on c.id = m.customer_id
left join public.rentals r   on r.id = m.rental_id;

comment on view public.customer_message_log is
  'Every message the agency owes a customer and what became of it, with the customer and booking resolved. A projection of public.customer_messages; stores nothing.';

revoke all on public.customer_message_log from anon, authenticated;
grant select on public.customer_message_log to authenticated;

-- -----------------------------------------------------------------------------
-- 9. The purge has to empty what this added
-- -----------------------------------------------------------------------------

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    -- GPS
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    -- notifications
    'notification_preferences', 'notification_states', 'notification_events',
    -- WP10: what the agency said to its customers, emptied before the
    -- customers and rentals it points at
    'customer_messages',
    -- team
    'organization_team_events', 'organization_invitations', 'organization_members',
    -- expenses (expenses.maintenance_id points at a record emptied below)
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    -- financing
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    -- public booking (references vehicles, customers and rentals)
    'booking_leads',
    -- maintenance and incidents: both reference vehicles with on delete
    -- restrict, so they are emptied before the fleet
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    -- assignment children and assignment-scoped evidence
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies',
    'rental_vehicle_assignments',
    -- rentals and customers; allocations reference invoices and payments,
    -- pricing amendments reference the charge lines, deposit release
    -- authorizations reference both payments and rentals, and invoices
    -- reference the rental they document
    'payment_allocations',
    'rental_invoices',
    'rental_pricing_amendments',
    'rental_deposit_releases',
    -- WP9: corrections point at the charge line they produced, so they are
    -- emptied before it
    'rental_odometer_corrections',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    'rental_line_items', 'rental_drivers', 'payments', 'rentals', 'customers',
    -- fleet
    'vehicle_documents', 'vehicle_images', 'vehicles',
    -- settings
    'organization_settings',
    -- security
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Every tenant-scoped table a closing agency is emptied of, in deletion order. Explicit on purpose: a table missing from this list is a table the purge silently leaves behind. Add new tenant tables here in the same change that creates them.';

revoke all on function app.organization_purge_tables() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Self-check
-- -----------------------------------------------------------------------------

do $verify$
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'customer_messages'
  ) then
    raise exception 'WP10: customer_messages is missing.';
  end if;

  if not exists (
    select 1 from pg_index i
     where i.indexrelid = 'public.customer_messages_dedupe_idx'::regclass and i.indisunique
  ) then
    raise exception 'WP10: duplicate suppression is not structural.';
  end if;

  if has_table_privilege('authenticated', 'public.customer_messages', 'insert') then
    raise exception 'WP10: a client can queue a message directly.';
  end if;

  if has_table_privilege('anon', 'public.customer_message_log', 'select') then
    raise exception 'WP10: anon can read the message log.';
  end if;

  if not ('customer_messages' = any(app.organization_purge_tables())) then
    raise exception 'WP10: the purge would leave customer messages behind.';
  end if;

  /*
   * The sender reaches these through PostgREST, which exposes `public` alone.
   * A function that exists only in `app` is a function the Edge Function gets
   * a 404 for -- which looks like a missing deployment rather than a missing
   * grant, and is the kind of thing nobody finds until the queue has been
   * quietly full for a week.
   */
  if not has_function_privilege(
       'service_role', 'public.customer_messages_claim(integer)', 'execute'
     ) then
    raise exception 'WP10: the sender cannot claim work.';
  end if;

  if has_function_privilege(
       'authenticated', 'public.customer_messages_claim(integer)', 'execute'
     ) then
    raise exception 'WP10: a signed-in user can claim the sender''s work.';
  end if;
end
$verify$;
