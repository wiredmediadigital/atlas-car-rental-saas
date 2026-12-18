-- MP-026 DR-D R4.3 follow-up: commitment has to outlive the active phase.
--
-- R4.3 moved optional product commitment from the clock to actual handover,
-- which is what the owner asked for at the near end of the rental: while a
-- vehicle is still on the forecourt every eligible product comes off again.
-- The expression it replaced did that job badly but did one other job by
-- accident. `clock_timestamp() >= starts_at` is true from the scheduled start
-- onwards and stays true forever, so it also covered every state a rental
-- reaches after it has been out. `status = 'active'` is true for exactly one
-- phase, and says nothing about a rental that has since moved on.
--
-- The hole that left is narrow and real: once a rental is completed, neither
-- branch of the reversal guard fired, so full-duration protection and a
-- standard product whose service had long since run could both be taken off
-- by ordinary reversal. Before R4.3 both were refused. Certification caught
-- it on a real PostgreSQL walk of the lifecycle.
--
-- The handed-over set is exactly {active, completed}, and that is provable
-- rather than assumed:
--   * `draft` and `reserved` are the states before handover, which is the
--     owner's policy and stays as R4.3 left it;
--   * `active` is set only by `rental_check_out` (20261118120000:112);
--   * `completed` is set only by `rental_complete`, which refuses any rental
--     that is not already active, so completed implies handed over;
--   * `cancelled` is set only by `rental_cancel`, which refuses anything but
--     a draft or a reservation, so a handed-over rental can never become
--     cancelled and the existing cancellation bypass cannot be used to launder
--     a post-handover removal.
--
-- Nothing else moves. The cancelled bypass, the audited correction bypass, the
-- frozen service start and the addition rules are untouched: adding to a
-- completed rental was already refused by `rental_add_optional_product`, so
-- only the removal side and the flag the interface reads need correcting.
do $migration$
declare
  v_definition text;
begin
  -- 1. The reversal guard. Both branches gain the completed state.
  v_definition := pg_get_functiondef('app.guard_optional_product_reversal()'::regprocedure);

  v_definition := replace(
    v_definition,
    'and v_rental.status = ''active'' then',
    'and v_rental.status in (''active'', ''completed'') then'
  );
  v_definition := replace(
    v_definition,
    'and v_rental.status = ''active''
     and clock_timestamp() >= v_fact.service_starts_at then',
    'and v_rental.status in (''active'', ''completed'')
     and clock_timestamp() >= v_fact.service_starts_at then'
  );

  if position('v_rental.status in (''active'', ''completed'')' in v_definition) = 0
     or position('v_rental.status = ''active''' in v_definition) > 0 then
    raise exception 'Reversal guard completion correction was incomplete; refusing partial migration.';
  end if;

  -- The two bypasses this correction must not disturb.
  if position('if v_rental.status = ''cancelled'' then return new; end if;' in v_definition) = 0 then
    raise exception 'Cancelled-rental bypass was lost; refusing partial migration.';
  end if;
  if position('app.optional_product_correction' in v_definition) = 0 then
    raise exception 'Audited correction bypass was lost; refusing partial migration.';
  end if;

  execute v_definition;

  -- 2. The flag the interface reads, so it cannot offer a removal the guard
  --    would refuse. `rental_is_commenced` means the vehicle has actually been
  --    handed over, which stays true once the rental is completed.
  v_definition := pg_get_functiondef('public.rental_optional_product_timeline(uuid)'::regprocedure);

  v_definition := replace(
    v_definition,
    '(r.status = ''active'')',
    '(r.status in (''active'', ''completed''))'
  );

  if position('(r.status in (''active'', ''completed''))' in v_definition) = 0 then
    raise exception 'Timeline commencement correction was incomplete; refusing partial migration.';
  end if;

  execute v_definition;
end;
$migration$;

comment on function app.guard_optional_product_reversal() is
  'Refuses ordinary Optional Product reversal once the vehicle has actually been handed over, which is the active and completed states: protection outright, a standard product once its frozen service has begun. Draft and reserved rentals stay fully removable. The cancelled-rental and audited correction bypasses are unchanged.';
