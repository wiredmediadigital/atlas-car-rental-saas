# PEVVY WP6A / WP7A / MP-025 implementation report

Date: 2026-12-06  
Worktree: `E:\pevvy-master-integration`  
Branch: `integration/master-roadmap`  
Base: `309c417`  
Production status: **not accessed**

## Outcome

The requested package is implemented in the isolated integration checkout.

- MP-025 customer deposit reporting now consumes the WP5 authoritative
  `app.rental_deposit_position(rental_id)` for every rental and currency,
  including refunds, applications, reversals, completed rentals and cancelled
  rentals.
- Invoice UI now exposes total, settled, outstanding and credit-note context;
  invoice rows and CSV export include paid/settled amounts.
- Money UI now carries currency through summary-card navigation and supports
  currency filtering in Payments, Allocations and Outstanding. Outstanding
  rows show rental total and amount paid as well as the remaining balance.
- Authenticated users no longer have direct UPDATE privilege on payment or
  financing-payment tables. Controlled void/allocation RPCs remain available,
  with explicit role checks on their security-definer boundaries.

## Verification

Passed locally:

- MP-025 deposit reporting: 5/5
- allocation/void guard: 12/12
- invoice/Money targeted suites: 45/45
- Payments page suite: 30/30
- financing suites: 93/93
- TypeScript project build: `npx tsc -b --noEmit --pretty false` exit 0
- ESLint: exit 0, 14 pre-existing warnings, 0 errors
- `git diff --check`: clean

The linked Supabase dry-run identified exactly the two new migrations, and the
staging push completed successfully against project ref `yeklucfthspvejlkffln`:

- `20261206100000_mp025_customer_deposit_reporting.sql`
- `20261206100100_financial_void_write_boundary.sql`

The local staging artifact build remains **BLOCKED** because the executing
process has neither the approved staging URL nor the browser publishable key:
`approved-staging-url-required, browser-publishable-key-required`. No key was
invented, printed or written to a VITE variable. Therefore authenticated
browser UAT and frontend hosting deployment are not claimed.

## Required owner acceptance

Run authenticated staging UAT for invoice summary/list/status/search/filter,
credit-note navigation, Payments/Allocations/Outstanding filters and responsive
layouts. Confirm the MP-025 examples from the directive (JOHN DOE held $150
after a $200 collection and $50 refund; TEST MARY at $0 after full refund) in
the owner-approved staging fixtures. Confirm the direct-table UPDATE path is
rejected while the controlled void/reversal paths work.

Production remains **NO-GO** pending frontend staging publication, authenticated
manual acceptance and owner approval.
