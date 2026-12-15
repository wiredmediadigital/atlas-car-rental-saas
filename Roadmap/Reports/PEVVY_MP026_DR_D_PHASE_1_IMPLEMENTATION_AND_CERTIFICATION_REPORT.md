# MP026-DR-D Phase 1 — Implementation and Technical Certification

- Report date: 2026-12-15
- Worktree: `E:\pevvy-master-integration`
- Branch: `integration/master-roadmap`
- Accepted staging application: `ee6653a8175f295a4c236824215049b96eb83`
- Staging project: `yeklucfthspvejlkffln`
- Release boundary: local candidate only; no shared staging or production change.

## Current disposition

**PARTIAL — Optional Products implementation is present locally; final technical certification and owner interface acceptance remain open.** The additive migration has not been applied to staging. The certified MP-026 International Taxation baseline remains complete and owner accepted. No Marketing worktree, WP8, DR-A, production or hosted deployment work was performed.

The accepted initial Core Product commit was `885b6241a2d1459db06838a5e1226c56ad19f763`; the accepted staging source is its ancestor. `origin/staging` was read-only verified at `ee6653a8175f295a4c236824215049b04b96eb83`. Supabase CLI linked migration inspection confirmed project ref `yeklucfthspvejlkffln`, local and remote parity through `20261213110000`, and one local migration pending: `20261214100000_mp026_dr_d_optional_products.sql`. No migration was applied remotely.

## Implementation summary

The Settings → Contract surface now includes an Optional Products catalogue. Agency administrators can create, edit, archive and restore products. Rental creation presents products unselected, shows configured unit price, basis and taxes, and sends selected identities into the existing atomic rental-creation path. Existing-rental selection uses a server-generated preview and the existing explicit add flow. Manual custom charges remain available. Product category icons use the installed Lucide library.

The migration adds tenant-scoped `optional_products`, `optional_product_taxes` and immutable `rental_line_item_optional_products` facts. Products feed ordinary `rental_line_items`; tax identities, versions, rates, components and calculations use the existing tax infrastructure. There is no second ledger, payment flow, invoice model, or tax engine. Account closure purges these tenant rows in dependency order.

Server RPCs cover catalogue create/update/archive/restore/list, atomic rental creation with product selections, existing-rental add, authoritative preview and timeline, and a constrained manager correction path. RLS prevents direct writes; the functions check membership/role and billing gates. Insurance-category products and manual insurance charges are forced into the full-duration protection boundary. Product identity, name, price, basis, currency, quantity, service period, selected tax facts and provenance are frozen against later catalogue changes. The timeline groups facts by selection and consumes persisted server-side amounts and periods.

## Seven owner-approved policies

| Policy                                                                                      | Status      | Evidence and qualification                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Agency currency; no conversion; preserve configured currency                             | **PASS**    | Catalogue RPCs require the agency default at configuration; selection rejects a rental currency mismatch; product facts retain currency. Staging currency-change acceptance was not performed.                                                                                                                                    |
| 2. Configured price and taxes; current versions for new selections; frozen facts thereafter | **PASS**    | Server resolves product/tax data and rejects stale preview price or version IDs. Disposable DB coverage verifies frozen VAT facts survive catalogue price and rate changes on extension.                                                                                                                                          |
| 3. Per-day/per-rental/per-unit pricing and bounded whole quantity                           | **BLOCKED** | Server supports all three bases and rejects invalid quantity in the posting RPC. The approved combined multi-product fixture (`$485.00` net / `$157.73` tax / `$642.73` gross), full quantity boundary matrix and per-rental/per-unit lifecycle tests have not yet been run.                                                      |
| 4. Full-duration protection, including active lock and frozen extensions                    | **BLOCKED** | Server rejects active protection and manual insurance bypass, and a disposable fixture verifies a two-day extension uses the original `$25/day` and original tax version. Before-start removal/decline, cancellation/no-show, early-return preservation, archival and declined-extension cases lack focused regression coverage.  |
| 5. Ordinary product prospective selection and committed service                             | **BLOCKED** | A disposable active-rental fixture verifies prospective three-day GPS pricing (`$30.00` net, `$6.00` VAT, `$36.00` gross) and server-side service start. Active removal refusal is tested. Extension, early return, shortening, cancellation/no-show, and legitimate correction separation still need focused lifecycle coverage. |
| 6. Existing roles, archive/restore, tenant and billing restrictions                         | **BLOCKED** | Catalogue archive/restore identity and cross-agency administration denial pass in disposable database tests. Full role matrix, billing gate, direct-write, archived-tax restore, purge with product rows and authorization matrix need acceptance-level coverage.                                                                 |
| 7. Preserve product facts for future reporting without changing WP8                         | **PASS**    | Stable product ID and frozen line facts are stored; no reporting semantics or dashboards changed. WP8 remains GATED.                                                                                                                                                                                                              |

