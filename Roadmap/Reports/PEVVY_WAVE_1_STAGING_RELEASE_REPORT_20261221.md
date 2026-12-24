# Wave 1 Staging Release Report — 2026-12-21

## Current disposition

**BLOCKED BEFORE ISOLATION — DO NOT APPLY MIGRATIONS OR PROMOTE.** The owner-authorized conditional release candidate `0583840d3fa539ea22942ee8b1b92e547571e876` is locally certified, but a native PostgreSQL investigation has identified a GUC-spoofable exception in the derived amount guard. A narrow local correction is under test in a separate worktree. Promotion is stopped. No staging setting, migration, branch, or financial record was changed in this Wave 1 release attempt.

## Candidate and prior certification

- Candidate branch: `codex/wave1-integrated-c1`.
- Candidate SHA: `0583840d3fa539ea22942ee8b1b92e547571e876`.
- Parent/deployed staging baseline: `2c4def5666582f2edd61794f0aa58e9091ddb796`; candidate descends from it.
- Staging project: `yeklucfthspvejlkffln`.
- Proposed migration: `20270101100000_wave1_deposit_integrity.sql`.
- Migration SHA-256: `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`.
- Exact-candidate GitHub Verify: not found (`gh run list` for the SHA returned no runs). This is an additional unmet gate.
- Previously completed exact local certification on this candidate: canonical 304 files / 6,237 tests; inventory guard pass; native PostgreSQL 8 files / 74 tests and 217 migrations; TypeScript pass; ESLint 0 errors / 17 pre-existing warnings; formatting/whitespace pass; guarded staging build 222 files, artifact SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. Synthetic responsive Optional Products and lifecycle screenshots are documented in the Wave 1 implementation report. These results apply to `0583840`, not to the new correction candidate.

## Material security finding and correction

The Wave 1 trigger uses transaction-local custom GUCs `app.payment_sync` and `app.r3_credit_sync` as exceptions for updating `amount_paid_minor` and `customer_obligation_credit_minor`. A caller can set a custom GUC. A PostgreSQL 17 disposable prototype reproduced direct derived-value modification under a database role with update privileges. In the complete project migration chain, an `authenticated` role table UPDATE is denied by effective table privileges; this prevents that direct SQL path for the role in this harness. The service role has table access, and the current guard's field-level condition originally trusted its settable GUC. Thus privilege denial alone is not a sufficient guard for service-role/direct execution and the documented GUC trust boundary is unsafe. No exposed PostgREST path was demonstrated.

At the time of this initial release-report entry, a separate uncommitted correction candidate was being prepared in `E:\pevvy-wave1-guard-correction`, branch `codex/wave1-derived-amount-guard`, based on `0583840`. This historical status is superseded by the final local certification addenda below.

The earlier native runs exposed test-harness assertion/type issues (`pg` returns bigint as strings and the exact role grants deny authenticated writes); those are being corrected. No passing result is claimed yet. The independent security reviewer agrees the migration logic is narrow and semantically compatible with the two known nested SECURITY DEFINER trigger paths, and flagged assertion quality; final independent review and full native migration replay remain required.

## Live read-only preflight already obtained

- Authenticated remote `origin/staging`: `2c4def5666582f2edd61794f0aa58e9091ddb796`.
- Live migration inventory: 216 applied through `20261231100000`; only `20270101100000` pending at the time of query.
- Safe public API request: reachable and returns expected anonymous `401 / 42501` privilege denial.
- `app` and `graphql_public`: rejected as unexposed (`PGRST106`).
- Auth settings report signup disabled; anonymous sign-in setting was not independently exposed in that response.
- Point-in-time activity query showed no active client transaction other than the checking session. This does not establish absence of external/direct service-role writers.
- No fresh recovery/backup, competing writer/scheduler, Hostinger or current release-window attestations were gathered. These were not requested again because the material security gate stopped release before isolation.
- Exact candidate remote CI is absent.

## Wave 1 feature evidence (unchanged candidate scope)

