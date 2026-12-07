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
with 14 pre-existing warnings. The post-change canonical runner executed 258
files and 5,425 tests with no assertion failures; three worker-start errors
omitted `help-meta`, `vehicle-pricing-form` and `RentalNewPage`. Those files
were rerun independently and passed 38/38, producing aggregate evidence of
261 files and 5,463 tests. Built-in 261/261 reconciliation remains OPEN
because the long runner exits nonzero on those infrastructure startup errors.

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

MP-026 remains **technical closure pending** because built-in test-file
reconciliation, responsive browser certification, staging deployment/runtime
provenance and owner checklist completion remain open. The required
application, database, financial-boundary and real-PostgreSQL concurrency
evidence is recorded above. Once the remaining gates pass and the owner
completes the checklist, the Master Roadmap may proceed directly to WP8 —
Financial Reporting, Vehicle Revenue, Operating Costs, Utilization and
Profitability. Production remains **NO-GO / unauthorized**.
