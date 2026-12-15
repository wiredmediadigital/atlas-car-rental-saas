# PEVVY MP-026 Final Closure Report

**Closure state:** **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**
**Application candidate:** `22bffd9f0442e710d432e3f114d71da941415266`

MP-026 authoritative invoice settlement attribution is corrected in the forward-only migration `20261206100400_mp026_authoritative_invoice_settlement.sql`.

The $240/$100 replacement scenario now preserves the rental receipt total while attributing only $100 to the replacement invoice. The existing rental-level financial summary retains the $140 excess. No payment or credit records were changed.

Local evidence is complete:

- 263/263 test files and 5,490/5,490 tests passed; the updated test-baseline guard passed.
- TypeScript, lint, formatting, whitespace and staging guard passed.
- Guarded staging build passed with 208 files and artifact SHA-256 `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`, including staging-only `noindex, nofollow, noarchive` and wildcard robots assertions.
- Fresh voided PDF evidence: `E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-final-staging.pdf`; text assertions passed for `VOID`, `Voided`, `Not payable`, preserved historical total, and no `Amount due`.
- Candidate committed locally. No push or deployment occurred.

The authorized shared-staging migration is applied, but the frontend was not promoted because authenticated target-tenant financial/currency verification could not be established with the available non-service QA identity. Hosted noindex verification therefore remains pending. Marketing remains on hold, production is unauthorized, and WP8 is gated.

Final Staging4 review classification: **PARTIAL for release governance; PASS for the authorized local corrections**. The repository’s pre-existing `npm run build`/`npm run build:staging` alias and the optional exact overpaid-PDF byte-level coverage gap were confirmed unchanged and are recorded separately, not silently treated as MP-026 financial defects.

Final Controlled state: **BLOCKED before frontend promotion**. Migration `20261206100400_mp026_authoritative_invoice_settlement.sql` applied successfully; migration history is synchronized and no pending migration remains. The staging frontend remains at baseline `6c38af14` because the authenticated target-tenant verification gate failed closed.

## Authenticated continuation and hosted deployment — 2026-12-10

The prior authenticated target-tenant blocker is resolved by the owner's authorized manual staging evidence. `INV-00029` / `RNT-2026-00019` is confirmed as `$240.00` rental payment, `$100.00` document settlement, `$0.00` due, `$140.00` customer credit, `Paid`, with PDF paid `$100.00`. `INV-00025` / `RNT-2026-00018` is confirmed as `$660.00` total, `$528.00` payment and settlement, `$132.00` due, `Issued / Part paid`, with PDF paid `$528.00`. No records were created or mutated. The authenticated harness remains 11/11 PASS.

The exact candidate `80f76d3459a15c54e8dad8f9faa50021ecd30652` was promoted non-force to `origin/staging`. Hostinger automatic deployment propagated and the hosted application now returns HTTP 200 for `/`, `/invoices`, `/customers`, and `/vehicles`, with `noindex, nofollow, noarchive` present on each. The hosted runtime identifies `yeklucfthspvejlkffln` and contains no production project reference. The prior `6c38af14e5789bb57b8fcbe0c4dae0950397048b` commit remains an ancestor/recovery target.

Hosted manifest evidence is 208 files with public hash `d7a5f4085994e8247be702f493557c25d65156a02a9b0a28c346811874df8146`; the locally guarded artifact was 208 files with hash `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`. Because the public manifest exposes no Git SHA and Hostinger builds with its own environment, the hash difference is recorded rather than treated as an exact byte-for-byte match. Hosted `robots.txt` includes the expected wildcard allow plus an existing Googlebot disallow rule; no Hostinger configuration was changed.

**Historical prior state:** MP-026 frontend was deployed to staging and awaiting final manual presentation acceptance. The current Final Presentation 4 state is recorded below; formal closure, production authorization, Marketing promotion, Edge Function deployment, and WP8 remain gated.

## Final Presentation 4 local remediation — 2026-12-10

The three authorized presentation corrections are complete and validated locally. No database, migration, financial, settlement, tax model, credit, payment, snapshot, agency-identity, authentication, authorization, dependency, Hostinger, Marketing, Edge Function, production, or WP8 changes were made.

