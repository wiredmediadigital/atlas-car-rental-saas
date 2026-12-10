# PEVVY MP-026 — Consolidated Invoice Lifecycle, Credit and Void Remediation

Date: 2026-12-06  
Worktree: `E:\pevvy-master-integration`  
Branch: `integration/master-roadmap`  
Staging project: `yeklucfthspvejlkffln`  
Production: **not accessed; deployment unauthorized**

## Scope and outcome

MP-026 is implemented against the existing invoice document and ledger model.
No invoice redesign, deposit remediation, or duplicate live-invoice relaxation
was introduced. The existing replacement workflow remains the supported
correction path.

The original owner-observed duplicate issuance request was an expected refusal
from the one-live-invoice rule. Its defect was presentation: the RPC returned
SQLSTATE 23514 without an invoice-domain message, so the client displayed the
generic highlighted-field validation error. The existing backend also did not
fully enforce invoice Void eligibility for settlement, allocation, credit-note,
document-kind, and manager-authorization cases.

## Remediation

- Duplicate issuance now returns: “An invoice already exists for this rental.
  Open the existing invoice, or replace it if the rental charges have changed.”
- The Documents tab reads the authoritative `invoice_ledger` projection and
  distinguishes document lifecycle, credit position and settlement:
  Issued / Unpaid, Issued / Part paid, Issued / Paid, Partially credited,
  Fully credited, Voided and Credit note.
- Issue invoice is not rendered while a competing live invoice represents the
  rental. The controlled replacement notice remains available when the rental
  and document differ. A fully credited historical document can be followed by
  a new invoice under the existing RPC rule.
- Credit is hidden for fully credited documents and credit notes. The backend
  rejects zero, over-limit, non-issued and non-invoice credits, requires a
  manager for authenticated callers, and preserves idempotent retries.
- Void is hidden for paid, allocated, partially credited, fully credited,
  already voided and credit-note documents. The backend requires an issued
  invoice, a non-empty reason, manager authorization, no active allocation and
  no attributable inbound rental-charge payment. Historical documents and
  rental charges remain unchanged.
- Error mapping now classifies MP-026 lifecycle conflicts as actionable
  conflict/validation messages rather than generic form validation.

## Database objects

Migration added:

- `supabase/migrations/20261206100300_mp026_invoice_eligibility.sql`

It replaces the existing `rental_invoice_issue`, `rental_invoice_void` and
`rental_credit_note_issue` functions in place. It reuses `invoice_ledger`,
`app.invoice_allocated_minor`, existing billing/RLS boundaries, invoice
numbering, immutable snapshots and the existing replacement RPC. No new ledger
or competing financial state was created.

## Verification

Passed:

- `supabase/tests/rental-invoicing.test.ts`: 47/47.
- `src/features/invoices/components/invoice-panel.test.tsx`: 15/15.
- The preceding invoice lifecycle/ledger combined run: 112 tests across 3
  files passed after the one stale assertion was updated to the new domain
  message; the browser worker-start timeout was isolated to the combined run.
- `npx tsc --noEmit`: PASS.
- Staging migration ledger: all migrations through
  `20261206100200_financial_write_boundary_closure.sql` matched; only
  `20261206100300_mp026_invoice_eligibility.sql` was pending.
- `npx supabase db push --linked`: PASS; only the new MP-026 migration was
  applied to staging.

The previously certified baseline remains preserved: 261 test files and 5,463
tests, WP8 focused certification 155/155, TypeScript PASS and ESLint 0 errors
with 14 pre-existing warnings. The final post-change canonical runner, using
the repository's single-thread worker-safe mode, passed 261/261 files and
5,463/5,463 tests. Its built-in reconciliation reported every file ran, the
report was consistent, and the baseline was accounted for.

## Concurrency and boundary status

The RPCs serialize on the existing invoice row and Void additionally locks the
rental serialization point. Credit retries are idempotent and bounded by the
remaining creditable amount. Existing payment, allocation, deposit,
financing, tenant and billing write-boundary migrations were not modified.

The disposable real-PostgreSQL harness passed the existing invoice/payment
concurrency coverage 23/23 and the new MP-026 lifecycle suite 3/3. The suite
covered concurrent credit requests, credit-versus-Void ordering and
payment-versus-Void ordering. A guarded staging build also passed with a
208-file artifact whose SHA-256 is
`cf90be8bfc47c5ba9fd9926ce6a42b61b95a945780e854125bcb83b440ab4bf89`; its
artifact guard found no production reference or privileged key. Responsive
browser certification and owner checklist remain open. After the authorized
staging push, `https://quantum-lavenderblush-buffalo-97.hostingersite.com`
returned HTTP 200 and served an application bundle; the served bundle remained
the prior `index-B1PhpCUR.js`, so exact source-to-deployed artifact provenance
is not yet established. No production access is implied.

## Owner record preservation

No owner record was modified. The required non-destructive reconciliation
remains:

- Customer `TEST MARY`.
- Rental `RNT-2026-00016`.
- `INV-00009` preserved and expected Fully credited.
- `CRN-00004` preserved as a credit note.
- `INV-00010` preserved as the one current live invoice, expected Issued / Paid.
- Rental total `$522.00`, paid `$522.00`, outstanding `$0.00`, customer credit
  `$0.00`, deposit held `$0.00`, net invoiced `$522.00`.
- Both authorized deposit refund records remain preserved.

