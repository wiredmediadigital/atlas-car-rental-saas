# PEVVY MP-026 Owner Acceptance Checklist

**Candidate:** `22bffd9f0442e710d432e3f114d71da941415266`
**Status:** **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**

| Gate | Status | Evidence / next action |
|---|---|---|
| Authoritative overpaid settlement | PASS | $240 rental payment, $100 document settlement, $0 outstanding, Paid |
| Excess preservation | PASS | Existing customer financial summary reports $140 to refund; no duplicate credit created |
| Allocation semantics | PASS | Allocation-based invoices remain allocation-driven; canonical tests pass |
| Payment integrity | PASS | No payment, allocation, refund or historical record mutation |
| PDF data path | PASS | PDF continues to consume corrected `invoice_ledger.settled_minor` |
| Focused regression | PASS | 4 files / 59 tests; affected suite 3 files / 70 tests |
| Canonical regression | PASS | 263 files / 5,490 tests; updated baseline reconciliation passed |
| TypeScript / lint / formatting | PASS | TypeScript pass; 0 lint errors / 14 existing warnings; formatting pass |
| Guarded staging build | PASS | 208 files; SHA-256 `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`; noindex artifact assertions passed |
| Hostinger deployment/build provenance | PASS | Deployment `01a2540b-e847-73f1-855b-3e68327d9218`; revision `6c38af14`; branch/build settings verified |
| Hostinger rollback compatibility | PASS | Instant rollback target selection and CDN clearing confirmed; not executed |
| Hosted migration history | PASS | `20261206100400_mp026_authoritative_invoice_settlement.sql` applied; post-migration dry-run reports up to date |
| Real-PostgreSQL concurrency | PASS | Disposable PostgreSQL harness 3/3; overpaid attribution 1/1 |
| Current frontend/view compatibility | PASS | Baseline `6c38af14` preserves invoice API/view column/type/auth contracts |
| Staging indexing protection | PASS locally / OPEN hosted | Candidate artifact emits `noindex, nofollow, noarchive` and `User-agent: * / Allow: /`; hosted revision remains old until separately authorized deployment |
| Dependency security | OPEN | Production audit: 1 moderate / 1 high; no automatic remediation authorized |
| Voided PDF presentation | PASS locally | Fresh PDF text asserts `VOID`, `Voided`, `Not payable`, historical total retained, and no `Amount due` |
| PDF rasterized visual review | OPEN | Owner must inspect representative PDFs; no rasterized PASS claimed |
| Staging migration | PASS | Authorized migration applied; no unrelated migration or history repair |
| Authenticated target-tenant financial/currency verification | PASS | Owner-authenticated staging evidence: `INV-00029` document settlement `$100`, due `$0`, credit `$140`; `INV-00025` settlement `$528`, due `$132`; existing harness remains 11/11 |
| Frontend staging promotion/deployment | PASS | Accepted candidate `22bffd9f0442e710d432e3f114d71da941415266` is deployed non-force; Hostinger automatic deployment propagated |
| Hosted artifact and staging identity | PASS with provenance note | Hosted manifest: staging mode, project `yeklucfthspvejlkffln`, 208 files; no production ref; public hash differs from local guarded hash because the host build environment is not byte-identical |
| Hosted indexing and direct routes | PASS with note | Noindex metadata present on `/`, `/invoices`, `/customers`, `/vehicles`; robots has wildcard allow plus existing Googlebot disallow; all checked routes HTTP 200 |
| Frontend recovery target | PASS | Prior `6c38af14e5789bb57b8fcbe0c4dae0950397048b` remains an ancestor and recorded rollback target; no rollback executed |
| Final Staging4 independent review follow-ups | OPEN / SEPARATE | Existing build-script alias and optional exact overpaid-PDF byte-level coverage gap are outside this directive; do not modify without separate authorization |
| Production / Marketing / WP8 | GATED | No action permitted |

