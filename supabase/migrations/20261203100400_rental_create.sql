-- =============================================================================
-- WP5A — a reservation is created in one piece, or not at all
--
-- WHAT WAS THERE. The booking wizard made a rental in four separate requests:
-- insert the rental, insert the drivers, insert the charges, confirm. If one
-- of the later three failed, the browser issued a fifth request to delete the
-- rental it had just made. That compensation is not a transaction. It fails
-- when the connection drops, when the tab is closed, when the delete is itself
-- refused -- and what it leaves behind is a rental with no driver and no
-- charges, holding a vehicle nobody booked.
--
-- A retry made it worse rather than better: nothing tied the second attempt to
-- the first, so a customer who clicked twice got two contracts for one hire.
--
-- WHAT THIS IS. One function, one transaction. Everything commits or nothing
-- does, and a retry that carries the same key returns the rental the first
-- attempt made rather than making a second.
--
-- SECURITY INVOKER, deliberately and importantly. This is not a way around the
-- checks: row level security, the billing gate, the pricing-terms trigger and
-- the manager rule for a negotiated rate all apply exactly as they do to the
-- four requests it replaces. What it changes is atomicity, not authority.
--
-- THE HIRE CHARGE IS WORKED OUT HERE. The wizard used to compute it and send
-- it, which is a second pricing engine in the browser -- the one thing the
-- work package says not to build. Days times the agreed rate, or one starting
-- charge for the whole hire, decided by the model, in the same place the rest
-- of the money is decided.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. A retried creation is the same creation
--
-- The `payments` precedent: a uuid the caller mints once per attempt, unique
-- per agency where it is given, and frozen once written.
-- -----------------------------------------------------------------------------

alter table public.rentals
  add column if not exists creation_idempotency_key uuid;

comment on column public.rentals.creation_idempotency_key is
  'The key the caller minted for this creation attempt, if it gave one. A retry carrying it is answered with this rental rather than making a second contract for one hire.';

create unique index if not exists rentals_creation_idempotency_idx
  on public.rentals (organization_id, creation_idempotency_key)
  where creation_idempotency_key is not null;

drop trigger if exists rentals_freeze_creation_key on public.rentals;
create trigger rentals_freeze_creation_key
  before update on public.rentals
  for each row execute function app.freeze_columns('creation_idempotency_key');

-- -----------------------------------------------------------------------------
-- 2. Confirming a hire that bills its estimate requires the estimate
--
-- A draft may be incomplete -- that is what a draft is for, and the existing
-- rule is left alone. A confirmation may not: a Model C contract confirmed
-- with no estimate would bill nothing for the distance and then present the
-- customer with the whole of it at return, which is precisely the surprise the
-- up-front policy exists to avoid. A deliberate zero is an answer and is
-- accepted; a blank is not one and must never be read as zero.
--
-- Placed in rental_confirm rather than only in the creation path, because a
-- draft saved today can be confirmed tomorrow from the rental screen, and the
-- rule has to hold wherever the confirmation happens.
-- -----------------------------------------------------------------------------

do $confirm$
declare
  v_oid        oid;
  v_definition text;
  v_anchor     text := 'perform app.billing_require_write(v_rental.organization_id);';
  v_guard      text;
begin
  v_guard :=
    ' if v_rental.distance_billing = ''upfront_estimate''' ||
    '    and v_rental.estimated_distance is null then' ||
    '   raise exception ''This hire charges the estimated distance with the contract, so it needs an estimate before it can be confirmed.''' ||
    '     using errcode = ''23514'',' ||
    '           hint = ''Enter the distance the customer expects to drive. Zero is a valid answer.'';' ||
    ' end if;' ||
    ' perform app.post_rental_estimated_distance_charge(p_rental_id);';

  select p.oid into v_oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_confirm';

  if v_oid is null then
    raise exception 'WP5A: public.rental_confirm does not exist.';
  end if;

  v_definition := pg_get_functiondef(v_oid);

  if position(v_anchor in v_definition) = 0 then
    raise exception 'WP5A: the billing anchor is missing from public.rental_confirm.';
  end if;

  if position('post_rental_estimated_distance_charge' in v_definition) > 0 then
    return;
  end if;

  execute replace(v_definition, v_anchor, v_anchor || v_guard);