| Correction | Result |
|---|---|
| Discrepancy banner | **PASS** — now states: “Replacing it credits the remaining creditable amount and issues a new invoice for the current rental charges.” |
| Invoice PDF subtotal clarity | **PASS** — snapshot line taxability now distinguishes `Taxable subtotal` and `Untaxed charges`; standard taxable invoices retain `Subtotal`; authoritative total, tax, paid, due, currency and settlement inputs remain unchanged. |
| Cancellation fee dialog | **PASS** — now states: “The cancellation fee is charged to the customer's account. Any payment exceeding the fee remains as customer credit, which can be refunded or retained on account.” Existing fee input, validation, Save/Cancel and financial workflow are unchanged. |

Agency identity rendering remains **PASS / resolved as intended existing behavior**. The owner’s duplicate-name observation was caused by identical Agency name and optional Registered legal name values; clearing the optional duplicate produced one agency name. No deduplication behavior was added.

Validation: targeted suites passed **72/72 tests** across invoice panel, invoice PDF, cancellation copy, rental exception and invoice download coverage. Canonical regression passed **263/263 files and 5,493/5,493 tests**; the baseline was deliberately updated from 5,490 to 5,493 and the test-run guard passed. TypeScript passed; ESLint passed with the previously documented 14 existing warnings; changed-file formatting and Git whitespace checks passed.

Guarded staging build passed with 208 files and artifact SHA-256 `bb17b5490cd694f5ed356ce72b561efedd9cc891ccd3dad5d34a00a69f5c93d2`, using approved staging project `yeklucfthspvejlkffln`. Synthetic PDF evidence is preserved under `E:\pevvy-master-integration\.qa-scratch\`; no rasterization utility was available, so no visual inspection PASS is claimed.

The exact candidate `22bffd9f0442e710d432e3f114d71da941415266` was promoted non-force to `origin/staging`, and Hostinger automatic deployment propagated. Hosted verification passed for HTTP 200/noindex on `/`, `/invoices`, `/customers`, and `/vehicles`; the hosted runtime contains `yeklucfthspvejlkffln` and no production ref; the deployed route bundle contains the new banner/dialog wording and the PDF bundle contains `Taxable subtotal` and `Untaxed charges`, with old wording absent. Hosted manifest: 208 files, SHA-256 `8c71e37e873512d46b6db988f5e72ccccdcfbfa0328476c03fc5dff65573f2bb`, observed `Last-Modified: Fri, 11 Dec 2026 00:33:58 GMT`. The public Hostinger response exposes no deployment ID; the prior recorded automatic-deployment configuration and recovery target `6c38af14e5789bb57b8fcbe0c4dae0950397048b` remain the recovery evidence. **Current result: PASS — deployed to staging and ready for final manual owner acceptance.** Formal closure remains open.

## Final owner acceptance handoff

Use `https://quantum-lavenderblush-buffalo-97.hostingersite.com/` with the existing authorized staging account. Verify the cancellation fee dialog; discrepancy banner including a partially credited scenario where available; standard taxable invoice; untaxed cancellation invoice `INV-00029`; mixed-taxability evidence if needed; voided invoice `INV-00020`; and credit note `CRN-00018`. Do not recreate or mutate previously accepted financial scenarios. No visual PDF acceptance is claimed by this report.

## Formal Owner 2 closure — 2026-12-11

**Final classification:** **MP-026 — CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**.

The owner completed final staging acceptance on the approved staging host. The accepted application SHA is `22bffd9f0442e710d432e3f114d71da941415266`, deployed to `origin/staging`; the local integration worktree is `E:\pevvy-master-integration` on `integration/master-roadmap`. No production action, push, or additional deployment was performed by this closure execution.

### Overpaid replacement invoice PDF attribution — PASS

The previously identified `RNT-2026-00019` / `INV-00029` scenario is correctly attributed at document level:

- rental receipt total: `$240.00`;
- replacement invoice total: `$100.00`;
- document settlement: `$100.00`;
- invoice outstanding: `$0.00`;
- customer credit: `$140.00`;
- invoice status: `Paid`.

The authoritative source is the `public.invoice_ledger` projection defined by `supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql`. Its `settled_minor` is document-attributable settlement; `rental_paid_minor` remains the rental-level receipt total. `src/features/invoices/download.ts` passes `ledger.settled_minor` to the PDF data adapter. The existing regression `supabase/tests/invoice-ledger.test.ts` covers “caps document settlement while preserving an overpayment at rental level,” and `src/features/invoices/download.test.ts` covers the PDF settlement input with `rental_paid_minor: 24000` and `settled_minor: 10000`. This is authoritative attribution, not an arbitrary display cap.

Representative synthetic PDF evidence is available for owner inspection:

