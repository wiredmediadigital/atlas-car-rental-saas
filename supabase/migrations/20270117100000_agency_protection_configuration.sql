-- =============================================================================
-- Agency protection configuration and the recorded protection decision.
--
-- WHAT THIS IS, AND WHAT IT DELIBERATELY IS NOT
--
-- Protection already exists in this schema as an optional-product lifecycle:
-- `optional_products.lifecycle_class = 'full_duration_protection'`, posted
-- through the ordinary rental line ledger and the ordinary tax snapshot, with
-- its commercial facts frozen into `rental_line_item_optional_products`. That
-- architecture is reused here in full. This migration adds no second product
-- catalogue, no second price or tax path, no protection-specific charge kind
-- and no pricing anywhere but the database.
--
-- What it adds is the configuration the catalogue genuinely lacks -- package
-- grouping, classification, customer excess, coverage wording, display order
-- and an offered-at-checkout switch -- a vehicle applicability list, and a
-- recorded protection decision on the rental.
--
-- WHAT IS NOT INVENTED. Every new column is nullable and ships empty. No
-- default coverage, no default excess, no legal wording and no classification
-- is written for any agency. A damage waiver is the agency waiving its own
-- recovery right; it is not insurance, and `protection_classification` records
-- what the agency says it sells. Nothing here represents this product, or its
-- publisher, as an insurer.
--
-- WHAT IS NOT ENFORCED RETROACTIVELY. Staging carries three rentals with two
-- live protection lines each -- two of them completed, and therefore locked by
-- `app.guard_optional_product_reversal` with no legal operation that could
-- make them conform. A uniqueness constraint over "one live protection per
-- rental" would be unsatisfiable on existing data, so mutual exclusion here is
-- a posting-time refusal on new selections only. There is no table constraint,
-- no NOT VALID constraint and no retroactive validation. Existing
-- multi-protection rentals keep loading, invoicing, extending and completing
-- exactly as they do today.
--
-- WHAT IS NOT BACKFILLED. `declined` is never inferred. Absence of a
-- protection line is ambiguous between declined, not offered and never
-- recorded, so every pre-existing rental without exactly attributable
-- protection lands in `not_recorded`. The nine legacy `kind = 'insurance'`
-- lines with no attribution row stay `not_recorded` too: their price basis,
-- duration and tax attribution were never captured, which is why the
-- amendment paths already refuse them.
--
-- WHAT IS NOT LINKED. Deposits. Nothing here reads or writes a deposit
-- requirement, and taking protection does not reduce one.
--
-- NOTHING IS RELAXED. The reversal lock, the manager-only correction pathway,
-- the issued-invoice attribution gate, the `app.r4_*_verified` markers and the
-- security definer grant tightness are all untouched. Four functions in this
-- lineage carry patches from two or three separate migrations, so every change
-- to one below is applied with the same pg_get_functiondef/replace/assert
-- pattern the lineage already uses. No earlier function body is re-issued.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue configuration. Additive, nullable, unset by default.
-- -----------------------------------------------------------------------------

alter table public.optional_products
  add column if not exists package_group text,
  add column if not exists protection_classification text,
  add column if not exists customer_excess_minor bigint,
  add column if not exists coverage_conditions text,
  add column if not exists coverage_exclusions text,
  add column if not exists display_order integer,
  add column if not exists offered_at_checkout boolean;

alter table public.optional_products
  add constraint optional_products_package_group_length check (
    package_group is null or char_length(btrim(package_group)) between 1 and 100
  ),
  add constraint optional_products_classification_supported check (
    protection_classification is null or protection_classification in (
      'damage_waiver', 'theft_waiver', 'liability_cover',
      'roadside_assistance', 'personal_accident', 'other'
    )
  ),
  -- A product an agency classifies as protection must live in the protection
  -- lifecycle. This closes the half of the classification gap that can be
  -- closed honestly: an agency that means to sell protection can no longer
  -- record that intent on a product the lifecycle ignores.
  add constraint optional_products_classification_is_protection check (
    protection_classification is null or lifecycle_class = 'full_duration_protection'
  ),
  add constraint optional_products_customer_excess_non_negative check (
    customer_excess_minor is null or customer_excess_minor >= 0
  ),
  add constraint optional_products_coverage_conditions_length check (
    coverage_conditions is null or char_length(coverage_conditions) <= 2000
  ),
  add constraint optional_products_coverage_exclusions_length check (
    coverage_exclusions is null or char_length(coverage_exclusions) <= 2000
  ),
  add constraint optional_products_display_order_non_negative check (
    display_order is null or display_order >= 0
  );

comment on column public.optional_products.package_group is
  'Presentational grouping label for alternative protection packages, such as a tier name. It groups choices in the interface and enforces nothing; mutual exclusion is one live protection per rental, applied at posting time.';
comment on column public.optional_products.protection_classification is
  'The agency''s own description of what it sells. A waiver is the agency waiving its recovery right and is not insurance. Pevvy records this; it is never the insurer or the waiver provider.';
comment on column public.optional_products.customer_excess_minor is
  'Amount the customer remains liable for, in the product currency minor unit. Null means the agency has not stated one; it is never defaulted or inferred.';
comment on column public.optional_products.coverage_conditions is
  'Agency-authored conditions shown with this package. Ships empty and is never generated.';
comment on column public.optional_products.coverage_exclusions is
  'Agency-authored exclusions shown with this package. Ships empty and is never generated.';
comment on column public.optional_products.display_order is
  'Ascending display position within a package group. Null sorts after any stated order.';
comment on column public.optional_products.offered_at_checkout is
  'True when this package is offered at handover. Null means the agency has not configured checkout for protection, and the checkout decision guard stays inert for that agency.';

-- -----------------------------------------------------------------------------
-- 2. Vehicle applicability. Absence of rows means the product applies to the
--    whole fleet; a row per vehicle is never materialised to express that.
-- -----------------------------------------------------------------------------

create table if not exists public.optional_product_vehicles (
  organization_id uuid not null,
  optional_product_id uuid not null,
  vehicle_id uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (optional_product_id, vehicle_id),
  foreign key (optional_product_id, organization_id)
    references public.optional_products(id, organization_id) on delete cascade,
  foreign key (vehicle_id, organization_id)
    references public.vehicles(id, organization_id) on delete restrict
);

create index if not exists optional_product_vehicles_vehicle_idx
  on public.optional_product_vehicles(organization_id, vehicle_id);

alter table public.optional_product_vehicles enable row level security;
revoke all on public.optional_product_vehicles from anon, authenticated;
grant select on public.optional_product_vehicles to authenticated;
drop policy if exists optional_product_vehicles_select on public.optional_product_vehicles;
create policy optional_product_vehicles_select on public.optional_product_vehicles
  for select to authenticated using (app.is_org_member(organization_id));

comment on table public.optional_product_vehicles is
  'Which vehicles an Optional Product applies to. No rows for a product means it applies to every vehicle in the agency; the whole fleet is never written out.';

-- -----------------------------------------------------------------------------
-- 3. The recorded protection decision.
--
--    Four states, and `not_recorded` is the default for every row that already
--    exists. `not_applicable` means no protection was offered or none was
--    eligible, and it is distinguishable from `declined` by a direct read of
--    this one column -- which is the point of having both.
--
--    `authenticated` holds UPDATE on rentals one column at a time
--    (20261118100000 enumerated the columns that existed then), so these new
--    columns carry no client UPDATE privilege.
--
--    INSERT is a different story and the grant does not help there at all:
--    20260813090600:68 granted table-level INSERT on rentals and
--    20261118100000:14 revoked UPDATE only, so a later column is covered by
--    that INSERT grant automatically. The guard trigger below is therefore the
--    boundary on INSERT rather than a second lock, and it is also the second
--    lock on UPDATE should a later migration re-run the grant loop.
-- -----------------------------------------------------------------------------

alter table public.rentals
  add column if not exists protection_decision text not null default 'not_recorded',
  add column if not exists protection_decision_at timestamptz,
  add column if not exists protection_decision_by uuid references auth.users(id) on delete set null,
  add column if not exists protection_package_id uuid,
  add column if not exists protection_terms jsonb;

-- The package pointer is tenant-bound by its own key, the same shape
-- optional_product_vehicles uses. The column list on SET NULL -- PostgreSQL 15
-- and later -- is what makes that possible here: it nulls the pointer alone and
-- leaves organization_id, which is NOT NULL, untouched. Without it a composite
-- key is unusable, because a bare SET NULL nulls every referencing column and
-- RESTRICT would break the agency purge, which removes optional_products while
-- rentals still reference them.
alter table public.rentals
  add constraint rentals_protection_package_fkey
  foreign key (protection_package_id, organization_id)
    references public.optional_products (id, organization_id)
    on delete set null (protection_package_id);

