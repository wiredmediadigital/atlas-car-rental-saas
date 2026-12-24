# PEVVY Core Programme — Consolidated Master Assessment

**Prepared:** 2026-12-20
**Authority:** Read-only assessment consolidation and planning. No implementation, migration, release, production or Marketing authority is created by this report.
**Source of truth:** current repository evidence, specialist reports and the independent review, with targeted live release checks in `PEVVY_CODEX_HANDOVER_RECONCILIATION_REPORT_20261220.md`.

## Executive state

The programme has a certified but undeployed C1 invoice-number authorization fix. The owner restored staging Data API to public-only exposure; `app` and `graphql_public` remain unexposed. C1 still requires a fresh release authorization and recovery/isolation gate. The deployed `app.assign_invoice_number` currently lacks tenant/role/billing authorization in its body. Do not confuse the operational API restoration with C1 acceptance.

The 2026-12-19/20 assessment set contains seven specialist assessments and an independent review, but four commissioned consolidated files were absent: the master assessment, dependency map, implementation plan and proposed Master Roadmap updates. This report and its companion files fill the documentation gaps from existing evidence; they do not re-run specialist source audits or turn proposals into policy.

## Current verified platform/release baseline

- Repo `wiredmediadigital/atlas-car-rental-saas`; primary worktree `E:\pevvy-master-integration`; local `integration/master-roadmap` HEAD `213008b88c8447845655f89550d2a56c3f2c7d5f`; dirty, preserving the pre-existing modified account-closure proposal and untracked prompts/reports/checkpoint. This continuation also adds/updates documentation in the handover/checkpoint, C1 release report, owner register, Master Roadmap and Feature Tracker; nothing was committed. Local is 11 commits ahead, zero behind remote `bec81a356642aa16529443cc6834f0a0a4a9e1d2`; do not pull/reset.
- C1 worktree `E:\pevvy-followon`, clean branch `integration/invoice-hardening` at `2c4def5666582f2edd61794f0aa58e9091ddb796`, equal remote branch, two commits ahead of staging `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`.
- Live project `yeklucfthspvejlkffln`: 215 applied migrations through `20261230100000`; one pending C1 migration; zero remote-only/divergent. Data API is ON, public only; Auth signups and anonymous sign-ins disabled. Backup list has seven completed physical backups, latest `2026-12-20T07:29:15.370Z`; PITR off. Operator and restore-to-separate-project readiness still need current owner confirmation.
- Staging C1 migration remains unapplied; invoice-number function remains the pre-fix definition. CI run 50575306232 passed 11/11 for candidate SHA, 303 files/6,219 tests. No application or Edge Function delta in C1.
- Marketing, Broker/OTA and Production boundaries are unchanged.

## Status matrix

