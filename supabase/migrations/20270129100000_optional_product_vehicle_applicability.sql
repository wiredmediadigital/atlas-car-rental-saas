-- =============================================================================
-- A package restricted to some vehicles is refused on the others
-- =============================================================================
--
-- THE DEFECT. `20270123100000` gave a protection package a list of vehicles it
-- applies to, and `public.optional_product_list` returns that list so the
-- rental screen can offer only the packages that fit the car. Nothing on the
-- WRITE path ever looked at it. `public.rental_add_optional_product` loads the
-- product, checks the price, checks the tax versions, checks the quantity and
-- the lifecycle -- and never asks whether this product applies to this
-- rental's vehicle. A direct PostgREST call, or a stale screen, sells a
-- Premium package restricted to three cars on a car that is not one of them,
-- at the Premium price, and the customer is told they have cover the agency
-- never meant to offer on that vehicle.
--
-- Found while building the Release B protection amendment, by a test that
-- expected the refusal and did not get one. It is the same shape as D-8: the
-- page filtered and the endpoint did not.
--
-- WHERE THE CHECK GOES, AND WHY NOT IN THAT FUNCTION. Three paths sell an
-- optional product -- `rental_add_optional_product`, the early-handover
-- confirmation, and `rental_create_taxed_with_optional_products` -- and all
-- three record the sale in `rental_line_item_optional_products`. One trigger
-- on that table covers every path, including any added later, and does not
-- require rewriting three functions that each carry corrections from five
-- different migrations.
--
-- WHAT IT DELIBERATELY DOES NOT DO. It does not fire on a vehicle
-- substitution. `rental_substitute_vehicle` moves `rentals.vehicle_id` after
-- the sale, and a package the customer already bought and paid for stays
-- bought: refusing the substitution, or voiding the cover, would take away
-- something that was agreed. The rule is about what may be SOLD onto a
-- vehicle, not about what a rental may keep.
-- =============================================================================

create or replace function app.optional_product_applies_to_vehicle(
  p_product_id uuid,
  p_vehicle_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- No rows at all means the whole fleet. That is what the applicability table
  -- has always meant and `optional_product_list` already reports it that way.
  select not exists (
    select 1 from public.optional_product_vehicles v
     where v.optional_product_id = p_product_id
  ) or exists (
    select 1 from public.optional_product_vehicles v
     where v.optional_product_id = p_product_id
       and v.vehicle_id = p_vehicle_id
  );
$$;

comment on function app.optional_product_applies_to_vehicle(uuid, uuid) is
  'Whether a product may be sold onto a vehicle. A product with no applicability rows applies to the whole fleet, which is what an empty list has always meant here.';

revoke all on function app.optional_product_applies_to_vehicle(uuid, uuid) from public, anon, authenticated;
grant execute on function app.optional_product_applies_to_vehicle(uuid, uuid) to service_role;

create or replace function app.guard_optional_product_applicability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_vehicle uuid;
  v_product text;
  v_plate text;
begin
  select r.vehicle_id into v_vehicle from public.rentals r where r.id = new.rental_id;
  if v_vehicle is null then
    return new;
  end if;

  if app.optional_product_applies_to_vehicle(new.product_id, v_vehicle) then
    return new;
  end if;

  select p.name into v_product from public.optional_products p where p.id = new.product_id;
  select v.registration_plate into v_plate from public.vehicles v where v.id = v_vehicle;

  raise exception '% is not available on %.', coalesce(v_product, 'That package'), coalesce(v_plate, 'this vehicle')
    using errcode = '23514',
          hint = 'The package is restricted to particular vehicles. Change the selection, or add this vehicle to the package in Settings, Protection and waivers.';
end;
$fn$;

comment on function app.guard_optional_product_applicability() is
  'Refuses a sale of a restricted product onto a vehicle it does not apply to. Covers every path that records a sale, rather than one function that happens to be the current one.';

revoke all on function app.guard_optional_product_applicability() from public, anon, authenticated;

drop trigger if exists rental_line_item_optional_products_applicability
  on public.rental_line_item_optional_products;
create trigger rental_line_item_optional_products_applicability
  before insert on public.rental_line_item_optional_products
  for each row execute function app.guard_optional_product_applicability();

-- -----------------------------------------------------------------------------
-- Nothing already sold is disturbed.
--
-- The trigger fires on INSERT only, so every existing sale stands whatever the
-- catalogue says today -- including a package whose vehicle list was narrowed
-- after the sale. That is the same rule the rest of this release follows: a
-- settings change applies to commitments made after it.
-- -----------------------------------------------------------------------------

do $assertions$
declare
  v_ineligible integer;
begin
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'rental_line_item_optional_products'
       and t.tgname = 'rental_line_item_optional_products_applicability'
       and not t.tgisinternal
  ) then
    raise exception 'The applicability guard is not installed.';
  end if;

  -- Report, do not repair. A sale recorded before this guard existed was made
  -- under the rules of its day and is not rewritten by a migration.
  select count(*) into v_ineligible
    from public.rental_line_item_optional_products f
    join public.rentals r on r.id = f.rental_id
   where not app.optional_product_applies_to_vehicle(f.product_id, r.vehicle_id);
  if v_ineligible > 0 then
    raise notice 'Applicability guard: % existing sale(s) would not be permitted today. Left exactly as they are.', v_ineligible;
  end if;

  if has_function_privilege('authenticated', 'app.guard_optional_product_applicability()', 'EXECUTE')
     or has_function_privilege('anon', 'app.optional_product_applies_to_vehicle(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'app.optional_product_applies_to_vehicle(uuid,uuid)', 'EXECUTE') then
    raise exception 'An applicability function became client-callable.';
  end if;

  -- A substitution must stay possible: the guard is on the sale, not the car.
  if position('optional_product_applies_to_vehicle' in
       pg_get_functiondef('public.rental_substitute_vehicle(uuid,uuid)'::regprocedure)) > 0 then
    raise exception 'The applicability rule leaked into vehicle substitution.';
  end if;
end
$assertions$;