alter table public.rentals
  add constraint rentals_protection_decision_supported check (
    protection_decision in ('accepted', 'declined', 'not_applicable', 'not_recorded')
  ),
  -- No decision on file means no provenance on file either.
  add constraint rentals_protection_decision_provenance check (
    protection_decision <> 'not_recorded'
    or (protection_decision_at is null
        and protection_decision_by is null
        and protection_package_id is null
        and protection_terms is null)
  );

comment on column public.rentals.protection_decision is
  'What is on file about protection for this rental: accepted, declined, not_applicable (none offered or eligible), or not_recorded. not_recorded is the default for every rental that predates this capability and is never written by a new checkout; it exists so history can say that nothing is known. declined is only ever written by an explicit staff action and is never backfilled.';
comment on column public.rentals.protection_decision_at is
  'Server timestamp at which the decision was recorded. Never a customer signature and never a client-supplied time.';
comment on column public.rentals.protection_decision_by is
  'The staff member who recorded the decision, or the member who sold the protection. Null where no single actor can be attributed.';
comment on column public.rentals.protection_package_id is
  'The protection package the decision concerns. Null on an accepted rental means more than one protection selection is recorded and no single package can be attributed -- the legacy multi-protection shape -- or that the package has since been deleted.';
comment on column public.rentals.protection_terms is
  'The commercial terms frozen when the decision was recorded: price basis, currency, billable days, charge, tax components, customer excess and coverage wording. Frozen once per selection and not recomputed, so later catalogue edits cannot restate what was agreed.';

create or replace function app.guard_rental_protection_decision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  -- INSERT. A brand-new rental cannot have a decision yet: there is nothing to
  -- have decided about and no line to derive one from. The column-level UPDATE
  -- grant does not protect this path at all -- 20260813090600:68 granted
  -- table-level INSERT on rentals and 20261118100000 revoked only UPDATE, so a
  -- table-level INSERT grant automatically covers columns added afterwards,
  -- these five included. Without this branch a client could POST a rental
  -- carrying protection_decision = 'accepted', a time of its own choosing and
  -- a colleague's id, with no line item, no tax and no charge behind it, and
  -- nothing would ever re-derive it.
  --
  -- It is neutralised rather than refused, which is the shape
  -- app.set_rental_distance_unit (20261202100600:93-120) already uses for a
  -- column the client has no business stating: a stated decision is discarded
  -- and the row is created in the only state a new rental can honestly be in.
  -- Refusing would also be sound, but it would break any legacy caller that
  -- submits a whole row for a reason that has nothing to do with protection.
  if tg_op = 'INSERT' then
    if coalesce(current_setting('pevvy.protection_decision_write', true), '') <> 'on' then
      new.protection_decision := 'not_recorded';
      new.protection_decision_at := null;
      new.protection_decision_by := null;
      new.protection_package_id := null;
      new.protection_terms := null;
    end if;
    return new;
  end if;

  -- UPDATE. An unchanged resubmission is not a write.
  if new.protection_decision is not distinct from old.protection_decision
     and new.protection_decision_at is not distinct from old.protection_decision_at
     and new.protection_decision_by is not distinct from old.protection_decision_by
     and new.protection_package_id is not distinct from old.protection_package_id
     and new.protection_terms is not distinct from old.protection_terms then
    return new;
  end if;

  -- The package pointer's own foreign key clears itself when a catalogue
  -- product is deleted, which reaches here as an UPDATE of that column alone.
  -- The agency purge removes optional_products before rentals, so refusing it
  -- would break account closure. Clearing a pointer is also the one direction
  -- that cannot invent an association.
  if coalesce(current_setting('pevvy.protection_decision_write', true), '') <> 'on'
     and old.protection_package_id is not null
     and new.protection_package_id is null
     and new.protection_decision is not distinct from old.protection_decision
     and new.protection_decision_at is not distinct from old.protection_decision_at
     and new.protection_decision_by is not distinct from old.protection_decision_by
     and new.protection_terms is not distinct from old.protection_terms then
    return new;
  end if;

  if coalesce(current_setting('pevvy.protection_decision_write', true), '') <> 'on' then
    raise exception 'The protection decision follows the protection recorded on this rental; it is not set by editing the rental.'
      using errcode = '42501';
  end if;
  return new;
end;
$fn$;

revoke all on function app.guard_rental_protection_decision() from public, anon, authenticated, service_role;

drop trigger if exists rentals_guard_protection_decision on public.rentals;
create trigger rentals_guard_protection_decision
before insert or update of
  protection_decision, protection_decision_at, protection_decision_by,
  protection_package_id, protection_terms
on public.rentals
for each row execute function app.guard_rental_protection_decision();

-- The package pointer's tenancy is enforced by `rentals_protection_package_fkey`
-- above, declared rather than checked, so there is no tenant trigger here. A
-- key cannot be bypassed by a path nobody thought of, which a trigger on a
-- column list can.

-- -----------------------------------------------------------------------------
-- 3b. The decision that was made is never rewritten.
--
--     A manager's authorized correction moves the current decision -- an
--     accepted rental whose only protection line is reversed becomes
--     not_recorded, with its provenance cleared. The reversal line keeps actor,
--     reason and code, so the CHARGE stays auditable, but the DECISION did not:
--     after the correction the rental said nothing was ever known, which for a
--     damage dispute is the wrong thing to be unable to answer.
--
--     The directive is explicit that a financial correction may not rewrite the
--     protection decision. So the decision is not made immutable -- it has to
--     move, because the ledger moved -- and the history is made append-only
--     instead. The current state stays one readable column derived from the
--     ledger; what was decided, by whom and when survives every later
--     correction.
--
--     Keeping provenance populated while the state said not_recorded was the
--     alternative, and it is worse: it would break the provenance constraint
--     above and leave a rental claiming no decision is on file while carrying
--     one's fingerprints.
-- -----------------------------------------------------------------------------

create table if not exists public.rental_protection_decision_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rental_id uuid not null,
  from_decision text not null check (
    from_decision in ('accepted', 'declined', 'not_applicable', 'not_recorded')
  ),
  to_decision text not null check (
    to_decision in ('accepted', 'declined', 'not_applicable', 'not_recorded')
  ),
  -- The package, the terms and the causing line are recorded identifiers, not
  -- foreign keys, and deliberately so. A history row says what was true when it
  -- was written; a key that nulled the package when a catalogue product was
  -- later deleted would reach back and alter the record, which is the exact
  -- thing this table exists to prevent. It is the reasoning
  -- customer_eligibility_events.actor_id already uses for its actor, applied to
  -- every pointer here rather than just one.
  protection_package_id uuid,
  protection_terms jsonb,
  -- Null for a staff-recorded decision, which has no charge behind it.
  line_item_id uuid,
  recorded_by uuid,
  recorded_at timestamptz not null default clock_timestamp(),
  -- The rental is the exception: this is tenant data about that rental, and the
  -- composite key is what keeps the two agencies' columns honest. Cascade only
  -- removes history with its subject, which is not a rewrite.
  constraint rental_protection_decision_events_rental_fk
    foreign key (rental_id, organization_id)
    references public.rentals(id, organization_id) on delete cascade
);

create index if not exists rental_protection_decision_events_rental_idx
  on public.rental_protection_decision_events (organization_id, rental_id, recorded_at);

alter table public.rental_protection_decision_events enable row level security;
revoke all on public.rental_protection_decision_events
  from public, anon, authenticated, service_role;
grant select on public.rental_protection_decision_events to authenticated;
drop policy if exists rental_protection_decision_events_select
  on public.rental_protection_decision_events;
create policy rental_protection_decision_events_select
  on public.rental_protection_decision_events for select to authenticated
  using (app.is_org_member(organization_id));

comment on table public.rental_protection_decision_events is
  'Append-only history of every protection decision transition on a rental: what it was, what it became, the package and frozen terms at the time, the line that caused it, the acting staff member and a server timestamp. A later financial correction moves the current decision but can never rewrite what this says was decided.';