Candidate implements F1/F3 deposit/lifecycle protections and the approved bounded rental UX (responsive Optional Products catalogue, gross-to-gross invoice replacement notice, advisory four-stage rental lifecycle indicator). It includes webhook contract tests only, not a runtime fix. Existing product and financial policy remains unchanged. Detailed tests/screenshots remain in `PEVVY_WAVE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`.

## Release gate and next steps

1. Finish and independently review the local guard correction; complete a native replay/test against the full chain. If this corrected candidate proceeds, add exact-candidate CI and applicable full certification. Do not promote `0583840` as-is.
2. The correction changes the certified release inventory and source, so it requires a new candidate-specific release authorization before staging promotion. No owner action is needed while local correction/certification is incomplete.
3. Then revalidate exact live migration inventory/checksums, backup/recovery suitability, Stripe/test isolation where applicable, external/direct writers, Hostinger deployment controls, Data API/Auth state and fresh drain. Do not reuse prior drain evidence.
4. Apply only the newly authorized exact migrations, verify schema/security, then non-force promote the exact new candidate; restore controls after hosted compatibility verification.
5. Request the consolidated owner UAT checklist in the prior Wave 1 implementation report.

No shared staging migration, promotion or dashboard mutation occurred. Production remains unauthorized; Marketing/Broker remain on hold.

## Consolidated owner UAT checklist (after a separately authorized corrected release)

1. **Optional Products:** at desktop/tablet/mobile, check the shared dates/duration header, search, supported category filters, product card details, tax-inclusive totals, tax breakdown, quantities for per-unit products, selected/already-added states, individual Add actions, duplicate prevention and collapsed catalogue. Verify per-day, per-rental and per-unit labels. Preserve custom charge workflow.
2. **Invoice replacement notice:** use a supported changed-charge scenario; confirm like-for-like gross comparison (prior `$528`, revised `$576`, increase `$48`) and disclose standalone concession separately. Do not infer a new credit or change replacement eligibility.
3. **Rental lifecycle indicator:** inspect Reservation, Preparation, Checkout and Return against actual rental facts; check loading/error/retry states and that the indicator is advisory. Confirm physical vehicle return is not blocked by outstanding settlement.
4. **Deposit operations:** through supported UI/RPC only, test authorized collection, application, return authorization and refund with actor/reason controls. Verify deposit remains separate from rental revenue/payment and the held amount matches its ledger. Do not use direct database writes.
5. **Normal rental lifecycle:** create a draft/reservation, prepare it, check out and record return; verify availability/maintenance restrictions and existing agreements, products, payments and settlement behavior.
6. **Customer and public booking regression:** exercise customer search/details, ordinary public booking request and lead conversion; confirm tenant scoping, no premature public reservation and no change to existing conversion policy.

Capture rental/document references, UI screenshots at relevant widths, quote/operation outcomes and displayed-versus-persisted balances. Do not repeat the previously accepted C1 financial sequence unless a regression affects its evidence.

## 2026-12-21 — corrected candidate final local certification

The prior “full canonical suite currently running” statement above is historical and is superseded by this result. Exact corrected source is `476f6e1ab2cd1bfd436d03b000722ce2993398fa` on `codex/wave1-derived-amount-guard`, based on `0583840d3fa539ea22942ee8b1b92e547571e876`. Canonical run passed **304/304 files and 6,237/6,237 tests**; the test-run inventory check passed and confirmed every file/test accounted for. The native PostgreSQL 17 suite passed **9/9 files and 75/75 tests** while replaying all **218 migrations**. The targeted regression rejects authenticated direct writes (42501), rejects service-role GUC spoofing, and verifies legitimate payment and credit trigger synchronization. TypeScript, focused ESLint, changed-file formatting, whitespace and independent security review passed. The exact corrected-source guarded artifact is documented in the next addendum.

**Current Track A disposition: locally implemented and technically certified; staging promotion remains blocked pending a new exact-source release authorization and exact-candidate remote CI.** The corrected candidate contains 218 migrations rather than the previously authorized 217. The eventual release manifest must authorize both migrations in this order:

1. `20270101100000_wave1_deposit_integrity.sql` — SHA-256 `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`.
2. `20270102100000_wave1_nested_derived_guard.sql` — SHA-256 `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833`.

