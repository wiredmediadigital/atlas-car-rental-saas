# PEVVY Wave 1 Implementation and Certification Report — 2026-12-21

## Disposition

**Wave 1 — locally implemented and technically certified on separate C1-based candidates; controlled staging authorization required.** No shared staging migration, source promotion, Stripe change/replay, Edge Function deployment, production operation, Marketing/Broker change, C2 deployment, or account-closure activation occurred.

The bounded C1 invoice-hardening financial UAT is preserved as accepted for its demonstrated scenario. This report does not claim blanket Core security acceptance. Deposit security findings F1/F3 are addressed in the local candidate; F2 commercial deposit policy and the historical staging billing-webhook failure remain separate.

## Candidate identities

All candidates descend from deployed C1 `2c4def5666582f2edd61794f0aa58e9091ddb796`.

| Workstream | Branch | Candidate | Scope |
| --- | --- | --- | --- |
| Financial/lifecycle A | `codex/wave1-financial-c1` | `024fd9baf66934f4f04d611961d7c906cd851c64` | Forward migration and deposit/lifecycle integrity regression coverage |
| Core Rental UX B | `codex/wave1-rental-ux-c1` | `98b1e5e4c6e62a18cd4e99464ed612c3447f91a2` | Optional Products catalogue, invoice warning, advisory lifecycle indicator |
| Webhook C | `codex/wave1-webhook-c1` | `6f83f76a5e3f2716b188c0560459d2a49cd202a1` | Regression tests only; no webhook runtime change |
| Integrated | `codex/wave1-integrated-c1` | `0583840d3fa539ea22942ee8b1b92e547571e876` | A+B+C plus canonical test inventory baseline and final B1 tax-detail assertion; clean worktree |

The integrated candidate includes UX review fixes at `998a8b7853f99660bc916c8c4e80930a357c5dce`. Final commit `0583840d3fa539ea22942ee8b1b92e547571e876` changes only the Optional Products test assertion to explicitly verify rendered tax-detail content; it does not change runtime or migration source. The candidate is based on C1 `2c4def5666582f2edd61794f0aa58e9091ddb796` and was verified with a clean worktree.

## Implemented changes

### A — deposit and lifecycle integrity

Migration `supabase/migrations/20270101100000_wave1_deposit_integrity.sql` restores protection of `deposit_held_minor` against direct authenticated/service-role INSERT and UPDATE writes while retaining trusted transaction-driven synchronization. It adds a direct-insert lifecycle guard so clients cannot insert a rental already checked out, returned, completed, cancelled, no-show, or otherwise carrying lifecycle facts. It also protects collection, return, and cancellation actor attribution from direct updates while retaining existing authorized SECURITY DEFINER operation and account-purge paths. Draft/reservation creation remains supported. No F2 deposit requirement or commercial policy was added.

Migration SHA-256: `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`. Candidate inventory is 217 migrations (C1 base 216 plus this one); no generated database type changes.

### B — Core Rental UX

- `OptionalProductPicker` uses responsive three/two/one-column cards, search/category filters, authoritative preview details, quantity controls only for per-unit products, selected/already-added states, and a collapsible catalogue. Existing custom charge remains. Individual Add actions remain because the established write contract does not safely support atomic multi-product selection.
- `InvoicePositionNotice.tsx` compares like-for-like gross totals for the charge comparison, while preserving the separate adjusted-obligation/concession information. Regression coverage includes the $528 to $576 gross example and $120 concession ($408 adjusted prior obligation); the display increase is $48, not the RPC's $168 adjusted difference when the two compared figures are gross.
- Rental Details has a compact advisory Reservation / Preparation / Checkout / Return indicator derived from existing facts and contextual actions. It adds no state machine, mandatory gate, or date-based automatic completion.

### C — Stripe webhook integrity

No webhook runtime implementation changed because the historical staging HTTP 500 root cause was not established. Permanent contract tests cover claim failure propagation, failure-ledger failure propagation, and a same-event failed-then-recovered retry that applies and finishes once. Existing contract tests cover duplicates, unknown customers, and failed events left open. The staging incident remains high severity and requires its own evidence-backed remediation and separate authorization.

## Certification evidence

