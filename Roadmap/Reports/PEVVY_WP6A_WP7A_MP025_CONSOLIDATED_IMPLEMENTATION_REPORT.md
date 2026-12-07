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

- MP-025 deposit reporting and lifecycle coverage: 8/8
- allocation/void guard: 12/12
- invoice/Money targeted suites: 45/45
- Payments page suite: 30/30
- financing suites: 80/80 in the full run, 14/14 financing-engine tests
- full repository regression: 261 files, 5,463 tests, all passed
- test-run integrity: all 261 files ran and the recorded baseline is current
- WP8 focused certification: 4 files, 155 tests, all passed
- TypeScript project build: `npx tsc -b --noEmit --pretty false` exit 0
- ESLint: exit 0, 14 pre-existing warnings, 0 errors
- `git diff --check`: clean

The linked Supabase dry-run identified the pending migration, and the staging
push completed successfully against project ref `yeklucfthspvejlkffln`:

- `20261206100000_mp025_customer_deposit_reporting.sql`
- `20261206100100_financial_void_write_boundary.sql`
- `20261206100200_financial_write_boundary_closure.sql`

The local staging artifact build remains **BLOCKED** because the executing
process has neither the approved staging URL nor the browser publishable key:
`approved-staging-url-required, browser-publishable-key-required`. No key was
invented, printed or written to a VITE variable. Therefore authenticated
browser UAT and frontend hosting deployment are not claimed.

## Owner acceptance and closure

The owner confirmed the core MP-025 scenario on staging as **PASS** for TEST
MARY / RNT-2026-00016 / USD: $200 collected, $50 refunded, $150 held, then
$150 refunded, $0 held, $200 total refunded, both authorized refund records
Paid, status Refunded in full, and rental outstanding unchanged at $270.00.
Security deposits remained separate from rental settlement. The two original
MP-025 failure conditions are therefore accepted as corrected. WP6A and WP7A
Invoice/Money UI improvements were also owner-confirmed on staging as **PASS**.

Owner test records were preserved. No deposit remediation was repeated and no
Invoice or Money redesign was made. The frontend build guard remains a hosting
environment gate only; it does not block the owner-confirmed staging UI result.

## Roadmap transition

MP-025, WP6A and WP7A are **PASS / closed for this package**. WP8 — Financial
Reporting and Vehicle Profitability — is the next active Master Roadmap phase.
Production deployment remains unauthorized and **NO-GO**.
