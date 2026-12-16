# MP026-DR-D Phase 1 — Implementation and Technical Certification

- Report date: 2026-12-15
- Worktree: `E:\pevvy-master-integration`
- Branch: `integration/master-roadmap`
- Accepted staging application: `ee6653a8175f295a4c236824215049b96eb83`
- Staging project: `yeklucfthspvejlkffln`
- Release boundary: local candidate only; no shared staging or production change.

## Current disposition

**LOCALLY IMPLEMENTED AND TECHNICALLY CERTIFIED — STAGING PROMOTION NOT AUTHORIZED; OWNER UAT PENDING.** R1 closes the previously outstanding focused database, lifecycle, manager-correction and test-inventory gaps. Authenticated browser visual validation remains unavailable, and DR-D has not received owner UAT or formal acceptance. The additive migrations have not been applied to staging. MP-026 International Taxation remains complete and owner accepted. Marketing worktrees, WP8, DR-A, production and shared staging were not modified.

The accepted initial Core Product commit was `885b6241a2d1459db06838a5e1226c56ad19f763`; the accepted staging source is its ancestor. `origin/staging` was read-only verified at `ee6653a8175f295a4c236824215049b04b96eb83`. The linked project is `yeklucfthspvejlkffln`; migration parity was verified through `20261213110000`. Two local migrations are pending, in order: `20261214100000_mp026_dr_d_optional_products.sql`, then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. No migration was applied remotely.

## Implementation summary

The Settings → Contract surface now includes an Optional Products catalogue. Agency administrators can create, edit, archive and restore products. Rental creation presents products unselected, shows configured unit price, basis and taxes, and sends selected identities into the existing atomic rental-creation path. Existing-rental selection uses a server-generated preview and the existing explicit add flow. Manual custom charges remain available. Product category icons use the installed Lucide library.

The migration adds tenant-scoped `optional_products`, `optional_product_taxes` and immutable `rental_line_item_optional_products` facts. Products feed ordinary `rental_line_items`; tax identities, versions, rates, components and calculations use the existing tax infrastructure. There is no second ledger, payment flow, invoice model, or tax engine. Account closure purges these tenant rows in dependency order.

Server RPCs cover catalogue create/update/archive/restore/list, atomic rental creation with product selections, existing-rental add, authoritative preview and timeline, and a constrained manager correction path. RLS prevents direct writes; the functions check membership/role and billing gates. Insurance-category products and manual insurance charges are forced into the full-duration protection boundary. Product identity, name, price, basis, currency, quantity, service period, selected tax facts and provenance are frozen against later catalogue changes. The timeline groups facts by selection and consumes persisted server-side amounts and periods.

## Seven owner-approved policies

| Policy                                                                                      | Status      | Evidence and qualification                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Agency currency; no conversion; preserve configured currency                             | **PASS**    | Catalogue RPCs require the agency default at configuration; selection rejects a rental currency mismatch; product facts retain currency. Staging currency-change acceptance was not performed.                                                                                                                                    |
| 2. Configured price and taxes; current versions for new selections; frozen facts thereafter | **PASS**    | Server resolves product/tax data and rejects stale preview price or version IDs. Disposable DB coverage verifies frozen VAT facts survive catalogue price and rate changes on extension.                                                                                                                                          |
| 3. Per-day/per-rental/per-unit pricing and bounded whole quantity                           | **PASS**    | Disposable DB coverage passes the combined `$485.00` net / `$157.73` tax / `$642.73` gross fixture; all three pricing bases; positive whole-quantity bounds; invalid quantities; currency mismatch; stale price/tax version; archive restrictions; and duration stability for per-rental/per-unit products. |
| 4. Full-duration protection, including active lock and frozen extensions                    | **PASS**    | Focused DB coverage verifies unselected/declined states, pre-service reversal, active activation/removal refusal, manual insurance bypass protection, frozen repeated extensions, archived product/tax handling, early-return preservation, cancellation/no-show and fail-closed legacy attribution. |
| 5. Ordinary product prospective selection and committed service                             | **PASS**    | Focused DB coverage verifies prospective selection, exact 24-hour and DST boundaries, repeated extension rounding, pre-service shortening via exact reversal and frozen-fact replacement, post-service removal refusal, early return, cancellation/no-show and per-rental/per-unit duration independence. |
| 6. Existing roles, archive/restore, tenant and billing restrictions                         | **PASS**    | Focused coverage verifies administrator/staff boundaries, cross-tenant and anonymous denial, billing write gate, direct-write denial, correction-code/reason validation, audit identity, exact reversal, duplicate prevention and invoice reissue interaction. Existing purge-list checks pass canonically. |
| 7. Preserve product facts for future reporting without changing WP8                         | **PASS**    | Stable product ID and frozen line facts are stored; no reporting semantics or dashboards changed. WP8 remains GATED.                                                                                                                                                                                                              |

