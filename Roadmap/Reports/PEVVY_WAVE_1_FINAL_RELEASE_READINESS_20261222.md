# Wave 1 Final Release Readiness

**Date:** 2026-12-22  
**Scope:** Read-only staging preflight and local release-control engineering. No hosted mutation was performed.

## Executive state

Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` is intact, descends from the deployed baseline, and passed exact-SHA GitHub Verify run `50955877998` (11/11 jobs). The staging branch currently resolves to `2c4def5666582f2edd61794f0aa58e9091ddb796`. Read-only Supabase access was restored using the repository-local CLI after disabling CLI telemetry for that process only; no credential or hosted setting changed.

The live database is independently observed at **216 applied migrations**, latest `20261231100000`, with **zero local-only, remote-only, or divergent entries**. Wave 1 would advance the schema from 216 to 218 using exactly two forward migrations. This is a technical preflight pass, not release authorization. No migration, source promotion, Edge Function deployment, Data API setting change, Stripe setting change, or hosted financial mutation occurred.

## Exact candidate and certification

| Item | Verified value |
|---|---|
| Candidate branch | `codex/wave1-derived-amount-guard` |
| Candidate SHA | `476f6e1ab2cd1bfd436d03b000722ce2993398fa` |
| Candidate Git tree | `7e425941213d53c4a2debb2d7b8d318cb56104b4` |
| Expected staging branch SHA | `2c4def5666582f2edd61794f0aa58e9091ddb796` |
| Exact-SHA GitHub Verify | `50955877998`, success, 11/11 jobs |
| Candidate tests | 304 files, 6,237 tests |
| Native PostgreSQL | 9 files, 75 tests; 218 migration replay |
| Guarded artifact | 222 files; content SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935` |
| Changed Git paths | 14 paths; Git blob SHA-256 manifest below |

Remote Git read confirmed the exact staging, Wave 1 and Wave 2 branch heads. Local ancestry confirms Wave 1 descends from staging and Wave 2 descends from Wave 1. No branch was pushed or promoted in this work.

The following SHA-256 values were calculated over the exact Git blob bytes at the candidate commit (not Windows checkout-normalized bytes):

| Path | SHA-256 |
|---|---|
| `concurrency/derived-amount-guard.concurrency.test.ts` | `60C60607DCD445942E44EF79C75CDFC2A18907EA32D58270DF5A1C0063BA9B68` |
| `concurrency/payments.concurrency.test.ts` | `FE0C81A619CCFBCB96C527143E3EB1CD0D62524F9FAA7C63652DF197C8B4178E` |
| `scripts/test-baseline.json` | `2611918C6978680475E161043CC1DBA0A6D98DE8726B8CF4626F2177BD18173B` |
| `src/features/invoices/components/InvoicePositionNotice.tsx` | `C47B58245C78BBC63D1499F4B80CBF497D34D49C99046897E92F745B23C4F576` |
| `src/features/invoices/components/invoice-panel.test.tsx` | `F23A79D88A5420338B55FD85DB43E540632DB0DAFDA3A8D01B5FC8F5E4AB644E` |
| `src/features/rentals/components/OptionalProductPicker.test.tsx` | `59258171CF1847ACCC2337874A667D842885B80BA79C3D331DE28B4BCA3EB8BE` |
| `src/features/rentals/components/OptionalProductPicker.tsx` | `588767F527D4B1D455E2C3FEB3459338AB594D7D7FFE7339F3759C33B19AC423` |
| `src/features/rentals/components/RentalLifecycleProgress.test.tsx` | `AD77E0A38AEC1C133C1298D670AEC5338808D198570DA2BCCEE7BD0BDB0C62F3` |
| `src/features/rentals/components/RentalLifecycleProgress.tsx` | `17304617D0E45F7E186E8D9BCC19E2DFEEB06E422ECE86C62ACBBA81B0E829C7` |
| `src/pages/rentals/RentalDetailPage.tsx` | `2D5EAF438CAC8FA856DF11A8F9EA4F2930A12B67CB5A038EAB0CBD517FD3ED74` |
| `supabase/migrations/20270101100000_wave1_deposit_integrity.sql` | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
| `supabase/migrations/20270102100000_wave1_nested_derived_guard.sql` | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |
| `supabase/tests/billing-stripe-contract.test.ts` | `1B7FF95E4800B77F472D444617D9931B8890FDEB1AAD6B01BAA89AB41DDA31A9` |
| `supabase/tests/security-deposits.test.ts` | `9F92FDA6C2B4CE30630B296CD57FE01A503B102BA7EF5A44E9043316FD21A055` |

