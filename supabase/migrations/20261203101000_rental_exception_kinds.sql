-- =============================================================================
-- 20261203101000_rental_exception_kinds.sql
--
-- WP9 — Rental Exceptions. The vocabulary, and nothing else.
--
-- WHY THIS IS A MIGRATION OF ITS OWN
--
-- PostgreSQL refuses to use an enum value in the same transaction that added
-- it. A migration that added `toll` and then wrote a function naming it would
-- fail with "unsafe use of new value", and the failure would arrive at deploy
-- time rather than here. 20261115100100 and 20261202100000 are the same shape
-- for the same reason; this follows them.
--
-- WHAT THESE ARE FOR
--
-- Three charges the product could not name. A toll, a speeding fine and the
-- agency's fee for handling one are not "other": they are the three things an
-- agency most often has to explain to a renter weeks after the hire ended,
-- and a contract that calls all three "other" cannot be explained at all.
-- A no-show is deliberately NOT a fourth charge kind. What the agency keeps
-- from a booking that did not happen is already a cancellation fee, settled
-- by `app.settle_cancelled_rental` -- and that function zeroes every other
-- line on the contract, so a separate `no_show_fee` posted beside it would be
-- reversed the instant the booking closed. The fact that distinguishes the
-- two is recorded on the rental instead, where it belongs.
--
-- AND ONE DISTANCE ROLE
--
-- `correction` is for a return reading put right after the fact. It is a
-- distance line rather than an adjustment for a reason the next migration
-- explains at length: `app.recalculate_rental_totals` classifies any negative
-- line that is not a distance settlement as a DISCOUNT, and a corrected
-- reading that went down is not a discount anybody granted.
-- =============================================================================

alter type public.rental_charge_kind add value if not exists 'toll';
alter type public.rental_charge_kind add value if not exists 'traffic_violation';
alter type public.rental_charge_kind add value if not exists 'administrative_fee';

alter type public.rental_distance_role add value if not exists 'correction';