end;
$confirm$;

-- -----------------------------------------------------------------------------
-- 3. The reservation, in one transaction
-- -----------------------------------------------------------------------------

create or replace function public.rental_create(
  p_vehicle_id uuid,
  p_customer_id uuid,
  p_primary_driver_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_billable_days integer,
  p_tax_rate_bps integer,
  p_additional_driver_ids uuid[] default '{}',
  p_pickup_location text default null,
  p_return_location text default null,
  p_tax_label text default null,
  p_notes text default null,
  p_deposit_minor bigint default 0,
  p_pricing_model public.rental_pricing_model default 'daily',
  p_daily_rate_minor bigint default 0,
  p_base_charge_minor bigint default 0,
  p_distance_rate_minor bigint default 0,
  p_included_distance integer default 0,
  p_estimated_distance integer default null,
  p_extras jsonb default '[]'::jsonb,
  p_confirm boolean default false,
  p_idempotency_key uuid default null
)
returns public.rentals
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_org     uuid;
  v_rental  public.rentals;
  v_amount  bigint;
  v_extra   jsonb;
  v_kind    public.rental_charge_kind;
  v_order   integer := 1;
begin
  /*
   * The agency comes from the vehicle, not from the caller. Row level security
   * already means the caller can only see vehicles belonging to agencies they
   * are a member of, so this both removes a parameter nobody should be
   * choosing and makes the rental's agency agree with its vehicle's by
   * construction rather than by hope.
   */
  select v.organization_id into v_org
    from public.vehicles v where v.id = p_vehicle_id;

  if v_org is null then
    raise exception 'That vehicle is not in your fleet.' using errcode = 'P0002';
  end if;

  -- Answered from the first attempt, before anything is written and before any
  -- cap or guard is consulted. A retry must not be refused by the work its own
  -- first attempt completed.
  if p_idempotency_key is not null then
    select * into v_rental from public.rentals r
     where r.organization_id = v_org and r.creation_idempotency_key = p_idempotency_key;
    if v_rental.id is not null then
      return v_rental;
    end if;
  end if;

  insert into public.rentals (
    organization_id, vehicle_id, customer_id, starts_at, ends_at,
    pickup_location, return_location, currency, daily_rate_minor, billable_days,
    deposit_minor, tax_rate_bps, tax_label, notes,
    pricing_model, base_charge_minor, distance_rate_minor, included_distance,
    estimated_distance, status, creation_idempotency_key
  )
  select
    v_org, p_vehicle_id, p_customer_id, p_starts_at, p_ends_at,
    nullif(btrim(coalesce(p_pickup_location, '')), ''),
    nullif(btrim(coalesce(p_return_location, '')), ''),
    -- The vehicle's currency, for the same reason as the agency: nothing in
    -- Pevvy converts between currencies, so a contract quoting one the vehicle
    -- is not priced in states a different quantity of money.
    v.currency, p_daily_rate_minor, p_billable_days,
    greatest(coalesce(p_deposit_minor, 0), 0), coalesce(p_tax_rate_bps, 0),
    nullif(btrim(coalesce(p_tax_label, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    p_pricing_model, p_base_charge_minor, p_distance_rate_minor, p_included_distance,
    p_estimated_distance, 'draft', p_idempotency_key
  from public.vehicles v where v.id = p_vehicle_id
  returning * into v_rental;

  insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
  values (v_org, v_rental.id, p_primary_driver_id, 'primary'::public.rental_driver_role);

  insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
  select distinct v_org, v_rental.id, d, 'additional'::public.rental_driver_role
    from unnest(coalesce(p_additional_driver_ids, '{}'::uuid[])) as d
   where d is distinct from p_primary_driver_id;

  /*
   * The hire charge, from the agreed terms rather than from the browser. A
   * starting charge is written with a quantity of 1 deliberately: an extension
   * adds days to this line's quantity, and multiplying a one-time charge by
   * the days would bill it a second time.
   */
  if v_rental.pricing_model in ('base_distance', 'base_included') then
    v_amount := v_rental.base_charge_minor;
    if v_amount > 0 then
      insert into public.rental_line_items (
        organization_id, rental_id, kind, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
      values (v_org, v_rental.id, 'base_rental', 'Starting charge', 1,
              v_amount, v_amount, v_rental.currency, true, 0);
    end if;
  else
    v_amount := v_rental.daily_rate_minor * greatest(coalesce(p_billable_days, 0), 0);
    if v_amount > 0 then
      insert into public.rental_line_items (
        organization_id, rental_id, kind, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
      values (v_org, v_rental.id, 'base_rental',
              p_billable_days || ' ' ||
                case when p_billable_days = 1 then 'day' else 'days' end || ' of hire',
              p_billable_days, v_rental.daily_rate_minor, v_amount,
              v_rental.currency, true, 0);
    end if;
  end if;

  /*
   * The extras the desk added. `base_rental` and `distance` are refused here
   * rather than accepted and ignored: the first is worked out above and the
   * second by the odometer, and a caller sending either has misunderstood
   * something it is better to be told about.
   */
  for v_extra in select * from jsonb_array_elements(coalesce(p_extras, '[]'::jsonb))
  loop
    v_kind := (v_extra ->> 'kind')::public.rental_charge_kind;

    if v_kind in ('base_rental', 'distance') then
      raise exception
        'The hire charge and the distance charge are worked out by Pevvy, not sent with the booking.'
        using errcode = '42501';
    end if;

    insert into public.rental_line_items (
      organization_id, rental_id, kind, description, quantity,
      unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
    values (
      v_org, v_rental.id, v_kind,
      coalesce(nullif(btrim(v_extra ->> 'description'), ''), 'Charge'),
      coalesce((v_extra ->> 'quantity')::numeric, 1),
      coalesce((v_extra ->> 'unit_amount_minor')::bigint, 0),
      (v_extra ->> 'amount_minor')::bigint,
      v_rental.currency,
      coalesce((v_extra ->> 'is_taxable')::boolean, true),
      v_order);
    v_order := v_order + 1;
  end loop;

  /*
   * The estimate needs no call here: `rentals_post_estimated_distance` posted
   * it when the row was inserted, which is also how a converted booking
   * request gets one. A draft without an estimate is still a draft;
   * `rental_confirm` is where one becomes required, because that is where the
   * contract is agreed.
   */
  if coalesce(p_confirm, false) then
    v_rental := public.rental_confirm(v_rental.id);
  end if;

  select * into v_rental from public.rentals r where r.id = v_rental.id;
  return v_rental;
end;
$fn$;

revoke all on function public.rental_create(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, integer, uuid[], text, text, text, text,
  bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb,
  boolean, uuid) from public, anon;

grant execute on function public.rental_create(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, integer, uuid[], text, text, text, text,
  bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb,
  boolean, uuid) to authenticated, service_role;

comment on function public.rental_create(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, integer, uuid[], text, text, text, text,
  bigint, public.rental_pricing_model, bigint, bigint, bigint, integer, integer, jsonb,
  boolean, uuid) is
  'Creates a reservation whole: the rental, its drivers, the hire charge, the extras, the estimated distance where the hire bills one, and the confirmation. One transaction, so a failure anywhere leaves no rental holding a vehicle nobody booked. SECURITY INVOKER, so row level security, the billing gate and the pricing-terms trigger apply exactly as they do to a direct insert. A retry carrying the same key is answered with the rental the first attempt made.';

-- -----------------------------------------------------------------------------
-- 4. The migration checks its own work
-- -----------------------------------------------------------------------------

do $verify$
declare
  v_ok boolean;
begin
  select position('post_rental_estimated_distance_charge' in pg_get_functiondef(p.oid)) > 0
    into v_ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_confirm';
  if not v_ok then
    raise exception 'WP5A: rental_confirm does not post the estimated distance charge.';
  end if;

  select exists (
    select 1 from pg_index i where i.indexrelid = 'public.rentals_creation_idempotency_idx'::regclass
  ) into v_ok;
  if not v_ok then
    raise exception 'WP5A: the creation idempotency index is missing.';
  end if;

  select has_function_privilege('anon', p.oid, 'EXECUTE') into v_ok
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rental_create';
  if v_ok then
    raise exception 'WP5A: anon can execute public.rental_create.';
  end if;
end;
$verify$;