Representative PDF evidence:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-corrected.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-final-staging.pdf
```

Final Controlled stop state: the migration is applied and the exact candidate is deployed to staging. Do not formally close MP-026, change Hostinger, access production, modify Marketing, deploy Edge Functions, or begin WP8. Owner visual/presentation acceptance and formal MP-026 acceptance remain open.

## Final Presentation 4 local correction matrix

| Authorized correction | Status | Evidence |
|---|---|---|
| Discrepancy banner wording | PASS | `InvoicePositionNotice.tsx` and invoice-panel regression assert the remaining-creditable/current-charges wording. |
| PDF subtotal clarity | PASS | `invoice-document.tsx` groups existing signed snapshot lines by `is_taxable`; tests cover standard, untaxed cancellation and mixed taxable/untaxed documents. |
| Cancellation fee dialog wording | PASS | Shared exception-copy constant and regression assert customer-credit refund/retain terminology; existing dialog behavior is preserved. |

Targeted result: **72/72 tests PASS**. Canonical result: **263/263 files, 5,493/5,493 tests PASS**; baseline updated and accounted for. TypeScript PASS; ESLint PASS with 14 existing warnings; formatting and whitespace PASS. Guarded build PASS: 208 files, SHA-256 `bb17b5490cd694f5ed356ce72b561efedd9cc891ccd3dad5d34a00a69f5c93d2`.

Synthetic PDF evidence:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-standard-taxable.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-untaxed-cancellation.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-mixed-taxable-untaxed.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-part-paid.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-voided.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-credit-note.pdf
```

Rasterized visual inspection was unavailable because no PDF rendering utility was installed; automated PDF generation and text/regression coverage passed, but visual acceptance remains open. Candidate `22bffd9f0442e710d432e3f114d71da941415266` is deployed to staging. Hosted manifest: 208 files, SHA-256 `8c71e37e873512d46b6db988f5e72ccccdcfbfa0328476c03fc5dff65573f2bb`; no public deployment ID is exposed by Hostinger. Recovery target remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`.

## Current deployment handoff

Staging URL: `https://quantum-lavenderblush-buffalo-97.hostingersite.com/`

Verify the cancellation fee dialog, discrepancy banner, standard taxable PDF, `INV-00029` untaxed cancellation PDF, `INV-00020` voided PDF and `CRN-00018` credit note/header. Use existing records only; use an isolated QA fixture for mixed-taxability or partially credited scenarios if needed. Do not repeat the full MP-026 acceptance cycle.

## Formal Owner 2 acceptance record — 2026-12-11

**Result:** **MP-026 — CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**

Accepted staging application SHA: `22bffd9f0442e710d432e3f114d71da941415266`.

Owner acceptance is 7 tests: 6 PASS and 1 QUALIFIED PASS. The qualified result is `CRN-00018`; presentation and document history were accepted, while jurisdiction-specific taxable subtotal/VAT/rental-reference compliance remains deferred.

The overpaid replacement invoice scenario is **PASS**. `RNT-2026-00019` / `INV-00029` shows a `$240.00` rental receipt, `$100.00` replacement invoice total, `$100.00` document settlement, `$0.00` outstanding, `$140.00` customer credit and `Paid`. The authoritative source is `public.invoice_ledger.settled_minor`, not the rental-level `rental_paid_minor`; `src/features/invoices/download.ts` passes the document settlement to the PDF adapter. Regression evidence is in `supabase/tests/invoice-ledger.test.ts` and `src/features/invoices/download.test.ts`.

Owner PDF evidence paths:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf
```

The approved staging host remains `https://quantum-lavenderblush-buffalo-97.hostingersite.com/`. Marketing remains ON HOLD, production is UNAUTHORIZED and WP8 is GATED. Remaining obligations and deferred requirements are tracked in the formal closure section of `PEVVY_MP026_FINAL_CLOSURE_REPORT.md`.

## 2026-12-14 — final taxation document acceptance addendum

The owner completed final targeted UAT on the deployed taxation staging source `ee6653a8175f295a4c236824215049b04b96eb83`. All eight final document requirements passed: invoice subtotal, total, amount due, invoice registration placement, multiple registrations, long registration rendering, agreement registration placement, and credit note registration placement. Related lifecycle evidence and amounts are recorded in `PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`.

**International Taxation: COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED.** Final targeted matrix: 8/8 PASS, 0 FAIL. This records the later taxation acceptance and does not erase the earlier qualified CRN-00018 result for its separate 2026-12-11 acceptance scope. Production remains NOT AUTHORIZED.