No owner policy is reopened. The R1 rows record completed local verification; staging UAT and acceptance remain separate gates.

## Lifecycle and financial safeguards

Protection is explicit `full_duration_protection`; name matching is not used. Insurance category is a server-side safety boundary. Protection requires per-day pricing and pre-commencement selection. Active rental protection selection is refused, and the exact whole-line reversal guard refuses ordinary removal after commencement. Early return does not trigger a refund. Extensions post incremental lines at the original frozen price/tax. Manual insurance facts that lack supportable frozen tax attribution fail closed on extension.

Standard active-rental per-day selection starts at the database timestamp and uses `rental_billable_days`; it is not backdated. Started standard service is committed and cannot use ordinary reversal. Per-rental and per-unit amounts are not increased by the extension trigger. Existing cancellation/no-show settlement code remains the only exception path. Financial corrections are separately constrained to manager authorization, an enumerated correction code and a reason, then use the existing exact whole-line reversal; they do not permit partial-line reversal.

The migration does not rewrite historical charges, tax snapshots, invoices, credits, payments, deposits or stored PDFs. No financial record was changed during this work.

## Design governance and UX

The authoritative design reference is repository-root [`DESIGN.md`](../../DESIGN.md). It records the existing Depot/Tailwind tokens, Lucide icon library, typography, layout, responsive and accessibility conventions, and financial presentation. Root [`AGENTS.md`](../../AGENTS.md) requires agents to read DESIGN.md, inspect reusable components and verify compliance before changing user-facing features.

DR-D uses a reusable category-to-Lucide mapping, including protection/shield, additional driver/users, child seat/baby, delivery/truck, collection/map-pin, cleaning/sparkles, fee/receipt and package fallback. It adds no icon dependency or catalogue icon field. Catalogue controls reuse existing UI primitives. Duration details are contextual and use server-frozen timeline facts, readable labels and icons; they do not allow mid-rental protection changes or unused-service refunds.

**Browser evidence:** no authenticated local browser session was available. Component tests and the guarded artifact build are not represented as browser acceptance. No screenshots are claimed. The owner must complete the focused staging interface checklist after a separately authorized promotion.

## Certification evidence

