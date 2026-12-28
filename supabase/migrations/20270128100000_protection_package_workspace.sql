-- =============================================================================
-- Protection has one workspace, and checkout acknowledges rather than sells
-- =============================================================================
--
-- WHAT THE OWNER FOUND IN RELEASE A ACCEPTANCE. Protection could be bought in
-- Optional products and then chosen again at checkout. Two ways to buy the
-- same thing is not a convenience: it is two places for the price, the tax and
-- the excess to disagree, and a desk that cannot tell which one the customer
-- actually agreed to.
--
-- The resolution is that Optional products is where protection is bought,
-- removed or replaced, and checkout shows what was agreed and records that a
-- member of staff went through it with the customer. This migration builds the
-- two database pieces that needs: one atomic way to configure a package, and a
-- record of the acknowledgement.
--
-- WHAT IS ALREADY TRUE AND IS NOT REBUILT. Release A already refuses to let an
-- `accepted` decision be recorded without a purchase -- acceptance comes from
-- selling the product -- and already refuses a `declined` or `not_applicable`
-- decision on a rental that carries an active protection line. Both are
-- `rental_record_protection_decision`. The amendment asks for exactly those
-- invariants, so this migration asserts them rather than writing them again.
--
-- WHY `offered_at_checkout` KEEPS ITS NAME. The flag now means "available for
-- selection on a rental" rather than "offered during checkout", and the
-- product says so everywhere a person reads it. The column is not renamed: it
-- is read by `app.require_protection_decision_before_rental_checkout`, by
-- `public.optional_product_list` and by the generated client types, and
-- renaming it would churn all three to improve a string nobody sees. The
-- comment below carries the meaning instead.
-- =============================================================================

comment on column public.optional_products.offered_at_checkout is
  'Whether this package is available for selection on a rental. Named for the workflow it was built in; protection is now selected in Optional products and checkout only acknowledges what was agreed. When an agency has at least one such package, a rental cannot be handed over until its protection decision is recorded.';

-- -----------------------------------------------------------------------------
-- 1. One atomic way to configure a protection package.
--
--    A protection package is four records: the product, its taxes, its
--    protection configuration and its vehicle applicability. Configuring it
--    through three separate calls means three chances to stop halfway and
--    leave a package that is priced but covers nothing, or classified but
--    applies to no vehicle.
--
--    This does not reimplement any of their rules. It calls the same three
--    functions, inside one transaction, so a failure anywhere undoes all of
--    it -- and the agency never has to create an ordinary optional product
--    somewhere else first.
-- -----------------------------------------------------------------------------