Do not reuse the superseded one-migration clearance. Obtain exact-candidate CI and current recovery/writer/Hostinger evidence before any release isolation. No staging isolation, migration, push, deployment, dashboard change or hosted financial mutation occurred.

### Exact corrected-source guarded artifact

After the above certification, the repository's guarded staging build was run against `476f6e1ab2cd1bfd436d03b000722ce2993398fa` using only the existing public browser configuration for approved project `yeklucfthspvejlkffln`. It passed and verified **222 files**, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. This matches the previous artifact hash because the correction changed only the database trigger migration and its regression test; the same artifact was nevertheless rebuilt and guard-verified from the exact corrected checkout. The temporary local `.env.local` containing only approved browser-facing values was removed. No privileged credentials were used in the build, no environment file was committed, and no deployment occurred.

## 2026-12-22 UTC — exact-SHA remote certification and fresh read-only preflight

The exact corrected candidate was non-force published only to the previously absent dedicated branch `origin/codex/wave1-derived-amount-guard`; remote branch readback equals `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. GitHub Verify run **50955877998** completed successfully at the exact SHA (workflow_dispatch). Six of six canonical shards reconciled: 304 files ran, 6,237 passed, zero failed/pending/todo. Native PostgreSQL replay/concurrency passed 9/9 files and 75/75 tests. Static analysis passed. The guarded staging build passed and its manifest identifies the approved project `yeklucfthspvejlkffln`, 222 files and artifact SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935`. GitHub CI manifest/inventory evidence is preserved outside the repository at `E:\pevvy-ci-wave1-50955877998`.

The exact remote staging branch remains at previously reported `2c4def5666582f2edd61794f0aa58e9091ddb796`; no staging branch update, migration or isolation occurred. A fresh read-only `npm run setup:site` check against the approved Hostinger URL passed: site online over HTTPS with security headers, ten sign-up/sign-in/deep-link pages served, staging project reference matched, browser-publishable key present and no secret key in the served build. The check could not enumerate deployed Edge Functions because the local Supabase CLI/project-link read was unavailable. Current live migration parity, backup/recovery readiness, external/direct writer state, scheduler state and Hostinger recovery controls were not independently verified in this preflight.

The local guarded artifact hash (`fa6ce...`) and CI artifact hash (`f07561...`) differ. Both exact-checkout builds independently passed their guards, but whole-artifact byte equivalence was not established; use the CI artifact manifest as the remote certified build identity and do not infer equivalence from identical file counts. Remote `VITE_SUPABASE_URL` and publishable-key repository inputs were already configured; no GitHub setting was changed.

**Current Track A:** exact-SHA remote technical certification is complete. Staging release remains unauthorized by this instruction and cannot proceed until live migration inventory, fresh recovery and writer gates, Hostinger controls, and any required owner-operated isolation authorization are confirmed. Do not repeat completed C1 financial UAT unless a specific regression invalidates it.

## 2026-12-21 — derived guard correction results (supersedes prior in-progress wording)

A differential native PostgreSQL 17 reproduction against the original candidate migration chain (omitting only the correction migration) confirms the service-role GUC bypass: with `app.payment_sync='on'` and `app.r3_credit_sync='on'`, a direct service-role `UPDATE public.rentals` changed `amount_paid_minor` to 700 and `customer_obligation_credit_minor` to 300. `deposit_held_minor` remained 0 due the Wave 1 unconditional service-role block. In the same complete-chain role/grant setup, an `authenticated` direct update is denied with SQLSTATE 42501. No PostgREST-exposed path was established; the demonstrated issue is a database service-role direct-write boundary.