| Package | Evidence-based status | Owner decision / gate | Recommended handling |
|---|---|---|---|
| C1 invoice authorization | Candidate certified, not applied/deployed. Live vulnerable definer body verified. | Fresh explicit release authorization; operator/backup/separate restore readiness; current isolation. | First release after consolidated owner clearance. One migration, then exact non-force source promotion. |
| C2 account closure | Candidate `08d0adfb640bc9cd5dea7065b833c6461c695f81` has a report snapshot of 210 migrations / 277 files / 5,687 tests; functions held out of staging. A later checkpoint has a distinct 304-file / 6,230-test closure merge baseline against C1. These counts describe different snapshots and do not establish a current C2 certification. | Owner decision C2; `CLOSURE_NOTICE_ENVIRONMENT` and actual environment/project-ref purge guard are unresolved prerequisites. | Separate package. Reconcile the exact candidate and certification baseline before implementation/release. Never combine or cross-release with C1 without its own gates. |
| DR-A identity/eligibility | Assessment only; zero product implementation confirmed by assessment. | A1–A11 Tier 1; E1–E5 schema-shaped. | No migration until answers and effective DB trigger/function matrix is freshly read. |
| International telephone / duplicate prevention | Existing matching includes documents/email/phone; no name matching; conversion creates new customer. | Country context/telephone capture, match strength, conflict handling and identity reuse decisions. | Combine with DR-A and `convert_booking_lead` ownership; no duplicate standalone resolver. |
| Public booking | Basic public request/lead boundary and opt-in safeguards exist; enhancements are assessment proposals. | Test recipient, phone/validation/form decisions, one canonical lead-conversion body. | Preserve public request as a lead; DRA/deposit/booking conversion changes must be integrated together. |
| Deposits | High-severity write-integrity findings are static/source verified, not exploit-executed; current policy system incomplete. | B1–B4: agency-default/hierarchy, freeze point, collection/waiver, satisfaction arithmetic; no decision is approved here. | First authorize integrity guard remediation separately from new deposit policy. Then compose conversion changes. |
| Fleet rental history | UI remediation reportedly deployed on staging, authenticated acceptance incomplete; history gap DEMO-003/RNT-00002 identified. | OD-2 draft contract display; OD-3 history funding. | Confirm owner fixture and lineage completeness; label incomplete history honestly. |
| 75 equipment features / CSV | Labels exist in proposal, but identifiers not approved and runtime still has existing 17 identifiers per Fleet report. | D1 canonical identifiers/public visibility; irreversible enum values. | Preserve unknown values in frontend first; SQL public projection filter and enum migration together; then supporting UI. |
| Guided four-stage workflow | Proposal only. | D2/OD-1/OD-3: advisory versus mandatory requirements and acceptance of deferred readiness. | Derive from authoritative existing records; no new status, checklist storage or unapproved gates. |
| DR-D commercial acceptance | Existing optional product/financial implementation is in staging lineage; feature is not formally owner accepted. | Focused Owner UAT and final commercial acceptance. | Keep separate from C1; do not infer acceptance from C1 CI or current API restoration. |
| Document Integrity | Assessment/review only; no authorized remediation. | Define integrity contract and approve remediation scope. | Recheck claims against effective DB/runtime, including `pdf_sha256` write protection and rendered-document evidence. |
| WP8 reporting/profitability | GATED; existing reporting is not a fresh WP8 certification. | Accounting metric/tax/settlement decision set (checkpoint records 4/12 blocking; owner register has additional deferrable items). | Do not implement a competing aggregate or dashboard before metric decisions and DR-D acceptance. |
| MFA recovery | A prior reset reporting defect was fixed in the 0b4d commit; two-phase recovery proposal remains unimplemented and audit-order loss remains. | Service-key custody, `security_events` purge/retain, recovery authorization and operation semantics. | Resolve audit-retention and custody decisions, then threat-model and separately certify. |
| Edge Function quality gate | Proposal only; no blocking Deno gate implemented. | Decide gate scope and deploy/test authority. | Resolve security defects first; run `deno check` advisory before blocking; shared error/`must` helper design needs review. |
| Private schema / privileged functions | `app` is not exposed in current staging; C1 hardening pending. | Keep app private invariant absolute. | Add source-level/schema-configuration regression guard after owner authorization; never expose `app` to recover a function. |
| Platform Administration | Proposal only; no app surface. Human runbooks and database touchpoints exist. | Service-key custody and operator authorization; cross-tenant access design. | New authorization surface only; no browser-held service key, no app exposure. |
| Global Vehicle Catalogue | No existing global makes/models/spec catalogue found; proposal only. | Data licensing/allowed granularity; makes/models/year only where licensing supports. | Separate data-source and freshness decision; do not imply trim/spec availability. |
| Vehicle duplication / Vehicle Intelligence | Proposal-level only; existing copy rules exclude financial and lifecycle facts. | Scope, protected fields and source/copy semantics. | Reuse duplication path and frozen snapshots; do not clone financial documents or customer-specific operating history. |

## Independent review corrections to carry forward

1. DR-A, Commercial Deposit and Public Booking all replace `public.convert_booking_lead`; independent review R-06 requires one canonical integrated implementation owner. A later `CREATE OR REPLACE` can erase earlier work.
2. Deposit conversion has two branches. The taxed branch passes literal `0`; correcting only the legacy branch is incomplete (R-12).
3. Direct lifecycle INSERT paths matter. The review identifies an active-rental INSERT guard gap and deposit-derived values on INSERT, not just UPDATE (R-11/F3).
4. Deposit held amount lost an effective write guard in R3 rewrite (F1), and account-closure/vehicle deletion can threaten historical financial integrity (R-05). These are static findings requiring independent current-source and DB-test validation before implementation claims.
5. Fleet equipment rollout cannot be migration-first: frontend normalization may discard unknown enum values on save (R-28). Correct Fleet assessment’s `ALTER TYPE` convention and CSV-collision analysis (R-29/R-30); public booking SQL projection must omit tracking/recording features (FLEET/PB dependency).
6. Guided workflow cannot use `confirmed_at` as a universal completion fact; booking conversion branches differ (R-08). WP9’s `rental_odometer_corrections` is not checklist storage.
7. Platform operator proposals contain service-key custody, cross-tenant read and Edge typecheck gaps. Do not turn design prose into guarantees.
8. Incident gateway logs are unavailable and telemetry retention is short; missing `pg_stat_statements` rows are not evidence of no access.

## Evidence boundaries

Specialist reports distinguish source-verified facts from proposals and inherited claims. Some staging-data findings derive from a dump with uncertain timestamp; do not label them fresh live measurements. No authenticated app browser acceptance or screenshot review was performed as part of this consolidation. The present live checks are limited to current staging release state and safe read-only project control/data queries.

## Next sequence

1. Consolidated owner C1 release clearance; no C1 operation before fresh isolation and recovery gates.
2. Separate security-integrity remediations authorized independently (including deposit-derived write guards and the C1 function guard); update tests before severity closure.
3. Reconcile C2 account-closure lineage and environment controls as a separate tested release.
4. Resolve DR-A, deposits and public-booking decisions; assign one owner for conversion function and integrate identity/deposit/public booking in one implementation sequence.
5. Fleet/equipment decisions and safe frontend-first enum handling; SQL-side public privacy filter.
6. Advisory guided workflow after authoritative lifecycle facts and owner’s mandatory policy decision.
7. Document Integrity, WP8 and MFA decisions; Edge quality/security gates; platform and vehicle intelligence after prerequisites.