The owner-confirmed MP-025 deposit acceptance and WP6A/WP7A UI acceptance were
not repeated or altered. MP-026 owner acceptance is **not claimed** until the
applicable checklist is completed by the owner.

## Owner acceptance checklist

- [ ] `INV-00009` displays Fully credited and retains PDF access.
- [ ] `INV-00009` has no Credit or Void action.
- [ ] `CRN-00004` remains accessible as a credit note with PDF access.
- [ ] `INV-00010` displays Issued / Paid and retains PDF access.
- [ ] `INV-00010` has no Void action.
- [ ] No duplicate Issue invoice action is available for the unchanged rental.
- [ ] Net invoiced remains `$522.00`; outstanding remains `$0.00`.
- [ ] An eligible unpaid invoice can be voided only with a mandatory reason.
- [ ] Voiding preserves rental charges and historical records.
- [ ] A subsequent legitimate price amendment enables controlled replacement.
- [ ] Statuses and action eligibility are consistent across application views.

## Roadmap position

MP-026 remains **technical closure pending** because responsive browser
certification, staging deployment/runtime provenance and owner checklist
completion remain open. The required
application, database, financial-boundary and real-PostgreSQL concurrency
evidence is recorded above. Once the remaining gates pass and the owner
completes the checklist, the Master Roadmap may proceed directly to WP8 —
Financial Reporting, Vehicle Revenue, Operating Costs, Utilization and
Profitability. Production remains **NO-GO / unauthorized**.

## 2026-12-09 — worktree reconciliation and local candidate

The previously dirty `E:\\pevvy-master-integration` worktree was inspected
file by file under the authorized MP-026 final owner-acceptance remediation
scope. The seven modified tracked files and two untracked files were all
classified as authorized presentation, PDF, test, or fee-copy work. No
financial calculation, payment allocation, authorization policy, migration or
historical record change was found. The test inventory was intentionally
updated from 262/5,477 to 263/5,487 for the new fee-copy test file.

The reviewed files were committed locally as
`4ccf9e21b0131e51e018311ee0b1361d74396842` (`fix: complete MP-026
presentation remediation`). The worktree is clean. The candidate is one commit
ahead of `origin/staging` at `6c38af14e5789bb57b8fcbe0c4dae0950397048b`; no
push or deployment was performed.

Fresh validation for this candidate:

- Targeted MP-026 presentation/PDF tests: 4 files, 60/60 passed.
- Expanded invoice, rental, authorization and financial regressions: 11 files,
  272/272 passed.
- Canonical suite: 263/263 files, 5,487/5,487 tests; every-file reconciliation
  passed after recording the intentional inventory growth.
- TypeScript: PASS.
- ESLint: 0 errors, 14 existing warnings.
- Reviewed-file Prettier checks: PASS; repository-wide check still reports six
  unrelated pre-existing files.
- Git whitespace check: PASS.
- Guarded staging build: PASS, 208 files, artifact SHA-256
  `1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`, project
  `yeklucfthspvejlkffln`.

Representative synthetic PDFs were generated at
`.qa-scratch/MP026-invoice-header.pdf` and
`.qa-scratch/MP026-credit-note-header.pdf`. Automated PDF rendering and text
checks passed. Rasterized visual inspection remains **OPEN** because no PDF
rasterizer is installed in this environment.

This is a local candidate only. The new candidate is not hosted and owner
acceptance is not claimed. Separate authorization is required before pushing
to staging or deploying. Production remains unauthorized and WP8 remains
gated.

## 2026-12-09 — final pre-deployment overpayment verification

The overpaid replacement-invoice check is **BLOCKED** pending a separate
financial-semantics decision. The current `invoice_ledger` projection sums
booking-level rental-charge payments into `rental_paid_minor`, excludes the
fully credited predecessor from competition, selects `rental_payments` for the
replacement invoice, and sets `settled_minor` to the full booking payment. The
PDF adapter passes that value directly as `paidMinor`.

For the authorized reference scenario this means the current path produces a
$100.00 replacement invoice with `$240.00` paid, `$0.00` outstanding and status
Paid, while the expected document-level presentation is $100.00 settled and
$140.00 customer credit. The existing focused tests pass 4 files/58 tests but
do not cover this overpaid replacement shape. A synthetic reproduction is
retained at
`.qa-scratch/MP026-overpaid-replacement-invoice.pdf`.

This is an authoritative ledger/allocation semantics issue, not a safe PDF-only
display cap. No financial logic, records, migrations, staging deployment or
production action was changed. The validated application candidate remains
`4ccf9e21b0131e51e018311ee0b1361d74396842`; separate owner authorization is
required before changing the data path. Visual PDF inspection remains open,
and staging deployment authorization remains pending.

## 2026-12-09 — authoritative settlement correction

The previously blocked overpaid replacement attribution was corrected under
explicit product-owner authorization. Candidate:
`40083aed8dd1c7371dc8a293ec3ea238678d0d1b`.

The new forward-only migration caps rental-payment document settlement at the
net collectible obligation while preserving the full rental payment total and
the existing $140 customer excess/refund summary. No payment, allocation,
refund or historical record was changed.

Canonical validation passed at 263/263 files and 5,489/5,489 tests. TypeScript,
lint, formatting, whitespace, staging guard and the 208-file guarded staging
build also passed. Hosted migration state, real-PostgreSQL concurrency, visual
acceptance and deployment authorization remain open.
