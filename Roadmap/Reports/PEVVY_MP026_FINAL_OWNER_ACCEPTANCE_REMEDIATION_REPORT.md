# PEVVY MP-026 Final Owner Acceptance Remediation Report

**Date:** 2026-12-09
**Worktree:** `E:\\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Base:** `6c38af14e5789bb57b8fcbe0c4dae0950397048b`
**Local candidate:** `4ccf9e21b0131e51e018311ee0b1361d74396842`

## Result

**PASS — authorized remediation reconciled, tested, locally committed and
guarded-built.**

The candidate is local only. No push, staging deployment, database change,
Edge Function deployment, Hostinger configuration change, production access or
owner acceptance was performed.

## Initial dirty-worktree inventory

The worktree initially contained seven modified tracked files and two
untracked files. The changes were preserved and inspected before staging:

| Files | Classification | Scope |
|---|---|---|
| `InvoicePositionNotice.tsx`, `invoice-panel.test.tsx` | Authorized and complete | Invoice discrepancy and replacement wording |
| `invoice-document.tsx`, `invoice-pdf.node.test.ts` | Authorized and complete | Shared invoice/credit-note masthead alignment |
| `RentalExceptions.tsx`, `rental-exceptions.test.tsx` | Authorized and complete | No-show fee terminology and state explanation |
| `RentalDetailPage.tsx` | Authorized and complete | Cancellation fee terminology and state explanation |
| `exception-copy.ts`, `exception-copy.test.ts` | Authorized and complete | Shared cancellation/no-show fee copy and coverage |
| `scripts/test-baseline.json` | Authorized accounting change | Records intentional growth to 263 files/5,487 tests |

No financial calculation, payment allocation, authorization policy, migration,
historical record or production behavior change was identified.

## Implemented corrections

- Replaced retention wording such as “what is kept” with explicit cancellation
  and no-show fee terminology.
- Distinguished unpaid fees, partially covered fees, fully covered fees,
  excess customer payments, and zero-fee cancellation copy.
- Replaced the misleading invoice discrepancy explanation with explicit
  original/net-after-credit and current-rental totals.
- Clarified that replacement credits the remaining creditable invoice amount
  and issues a new invoice for current rental charges.
- Shared the corrected PDF masthead between invoice and credit-note documents,
  with constrained document identity width, agency spacing, wrapping support,
  and preserved lifecycle/status/VOID presentation.

## Validation evidence

- Targeted presentation and PDF tests: 4 files, 60/60 passed.
- Expanded invoice, rental, authorization and financial tests: 11 files,
  272/272 passed.
- Canonical regression: 263/263 files and 5,487/5,487 tests passed.
- Test reconciliation: all 263 files ran and the updated baseline is accounted
  for.
- TypeScript: PASS.
- ESLint: 0 errors, 14 existing warnings.
- Reviewed-file Prettier checks: PASS.
- Repository-wide Prettier check: six unrelated pre-existing files remain
  unformatted and were not changed.
- `git diff --check`: PASS.

## PDF evidence

Synthetic representative documents were generated and retained:

- `.qa-scratch/MP026-invoice-header.pdf` — 4,274 bytes.
- `.qa-scratch/MP026-credit-note-header.pdf` — 3,608 bytes.

Automated render, PDF structure, text and header assertions passed. Actual
rasterized visual inspection is **OPEN** because this environment has no PDF
rasterizer; no visual-pass claim is made.

## Candidate and guarded build

The reviewed files were committed explicitly as
`4ccf9e21b0131e51e018311ee0b1361d74396842`.

The worktree is clean. `origin/staging` remains at
`6c38af14e5789bb57b8fcbe0c4dae0950397048b`; the local candidate is one commit
ahead and has not been pushed.

The guarded staging build passed using the approved staging process
environment:

- Project: `yeklucfthspvejlkffln`.
- Artifact files: 208.
- Artifact SHA-256:
  `1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`.
- Guarded build warnings: existing `%VITE_APP_NAME%` index substitutions and
  large-chunk advisories; no guard rejection or artifact integrity error.

## Remaining gates

- Push and Hostinger deployment require separate authorization.
- Hosted provenance for `4ccf9e2` is not established.
- Authenticated owner acceptance remains pending.
- PDF rasterized visual inspection remains open.
- Production remains unauthorized; WP8 remains gated.

The protected primary checkout and independent marketing worktree were not
modified.

## 2026-12-09 — final pre-deployment overpayment verification

**Result:** **BLOCKED — authoritative overpaid replacement-invoice attribution
requires a separate financial-semantics decision.**

The focused existing regression run passed 4 files and 58 tests:
`download.test.ts`, `invoice-pdf.node.test.ts`, `invoice-ledger.test.ts` and
`supabase/tests/invoice-lifecycle.test.ts`. Those tests confirm that invoice
PDF downloads read `fetchInvoiceLedgerEntry()` and pass `ledger.settled_minor`
to the PDF adapter, but they do not cover a replacement invoice whose rental
payment exceeds its total.

The source evidence is:

1. `supabase/migrations/20261205140000_one_row_per_document_one_total_per_currency.sql`
   sums all non-voided rental-charge payments into `rental_paid_minor`.
2. A fully credited predecessor is excluded from `competing_count`, so the
   $100 replacement invoice is the one collectible invoice and receives
   `settlement_basis = 'rental_payments'`.
3. For that basis, `settled_minor = rental_paid_minor`; with the reference
   scenario this is $240.00, not $100.00.
4. `outstanding_minor` becomes $0.00 and `settlement` becomes `paid`, but the
   PDF adapter in `src/features/invoices/download.ts` passes the $240.00
   `settled_minor` unchanged as `paidMinor`.

Therefore the current implementation produces the observed misleading PDF
presentation: a $100.00 replacement invoice labelled Paid with $240.00 paid.
This is not safely repairable by applying `Math.min(paid, total)` in the PDF;
the authoritative ledger semantics must first decide how the $140.00 customer
credit is represented and attributed. No financial logic was changed.

A synthetic, no-PII reproduction was generated and retained at:

`E:\\pevvy-master-integration\\.qa-scratch\\MP026-overpaid-replacement-invoice.pdf`

The existing header evidence remains at:

- `E:\\pevvy-master-integration\\.qa-scratch\\MP026-invoice-header.pdf`
- `E:\\pevvy-master-integration\\.qa-scratch\\MP026-credit-note-header.pdf`

No historical staging records were modified. Candidate `4ccf9e2` remains the
validated application revision, and no push or deployment was performed.
Separate owner authorization is required before changing ledger or allocation
semantics. Production remains unauthorized and WP8 remains gated.

## 2026-12-09 — authoritative settlement attribution remediation

The product-owner-approved financial semantics were implemented locally in
candidate `40083aed8dd1c7371dc8a293ec3ea238678d0d1b` by forward-only migration
`20261206100400_mp026_authoritative_invoice_settlement.sql`.

For the overpaid replacement scenario, rental-level receipts remain $240,
document settlement is $100, outstanding is $0, status is Paid, and the
existing customer financial summary retains the $140 excess. Payments,
allocations, refunds and historical records were not modified. No PDF-only cap
was added.

Validation passed: 263/263 files and 5,489/5,489 tests; focused MP-026 suite
59/59; TypeScript; ESLint 0 errors / 14 existing warnings; formatting;
whitespace; staging guard 2/2; and guarded staging build 208 files with SHA-256
`1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`.

Local implementation is complete. Hosted migration verification, visual owner
acceptance and staging/frontend deployment authorization remain outstanding.

## 2026-12-11 — MP026-DR-B1 international tax foundation

The owner-authorized DR-B1 foundation was implemented locally in candidate
`4600b791360926aaa484a61f504583b0306639a3` on `integration/master-roadmap`.
This is a new local candidate beyond the accepted MP-026 staging application;
it has not been pushed or deployed.

The implementation establishes agency tax identities and append-only versions,
exact ppm rate precision (`9.975% = 99750`), registration identifiers,
administrator-controlled configuration RPCs/UI, decimal tax-component
arithmetic, per-charge snapshot storage and reversal snapshot propagation.
Existing rental, settlement, cancellation/no-show and invoice semantics remain
unchanged. New rentals stop explicitly when the configured tax set requires
DR-B2 instead of silently selecting or rounding a tax.

Validation evidence: new B1 suite 3/3 PASS; existing rental suite 78/78 PASS;
combined focused result 81/81 PASS; real disposable PostgreSQL concurrency
5 files/26 tests PASS; TypeScript PASS; targeted ESLint PASS with 0 errors;
changed-file Prettier and Git whitespace PASS. The pre-change canonical run
was 262 files/5,478 tests PASS with one worker-start timeout reported by the
runner for `help-search.test.tsx`; no assertion failure was reported. The
post-change guarded build was correctly blocked because the local process did
not contain the approved staging URL and browser publishable key.

Full DR-B1 report:

`E:\pevvy-master-integration\Roadmap\Reports\PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`

DR-B1 result: **PASS locally / BLOCKED for staging deployment**. The migration
must not be applied to shared staging and the application must not be pushed or
deployed without separate authorization. Production remains unauthorized,
Marketing remains on hold and WP8 remains gated.

## 2026-12-11 — DR-B1 final local certification

The first full candidate run identified and corrected repository integration
requirements for the new public tables: explicit tenant policies, account
closure purge/initialization coverage and security-definer RPC registration.
The correction is committed as `b464faf`; the intentional test-baseline
update is `0c5a7f4`.

Final evidence is **264/264 files and 5,496/5,496 tests PASS**, with the
test-run guard accounting for the intentional +1 file/+3 tests. Focused
foundation/security/closure verification is **8 files / 247 tests PASS**. The
final disposable PostgreSQL concurrency replay is **5 files / 26 tests PASS**.
TypeScript, targeted ESLint, formatting and whitespace checks pass. The
guarded build remains blocked by absent local approved staging URL and browser
publishable key, so no staging action was attempted.

Final local candidate is `0c5a7f47b06a094f1209a4da36424bfd302bce2f` (`HEAD` at the time of this entry); remote
staging remains unchanged. DR-B1 is **PASS locally / BLOCKED for staging
deployment**. Production remains unauthorized, Marketing remains on hold and
WP8 remains gated.