No owner policy is reopened. The blocked rows reflect incomplete verification, not a request for another commercial decision.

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
| Final canonical run                                        | **PASS: 270/270 files and 5,553/5,553 tests**; inventory guard PASS.                                                                                                                                                                             |
| Real PostgreSQL existing concurrency suite                 | 6 files / 29 tests PASS.                                                                                                                                                                                                                         |
| Real PostgreSQL Optional Products duplicate-selection race | 1/1 PASS using independent sessions; exactly one charge posted.                                                                                                                                                                                  |
| TypeScript                                                 | PASS after the local API/type and nullable-data corrections.                                                                                                                                                                                     |
| ESLint                                                     | Full repository run: 0 errors, 14 existing warnings.                                                                                                                                                                                             |
| Changed-file Prettier                                      | PASS after formatting. SQL migration was excluded because Prettier has no SQL parser configured.                                                                                                                                                 |
| Git whitespace                                             | PASS on final source and documentation changes. Git emitted only expected CRLF-to-LF warnings for legacy roadmap files.                                                                                                                          |
| Guarded staging build                                      | PASS for approved project; 216 files; SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` and large-chunk warnings remain.                                                                    |
| Generated PDF adapters                                     | Existing invoice PDF (32 tests) and agreement PDF (10 tests) passed in canonical run. Optional Products uses existing line descriptions. A new representative PDF fixture containing the approved full multi-product example has not been added. |
| Authenticated browser and screenshots                      | Not performed; no local authenticated browser session.                                                                                                                                                                                           |

The isolated final canonical run completed successfully after an earlier parallel run had a Vitest worker startup timeout. The timeout did not reproduce in the final run. Existing repository-wide formatting findings in the legacy roadmap documents were confirmed on their committed versions; unrelated lines were not reformatted.

## Migration and release sequence

1. Review this local report and the final test evidence.
2. Obtain separate staging migration and promotion authorization.
3. Verify fresh staging backup, project identity, expected source baseline, no competing promotion, and the single pending migration.
4. Apply `20261214100000_mp026_dr_d_optional_products.sql` to staging only under that authorization.
5. Verify schema, RLS, grants, RPC allowlist, purge behavior, lifecycle invariants and zero pending migrations.
6. Promote the exact certified source by non-force fast-forward; let Hostinger auto-deploy.
7. Confirm served commit/project/noindex and fresh assets before owner UAT.
8. Owner UAT: configure one taxed per-day protection product and one no-tax per-unit product; verify unselected defaults and currency; create a synthetic rental; confirm quote/ledger/invoice/agreement reconciliation; test an active ordinary prospective selection and refusal to remove it; verify protection remains locked after commencement and extends at its original price/rate. Do not repeat MP-026 credit/payment/deposit scenarios absent a material regression.

Frontend rollback is not database rollback. If migration, schema, financial invariant, or deployment verification fails, stop with evidence; no hosted rollback is authorized here.

## Remaining qualifications

- Final full-suite result must complete cleanly at the updated inventory baseline.
- Required per-rental/per-unit and combined multi-tax arithmetic fixture coverage is incomplete.
- Protection and standard-product lifecycle matrices listed above are not fully exercised.
- No authenticated browser screenshots or owner UAT for DR-D exist.
- The migration is one entry ahead of the linked staging ledger and has not been applied.
- No hosted migration, staging promotion or deployment is authorized by this report.

## Final local run addendum

The isolated final canonical run passed **270/270 files and 5,553/5,553 tests**. The test-inventory guard passed with the intentionally updated 270-file/5,553-test baseline. A prior run launched concurrently with full lint/typecheck hit one Vitest worker-start timeout; the isolated rerun completed with no failures. Full repository ESLint passed with 0 errors and 14 existing warnings. TypeScript passed. Changed TypeScript/TSX/JSON formatting passed; SQL was checked for Git whitespace because no SQL formatter is configured. `git diff --check` passed.

Real PostgreSQL evidence: the existing suite passed **6 files / 29 tests**; the new independent-session Optional Products duplicate-selection race passed **1/1**, with one and only one ledger charge. Focused disposable PostgreSQL-compatible suites passed 41/41 on account-closure, analytics-security and initial catalogue checks, followed by Optional Products 6/6. These checks do not replace the unrun lifecycle matrix listed above.

The guarded staging artifact for the approved local staging configuration passed: **216 files**, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings were emitted. The local publishable frontend configuration was verified to target only `yeklucfthspvejlkffln`; no service-role key was used. No authenticated browser session or screenshots were available. Existing invoice (32 tests) and rental agreement (10 tests) PDF adapter suites passed in the canonical run; no product-specific generated PDF fixture was added.

The local application source candidate is `7e6c6b9a9b69a2807711a1a374aa6158a986783c`, descended from accepted baseline `885b6241a2d1459db06838a5e1226c56ad19f763` and accepted taxation source `ee6653a8175f295a4c236824215049b04b96eb83`. Read-only release checks confirmed remote `origin/staging` unchanged at `ee6653a8175f295a4c236824215049b96eb83`, linked staging project `yeklucfthspvejlkffln`, and exactly one local migration pending: `20261214100000_mp026_dr_d_optional_products.sql`. A separate documentation-only commit follows this source commit.

**Readiness remains PARTIAL.** Do not apply the migration, push, deploy, modify staging data, or access production under this local implementation authorization. Complete the remaining price-basis/multi-tax, lifecycle, correction, authorization and product-specific PDF cases, then obtain separate staging authorization and DR-D owner UAT.
