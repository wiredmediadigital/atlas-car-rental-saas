# PEVVY MP-026 Authoritative Settlement Attribution Remediation

**Date:** 2026-12-09  
**Worktree:** `E:\pevvy-master-integration`  
**Branch:** `integration/master-roadmap`  
**Application candidate:** `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`  
**Staging baseline:** `6c38af14e5789bb57b8fcbe0c4dae0950397048b`  
**Approved staging project:** `yeklucfthspvejlkffln`

## Overall result

**PARTIAL — the authoritative correction is implemented, locally validated and committed. Hosted database validation, owner visual acceptance and deployment authorization remain open.**

The reference overpaid replacement-invoice scenario is now **PASS locally**:

| Measure | Result |
|---|---:|
| Rental payment received | $240.00 |
| Replacement invoice total | $100.00 |
| Document settlement | $100.00 |
| Document outstanding | $0.00 |
| Rental/customer excess | $140.00 |
| Invoice status | Paid |

## Root cause and correction

`invoice_ledger` previously selected `settlement_basis = rental_payments` for a replacement invoice whose predecessor was fully credited, then copied the complete rental payment total into `settled_minor`. The invoice PDF adapter correctly consumed that projection, so the prior `$240.00` PDF was an authoritative projection defect rather than a PDF formatting defect.

The new forward-only migration is:

`supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql`

It preserves `rental_paid_minor` as the complete non-voided rental-charge payment total, caps rental-payment document settlement at the net collectible obligation, leaves explicit allocation settlement allocation-driven, and applies the same document-level correction to `rental_invoice_detail`. It preserves view columns, `security_invoker`, grants, tenant isolation, currency isolation and payment history.

The existing `customer_financial_summary` retains the rental-level excess as `to_refund_minor`; no second customer-credit balance was introduced. No payment, allocation, refund or historical record was mutated. No PDF-only cap was added.

## Regression and build evidence

- Focused invoice/PDF/lifecycle suite: 4 files, 59/59 passed.
- Affected settlement suite: 3 files, 70/70 passed.
- Canonical regression: 263/263 files, 5,489/5,489 tests.
- Every-file and baseline reconciliation: PASS; baseline updated from 5,487 to 5,489.
- TypeScript: PASS.
- ESLint: 0 errors, 14 existing warnings.
- Changed-file formatting: PASS.
- Git diff whitespace: PASS.
- Staging guard tests: 2/2 passed.
- Guarded staging build: PASS; 208 files, project `yeklucfthspvejlkffln`, artifact SHA-256 `1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`.

The synthetic regression proves `rental_paid_minor = 24000`, document settlement `= 10000`, outstanding `= 0`, status `Paid`, and customer financial summary `to_refund_minor = 14000`.

## Remaining gates

- No migration was applied to shared staging.
- Current hosted migration history and hosted RLS behavior remain unverified.
- Docker/independent real-PostgreSQL concurrency validation was unavailable.
- Rasterized PDF visual inspection and owner acceptance remain open.
- Marketing remains ON HOLD; its separate dirty worktree was not touched.
- Production, Hostinger, Edge Functions and WP8 remain unauthorized/gated.

Await separate staging migration, frontend deployment and manual owner-acceptance authorization.