-- Append-only, enforced rather than intended. No client role holds INSERT,
-- UPDATE or DELETE, and this refuses the two that would rewrite history even
-- from a definer. The agency purge is the one exception: an organization being
-- purged is being erased entirely, and history that outlived its tenant would
-- be a retention problem rather than an audit trail.
create or replace function app.guard_protection_decision_events_append_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_org uuid := coalesce(old.organization_id, new.organization_id);
begin
  if tg_op = 'DELETE' and exists (
    select 1 from public.organizations o
     where o.id = v_org and o.purge_started_at is not null
  ) then
    return old;
  end if;
  raise exception 'The protection decision history is append-only.' using errcode = '42501';
end;
$fn$;

revoke all on function app.guard_protection_decision_events_append_only()
  from public, anon, authenticated, service_role;

drop trigger if exists rental_protection_decision_events_append_only
  on public.rental_protection_decision_events;
create trigger rental_protection_decision_events_append_only
before update or delete on public.rental_protection_decision_events
for each row execute function app.guard_protection_decision_events_append_only();

-- -----------------------------------------------------------------------------
-- 4. One deterministic projection of the recorded facts.
--
--    The decision is derived from the protection actually recorded on the
--    rental, so it cannot drift away from the ledger. It is deterministic and
--    idempotent: running it twice writes nothing the second time, which also
--    keeps `app.r4_rental_fingerprint` -- which hashes the whole rentals row --
--    stable across a preview and its confirmation.
--
--    It never produces `declined` or `not_applicable`. Those are staff
--    statements, so a recorded one survives the absence of a charge and only an
--    actual protection selection overwrites it.
-- -----------------------------------------------------------------------------