- `E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf`
- `E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf`
- `E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf`

No real customer personal information is included in these synthetic files. The owner’s final PDF review passed for standard taxable, untaxed cancellation, mixed-taxability, voided and replacement-invoice presentation. The credit-note visual review is **QUALIFIED PASS**: the owner accepted the presentation and history, while separate taxable-subtotal/VAT/rental-reference compliance remains a future requirement.

### Final owner acceptance evidence

The owner recorded seven staging tests: cancellation dialog **PASS**; discrepancy banner **PASS**; standard taxable invoice/PDF **PASS**; untaxed cancellation replacement `INV-00029` **PASS**; mixed-taxability replacement chain **PASS**; voided invoice `INV-00020` **PASS**; and credit note `CRN-00018` **QUALIFIED PASS**. The accepted staging evidence reports 7 tests, 6 PASS and 1 QUALIFIED PASS. No historical financial records, payments, allocations or customer-credit records were mutated.

### Closure evidence and remaining gates

- Canonical regression: 263/263 files and 5,493/5,493 tests; targeted tests: 72/72; baseline guard PASS.
- TypeScript PASS; ESLint 0 errors / 14 existing warnings; formatting and whitespace PASS.
- Guarded staging build PASS: 208 files, SHA-256 `bb17b5490cd694f5ed356ce72b561efedd9cc891ccd3dad5d34a00a69f5c93d2`.
- Authenticated harness 11/11 PASS; real-PostgreSQL concurrency 3/3 and overpaid attribution 1/1; migration history synchronized and dry-run up to date.
- Hosted staging verification PASS for identity, noindex and direct routes; hosted artifact hash `8c71e37e873512d46b6db988f5e72ccccdcfbfa0328476c03fc5dff65573f2bb`.
- Current HEAD at closure is the documentation checkpoint descended from accepted candidate `22bffd9f0442e710d432e3f114d71da941415266`; worktree was clean before documentation changes. The exact documentation-only closure commit is recorded in the execution handoff after commit.
- Marketing promotion remains **ON HOLD**; production remains **UNAUTHORIZED**; WP8 remains **GATED**. The remaining visual acceptance gate is owner inspection of the representative PDFs, with no rasterized PASS claimed by automation. The remaining deployment gate is separate owner authorization for any future staging or production action.

### Deferred closure-register requirements

These are recorded as `MP026-DR-*` closure-register identifiers, not new work-package authorization:

- `MP026-DR-A`: Customer Rental Eligibility and Do Not Rent controls — perform a read-only architecture assessment before implementation.
- `MP026-DR-B`: Configurable cancellation/no-show fee taxation — future financial/tax configuration work.
- `MP026-DR-C`: Credit-note tax breakdown and document compliance — future document-compliance work; do not infer full jurisdictional compliance from this acceptance.

Outstanding separate obligations remain: React Router dependency advisories before production certification; four undeployed Edge Functions; the pre-existing build alias; optional exact overpaid-PDF byte-level coverage; hosted provenance limitations; multi-currency and tenant-isolation qualifications; noindex versus access protection; existing ESLint warnings; and production readiness/certification. No source, migration, financial logic, Marketing, Hostinger configuration, Edge Function or WP8 change was made for formal closure.

## 2026-12-14 — international taxation final owner acceptance addendum

The owner accepted the deployed taxation candidate `ee6653a8175f295a4c236824215049b04b96eb83` after targeted staging UAT. All eight final document acceptance criteria passed. Lifecycle and document evidence is consolidated in `PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`. This supersedes the earlier open taxation and final document acceptance gates; prior qualified acceptance entries remain as historical records for their earlier scope.

MP-026: CLOSED. International Taxation: COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production: NOT AUTHORIZED. Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D awaits separate authorization. No application, database, financial, historical-document, or hosted changes were made in this documentation closeout.

## 2026-12-14 — post-closure roadmap handoff

International Taxation is now **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED** on source `ee6653a8175f295a4c236824215049b04b96eb83` (8/8 final targeted UAT). This acceptance closes the MP-026 taxation workstream; older open-gate text above is historical. The next planned Core Product phase is `MP026-DR-D` Optional Products, which is assessed and scoped but **not authorized for implementation**. The existing post-MP-026 architecture handoff contains current capability gaps, lifecycle/pricing decisions and a minimal Phase 1 recommendation. Production remains NOT AUTHORIZED, Marketing ON HOLD, WP8 GATED; DR-D requires separate owner implementation authorization.