| Check                                                      | Result                                                                                                                                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Initial canonical run                                      | 270/270 files, 5,552/5,552 tests; inventory guard PASS. This run exposed three guard/fixture failures that were corrected.                                                                                                                       |
| Focused regression after corrections                       | 41/41 across Optional Products, account-closure purge and analytics security; later Optional Products suite 6/6.                                                                                                                                 |
| Final canonical run                                        | **PASS: 270/270 files and 5,564/5,564 tests**; inventory guard PASS. One unconstrained attempt hit a worker startup timeout; the four-worker full rerun passed.                                                                                     |
| Real PostgreSQL concurrency suite                          | **7 files / 31 tests PASS**, including independent-session duplicate product selection and concurrent manager correction.                                                                                                                       |
| Focused Optional Products database suite                    | **17/17 PASS**, including combined multi-tax and lifecycle/security cases.                                                                                                                                                                       |
| TypeScript                                                 | PASS on final source/test state.                                                                                                                                                                                                                   |
| ESLint                                                     | Full repository run: 0 errors, 14 existing warnings.                                                                                                                                                                                             |
| Changed-file Prettier                                      | PASS for changed TypeScript and JSON. SQL migration checked for Git whitespace; no SQL formatter is configured.                                                                                                                                   |
| Git whitespace                                             | PASS.                                                                                                                                                                                                                                             |
| Guarded staging build                                      | PASS for approved project; 216 files; SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings remain.                                                                 |
| Generated PDF adapters                                     | Existing invoice PDF (32 tests) and agreement PDF (10 tests) passed in canonical run. Optional Products uses existing line descriptions. A new representative PDF fixture containing the approved full multi-product example has not been added. |
| Authenticated browser and screenshots                      | Not performed; no local authenticated browser session.                                                                                                                                                                                           |

The isolated final canonical run completed successfully after an earlier parallel run had a Vitest worker startup timeout. The timeout did not reproduce in the final run. Existing repository-wide formatting findings in the legacy roadmap documents were confirmed on their committed versions; unrelated lines were not reformatted.

## Migration and release sequence