Narrow correction committed locally:
- Branch: `codex/wave1-derived-amount-guard`.
- Worktree: `E:\pevvy-wave1-guard-correction`.
- Candidate: `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, based on `0583840d3fa539ea22942ee8b1b92e547571e876`.
- New forward-only migration: `20270102100000_wave1_nested_derived_guard.sql`.
- Migration SHA-256: `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833`.
- Candidate inventory: 218 migrations (original candidate 217 plus this migration). No row rewrite or table/policy/grant change; only the derived guard function, its execute revocation, and a migration postcondition.
- Guard now blocks direct `authenticated` and `service_role` writes and accepts a synchronization marker only inside the expected nested database trigger (`pg_trigger_depth()>1`). Existing SECURITY DEFINER payment and credit triggers remain compatible.
- Full native PostgreSQL 17 suite on disposable local PostgreSQL: 9/9 files, 75/75 tests; full 218-migration replay passed. The focused test verified SQLSTATE 42501 for authenticated direct table update, unchanged derived values after service-role GUC spoofing, and successful actual `rental_record_payment` and `rental_credit_note_issue` synchronization.
- At the time of this earlier addendum, TypeScript, test-file ESLint, Prettier and whitespace checks had passed and the canonical run was in progress. That run and guarded build are now complete as documented below; exact-candidate remote CI has not been run and no push was performed.

This does not authorize applying migration `20270102100000` or promoting candidate `476f6e1` to staging. The original `0583840` release authorization was explicitly held at the security gate and its one-migration inventory is superseded. After local canonical certification, a fresh owner release authorization must specify the corrected source and both migrations/checksums, followed by fresh recovery, writer, CI, isolation, deployment and restoration gates. No staging mutation, push, migration or dashboard control change has occurred.

## 2026-12-22 — final Wave 1 release-readiness reconciliation

Corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed exact-SHA Verify `50955877998`. The remote staging branch was read back at `2c4def5666582f2edd61794f0aa58e9091ddb796`. This is release readiness, not release authorization. No isolation, migration application or promotion occurred under the Wave 2 directive.

The two exact candidate migrations are:

1. `20270101100000_wave1_deposit_integrity.sql` — `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`.
2. `20270102100000_wave1_nested_derived_guard.sql` — candidate Git-content SHA-256 `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1`.

The historical `EA094D…` value came from a mixed-line-ending isolated working copy, not the integrated candidate migration blob. Use the candidate Git-content checksum above. Historical observations of a 216-migration live inventory are not fresh evidence. Current live migration parity, backup/recovery suitability, competing-writer and scheduler state, Stripe isolation and Hostinger recovery controls still require a fresh read-only preflight.

For the future release window, one consolidated owner clearance should cover current recovery operator/backup readiness, Hostinger deployment/recovery state, external-writer/scheduler/Stripe controls, original Data API/Auth settings and required owner-operated isolation actions. Independently verify project identity, exact 216-to-218 migration transition and candidate checksums; then isolate/drain, apply only these two migrations, verify database contracts, promote only the exact candidate non-force, verify hosted assets/configuration, and restore access. The owner must explicitly authorize that release window before isolation or migration. Superseded candidate `0583840…` must not be promoted.

## 2026-12-22 — conditional Wave 1 release execution update

Owner authorization for exact candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, only migrations `20270101100000` and `20270102100000`, temporary isolation, non-force promotion and restoration is recorded. It is conditional on safety gates. Fresh read-only preflight confirmed exact candidate/tree and Verify run `50955877998`; staging remote SHA remains `2c4def5666582f2edd61794f0aa58e9091ddb796`; live migration ledger is 216/216 through `20261231100000`; the only pending Wave 1 files and Git-blob hashes are recorded above.

The release did not start. The lockfile audit found an applicable high-severity browser route-matching ReDoS in existing production dependency `react-router@7.18.2`; it predates Wave 1 and must not be silently waived. Hostinger’s 37-vulnerability notification remains unitemized and cannot be reconciled with the 14 lockfile audit entries. Data API and Stripe remain active; no drain, migration, promotion or deployment occurred. Current DB/activity, active-function and scheduler limitations are recorded in `PEVVY_WAVE_1_STAGING_RELEASE_EXECUTION_REPORT_20261222.md`.

Current disposition: **BLOCKED BEFORE ISOLATION** pending the itemized Hostinger findings, owner decision on a separate dependency-remediation candidate/recertification, and subsequent fresh continuous writer containment. The authorized Wave 1 target remains unchanged; no source dependency was upgraded.

## 2026-12-22 — dependency-hardened Wave 1 successor

This addendum supersedes the earlier current-candidate/security disposition while preserving the historical release record. The confirmed production React Router advisory has been remediated in candidate `b111b7b1a5230f7c7219eebb3d966f2d11191858` (`codex/dependency-security-wave1`), whose parent lineage preserves certified Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. The candidate was non-force published to its dedicated non-deployment branch and passed exact-SHA Verify run `51185958106` (all gates successful): 305/305 canonical files, 6,242/6,242 tests, 9/9 native PostgreSQL files/75 tests, 218-migration replay, static checks and guarded staging build. Artifact: 222 files, SHA-256 `384c06cdd6dcbfe9ae8232065e04d8ea8bc841005c42f25d8cfa020bf3534714` for project `yeklucfthspvejlkffln`.

The final source preserves the two migrations and Git-blob SHA-256 values listed in the earlier release inventory. No migration, deployment, Data API isolation, Stripe setting or hosted record was changed. Read-only `origin/staging` remains `2c4def5666582f2edd61794f0aa58e9091ddb796`. The previous release authorization covered `476f6e1...` and does not transfer to `b111b7b...`.

**Current release disposition remains BLOCKED BEFORE ISOLATION.** The Hostinger notification of 37 vulnerabilities is still unitemized, and the build dependency chain includes `hashery@3.0.6` requiring Node `>=22.18` while Hostinger's exact Node 22 minor remains unverified. Current backup suitability, continuous writer/scheduler containment, Stripe state and all other release-window controls must be freshly evidenced before a new exact-source release authorization. Do not start isolation or apply migrations under this status.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

### Wave 1 migration and promotion | 23 December 2026 UTC

Owner confirmed sandbox PevvyStaging disabled, Data API saved OFF and exclusive window maintained. Exact operator toggle times unavailable. Independently observed REST 503/PGRST002 at 02:49:25 UTC and again 02:55:22 with Auth restrictions preserved. Eleven quiet linked database samples spanned 02:49:49.091979–02:56:39.244661 UTC (410.152682 seconds). Applied only 20270101100000 and 20270102100000 from the certified Git bytes. Verified 218/218 at 02:57:16. Non-force staging push started 02:57:55 from 2c4def5666582f2edd61794f0aa58e9091ddb796 to 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Full remote SHA confirmed. At promotion time the previous assets still served. Keep controls in place until hosting verification. UAT and formal acceptance pending. No Wave 2 authority.

**Restoration checkpoint, 02:59 UTC.** Wave 1 served assets verified. New index-B5ab4tKN.js and index-BuaUd2P9.css, RentalDetailPage-sN5X8RLL.js containing lifecycle, catalogue and gross comparison markers, and env-B5obPimh.js with the approved project. Checked 19 asset responses and MIME types. Ordinary root, /rentals and /book/uat-preflight shell requests served the same entry with noindex. Entry, rental and environment asset hashes matched fresh requests. HTML retains nofollow/noarchive and robots rules were preserved. Scoped checks only. No whole-build equivalence claim. GitHub did not supply the Hostinger deployment record. Owner to confirm staging revision 6e202a1b Completed/Current and restore public-only Data API first. Keep Stripe paused until live API verification. Operational reopening, authenticated UAT and acceptance pending.

## Wave 1 | 2026-12-23 03:02 UTC | Data API restored

Owner confirmed Hostinger 6e202a1b Completed and Current. Independent checks passed for staging 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, 218/218 migrations, public-only REST, anonymous rental denial, signup and anonymous sign-in disabled, and 19 scoped hosted assets. PevvyStaging is owner-confirmed disabled and ready for sandbox reactivation only. Record Active status and restoration time, then reconcile the ledger read-only. No replay. Historical billing failures remain open. Authenticated UAT and formal acceptance pending. Wave 2 remains on hold.

## Wave 1 deployment execution CLOSED | 2026-12-23 03:10 UTC | Owner UAT pending

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred. Use the nine-case guide at the top of [the owner checklist](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve the demonstrated C1 financial PASS. Stop for owner acceptance. Wave 2 and all excluded operations remain unauthorized.