## Live project and migration inventory

The CLI link file in `E:\pevvy-followon\supabase\.temp\project-ref` was checked against project `yeklucfthspvejlkffln` immediately before the remote migration-list query. The repository-local CLI is Supabase CLI 2.114.0. A local telemetry file rename initially failed with `EPERM`; setting `SUPABASE_TELEMETRY_DISABLED=true` for the read-only CLI process only allowed the remote query to complete. No repository configuration or hosted project setting was altered.

Result: local 216, remote 216, local-only 0, remote-only 0, divergent 0; latest `20261231100000`.

| Order | Pending for Wave 1 | SHA-256 |
|---:|---|---|
| 1 | `20270101100000_wave1_deposit_integrity.sql` | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
| 2 | `20270102100000_wave1_nested_derived_guard.sql` | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |

Both hashes were recomputed from the integrated Wave 2 worktree, whose ancestry contains the exact Wave 1 candidate. No other migration belongs to Wave 1. Expected post-Wave-1 inventory is 218.

Checksum reconciliation: Windows `Get-FileHash` over the checked-out second migration returned `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833` because checkout line endings are normalized. The exact Git blob bytes at the certified SHA hash to `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1`; use the Git blob/CI value for release comparison. The migration was not edited.

## Read-only service and runtime observations

- Approved project identity was checked from the link file and passed explicitly to the function inventory command.
- Data API is currently available. Anonymous `public` reads of protected rental data are denied by PostgreSQL privilege (`42501`). Requests naming `app` and `graphql_public` are rejected as unexposed schemas. This is consistent with the intended public-only API exposure.
- Auth settings endpoint independently reports sign-up disabled and anonymous users disabled.
- Host page responded successfully and carried `noindex`, `nofollow`, and `noarchive` directives. This does not verify Hostinger deployment history, branch settings, rollback controls, or full served-asset byte equivalence.
- A database activity snapshot had no unrelated active transaction at that instant. It is not evidence that no direct writer, service-role writer, scheduled process, in-flight request, or external integration can write later. `pg_cron`/`pg_net` are present; the available role could not enumerate all scheduled job definitions. Edge Function invocation logs are unavailable.
- Current backup inventory and suitability, Hostinger deployment controls, current Stripe delivery/retry state, and owner-controlled competing-writer attestations are not independently established by this preflight.
- No hosted write probe was used.