1. Review this local report and the final test evidence.
2. Obtain separate staging migration and promotion authorization.
3. Verify fresh staging backup, project identity, expected source baseline, no competing promotion, and the two pending migrations.
4. Apply `20261214100000_mp026_dr_d_optional_products.sql`, then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`, to staging only under that authorization.
5. Verify schema, RLS, grants, RPC allowlist, purge behavior, lifecycle invariants and zero pending migrations.
6. Promote the exact certified source by non-force fast-forward; let Hostinger auto-deploy.
7. Confirm served commit/project/noindex and fresh assets before owner UAT.
8. Owner UAT: configure one taxed per-day protection product and one no-tax per-unit product; verify unselected defaults and currency; create a synthetic rental; confirm quote/ledger/invoice/agreement reconciliation; test an active ordinary prospective selection and refusal to remove it; verify protection remains locked after commencement and extends at its original price/rate. Do not repeat MP-026 credit/payment/deposit scenarios absent a material regression.

Frontend rollback is not database rollback. If migration, schema, financial invariant, or deployment verification fails, stop with evidence; no hosted rollback is authorized here.

## R0 remaining qualifications (superseded by R1 below)

- Final full-suite result must complete cleanly at the updated inventory baseline.
- Required per-rental/per-unit and combined multi-tax arithmetic fixture coverage is incomplete.
- Protection and standard-product lifecycle matrices listed above are not fully exercised.
- No authenticated browser screenshots or owner UAT for DR-D exist.
- The migration is one entry ahead of the linked staging ledger and has not been applied.
- No hosted migration, staging promotion or deployment is authorized by this report.

## R0 final local run addendum (superseded by R1 below)

The isolated final canonical run passed **270/270 files and 5,553/5,553 tests**. The test-inventory guard passed with the intentionally updated 270-file/5,553-test baseline. A prior run launched concurrently with full lint/typecheck hit one Vitest worker-start timeout; the isolated rerun completed with no failures. Full repository ESLint passed with 0 errors and 14 existing warnings. TypeScript passed. Changed TypeScript/TSX/JSON formatting passed; SQL was checked for Git whitespace because no SQL formatter is configured. `git diff --check` passed.

Real PostgreSQL evidence: the existing suite passed **6 files / 29 tests**; the new independent-session Optional Products duplicate-selection race passed **1/1**, with one and only one ledger charge. Focused disposable PostgreSQL-compatible suites passed 41/41 on account-closure, analytics-security and initial catalogue checks, followed by Optional Products 6/6. These checks do not replace the unrun lifecycle matrix listed above.

The guarded staging artifact for the approved local staging configuration passed: **216 files**, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings were emitted. The local publishable frontend configuration was verified to target only `yeklucfthspvejlkffln`; no service-role key was used. No authenticated browser session or screenshots were available. Existing invoice (32 tests) and rental agreement (10 tests) PDF adapter suites passed in the canonical run; no product-specific generated PDF fixture was added.

The local application source candidate is `7e6c6b9a9b69a2807711a1a374aa6158a986783c`, descended from accepted baseline `885b6241a2d1459db06838a5e1226c56ad19f763` and accepted taxation source `ee6653a8175f295a4c236824215049b04b96eb83`. Read-only release checks confirmed remote `origin/staging` unchanged at `ee6653a8175f295a4c236824215049b96eb83`, linked staging project `yeklucfthspvejlkffln`, and exactly one local migration pending: `20261214100000_mp026_dr_d_optional_products.sql`. A separate documentation-only commit follows this source commit.

**Readiness remains PARTIAL.** Do not apply the migration, push, deploy, modify staging data, or access production under this local implementation authorization. Complete the remaining price-basis/multi-tax, lifecycle, correction, authorization and product-specific PDF cases, then obtain separate staging authorization and DR-D owner UAT.

## R1 final certification addendum — 2026-12-15

This addendum supersedes the R0 PARTIAL status and outstanding test list above. The R1 correction migration fixes two verified gaps: a null manager correction code could pass SQL three-valued `NOT IN` validation, and pre-commencement rental rescheduling could leave per-day products priced for the old duration. Null/unsupported codes now fail before reversal. Pre-service changes use exact whole-line reversal and a replacement charge based on original frozen unit price and tax snapshots. Active service and previously posted facts remain unchanged.

The final focused database coverage includes the approved combined fixture ($485.00 net; GST $46.80, GST1 $29.93, VAT $81.00; $642.73 gross), all three pricing bases, bounded and invalid quantities, currency mismatch, stale and archived configurations, per-rental/per-unit duration stability, protection lifecycle, ordinary service commitment, repeated extension rounding, actual DST boundaries, pre-service shortening, cancellation/no-show, legacy protection fail-closed handling, correction role/billing/tenant/audit/atomicity and invoice reissue compatibility. All seven owner-approved policies now pass local technical verification.

**Final local evidence:** canonical 270/270 files and 5,564/5,564 tests with inventory guard PASS; real PostgreSQL 7 files/31 tests PASS; focused Optional Products database tests 17/17 PASS; TypeScript PASS; ESLint 0 errors/14 pre-existing warnings; changed source/test formatting and Git whitespace PASS; guarded build PASS (216 files, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`). Existing invoice and agreement PDF adapter tests passed. Product-specific PDF content was not separately added to those adapter fixtures. Prettier reports six formatting findings across the updated legacy roadmap files; all six were confirmed on the committed baseline, and unrelated formatting was preserved. Authenticated browser validation and screenshots were unavailable and are not claimed.

**Design governance:** root `DESIGN.md` remains authoritative and root `AGENTS.md` requires agents to read it, inspect reusable components and verify compliance. DR-D uses existing UI primitives and Lucide semantic icons without new dependencies or redesign.

**Source:** `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` (local only). Read-only staging baseline remains `ee6653a8175f295a4c236824215049b04b96eb83` on project `yeklucfthspvejlkffln`; no push, hosted migration, deployment or financial mutation occurred. Pending migrations, in order: `20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`.

**Disposition:** locally implemented and technically certified with authenticated browser validation as a qualification. Staging migration/promotion authorization and owner UAT remain outstanding. MP-026 taxation closure is unchanged. Marketing remains ON HOLD; WP8 remains GATED; production remains unauthorized; DR-A and other roadmap packages were not activated.

## 2026-12-15 — Controlled staging promotion preflight

