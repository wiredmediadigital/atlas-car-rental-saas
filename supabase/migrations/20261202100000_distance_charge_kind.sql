-- WP5A: the distance charge kind
--
-- A new enum value cannot be used in the transaction that adds it, so it is
-- added here and used in the next file, exactly as 20261115100100 /
-- 20261115100200 did for the cancellation fee.

alter type public.rental_charge_kind add value if not exists 'distance';