The official Supabase guidance describes Data API disablement as stopping automatically generated REST/GraphQL access; it does not by itself stop direct database or Edge Function writes. Edge function auth configuration and deployment are separate controls ([Data API security](https://supabase.com/docs/guides/api/securing-your-api), [Edge Function authorization headers](https://supabase.com/docs/guides/functions/auth-headers), [Edge Function deployment](https://supabase.com/docs/guides/functions/deploy)).

## Remaining gates before any Wave 1 isolation

1. A fresh completed backup must be visible, suitable for this narrow forward migration, and paired with the previously approved separate-project recovery approach. Recovery is not a full application-environment backup; no recovery has been exercised.
2. Owner confirms no competing release and names current staging database/service-role writers and schedulers; independently observable database activity must be checked again at the release window.
3. Owner checks Stripe sandbox delivery/retry state in the Stripe delivery surface and confirms no active payment test. The separate webhook failure remains a high-severity finding; a database ledger alone is insufficient.
4. Owner confirms current Hostinger `staging` branch, automatic deployment and recovery controls.
5. A fresh controlled window and explicit Wave 1-only authorization are required. Data API isolation, a fresh >400 second drain, exact two-migration application, independent DB verification, and non-force promotion must follow the existing release procedure.

The consolidated owner checklist and hard stop before Wave 2 are in [the owner action checklist](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md).

## Disposition

**Wave 1: technically certified; exact source and migration inventory verified; hosted release not authorized in this instruction; release execution held for fresh operational evidence and separate owner authorization.**

No staging changes were made.

## 2026-12-22 — Wave 1 release gate superseding prior readiness status

The previously recorded Wave 1 release authorization is now supplied and binding for the named candidate/migrations, conditional on passing safety gates. Fresh preflight confirms source, CI, 216/216 migration ledger and hashes. However, an applicable high-severity route-matching ReDoS in existing production dependency `react-router@7.18.2` blocks the release; the owner-reported Hostinger count of 37 is not itemized and differs from the 14-entry lockfile audit. No isolation, drain, migration, promotion or deployment occurred. See the execution report for package exposure and current writer/scheduler limitations. The prior “only live preflight/release authorization outstanding” language is superseded by this security hold.

## 2026-12-22 EST — hardened Wave 1 release readiness

**BLOCKED BEFORE ISOLATION.** The earlier authorization applied exclusively to the prior candidate. Hardened Wave 1 `b111b7b1a5230f7c7219eebb3d966f2d11191858` requires fresh exact-source authorization. See the [dependency report](PEVVY_DEPENDENCY_SECURITY_REMEDIATION_AND_RECERTIFICATION_REPORT_20261222.md) for remediation, Hostinger findings and build requirements.

Read-only observations for linked project `yeklucfthspvejlkffln` on December 23 UTC (December 22 EST)

- At 01:02:26–43 UTC the ledger contained 216 versions through `20261231100000`. The ordered comma-separated version list matched the C1 Git inventory by MD5 comparison (`c6cf3b46348e9e9e8ca7aed11c2362db`). This compares version IDs only. The approved Wave 1 migration pair remains pending.
- The backup list returned seven completed entries, latest inserted December 22 at 07:29:11 UTC. The earlier owner view showed eight. Recheck the exact recovery point at release, including acceptable intervening changes and separate-project availability. No restore has been tested or authorized.
- A zero-row anonymous GET on public rentals returned HTTP 401 / 42501. Both app and graphql_public returned 406 / PGRST106 with only public exposed. Auth settings returned disable_signup true and external.anonymous_users false.
- No other active transaction was visible at 01:02:43 or 01:20:51 UTC. The latter catalog query as postgres in postgres found neither pg_cron nor pg_net installed, neither cron nor net namespace, and no corresponding job or queue relations. The process list included a pg_cron launcher and a pg_net worker. No job or queue row count can be inferred. Platform and external schedules remain unverified.

The active function inventory agrees with the earlier download by slug and version. The following is a review of the retained deployed source. This pass did not attest fresh byte identity or execution logs.

| Function | JWT verification | Relevant paths |
|---|---|---|
| public-booking v3 | Off | public_booking_create_lead, lead notice |
| billing v7 | On | customer claim, checkout recording, catalogue and Stripe side effects |
| billing-webhook v4 | Off | claim, apply subscription/invoice, finish or fail event |
| customer-messages v2 | Off | enqueue_due_customer_reminders, claim, delivery and outcome |
| team-invitations v2 | Off | creation, resend, delivery recording |
| mfa-reset v3 | On | recovery code consumption, Auth admin factor deletion and security event |
| pricing v6 | Off | billing_plans read |

No direct rental or deposit ledger writer appeared in the reviewed entry points. REST isolation cannot prevent every Auth admin, external delivery, in-flight request or direct database action. Before a release, identify each caller and scheduler, establish a continuous freeze on relevant service and direct writers, verify Stripe delivery state separately and contain booking traffic. Stop if any material path remains uncontrolled. After separate authorization and effective containment, drain for more than 400 seconds with interval transaction checks and reconfirm the ledger immediately before migration. No isolation or hosted change occurred.

## 22 December 2026 | Itemized security decision superseding earlier release instructions

**Both waves blocked before isolation.** The [37-row review](PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) supersedes requests for the itemized list and any inference of security clearance from npm. The owner supplied every item. Both certified locks retain jsdom → undici 7.30.1 with 19 affected rows including eight high. Seventeen rows are fixed and one Go advisory is inapplicable to the npm JavaScript path. The prior release targets remain preserved for evidence. No successor is approved yet.

Request owner approval for the compatible Undici lock correction on separate successors and full recertification before requesting release authority. Confirm Hostinger build and bundled runtime versions, patch status, scan paths and revision. Refresh recovery, external schedules, writer containment and Stripe state during the actual window. No general release clearance, automatic patch or isolation now. Wave 1 acceptance must precede separate Wave 2 authorization. Payments and new product work stay deferred.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.

23 December 02:07:53 UTC read found the same 216 versions, no competing transaction in the sample and seven completed backups, latest 22 December 07:29:11.866 UTC. PITR off. Edge version inventory unchanged. REST protected read 401/42501, private profiles rejected, signup and anonymous sign-in disabled. Continuous containment remains unproven.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

Read-only evidence on 23 December UTC. Remote staging 2c4def5666582f2edd61794f0aa58e9091ddb796, both Verify conclusions successful, candidate branch tips and ancestry matched. All 49 saved evidence digests verified. Live 02:30:17 UTC inventory 216 through 20261231100000 with ordered ID digest c6cf3b46348e9e9e8ca7aed11c2362db matching C1. All predecessor Git migration blobs preserved. Sole Wave 1 delta in order, SHA-256 over Git bytes:

1. 20270101100000_wave1_deposit_integrity.sql — 2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996
2. 20270102100000_wave1_nested_derived_guard.sql — B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1

Seven completed backups, latest inserted 22 December 07:29:11.866 UTC. Owner is the recovery operator. No tested environment restore or expenditure authority. Samples at 02:30:17 and 02:31:23 UTC showed zero other transactions and zero prepared transactions. Second sample showed no other postgres/service_role clients, no local cron/net extensions or namespaces and two platform workers. Seven active Edge versions and JWT flags unchanged. No full invocation logs. REST protected read 401/42501, app and graphql_public 406/PGRST106, Auth signup disabled and anonymous disabled. Staging shell HTTP 200 with index-C4VXcpFA.js and noindex/nofollow/noarchive. This does not establish current hPanel controls.

No isolation or drain started. No migrations, promotion or restoration performed. Confirm current recovery point, freeze, external and scheduled callers, sandbox delivery status and deployment controls. Check each writer path for effective denial or pause. Data API isolation alone cannot control direct database, Auth administration or external effects. Only after checks pass, coordinate dashboard isolation, independently verify and start a fresh drain exceeding 400 seconds with interval transaction checks. Immediately recheck exact source and pending payloads. Verify each migration and 218 parity, guards, grants and record preservation before promotion. Verify Hostinger completion and served revision before public-only restoration. Check access boundaries and restore Stripe last if paused. Record actual timestamps. On pre-migration abort restore temporary controls when safe. For partial application or incompatibility retain containment pending separate forward recovery. No automatic rollback.

### Wave 1 migration and promotion | 23 December 2026 UTC

Owner confirmed sandbox PevvyStaging disabled, Data API saved OFF and exclusive window maintained. Exact operator toggle times unavailable. Independently observed REST 503/PGRST002 at 02:49:25 UTC and again 02:55:22 with Auth restrictions preserved. Eleven quiet linked database samples spanned 02:49:49.091979–02:56:39.244661 UTC (410.152682 seconds). Applied only 20270101100000 and 20270102100000 from the certified Git bytes. Verified 218/218 at 02:57:16. Non-force staging push started 02:57:55 from 2c4def5666582f2edd61794f0aa58e9091ddb796 to 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Full remote SHA confirmed. At promotion time the previous assets still served. Keep controls in place until hosting verification. UAT and formal acceptance pending. No Wave 2 authority.

**Restoration checkpoint, 02:59 UTC.** Wave 1 served assets verified. New index-B5ab4tKN.js and index-BuaUd2P9.css, RentalDetailPage-sN5X8RLL.js containing lifecycle, catalogue and gross comparison markers, and env-B5obPimh.js with the approved project. Checked 19 asset responses and MIME types. Ordinary root, /rentals and /book/uat-preflight shell requests served the same entry with noindex. Entry, rental and environment asset hashes matched fresh requests. HTML retains nofollow/noarchive and robots rules were preserved. Scoped checks only. No whole-build equivalence claim. GitHub did not supply the Hostinger deployment record. Owner to confirm staging revision 6e202a1b Completed/Current and restore public-only Data API first. Keep Stripe paused until live API verification. Operational reopening, authenticated UAT and acceptance pending.

## Wave 1 | 2026-12-23 03:02 UTC | Data API restored

Owner confirmed Hostinger 6e202a1b Completed and Current. Independent checks passed for staging 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, 218/218 migrations, public-only REST, anonymous rental denial, signup and anonymous sign-in disabled, and 19 scoped hosted assets. PevvyStaging is owner-confirmed disabled and ready for sandbox reactivation only. Record Active status and restoration time, then reconcile the ledger read-only. No replay. Historical billing failures remain open. Authenticated UAT and formal acceptance pending. Wave 2 remains on hold.

## Wave 1 deployment execution CLOSED | 2026-12-23 03:10 UTC | Owner UAT pending

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred. Use the nine-case guide at the top of [the owner checklist](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve the demonstrated C1 financial PASS. Stop for owner acceptance. Wave 2 and all excluded operations remain unauthorized.