The promotion preflight verified clean `integration/master-roadmap` at documentation commit `b7e099194019343dd8c640e005aa80b4af97f437`, with certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` as its parent. The source is descended from the accepted staging baseline. Authenticated `git ls-remote` returned `ee6653a8175f295a4c236824215049b04b96eb83`, matching the authorized baseline. The source commit changes migration and test files only; the R1 delta contains no frontend source changes. The guarded artifact manifest remains 216 files, project `yeklucfthspvejlkffln`, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`.

The linked project reference is `yeklucfthspvejlkffln`. `supabase db push --linked --dry-run` connected successfully and listed exactly `20261214100000_mp026_dr_d_optional_products.sql` then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. A separate migration-list command stalled at “Initialising login role”; no migration was applied and post-migration parity is therefore not claimed. Inspection found additive catalogue/RPC objects and compatibility-preserving trigger extensions; live post-migration verification remains outstanding.

Read-only backup inventory showed physical backup `COMPLETED` at `2026-12-15T07:29:24.300Z`, physical backups enabled and PITR disabled. The available API confirmed backup-list access, but did not establish the designated recovery operator's current permission to restore into a separately named project. Hostinger's current deployment identity, automatic-deployment setting, rollback target and owner control permissions require dashboard confirmation. Public staging returned HTTP 200; served HTML contained `noindex`, `nofollow` and `noarchive`, and `robots.txt` disallowed Googlebot crawling.

**Release disposition: BLOCKED BEFORE HOSTED MUTATION.** No isolation setting was changed, migration applied, frontend pushed, deployment started, or financial record modified. Resume only after the owner confirms the Supabase restore operator/target and Hostinger deployment controls, current revision and rollback target, absence of a competing release, and the approved isolation operator/control for the migration window. The exact owner checklist is in the promotion handoff. Source remains local; production is unauthorized; Marketing remains ON HOLD; WP8 remains GATED.

## 2026-12-15 — Owner blocker clearance and isolation preflight continuation

The owner-confirmed Supabase recovery and Hostinger operational evidence is accepted. Read-only checks reconfirmed clean branch `integration/master-roadmap` at `ba13b868fadfaa6e7795375e7b3c525994b0ad0b`, certified source ancestry, the exact two local migrations and authenticated remote staging baseline `ee6653a8175f295a4c236824215049b04b96eb83`. Live `supabase migration list --linked` now reconciles **198 applied versions**, latest `20261213110000`, with exactly the two authorized local pending versions (`20261214100000`, `20261215100000`), zero remote-only versions and zero divergences. No migration-history repair was performed.

The linked project is `yeklucfthspvejlkffln`. Read-only database inventory observed zero in-flight transactions and active queries, no installed `pg_cron`/`pg_net`, and no `cron.job` catalog. The three previously used temporary Storage freeze policies are absent. The current active Edge Function inventory contains `billing`, `billing-webhook`, `customer-messages`, `pricing`, `public-booking` and `team-invitations`; deployed source was retrieved to a temporary local directory. Static inspection found database-writing and external payment/messaging/invitation paths among active functions. No function, webhook, payment, message or booking endpoint was invoked. Data API/Auth setting state was not readable through available tools; no isolation control has been activated. The owner-confirmed backup point remains `COMPLETED` at `2026-12-15T07:29:24.300Z`, with PITR off; recheck it immediately before any later hosted mutation.

**Current disposition: BLOCKED BEFORE ISOLATION / HOSTED MUTATION.** The owner-dependent recovery, Hostinger and competing-release gates are cleared, and migration-history reconciliation is now PASS. Effective isolation is still unproven: Data API restriction alone is insufficient while Edge Functions and Storage remain active. Await the concise owner control action checklist, including exact original Data API/Auth settings, temporary Storage mutation barrier, and a verifiable way to block or establish harmlessness of the active Edge Function and external webhook/messaging writers while preserving direct migration access. No isolation, migration, push, deployment, or financial mutation occurred. Source remains local; production unauthorized; Marketing ON HOLD; WP8 GATED.