- Canonical suite on final candidate `0583840d3fa539ea22942ee8b1b92e547571e876`: **304/304 files, 6,237/6,237 tests passed**.
- Canonical inventory guard: **PASS**, all 304 files ran and 6,237 tests were accounted for, with no skipped-file allowance. The baseline increase from 6,233 is four targeted UI regression tests; no test inventory was reduced.
- Native PostgreSQL: **8/8 concurrency files, 74/74 tests passed**, with the full 217-migration chain replayed into disposable databases. A first runner attempt failed before tests because `createdb` was not on PATH; after adding PostgreSQL 17's bin directory, the complete run passed. The first attempt executed zero tests.
- TypeScript (`npm run typecheck`): **PASS** on the final source tree.
- ESLint: **0 errors, 17 warnings**, all warnings in untouched files; changed files were clean. (Earlier reports' 14-warning baseline is superseded by the actual current-tree count.)
- Changed-file formatting and `git diff --check`: **PASS**.
- Guarded staging build on exact candidate `0583840d3fa539ea22942ee8b1b92e547571e876`: **PASS**, 222 files, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. Guard accepted the approved staging project and browser publishable key without printing either value; no privileged credentials were used. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings remain non-fatal. No artifact was deployed.
- Focused suites: UI 3 files/31 tests after the final accessibility, retry, pricing-detail and selection assertions; webhook billing contract 1 file/76 tests; A native regression included in the full PostgreSQL run. The final canonical suite supersedes earlier focused counts.

## Independent review

- **A (F1/F3):** Independent review at final integrated HEAD found no in-scope deposit/lifecycle regression. Trusted SECURITY DEFINER rental create, checkout, check-in and cancellation paths remain compatible. The reviewer separately noted inherited GUC-based exceptions for `amount_paid_minor` and `customer_obligation_credit_minor` in the derived-amount trigger. Broad authenticated UPDATE grants exist, but the review did not establish a PostgREST-reachable way for a caller to set those GUCs; this is an unverified security follow-up, not a demonstrated exploit or a Wave 1 regression. Do not generalize this candidate review into blanket Core security clearance.
- **B (UX):** Independent review found the initial readiness indicator could represent unresolved query data as absent and the people action label did not state its actual navigation. The candidate was corrected: loading/error states are explicit, retry is available on error, people/agreement/deposit absence is shown only after successful reads, and the tab action now says “Open overview.” Added permanent UI coverage for these states and the B1 catalogue interactions. The final recertification covers these corrections.
- **B2 replacement CTA:** Gross comparison is correct. CTA eligibility remains governed by the existing authoritative charge/amendment evidence. An equal-gross test fixture with changed charge facts can still expose replacement; this is not currently classified as a defect because the invoice may have genuine post-issue line changes despite equal aggregate gross. Confirm the CTA against a real supported invoice-position fixture during owner UAT.
- **C (webhook):** Independent review confirms test-only changes. No deployed implementation or historical event health claim is made.

## Responsive evidence

Synthetic Playwright screenshots use mock data and are not authenticated backend acceptance:

| View | Path | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Optional Products desktop | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\optional-products-desktop.png` | 75,970 | `02A1C49C02DAB7019065CBAC8F291EBF2FB33B1E7E28F46C7D6620DFF7479A49` |
| Optional Products tablet | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\optional-products-tablet.png` | 65,952 | `3F14BDFCE12863556F68D69F5E530CDF8BCAAB2FBF7BEB0AB2F30A4F79CCC1F2` |
| Optional Products mobile | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\optional-products-mobile.png` | 74,774 | `6691A92E265968160D09C4B9A9F294A0AEB0429119E6C9E11EC8F41238CE98FF` |
| Rental lifecycle desktop | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\rental-lifecycle-desktop.png` | 27,218 | `374E5D30036A7F058769F1451290E750A3F779AB8541AF485EA2B1BD7959F724` |
| Rental lifecycle tablet | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\rental-lifecycle-tablet.png` | 28,348 | `22DD627803932ED0D1DECF018F22D1FF9DCD2AE00B710FE105CA547ED91742A8` |
| Rental lifecycle mobile | `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\rental-lifecycle-mobile.png` | 27,295 | `34B4A0A766D47970148B0467DB458E4F90C44167CCDA5050507108BB3FBBB24B` |

Browser rendering completed without errors; all six desktop, tablet and mobile screenshots were visually inspected against the integrated runtime candidate after the UX review fixes. The final `0583840` change is a test assertion only, so the captured runtime source matches the final candidate. These synthetic fixture screenshots do not establish authenticated staging acceptance.

## Remaining acceptance and release boundaries

1. A separate owner-authorized controlled staging release is required for A+B. Promote database migration before its dependent frontend; verify schema/security compatibility and hosted assets under the established release isolation runbook.
2. Authenticated owner UAT is required for catalogue interactions, rental lifecycle indicator, replacement warning, deposit-operation compatibility, and ordinary rental/customer regressions.
3. The billing webhook incident remains unresolved; no runtime fix or historical replay is included. Prepare a separate bounded diagnostic/remediation package.
4. C1 financial acceptance is scenario-specific, not blanket security approval. F2 deposit policy remains out of scope.
5. Marketing/Broker remain on hold, C2 remains separate, and production remains unauthorized.

## Proposed controlled staging release and owner UAT

For A+B, request a separately authorized staging window using the exact integrated source and one forward migration. Verify staging baseline and checksum, backup/recovery and competing-writer controls, isolate through the existing release procedure, apply `20270101100000_wave1_deposit_integrity.sql`, independently verify guards and migration parity, then promote the exact integrated source and verify hosted assets. Restore controls only after compatibility is established. Do not include a webhook runtime change: the C workstream contains regression tests only, and the historical incident requires a separately authorized remediation.

After deployment, focus owner UAT on: (1) normal draft/reservation creation and existing checkout/check-in/cancel operations; (2) deposit collection, authorization, refund and application through existing supported dialogs; (3) Optional Products search/category, per-day/per-rental/per-unit quantity, authoritative tax details, add/duplicate state, and historical invoice refusal; (4) invoice notice gross-to-gross delta with the prior concession shown separately; (5) advisory four-stage facts during loading, after successful reads, and after an error/retry; and (6) ordinary rental/customer workflows. Do not use direct table-write probes in shared staging; those invariants are certified in disposable PostgreSQL.

## Cleanliness and release status

Integrated candidate `0583840d3fa539ea22942ee8b1b92e547571e876` has a clean worktree. The primary roadmap worktree remains on `integration/master-roadmap` at `213008b88c8447845655f89550d2a56c3f2c7d5f` with pre-existing modified/untracked documentation; those changes were preserved and are not part of the application candidate. No remote push or shared staging operation was performed.

## 2026-12-21 — Wave 1 release gate and Wave 2 candidate update (historical, superseded below)

This addendum supersedes any earlier text that describes `0583840d3fa539ea22942ee8b1b92e547571e876` as presently promotable. The local Wave 1 security check found a GUC-spoofable exception in the derived amount trigger; Wave 1 staging promotion is stopped before isolation. A narrow correction candidate is under local native PostgreSQL testing on `codex/wave1-derived-amount-guard`. No shared staging setting, migration, promotion or financial record was changed. Exact-candidate remote CI for the original Wave 1 SHA was not found. See `PEVVY_WAVE_1_STAGING_RELEASE_REPORT_20261221.md`.

At that historical checkpoint, Wave 2 Expenses was at `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2` and its full run was still in progress. This is superseded by the final Wave 2 and Wave 1 correction certification update below. Billing-webhook event-specific causality remains unestablished; no replay or runtime remediation occurred.

## 2026-12-21 — Wave 1 correction and Wave 2 final certification update

The Wave 1 guard correction at `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed the canonical suite (304/304 files, 6,237/6,237 tests) and inventory guard. Native PostgreSQL 17 replay/concurrency passed 9 files/75 tests over 218 migrations. TypeScript, focused lint, formatting, whitespace and independent review passed. The exact-candidate guarded build passed with 222 files and SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`; it matches the original asset hash because the correction changes migration/test only. It remains local and requires exact-source remote CI plus fresh release authorization before promotion.

Wave 2 Expenses final local candidate is `62bfa429c346a92e3ea614e60357a7e7995dabb8`: canonical 304/304 files and 6,238/6,238 tests, inventory guard, TypeScript, full ESLint (0 errors; 17 existing warnings), changed formatting/whitespace, and guarded build (222 files; SHA-256 `533fe5ba2c692903bfe4276a0b09b267084dbeb79255acdc89862bee2d4c9c0c`) passed. It remains separate and undeployed; because it descends from the original unsafe Wave 1 guard, it requires integration on the corrected lineage and recertification before release. Responsive Expenses visual evidence remains outstanding. Previously listed Wave 1 Optional Products and lifecycle screenshots remain available as synthetic fixture evidence; no owner visual acceptance is claimed.