create or replace function public.protection_package_upsert(
  p_organization_id uuid,
  p_product_id uuid,
  p_name text,
  p_description text,
  p_unit_price_minor bigint,
  p_currency public.currency_code,
  p_tax_ids uuid[],
  p_protection_classification text,
  p_customer_excess_minor bigint,
  p_coverage_conditions text,
  p_coverage_exclusions text,
  p_package_group text,
  p_display_order integer,
  p_available_for_selection boolean,
  p_vehicle_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := p_product_id;
  v_existing public.optional_products;
begin
  if not app.has_min_role(p_organization_id, 'admin'::public.org_role) then
    raise exception 'Only an agency administrator can manage protection packages.'
      using errcode = '42501';
  end if;

  if v_id is not null then
    select * into v_existing from public.optional_products
     where id = v_id and organization_id = p_organization_id;
    if v_existing.id is null then
      raise exception 'Protection package not found.' using errcode = 'P0002';
    end if;
    -- An ordinary extra is not quietly converted into a protection package:
    -- its lifecycle decides how it is priced, extended and reversed, and a
    -- rental already carrying it was agreed under the old behaviour.
    if v_existing.lifecycle_class <> 'full_duration_protection' then
      raise exception 'That product is an ordinary extra, not a protection package.'
        using errcode = '23514',
              hint = 'Create a protection package rather than reclassifying an extra that rentals already carry.';
    end if;
  end if;

  if v_id is null then
    -- `insurance` is the FINANCIAL classification the ledger, the tax engine
    -- and the invoice have always used for this kind of charge, and changing
    -- it would restate every existing protection line. What the customer is
    -- told it is comes from `protection_classification`, which is set below
    -- and which the product displays instead.
    v_id := public.optional_product_create(
      p_organization_id, p_name, p_description, 'insurance'::public.rental_charge_kind,
      p_unit_price_minor, p_currency, 'per_day', 'full_duration_protection',
      coalesce(p_tax_ids, '{}'::uuid[])
    );
  else
    perform public.optional_product_update(
      v_id, p_name, p_description, v_existing.charge_kind,
      p_unit_price_minor, p_currency, v_existing.pricing_basis, v_existing.lifecycle_class,
      coalesce(p_tax_ids, '{}'::uuid[])
    );
  end if;

  perform public.optional_product_set_protection_configuration(
    v_id, p_package_group, p_protection_classification, p_customer_excess_minor,
    p_coverage_conditions, p_coverage_exclusions, p_display_order,
    coalesce(p_available_for_selection, false)
  );

  -- An empty array means the whole fleet, which is what the applicability
  -- table already means by holding no rows for a product.
  perform public.optional_product_set_vehicles(v_id, coalesce(p_vehicle_ids, '{}'::uuid[]));

  return v_id;
end;
$fn$;

comment on function public.protection_package_upsert(uuid, uuid, text, text, bigint, public.currency_code, uuid[], text, bigint, text, text, text, integer, boolean, uuid[]) is
  'Creates or updates a protection package whole: the product, its taxes, its protection configuration and the vehicles it applies to, in one transaction. Delegates to the existing three functions rather than restating their rules, so a package can never be left priced but uncovered, or classified but applying to nothing.';

revoke all on function public.protection_package_upsert(uuid, uuid, text, text, bigint, public.currency_code, uuid[], text, bigint, text, text, text, integer, boolean, uuid[]) from public, anon;
grant execute on function public.protection_package_upsert(uuid, uuid, text, text, bigint, public.currency_code, uuid[], text, bigint, text, text, text, integer, boolean, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. The acknowledgement.
--
--    This is NOT a signature and is not presented as one. A signature is the
--    customer's, is captured on the contract, and is what binds them. This is
--    a member of staff saying they went through the agreed protection with the
--    customer before handing the keys over. Different person, different
--    meaning, different column.
--
--    It creates, replaces and removes nothing: no charge, no line item, no
--    decision. Two columns and nothing else, asserted at the end of this file.
-- -----------------------------------------------------------------------------

alter table public.rentals
  add column if not exists protection_terms_acknowledged_at timestamptz,
  add column if not exists protection_terms_acknowledged_by uuid
    references auth.users(id) on delete set null;

comment on column public.rentals.protection_terms_acknowledged_at is
  'When a member of staff recorded that the agreed protection terms were reviewed with the customer. Not a customer signature: the contract carries that, under renter_signature_name.';
comment on column public.rentals.protection_terms_acknowledged_by is
  'The member of staff who reviewed the agreed protection with the customer.';

create or replace function app.clear_protection_acknowledgement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if tg_op = 'INSERT' then
    -- INSERT on rentals is granted at table level, and a table-level grant
    -- covers columns added afterwards. A new rental has been acknowledged by
    -- nobody, whatever it was posted with.
    new.protection_terms_acknowledged_at := null;
    new.protection_terms_acknowledged_by := null;
    return new;
  end if;

  -- An acknowledgement is about the terms that were on the rental when it was
  -- given. If the protection changes afterwards -- the customer changed their
  -- mind and the desk amended it through Optional products -- then what was
  -- reviewed is no longer what is agreed, and saying it was reviewed would be
  -- false. It is cleared rather than kept, and recording it again is somebody
  -- actually looking at the new terms.
  if new.protection_decision is distinct from old.protection_decision
     or new.protection_terms is distinct from old.protection_terms then
    new.protection_terms_acknowledged_at := null;
    new.protection_terms_acknowledged_by := null;
  end if;
  return new;
end;
$fn$;

comment on function app.clear_protection_acknowledgement() is
  'Keeps a staff acknowledgement attached to the terms it was given for. A new rental starts unacknowledged; a rental whose protection changes stops being acknowledged, because what was reviewed is no longer what is agreed.';

revoke all on function app.clear_protection_acknowledgement() from public, anon, authenticated;

drop trigger if exists rentals_clear_protection_acknowledgement on public.rentals;
create trigger rentals_clear_protection_acknowledgement
  before insert or update of protection_decision, protection_terms on public.rentals
  for each row execute function app.clear_protection_acknowledgement();

create or replace function public.rental_acknowledge_protection_terms(p_rental_id uuid)
returns public.rentals
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rental public.rentals;
begin
  select * into v_rental from public.rentals where id = p_rental_id for update;
  if v_rental.id is null
     or not app.is_org_member(v_rental.organization_id)
     or not app.has_min_role(v_rental.organization_id, 'staff'::public.org_role) then
    raise exception 'Rental not found.' using errcode = 'P0002';
  end if;
  perform app.billing_require_write(v_rental.organization_id);

  if v_rental.status not in ('draft'::public.rental_status, 'reserved'::public.rental_status) then
    raise exception 'The protection terms are reviewed with the customer before the vehicle is handed over.'
      using errcode = '23514';
  end if;

  if v_rental.protection_decision = 'not_recorded' then
    raise exception 'Record what the customer decided about protection before confirming it was reviewed.'
      using errcode = '23514',
            hint = 'Protection is added or declined on the rental itself, under Optional products.';
  end if;

  -- Already acknowledged, by somebody, for these terms. The first review is
  -- the fact; recording it twice does not make it twice as true, and
  -- overwriting it would lose who actually did it.
  if v_rental.protection_terms_acknowledged_at is not null then
    return v_rental;
  end if;

  update public.rentals set
    protection_terms_acknowledged_at = now(),
    protection_terms_acknowledged_by = (select auth.uid())
  where id = p_rental_id
  returning * into v_rental;

  return v_rental;
end;
$fn$;

comment on function public.rental_acknowledge_protection_terms(uuid) is
  'Records that a member of staff reviewed the agreed protection terms with the customer before handover. Creates, replaces and removes no charge. Not a customer signature.';

revoke all on function public.rental_acknowledge_protection_terms(uuid) from public, anon;
grant execute on function public.rental_acknowledge_protection_terms(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. The boundaries, asserted.
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_src text;
begin
  -- The acknowledgement must touch two columns and nothing financial.
  v_src := pg_get_functiondef('public.rental_acknowledge_protection_terms(uuid)'::regprocedure);
  if position('rental_line_items' in v_src) > 0
     or position('post_taxed_line_item' in v_src) > 0
     or position('rental_add_charge' in v_src) > 0
     or position('rental_line_item_optional_products' in v_src) > 0 then
    raise exception 'The protection acknowledgement reaches the financial ledger.';
  end if;
  if position('renter_signature' in v_src) > 0 or position('rental_contracts' in v_src) > 0 then
    raise exception 'The staff acknowledgement is being written as a customer signature.';
  end if;

  -- Release A's two invariants, which this amendment asks for and which
  -- already hold. Asserted rather than rewritten.
  v_src := pg_get_functiondef('public.rental_record_protection_decision(uuid,text,uuid)'::regprocedure);
  if position('Protection acceptance is recorded by adding the protection product' in v_src) = 0 then
    raise exception 'An accepted decision can be recorded without a purchase behind it.';
  end if;
  if position('This rental already has protection' in v_src) = 0 then
    raise exception 'A declined decision can be recorded against an active protection charge.';
  end if;

  -- The upsert must not invent rules of its own: it delegates.
  v_src := pg_get_functiondef(
    'public.protection_package_upsert(uuid,uuid,text,text,bigint,public.currency_code,uuid[],text,bigint,text,text,text,integer,boolean,uuid[])'::regprocedure);
  for v_src in
    select unnest(array[
      'optional_product_create', 'optional_product_update',
      'optional_product_set_protection_configuration', 'optional_product_set_vehicles'])
  loop
    if position(v_src in pg_get_functiondef(
      'public.protection_package_upsert(uuid,uuid,text,text,bigint,public.currency_code,uuid[],text,bigint,text,text,text,integer,boolean,uuid[])'::regprocedure)) = 0 then
      raise exception 'The protection package upsert no longer delegates to %.', v_src;
    end if;
  end loop;

  -- No new client-callable surface in the private schema.
  if has_function_privilege('authenticated', 'app.clear_protection_acknowledgement()', 'EXECUTE')
     or has_function_privilege('anon', 'app.clear_protection_acknowledgement()', 'EXECUTE') then
    raise exception 'The acknowledgement trigger function became client-callable.';
  end if;
  if has_function_privilege('anon', 'public.protection_package_upsert(uuid,uuid,text,text,bigint,public.currency_code,uuid[],text,bigint,text,text,text,integer,boolean,uuid[])', 'EXECUTE')
     or has_function_privilege('anon', 'public.rental_acknowledge_protection_terms(uuid)', 'EXECUTE') then
    raise exception 'A protection function is callable by anon.';
  end if;

  -- Nothing existing was disturbed. Release A backfilled eight staging rentals
  -- to `accepted`; this migration must leave every decision where it was.
  if exists (select 1 from public.rentals where protection_terms_acknowledged_at is not null) then
    raise exception 'This migration acknowledged a rental on somebody behalf.';
  end if;
end
$assertions$;