create or replace function app.sync_protection_decision(p_rental_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
  v_live integer;
  v_fact public.rental_line_item_optional_products;
  v_product public.optional_products;
  v_decision text;
  v_at timestamptz;
  v_by uuid;
  v_package uuid;
  v_terms jsonb;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if v_rental.id is null then return null; end if;

  -- Extension rows carry the same lifecycle as the selection they lengthen.
  -- They are more of the same protection, not another protection, so only
  -- root selections are counted.
  select count(*) into v_live
    from public.rental_line_item_optional_products f
   where f.rental_id = p_rental_id
     and f.lifecycle_class = 'full_duration_protection'
     and not f.is_extension
     and not exists (
       select 1 from public.rental_line_items rev
        where rev.reverses_line_item_id = f.line_item_id
     );

  if v_live = 0 then
    if v_rental.protection_decision in ('declined', 'not_applicable') then
      return v_rental.protection_decision;
    end if;
    v_decision := 'not_recorded';
    v_at := null; v_by := null; v_package := null; v_terms := null;

  elsif v_live = 1 then
    select f.* into v_fact
      from public.rental_line_item_optional_products f
     where f.rental_id = p_rental_id
       and f.lifecycle_class = 'full_duration_protection'
       and not f.is_extension
       and not exists (
         select 1 from public.rental_line_items rev
          where rev.reverses_line_item_id = f.line_item_id
       );
    v_decision := 'accepted';
    v_at := v_fact.selection_at;
    select l.created_by into v_by
      from public.rental_line_items l where l.id = v_fact.line_item_id;
    v_package := v_fact.product_id;

    -- Frozen once per selection. A later catalogue edit must not restate the
    -- terms a customer already agreed to.
    if coalesce(v_rental.protection_terms ->> 'line_item_id', '') = v_fact.line_item_id::text then
      v_terms := v_rental.protection_terms;
    else
      select * into v_product from public.optional_products where id = v_fact.product_id;
      v_terms := jsonb_build_object(
        'source', 'rental_selection',
        'line_item_id', v_fact.line_item_id,
        'product_id', v_fact.product_id,
        'product_name', v_fact.product_name,
        'package_group', v_product.package_group,
        'protection_classification', v_product.protection_classification,
        'pricing_basis', v_fact.pricing_basis,
        'unit_price_minor', v_fact.unit_price_minor,
        'currency', v_fact.currency,
        'quantity', v_fact.quantity,
        'billable_days', v_fact.billable_days,
        'service_starts_at', v_fact.service_starts_at,
        'service_ends_at', v_fact.service_ends_at,
        'charge_minor', (
          select l.amount_minor from public.rental_line_items l
           where l.id = v_fact.line_item_id
        ),
        'tax_components', coalesce((
          select jsonb_agg(jsonb_build_object(
            'tax_id', s.tax_id, 'tax_version_id', s.tax_version_id,
            'display_name', s.display_name, 'rate_ppm', s.rate_ppm,
            'taxable_base_minor', s.taxable_base_minor, 'tax_minor', s.tax_minor
          ) order by s.component_order)
            from public.rental_line_item_tax_snapshots s
           where s.rental_line_item_id = v_fact.line_item_id
        ), '[]'::jsonb),
        'customer_excess_minor', v_product.customer_excess_minor,
        'coverage_conditions', v_product.coverage_conditions,
        'coverage_exclusions', v_product.coverage_exclusions
      );
    end if;

  else
    -- More than one live protection selection. Protection was accepted and
    -- that is not in doubt; which package, and on what terms, cannot be
    -- reconstructed. The package and the terms stay null rather than naming
    -- an arbitrary one of them. `protection_decision = 'accepted' and
    -- protection_package_id is null` is the direct read for this shape.
    v_decision := 'accepted';
    select min(f.selection_at) into v_at
      from public.rental_line_item_optional_products f
     where f.rental_id = p_rental_id
       and f.lifecycle_class = 'full_duration_protection'
       and not f.is_extension
       and not exists (
         select 1 from public.rental_line_items rev
          where rev.reverses_line_item_id = f.line_item_id
       );
    v_by := null; v_package := null; v_terms := null;
  end if;

  if v_rental.protection_decision is not distinct from v_decision
     and v_rental.protection_decision_at is not distinct from v_at
     and v_rental.protection_decision_by is not distinct from v_by
     and v_rental.protection_package_id is not distinct from v_package
     and v_rental.protection_terms is not distinct from v_terms then
    return v_decision;
  end if;

  perform set_config('pevvy.protection_decision_write', 'on', true);
  update public.rentals set
    protection_decision = v_decision,
    protection_decision_at = v_at,
    protection_decision_by = v_by,
    protection_package_id = v_package,
    protection_terms = v_terms
   where id = p_rental_id;
  perform set_config('pevvy.protection_decision_write', '', true);

  -- The transition, written before the correction that may undo it can erase
  -- the fact that it happened. Because this is the only place the projection
  -- writes, it is also the only place history can go missing from.
  insert into public.rental_protection_decision_events (
    organization_id, rental_id, from_decision, to_decision,
    protection_package_id, protection_terms, line_item_id, recorded_by
  ) values (
    v_rental.organization_id, p_rental_id,
    v_rental.protection_decision, v_decision,
    coalesce(v_package, v_rental.protection_package_id),
    coalesce(v_terms, v_rental.protection_terms),
    v_fact.line_item_id,
    coalesce(v_by, auth.uid())
  );
  return v_decision;
end;
$fn$;

revoke all on function app.sync_protection_decision(uuid) from public, anon, authenticated;
grant execute on function app.sync_protection_decision(uuid) to service_role;

comment on function app.sync_protection_decision(uuid) is
  'Projects the protection recorded on a rental onto its decision columns. Deterministic and idempotent. Produces only accepted or not_recorded; a staff-recorded declined or not_applicable survives the absence of a charge.';

-- -----------------------------------------------------------------------------
-- 5. Selling protection records the decision; removing it moves the decision
--    back. One trigger covers both, and every path that reaches either.
--
--    DEFERRED, and that is the whole point. `app.post_taxed_line_item` writes
--    the line first and its tax snapshot afterwards, so a trigger that fired
--    on the line insert would freeze terms with an empty tax component list.
--    Running at commit means the frozen terms are written once, from facts
--    that are all present: the line, its snapshot and the attribution row.
--
--    A removal is not re-interpreted as a decline -- that would be inference.
--    It returns the rental to not_recorded, and the reversal line keeps the
--    audit trail.
-- -----------------------------------------------------------------------------

create or replace function app.record_protection_decision_for_line()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_fact public.rental_line_item_optional_products;
begin
  if new.reverses_line_item_id is not null then
    select * into v_fact from public.rental_line_item_optional_products
     where line_item_id = new.reverses_line_item_id;
  else
    select * into v_fact from public.rental_line_item_optional_products
     where line_item_id = new.id;
  end if;
  if v_fact.line_item_id is null
     or v_fact.lifecycle_class <> 'full_duration_protection'
     or v_fact.is_extension then
    return null;
  end if;
  perform app.sync_protection_decision(v_fact.rental_id);
  return null;
end;
$fn$;

revoke all on function app.record_protection_decision_for_line() from public, anon, authenticated, service_role;

drop trigger if exists rental_line_items_record_protection_decision on public.rental_line_items;
create constraint trigger rental_line_items_record_protection_decision
after insert on public.rental_line_items
deferrable initially deferred
for each row execute function app.record_protection_decision_for_line();

-- -----------------------------------------------------------------------------
-- 6. Posting-time mutual exclusion, and the decision write on selection.
--
--    Patched into the live function bodies, never re-issued: these four
--    functions carry corrections from 20261219, 20261220, 20261221, 20261224
--    and 20261225, and rewriting any of them from the original source would
--    silently discard the handover and commitment rules.
-- -----------------------------------------------------------------------------

do $migration$
declare
  v_definition text;
  v_before text;
  -- Anchored on the closed-rental refusal, which both functions raise AFTER
  -- the commencement check. A completed rental is closed before it is
  -- anything else, and injecting ahead of this made it answer "already has
  -- protection" to somebody whose real problem was that the rental was over.
  v_anchor constant text :=
    '  if v_rental.status in (''cancelled'', ''completed'') then' || E'\n' ||
    '    raise exception ''This rental is closed; no Optional Products can be added.'' using errcode = ''42501'';' || E'\n' ||
    '  end if;';
  v_exclusion constant text :=
    E'\n' ||
    '  if v_product.lifecycle_class = ''full_duration_protection'' and exists (' || E'\n' ||
    '    select 1 from public.rental_line_item_optional_products f' || E'\n' ||
    '     where f.rental_id = p_rental_id' || E'\n' ||
    '       and f.lifecycle_class = ''full_duration_protection''' || E'\n' ||
    '       and not f.is_extension' || E'\n' ||
    '       and f.product_id is distinct from p_product_id' || E'\n' ||
    '       and not exists (select 1 from public.rental_line_items rev where rev.reverses_line_item_id = f.line_item_id)' || E'\n' ||
    '  ) then' || E'\n' ||
    '    raise exception ''This rental already has protection. Remove the protection it has before adding a different one.'' using errcode = ''23505'';' || E'\n' ||
    '  end if;';
begin
  ---------------------------------------------------------------------------
  -- Posting refuses a second, different protection selection.
  ---------------------------------------------------------------------------
  v_definition := pg_get_functiondef(
    'public.rental_add_optional_product(uuid,uuid,integer,bigint,uuid[],uuid)'::regprocedure
  );
  v_before := v_definition;
  v_definition := replace(v_definition, v_anchor, v_anchor || v_exclusion);
  if v_definition = v_before
     or position('Remove the protection it has before adding a different one.' in v_definition) = 0 then
    raise exception 'Protection mutual exclusion could not be bound to Optional Product posting; refusing partial migration.';
  end if;
  -- The guards this patch must not have disturbed.
  if position('not in (''active'', ''reserved'', ''draft'')' in v_definition) = 0
     or position('Optional Products cannot be added until a supported invoice correction is available.' in v_definition) = 0 then
    raise exception 'An existing Optional Product posting guard was lost; refusing partial migration.';
  end if;
  execute v_definition;

  ---------------------------------------------------------------------------
  -- The preview has to agree with posting, or the interface offers an action
  -- that fails.
  ---------------------------------------------------------------------------
  v_definition := pg_get_functiondef(
    'public.rental_optional_product_preview(uuid,uuid,integer)'::regprocedure
  );
  v_before := v_definition;
  v_definition := replace(v_definition, v_anchor, v_anchor || v_exclusion);
  if v_definition = v_before
     or position('Remove the protection it has before adding a different one.' in v_definition) = 0 then
    raise exception 'Protection mutual exclusion could not be bound to the Optional Product preview; refusing partial migration.';
  end if;
  if position('not in (''active'', ''reserved'', ''draft'')' in v_definition) = 0
     or position('Optional Products cannot be added until a supported invoice correction is available.' in v_definition) = 0 then
    raise exception 'An existing Optional Product preview guard was lost; refusing partial migration.';
  end if;
  execute v_definition;

  -- `app.capture_optional_product_line` is deliberately NOT patched. It already
  -- carries corrections from 20261219, 20261221 and 20261224, and the decision
  -- cannot be recorded from inside it anyway: it runs before the tax snapshot
  -- its frozen terms need. The deferred trigger above does that work instead.
  if position('Protection can only be selected before rental commencement.'
       in pg_get_functiondef('app.capture_optional_product_line()'::regprocedure)) = 0 then
    raise exception 'The Optional Product capture guard is not in the state this migration expects.';
  end if;
end;
$migration$;

-- -----------------------------------------------------------------------------
-- 6b. Recording a decision must not invalidate an outstanding amendment quote.
--
--     `app.r4_rental_fingerprint` hashes `to_jsonb(r)` -- the whole rentals row
--     -- so putting the decision on that row makes recording one move the
--     fingerprint, and `rental_early_handover_confirm` and
--     `rental_extension_confirm` then refuse with 40001, "Rental or financial
--     facts changed after preview." Section 7 requires a decision before
--     reserved becomes active, so without this the desk would be told to record
--     a decision and then told its quote was stale for having done so -- on
--     every retry, because a decision stamps a fresh server timestamp each
--     time, so it would never settle.
--
--     The five decision columns are therefore excluded from the row hash, and
--     this is why that is safe rather than convenient: every financial
--     consequence of a decision is already hashed elsewhere in this
--     fingerprint. Accepting protection posts a rental line, and the line term
--     below hashes each line with `to_jsonb(op)` of its attribution row, so an
--     acceptance still invalidates the quote -- correctly, because the money
--     did change. A decline or a not-applicable moves no money, and now moves
--     no fingerprint either.
--
--     `updated_at` goes with them, and for a plainer reason: `to_jsonb(r)`
--     already hashes every other column of the row, so a mirror of "something
--     on this row changed" adds no detection power whatsoever. It can only
--     produce false positives -- which is exactly what it was doing here,
--     because `rentals_set_updated_at` fires on the decision write.
--
--     Nothing else is relaxed: status, dates, totals, deposits, assignments,
--     invoices and settlement all stay in the hash exactly as they were.
-- -----------------------------------------------------------------------------

do $fingerprint$
declare
  v_definition text;
  v_before text;
begin
  v_definition := pg_get_functiondef('app.r4_rental_fingerprint(uuid)'::regprocedure);
  v_before := v_definition;
  v_definition := replace(
    v_definition,
    'to_jsonb(r)::text',
    '(to_jsonb(r) - ''protection_decision'' - ''protection_decision_at''' ||
    ' - ''protection_decision_by'' - ''protection_package_id'' - ''protection_terms''' ||
    ' - ''updated_at'')::text'
  );
  if v_definition = v_before
     or position('- ''protection_terms''' in v_definition) = 0
     or position('- ''updated_at''' in v_definition) = 0 then
    raise exception 'The protection decision could not be excluded from the amendment fingerprint; refusing partial migration.';
  end if;
  -- The terms this correction must leave hashed.
  if position('lines.facts' in v_definition) = 0
     or position('documents.facts' in v_definition) = 0
     or position('settlement.facts' in v_definition) = 0
     or position('assignments.facts' in v_definition) = 0
     or position('to_jsonb(op)' in v_definition) = 0 then
    raise exception 'An amendment fingerprint term was lost; refusing partial migration.';
  end if;
  execute v_definition;
end;
$fingerprint$;

-- -----------------------------------------------------------------------------
-- 6c. An extension preview has to say which added line is protection.
--
--     The payload already joins the attribution row and reads four of its
--     columns; it just never carried the one that says what the line IS. The
--     only discriminator reaching the interface was the description string,
--     and "<name> — extension" is not a discriminator: it depends on what an
--     agency called its product, and it would claim protection for any product
--     whose name happens to contain the word.
--
--     The early-handover payload already carries the equivalent. This brings
--     the extension preview level with it, and is one key in one object.
-- -----------------------------------------------------------------------------

do $extension_lifecycle$
declare
  v_definition text;
  v_before text;
begin
  v_definition := pg_get_functiondef(
    'public.rental_extension_preview(uuid,timestamptz,bigint,text)'::regprocedure
  );
  v_before := v_definition;
  v_definition := replace(
    v_definition,
    '''unit_price_minor'',f.unit_price_minor,''quantity'',f.quantity,''billable_days'',f.billable_days,',
    '''unit_price_minor'',f.unit_price_minor,''quantity'',f.quantity,''billable_days'',f.billable_days,' ||
    '''lifecycle_class'',f.lifecycle_class,'
  );
  -- And what is on file about protection for the rental itself. Without this
  -- the payload carries no protection field at all, the interface falls back
  -- to "not recorded", and an extension that is adding cover says so directly
  -- above the line it is charging for.
  v_definition := replace(
    v_definition,
    '''proposed_ends_at'',p_new_ends_at,''revised_total_minor'',r.total_minor,''currency'',r.currency,',
    '''proposed_ends_at'',p_new_ends_at,''revised_total_minor'',r.total_minor,''currency'',r.currency,' ||
    '''protection_decision'',r.protection_decision,'
  );
  if v_definition = v_before
     or position('''lifecycle_class'',f.lifecycle_class' in v_definition) = 0
     or position('''protection_decision'',r.protection_decision' in v_definition) = 0 then
    raise exception 'The extension preview could not be told which product is protection; refusing partial migration.';
  end if;
  -- The simulation contract this must not disturb.
  if position('R4_SIM_ROLLBACK' in v_definition) = 0
     or position('additional_products' in v_definition) = 0 then
    raise exception 'An extension preview term was lost; refusing partial migration.';
  end if;
  execute v_definition;
end;
$extension_lifecycle$;

-- -----------------------------------------------------------------------------
-- 7. Checkout cannot leave the decision unrecorded.
--
--    Enforced on the status transition rather than inside `rental_check_out`,
--    so a direct PostgREST status write and the early-handover confirmation
--    path are both covered, and so the five-argument signature of
--    `public.rental_check_out` -- which 20261218100000 resolves by exact
--    signature and calls positionally -- is left alone.
--
--    The guard is inert until an agency switches a protection package on at
--    checkout. No existing product has `offered_at_checkout` set, so on the day
--    this lands no rental anywhere is blocked; the rule begins to apply to an
--    agency at the moment that agency configures it.
--
--    Named to sort after `rentals_require_deposit_before_checkout`: triggers on
--    the same event fire in name order, so the deposit refusal arrives first
--    and the two stay tellable apart.
-- -----------------------------------------------------------------------------

create or replace function app.require_protection_decision_before_rental_checkout()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if new.status <> 'active'::public.rental_status
     or old.status = 'active'::public.rental_status then
    return new;
  end if;
  -- A quote is not a handover. `rental_early_handover_preview` simulates the
  -- whole check-out inside a subtransaction it always rolls back, and
  -- demanding a recorded decision in order to SIMULATE one confuses the quote
  -- with the act it quotes. Worse, the only way a desk could satisfy it is by
  -- writing the customer's decision -- with a staff member's name and a server
  -- timestamp against it -- the moment a dropdown changes, for a handover that
  -- may never happen. What is recorded has to be the decision that was
  -- actually made.
  --
  -- The marker is set inside that simulation and nowhere else, and it cannot
  -- outlive it: PostgreSQL reverts a transaction-local GUC when the
  -- subtransaction that set it aborts, and this simulation always aborts. The
  -- real transition is never exempt -- not through
  -- rental_early_handover_confirm, not through the ordinary check-out, and not
  -- through a direct status write, because this is a trigger.
  if coalesce(current_setting('app.r4_handover_simulation', true), '') = 'on' then
    return new;
  end if;
  if new.protection_decision <> 'not_recorded' then
    return new;
  end if;
  if not exists (
    select 1 from public.optional_products p
     where p.organization_id = new.organization_id
       and p.lifecycle_class = 'full_duration_protection'
       and p.archived_at is null
       and p.offered_at_checkout
  ) then
    return new;
  end if;
  raise exception 'Record the protection decision before handing the vehicle over.'
    using errcode = '23514';
end;
$fn$;

revoke all on function app.require_protection_decision_before_rental_checkout()
  from public, anon, authenticated, service_role;

drop trigger if exists rentals_require_protection_decision_before_checkout on public.rentals;
create trigger rentals_require_protection_decision_before_checkout
before update of status on public.rentals
for each row execute function app.require_protection_decision_before_rental_checkout();

-- The simulation marker, set on the one statement that simulates the handover.
-- The preview calls `rental_check_out` with PERFORM; the confirmation assigns
-- its result, so this anchor exists in the preview and in nothing else.
do $simulation_marker$
declare
  v_definition text;
  v_before text;
begin
  v_definition := pg_get_functiondef(
    'public.rental_early_handover_preview(uuid,timestamptz,boolean,integer,smallint,text,boolean,bigint)'::regprocedure
  );
  v_before := v_definition;
  v_definition := replace(
    v_definition,
    '    PERFORM public.rental_check_out(r.id,p_odometer,p_fuel_percent,p_notes,p_handover_at);',
    '    PERFORM set_config(''app.r4_handover_simulation'',''on'',true);' || E'\n' ||
    '    PERFORM public.rental_check_out(r.id,p_odometer,p_fuel_percent,p_notes,p_handover_at);'
  );
  -- The handover payload carried only the legacy `protection_accepted`
  -- boolean, which is false for a decline, false for an offer never made and
  -- false for a rental nobody asked about. The recorded decision tells those
  -- apart; the boolean stays for callers that already read it.
  v_definition := replace(
    v_definition,
    '      ''protection_accepted'',EXISTS(SELECT 1 FROM public.rental_line_item_optional_products f',
    '      ''protection_decision'',r.protection_decision,' || E'\n' ||
    '      ''protection_accepted'',EXISTS(SELECT 1 FROM public.rental_line_item_optional_products f'
  );
  if v_definition = v_before
     or position('''app.r4_handover_simulation'',''on''' in v_definition) = 0
     or position('''protection_decision'',r.protection_decision' in v_definition) = 0 then
    raise exception 'The early-handover simulation marker could not be bound to the preview; refusing partial migration.';
  end if;
  -- It has to be the simulation it is bound to, and the rollback has to remain.
  if position('R4_SIM_ROLLBACK' in v_definition) = 0 then
    raise exception 'The early-handover preview no longer rolls its simulation back; refusing partial migration.';
  end if;
  execute v_definition;

  -- And the confirmation must not carry it.
  if position('app.r4_handover_simulation'
       in pg_get_functiondef('public.rental_early_handover_confirm(uuid)'::regprocedure)) > 0 then
    raise exception 'The early-handover confirmation carries the simulation marker; refusing partial migration.';
  end if;
end;
$simulation_marker$;

-- -----------------------------------------------------------------------------
-- 8. Recording a decision that is not an acceptance.
--
--    Acceptance is not recordable here: it is established by selling the
--    product, which is what puts the money and the tax on the contract.
-- -----------------------------------------------------------------------------

create or replace function public.rental_record_protection_decision(
  p_rental_id uuid,
  p_decision text,
  p_offered_product_id uuid default null
)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
  v_product public.optional_products;
  v_days integer;
  v_net bigint;
  v_terms jsonb;
  v_previous text;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null or not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  if p_decision = 'accepted' then
    raise exception 'Protection acceptance is recorded by adding the protection product to the rental, not by recording a decision.'
      using errcode = '23514';
  end if;
  if p_decision is null or p_decision not in ('declined', 'not_applicable', 'not_recorded') then
    raise exception 'Choose a supported protection decision.' using errcode = '23514';
  end if;
  if v_rental.status not in ('draft'::public.rental_status, 'reserved'::public.rental_status) then
    raise exception 'A protection decision can only be recorded before the vehicle is handed over.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.rental_line_item_optional_products f
     where f.rental_id = p_rental_id
       and f.lifecycle_class = 'full_duration_protection'
       and not exists (
         select 1 from public.rental_line_items rev
          where rev.reverses_line_item_id = f.line_item_id
       )
  ) then
    raise exception 'This rental already has protection. Remove the protection it has before recording a different decision.'
      using errcode = '23514';
  end if;

  if p_offered_product_id is not null then
    select * into v_product from public.optional_products
     where id = p_offered_product_id
       and organization_id = v_rental.organization_id
       and archived_at is null
       and lifecycle_class = 'full_duration_protection';
    if v_product.id is null then
      raise exception 'That protection package is not available in this agency.' using errcode = '23514';
    end if;
  end if;

  if p_decision = 'not_recorded' then
    v_terms := null;
  elsif v_product.id is null then
    v_terms := null;
  else
    -- The terms are resolved here, from the catalogue and the rental's own
    -- duration. Nothing commercial is taken from the caller.
    v_days := public.rental_billable_days(v_rental.starts_at, v_rental.ends_at);
    v_net := (v_product.unit_price_minor::numeric
      * case v_product.pricing_basis when 'per_day' then v_days else 1 end)::bigint;
    v_terms := jsonb_build_object(
      'source', 'offer_' || p_decision,
      'product_id', v_product.id,
      'product_name', v_product.name,
      'package_group', v_product.package_group,
      'protection_classification', v_product.protection_classification,
      'pricing_basis', v_product.pricing_basis,
      'unit_price_minor', v_product.unit_price_minor,
      'currency', v_product.currency,
      'billable_days', v_days,
      'charge_minor', v_net,
      'tax_components', coalesce((
        select jsonb_agg(jsonb_build_object(
          'tax_id', v.tax_id, 'tax_version_id', v.id, 'display_name', v.display_name,
          'rate_ppm', v.rate_ppm, 'taxable_base_minor', v_net,
          'tax_minor', app.tax_component_minor(v_net, v.rate_ppm)
        ) order by pt.component_order)
          from public.optional_product_taxes pt
          join lateral (
            select x.* from public.organization_tax_versions x
             where x.tax_id = pt.tax_id and x.organization_id = pt.organization_id
               and x.effective_to is null
             order by x.version desc limit 1
          ) v on true
         where pt.organization_id = v_rental.organization_id
           and pt.optional_product_id = v_product.id
      ), '[]'::jsonb),
      'customer_excess_minor', v_product.customer_excess_minor,
      'coverage_conditions', v_product.coverage_conditions,
      'coverage_exclusions', v_product.coverage_exclusions
    );
  end if;

  v_previous := v_rental.protection_decision;
  perform set_config('pevvy.protection_decision_write', 'on', true);
  update public.rentals set
    protection_decision = p_decision,
    protection_decision_at = case when p_decision = 'not_recorded' then null else clock_timestamp() end,
    protection_decision_by = case when p_decision = 'not_recorded' then null else auth.uid() end,
    protection_package_id = case when p_decision = 'not_recorded' then null else v_product.id end,
    protection_terms = v_terms
   where id = p_rental_id
   returning * into v_rental;
  perform set_config('pevvy.protection_decision_write', '', true);

  insert into public.rental_protection_decision_events (
    organization_id, rental_id, from_decision, to_decision,
    protection_package_id, protection_terms, line_item_id, recorded_by
  ) values (
    v_rental.organization_id, p_rental_id, v_previous, p_decision,
    v_product.id, v_terms, null, auth.uid()
  );
  return v_rental;
end;
$fn$;

revoke all on function public.rental_record_protection_decision(uuid, text, uuid) from public, anon;
grant execute on function public.rental_record_protection_decision(uuid, text, uuid) to authenticated;

comment on function public.rental_record_protection_decision(uuid, text, uuid) is
  'Records declined, not_applicable, or a correction back to not_recorded, before handover, with the acting staff member and a server timestamp. Acceptance is not recordable here: it follows from selling the protection product. Terms are resolved from the catalogue and the rental, never supplied by the caller.';

-- -----------------------------------------------------------------------------
-- 8b. Accepting protection at an early handover.
--
--     Three rules in this migration and its lineage box the client in, and
--     between them they leave no client-side ordering that works:
--
--       * `rental_add_optional_product` refuses full-duration protection once
--         the rental is active, so the line cannot be posted after handover;
--       * section 7 needs the decision to be anything but not_recorded AT the
--         transition, and for `accepted` that value is derived from the posted
--         line, so the line must exist before it;
--       * `app.r4_rental_fingerprint` still hashes every line through
--         `to_jsonb(op)` -- section 6b excluded only the five rental-row
--         columns -- so posting between the quote and its confirmation
--         invalidates the quote, correctly, because the money changed.
--
--     Posting before the quote is the only remaining client option and it is
--     the worst one: it sells the product when a dropdown changes, committing
--     real money for a handover that may never happen. That is the same
--     objection that moved the decision out of the preview in this migration,
--     and it is sharper here because it is a charge rather than a record.
--
--     So the selection rides on the quote, the way the odometer and the notes
--     already do, and the whole thing happens in one transaction inside the
--     confirmation. The quote is still verified against the state it was
--     issued for before anything is posted.
--
--     It is attached by its own call rather than by a preview argument. The
--     preview is already an eight-argument function that 20261223100000
--     dropped and recreated once to widen, and that this migration resolves by
--     exact signature; adding a product, its expected price, its expected tax
--     versions and a request id would make it twelve and require a second
--     drop, recreate and re-grant of a function two migrations already pin by
--     signature. Attaching writes only to the quote: it posts nothing, moves
--     no money and does not touch `rentals`, so it cannot disturb the
--     fingerprint it will later be checked against.
--
--     Nothing commercial comes from the caller. The price and the tax versions
--     are read from the catalogue here and stored, so a catalogue change
--     between attaching and confirming is caught by the posting RPC's own
--     staleness check rather than quietly charged.

alter table app.rental_early_handover_quotes
  add column if not exists protection_product_id uuid,
  add column if not exists protection_expected_price_minor bigint,
  add column if not exists protection_expected_tax_version_ids uuid[],
  add column if not exists protection_request_id uuid;

create or replace function public.rental_early_handover_quote_set_protection(
  p_quote_id uuid,
  p_product_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, app, pg_temp
as $fn$
declare
  q app.rental_early_handover_quotes;
  v_rental public.rentals;
  v_product public.optional_products;
  v_versions uuid[];
begin
  select * into q from app.rental_early_handover_quotes where id = p_quote_id for update;
  if q.id is null or q.actor_id <> auth.uid() or q.consumed_at is not null
     or q.created_at < clock_timestamp() - interval '15 minutes'
     or not app.is_org_member(q.organization_id)
     or not app.has_min_role(q.organization_id, 'staff'::public.org_role)
     or not app.billing_may_write(q.organization_id) then
    raise exception 'Handover preview expired or access denied. Refresh the amendment.'
      using errcode = '42501';
  end if;
  perform app.billing_require_write(q.organization_id);

  select * into v_rental from public.rentals where id = q.rental_id;
  if v_rental.status <> 'reserved'::public.rental_status then
    raise exception 'This is not a valid early handover amendment.' using errcode = '23514';
  end if;

  if p_product_id is null then
    update app.rental_early_handover_quotes set
      protection_product_id = null, protection_expected_price_minor = null,
      protection_expected_tax_version_ids = null, protection_request_id = null
     where id = p_quote_id;
    return;
  end if;

  select * into v_product from public.optional_products
   where id = p_product_id
     and organization_id = q.organization_id
     and archived_at is null
     and lifecycle_class = 'full_duration_protection';
  if v_product.id is null then
    raise exception 'That protection package is not available in this agency.' using errcode = '23514';
  end if;

  -- The same mutual exclusion posting applies, answered here so the desk is
  -- told before it reaches the confirmation rather than inside it.
  if exists (
    select 1 from public.rental_line_item_optional_products f
     where f.rental_id = q.rental_id
       and f.lifecycle_class = 'full_duration_protection'
       and not f.is_extension
       and not exists (
         select 1 from public.rental_line_items rev
          where rev.reverses_line_item_id = f.line_item_id
       )
  ) then
    raise exception 'This rental already has protection. Remove the protection it has before adding a different one.'
      using errcode = '23505';
  end if;

  select coalesce(array_agg(v.id order by pt.component_order), '{}'::uuid[])
    into v_versions
    from public.optional_product_taxes pt
    join lateral (
      select x.id from public.organization_tax_versions x
       where x.tax_id = pt.tax_id and x.organization_id = pt.organization_id
         and x.effective_to is null
       order by x.version desc limit 1
    ) v on true
   where pt.organization_id = q.organization_id and pt.optional_product_id = p_product_id;

  update app.rental_early_handover_quotes set
    protection_product_id = p_product_id,
    protection_expected_price_minor = v_product.unit_price_minor,
    protection_expected_tax_version_ids = v_versions,
    protection_request_id = coalesce(q.protection_request_id, gen_random_uuid())
   where id = p_quote_id;
end;
$fn$;

revoke all on function public.rental_early_handover_quote_set_protection(uuid, uuid) from public, anon;
grant execute on function public.rental_early_handover_quote_set_protection(uuid, uuid) to authenticated;

comment on function public.rental_early_handover_quote_set_protection(uuid, uuid) is
  'Attaches an accepted protection package to an unconsumed early-handover quote, so the charge and the handover happen in one transaction at confirmation. Posts nothing and moves no money. Passing a null product clears the selection. Price and tax versions are read from the catalogue, never from the caller.';

-- The post itself, inside the confirmation: after the fingerprint has been
-- checked against the state the quote was issued for, and after the schedule
-- amendment has moved `starts_at`, so the service period the line freezes
-- covers the amended start rather than the one it replaced. The decision is
-- then projected explicitly, because the projection's own trigger is DEFERRED
-- and would not have run before `rental_check_out` reaches section 7's guard.
do $handover_protection$
declare
  v_definition text;
  v_before text;
begin
  v_definition := pg_get_functiondef('public.rental_early_handover_confirm(uuid)'::regprocedure);
  v_before := v_definition;
  v_definition := replace(
    v_definition,
    '  r:=public.rental_check_out(q.rental_id,q.odometer,q.fuel_percent,q.notes,q.handover_at);',
    '  IF q.protection_product_id IS NOT NULL THEN' || E'\n' ||
    '    PERFORM public.rental_add_optional_product(q.rental_id, q.protection_product_id, 1,' || E'\n' ||
    '      q.protection_expected_price_minor, q.protection_expected_tax_version_ids,' || E'\n' ||
    '      q.protection_request_id);' || E'\n' ||
    '    PERFORM app.sync_protection_decision(q.rental_id);' || E'\n' ||
    '  END IF;' || E'\n' ||
    '  r:=public.rental_check_out(q.rental_id,q.odometer,q.fuel_percent,q.notes,q.handover_at);'
  );
  if v_definition = v_before
     or position('q.protection_product_id IS NOT NULL' in v_definition) = 0
     or position('app.sync_protection_decision(q.rental_id)' in v_definition) = 0 then
    raise exception 'Protection could not be bound to the early-handover confirmation; refusing partial migration.';
  end if;
  -- The order these depend on, asserted rather than assumed: the fingerprint
  -- is checked and the schedule is amended before any of the above runs.
  if position('app.r4_rental_fingerprint(q.rental_id) IS DISTINCT FROM q.fingerprint' in v_definition) = 0
     or position('Rental, availability or financial facts changed after preview.' in v_definition) = 0 then
    raise exception 'The early-handover fingerprint check was lost; refusing partial migration.';
  end if;
  if position('UPDATE public.rentals SET starts_at=q.handover_at' in v_definition)
     > position('IF q.protection_product_id IS NOT NULL THEN' in v_definition) then
    raise exception 'Protection is posted before the schedule amendment; its service period would miss the amended start.';
  end if;
  execute v_definition;
end;
$handover_protection$;

-- -----------------------------------------------------------------------------
-- 9. Catalogue administration for the new configuration.
-- -----------------------------------------------------------------------------

create or replace function public.optional_product_set_protection_configuration(
  p_product_id uuid,
  p_package_group text,
  p_protection_classification text,
  p_customer_excess_minor bigint,
  p_coverage_conditions text,
  p_coverage_exclusions text,
  p_display_order integer,
  p_offered_at_checkout boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_product public.optional_products;
begin
  select * into v_product from public.optional_products where id = p_product_id;
  if v_product.id is null or not app.has_min_role(v_product.organization_id, 'admin'::public.org_role) then
    raise exception 'Optional Product not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_product.organization_id);
  perform 1 from public.optional_products where id = p_product_id for update;

  if p_protection_classification is not null
     and p_protection_classification not in (
       'damage_waiver', 'theft_waiver', 'liability_cover',
       'roadside_assistance', 'personal_accident', 'other'
     ) then
    raise exception 'Choose a supported protection classification.' using errcode = '23514';
  end if;
  if p_protection_classification is not null
     and v_product.lifecycle_class <> 'full_duration_protection' then
    raise exception 'A protection classification belongs on a full-duration protection product.'
      using errcode = '23514';
  end if;
  if p_customer_excess_minor is not null and p_customer_excess_minor < 0 then
    raise exception 'Enter a customer excess of zero or more.' using errcode = '23514';
  end if;
  if coalesce(char_length(p_coverage_conditions), 0) > 2000
     or coalesce(char_length(p_coverage_exclusions), 0) > 2000 then
    raise exception 'Keep the coverage conditions and exclusions under 2000 characters each.'
      using errcode = '23514';
  end if;
  if p_display_order is not null and p_display_order < 0 then
    raise exception 'Enter a display position of zero or more.' using errcode = '23514';
  end if;

  update public.optional_products set
    package_group = nullif(btrim(coalesce(p_package_group, '')), ''),
    protection_classification = p_protection_classification,
    customer_excess_minor = p_customer_excess_minor,
    coverage_conditions = nullif(btrim(coalesce(p_coverage_conditions, '')), ''),
    coverage_exclusions = nullif(btrim(coalesce(p_coverage_exclusions, '')), ''),
    display_order = p_display_order,
    offered_at_checkout = p_offered_at_checkout,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
   where id = p_product_id;
end;
$fn$;

revoke all on function public.optional_product_set_protection_configuration(
  uuid, text, text, bigint, text, text, integer, boolean) from public, anon;
grant execute on function public.optional_product_set_protection_configuration(
  uuid, text, text, bigint, text, text, integer, boolean) to authenticated;

create or replace function public.optional_product_set_vehicles(
  p_product_id uuid,
  p_vehicle_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_product public.optional_products;
  v_ids uuid[] := coalesce(p_vehicle_ids, '{}'::uuid[]);
  v_matched integer;
begin
  select * into v_product from public.optional_products where id = p_product_id;
  if v_product.id is null or not app.has_min_role(v_product.organization_id, 'admin'::public.org_role) then
    raise exception 'Optional Product not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_product.organization_id);
  perform 1 from public.optional_products where id = p_product_id for update;

  if cardinality(v_ids) > 0 then
    select count(distinct v.id) into v_matched
      from public.vehicles v
     where v.organization_id = v_product.organization_id
       and v.id = any(v_ids);
    if v_matched <> cardinality(array(select distinct unnest(v_ids))) then
      raise exception 'Those vehicles are not all in this agency fleet.' using errcode = '23514';
    end if;
  end if;

  delete from public.optional_product_vehicles where optional_product_id = p_product_id;
  insert into public.optional_product_vehicles
    (organization_id, optional_product_id, vehicle_id, created_by)
  select v_product.organization_id, p_product_id, x.id, auth.uid()
    from (select distinct unnest(v_ids) as id) x;
end;
$fn$;

revoke all on function public.optional_product_set_vehicles(uuid, uuid[]) from public, anon;
grant execute on function public.optional_product_set_vehicles(uuid, uuid[]) to authenticated;

comment on function public.optional_product_set_vehicles(uuid, uuid[]) is
  'Replaces the vehicle applicability list for a product. An empty array clears it, which means the product applies to every vehicle in the agency.';

-- -----------------------------------------------------------------------------
-- 10. The catalogue read model carries the new configuration.
--     Columns are added at the end; nothing existing is removed or reordered.
-- -----------------------------------------------------------------------------

drop function if exists public.optional_product_list(uuid);

create function public.optional_product_list(p_organization_id uuid)
returns table (
  id uuid, organization_id uuid, name text, description text,
  charge_kind public.rental_charge_kind, lifecycle_class text,
  unit_price_minor bigint, currency public.currency_code, pricing_basis text,
  archived_at timestamptz, tax_ids uuid[], tax_version_ids uuid[], tax_names text[],
  tax_rates_ppm bigint[],
  package_group text, protection_classification text, customer_excess_minor bigint,
  coverage_conditions text, coverage_exclusions text, display_order integer,
  offered_at_checkout boolean, vehicle_ids uuid[]
)
language sql stable security definer set search_path = public, pg_temp as $fn$
  select p.id, p.organization_id, p.name, p.description, p.charge_kind,
         p.lifecycle_class, p.unit_price_minor, p.currency, p.pricing_basis,
         p.archived_at,
         coalesce(array_agg(pt.tax_id order by pt.component_order)
           filter (where pt.tax_id is not null), '{}'::uuid[]),
         coalesce(array_agg(v.id order by pt.component_order)
           filter (where v.id is not null), '{}'::uuid[]),
         coalesce(array_agg(v.display_name order by pt.component_order)
           filter (where v.id is not null), '{}'::text[]),
         coalesce(array_agg(v.rate_ppm order by pt.component_order)
           filter (where v.id is not null), '{}'::bigint[]),
         p.package_group, p.protection_classification, p.customer_excess_minor,
         p.coverage_conditions, p.coverage_exclusions, p.display_order,
         p.offered_at_checkout,
         coalesce((select array_agg(pv.vehicle_id order by pv.vehicle_id)
                     from public.optional_product_vehicles pv
                    where pv.optional_product_id = p.id), '{}'::uuid[])
    from public.optional_products p
    left join public.optional_product_taxes pt on pt.optional_product_id = p.id
    left join lateral (
      select x.* from public.organization_tax_versions x
       where x.tax_id = pt.tax_id and x.effective_to is null
       order by x.version desc limit 1
    ) v on true
   where p.organization_id = p_organization_id and app.is_org_member(p_organization_id)
   group by p.id
   order by p.archived_at nulls first, p.display_order nulls last, p.name;
$fn$;

revoke all on function public.optional_product_list(uuid) from public, anon;
grant execute on function public.optional_product_list(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 11. Purge. The applicability list is a child of both products and vehicles,
--     so it is removed before either.
-- -----------------------------------------------------------------------------

create or replace function app.organization_purge_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'gps_positions', 'gps_unit_assignments', 'gps_sync_runs', 'gps_units',
    'gps_provider_credentials', 'gps_provider_connections',
    'notification_preferences', 'notification_states', 'notification_events',
    'customer_messages',
    'organization_team_events', 'organization_invitations', 'organization_members',
    'expense_attachments', 'expense_change_events', 'expenses',
    'expense_categories', 'expense_vendors',
    'financing_documents', 'financing_change_events', 'financing_payments',
    'financing_installments', 'financing_agreements', 'lenders',
    'booking_leads',
    'maintenance_documents', 'maintenance_records',
    'incident_attachments', 'incidents',
    'rental_assignment_corrections', 'rental_vehicle_inspections',
    'rental_assignment_backfill_anomalies', 'rental_vehicle_assignments',
    'payment_allocations', 'rental_invoices', 'rental_pricing_amendments',
    'rental_deposit_requirement_adjustments', 'rental_deposit_releases',
    'rental_odometer_corrections',
    -- These records reference customers/rentals and must precede both parents.
    'customer_identity_decisions',
    'customer_eligibility_commitment_approvals',
    'customer_eligibility_events',
    'customer_import_sessions',
    'customer_documents', 'rental_condition_photos', 'rental_contracts',
    -- The decision history references rentals, line items and products, so it
    -- goes before all three.
    'rental_protection_decision_events',
    'rental_line_item_optional_products', 'optional_product_vehicles',
    'optional_product_taxes', 'optional_products',
    'rental_line_items', 'rental_drivers',
    'payments', 'rentals', 'customers',
    'vehicle_documents', 'vehicle_images', 'vehicles',
    'organization_tax_versions', 'organization_taxes', 'organization_settings',
    'security_events'
  ];
$$;

comment on function app.organization_purge_tables() is
  'Tenant-owned tables removed by final agency purge in child-before-parent order. E5 eligibility and identity records are classified for deletion, but affected purge remains fail-closed until an authorized legal-hold/retention clearance capability exists.';

-- -----------------------------------------------------------------------------
-- 12. Backfill. One pass of the same projection, nothing special-cased.
--
--     `accepted` only where protection is actually recorded; every other
--     pre-existing rental keeps `not_recorded`. No rental is ever written as
--     `declined` or `not_applicable` here.
-- -----------------------------------------------------------------------------

do $backfill$
declare
  v_rental record;
  v_accepted integer := 0;
  v_attributed integer := 0;
  v_not_recorded integer := 0;
  v_state text;
begin
  for v_rental in select id from public.rentals order by id loop
    v_state := app.sync_protection_decision(v_rental.id);
    if v_state = 'accepted' then
      v_accepted := v_accepted + 1;
      if (select protection_package_id from public.rentals where id = v_rental.id) is not null then
        v_attributed := v_attributed + 1;
      end if;
    else
      v_not_recorded := v_not_recorded + 1;
    end if;
  end loop;
  raise notice 'Protection decision backfill: % accepted (% attributable to a single package), % not_recorded, 0 declined, 0 not_applicable.',
    v_accepted, v_attributed, v_not_recorded;
end;
$backfill$;

-- -----------------------------------------------------------------------------
-- 13. The boundaries this migration exists for, asserted rather than described.
-- -----------------------------------------------------------------------------

do $assertions$
begin
  -- No client UPDATE privilege reached the new columns.
  if has_column_privilege('authenticated', 'public.rentals', 'protection_decision', 'UPDATE')
     or has_column_privilege('authenticated', 'public.rentals', 'protection_terms', 'UPDATE')
     or has_column_privilege('authenticated', 'public.rentals', 'protection_package_id', 'UPDATE') then
    raise exception 'A direct client UPDATE path to the protection decision exists.';
  end if;

  -- INSERT is NOT asserted away, because it cannot be: `authenticated` holds
  -- table-level INSERT on rentals, which covers these columns and every column
  -- added after it. Asserting the privilege absent here would have been an
  -- assertion that passes while proving nothing. What is asserted instead is
  -- the thing that actually holds the line -- that the guard fires on INSERT as
  -- well as UPDATE. tgtype bit 2 is INSERT and bit 4 is UPDATE.
  if not has_column_privilege('authenticated', 'public.rentals', 'protection_decision', 'INSERT') then
    raise exception 'The rentals INSERT grant changed shape; the protection decision guard needs rechecking.';
  end if;
  if not exists (
    select 1 from pg_trigger t
     where t.tgrelid = 'public.rentals'::regclass
       and t.tgname = 'rentals_guard_protection_decision'
       and not t.tgisinternal
       and (t.tgtype & 4) = 4
       and (t.tgtype & 16) = 16
  ) then
    raise exception 'The protection decision guard does not cover both INSERT and UPDATE.';
  end if;
  -- The package pointer is tenant-bound by a key, not by a trigger, and the
  -- key has to null the pointer alone when a catalogue product is deleted or
  -- the agency purge cannot remove optional_products before rentals.
  if not exists (
    select 1 from pg_constraint c
     where c.conrelid = 'public.rentals'::regclass
       and c.conname = 'rentals_protection_package_fkey'
       and c.contype = 'f'
       and c.confrelid = 'public.optional_products'::regclass
       and cardinality(c.conkey) = 2
       and c.confdeltype = 'n'
  ) then
    raise exception 'The protection package pointer is not bound to its agency by a composite foreign key.';
  end if;

  -- The applicability list is readable, never writable, from the browser.
  if has_table_privilege('authenticated', 'public.optional_product_vehicles', 'INSERT')
     or has_table_privilege('authenticated', 'public.optional_product_vehicles', 'UPDATE')
     or has_table_privilege('authenticated', 'public.optional_product_vehicles', 'DELETE')
     or has_table_privilege('anon', 'public.optional_product_vehicles', 'SELECT') then
    raise exception 'The Optional Product vehicle list is writable, or anon-readable, from the browser.';
  end if;

  -- The new RPCs are authenticated-only.
  if has_function_privilege('anon', 'public.rental_record_protection_decision(uuid,text,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.optional_product_set_vehicles(uuid,uuid[])', 'EXECUTE')
     or has_function_privilege('anon',
          'public.optional_product_set_protection_configuration(uuid,text,text,bigint,text,text,integer,boolean)',
          'EXECUTE') then
    raise exception 'A protection configuration RPC is reachable by anon.';
  end if;

  -- The projection is internal.
  if has_function_privilege('authenticated', 'app.sync_protection_decision(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'app.sync_protection_decision(uuid)', 'EXECUTE') then
    raise exception 'The protection decision projection is callable from the browser.';
  end if;

  -- `rental_check_out` keeps exactly one five-argument signature.
  if (select count(*) from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'rental_check_out') <> 1 then
    raise exception 'public.rental_check_out is no longer a single overload.';
  end if;

  -- The checkout guard sorts after the deposit guard, so the deposit refusal
  -- is the one a desk sees first.
  if 'rentals_require_deposit_before_checkout' >= 'rentals_require_protection_decision_before_checkout' then
    raise exception 'The protection checkout guard no longer sorts after the deposit guard.';
  end if;

  -- No rental was backfilled into a staff-only decision.
  if exists (select 1 from public.rentals where protection_decision in ('declined', 'not_applicable')) then
    raise exception 'A protection decision was inferred for an existing rental.';
  end if;
end;
$assertions$;
