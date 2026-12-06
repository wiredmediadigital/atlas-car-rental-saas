-- =============================================================================
-- MP-025: customer deposits held must come from the WP5 authoritative position
-- =============================================================================
--
-- The customer summary used to sum the agreed deposit on reserved/active
-- rentals. That is not the liability Pevvy currently holds: refunds,
-- applications, reversals and completed/cancelled rentals all change the
-- remaining position. The rental-level position is already the authoritative
-- implementation, so the customer summary must consume it rather than
-- re-derive an older subset of the deposit rules.

create or replace function public.customer_financial_summary(p_customer_id uuid)
returns table (
  currency            public.currency_code,
  rental_count        bigint,
  charged_minor       bigint,
  paid_minor          bigint,
  outstanding_minor   bigint,
  deposits_held_minor bigint,
  cancelled_count     bigint,
  to_refund_minor     bigint
)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_organization_id uuid;
begin
  select c.organization_id into v_organization_id
  from public.customers c
  where c.id = p_customer_id;

  -- Keep cross-tenant and missing-customer responses indistinguishable.
  if v_organization_id is null or not app.is_org_member(v_organization_id) then
    raise exception 'Customer not found.' using errcode = 'P0002';
  end if;

  return query
  with booking as (
    select
      r.currency,
      r.status,
      r.total_minor,
      r.amount_paid_minor,
      position.held_minor,
      case
        when r.status <> 'cancelled' then r.total_minor
        when exists (
          select 1
          from public.rental_line_items l
          where l.rental_id = r.id
            and l.kind = 'cancellation_fee'
        ) then r.total_minor
        else 0
      end as charge_minor
    from public.rentals r
    cross join lateral app.rental_deposit_position(r.id) position
    where r.customer_id = p_customer_id
      and r.status <> 'draft'
  )
  select
    b.currency,
    count(*),
    coalesce(sum(b.charge_minor), 0)::bigint,
    coalesce(sum(b.amount_paid_minor), 0)::bigint,
    coalesce(sum(greatest(b.charge_minor - b.amount_paid_minor, 0)), 0)::bigint,
    coalesce(sum(b.held_minor), 0)::bigint,
    count(*) filter (where b.status = 'cancelled'),
    coalesce(sum(greatest(b.amount_paid_minor - b.charge_minor, 0)), 0)::bigint
  from booking b
  group by b.currency
  order by b.currency;
end;
$$;

comment on function public.customer_financial_summary(uuid) is
  'A customer''s money, one row per currency. Deposits held are summed from the authoritative WP5 rental deposit position, including refunds, applications, reversals and terminal rentals.';

revoke all on function public.customer_financial_summary(uuid) from public, anon;
grant execute on function public.customer_financial_summary(uuid) to authenticated;

do $verify_mp025$
declare
  v_definition text;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'customer_financial_summary'
    and p.pronargs = 1;

  if position('app.rental_deposit_position' in v_definition) = 0
     or position('sum(b.held_minor)' in v_definition) = 0 then
    raise exception 'MP-025 customer summary does not consume authoritative held deposit position.';
  end if;
end;
$verify_mp025$;
