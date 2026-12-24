# Wave 1 Staging Release Execution Report

**Date:** 2026-12-22  
**Disposition:** **BLOCKED BEFORE ISOLATION — no hosted mutation performed**

## Owner authorization

The owner authorized the controlled release of exact candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, limited to two certified migrations, temporary Data API isolation, non-force promotion and restoration checks, conditional on every final safety gate passing. Temporary `PevvyStaging` isolation is authorized only if needed. Wave 2, production, C2/account closure, purge and billing-webhook deployment remain unauthorized.

This approval is recorded, but a current high-severity runtime dependency issue and unresolved Hostinger alert inventory mean the release condition is not satisfied. No request to repeat the general release authorization is made.

## Exact release identity and preflight

| Gate | Result |
|---|---|
| Approved project | `yeklucfthspvejlkffln`; linked project ref checked before CLI calls |
| Starting remote `staging` SHA | `2c4def5666582f2edd61794f0aa58e9091ddb796` |
| Candidate branch / SHA | `codex/wave1-derived-amount-guard` / `476f6e1ab2cd1bfd436d03b000722ce2993398fa` |
| Candidate Git tree | `7e425941213d53c4a2debb2d7b8d318cb56104b4` |
| Candidate ancestry | Staging baseline is an ancestor; remote refs independently match both SHAs |
| Exact-SHA GitHub Verify | Run `50955877998`, `success`, 11/11 jobs; exact `headSha` matches candidate |
| Existing certified suite | 304 files / 6,237 tests; 9 native PostgreSQL files / 75 tests; 218 migration replay |
| Existing artifact | 222 files; content SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935` |
| Current migration ledger | 216 local / 216 remote; zero local-only, remote-only or divergent; latest `20261231100000` |
| Candidate changed files | 14; exact Git-blob SHA-256 manifest in the Wave 1 readiness report |

The repo-local Supabase CLI 2.114.0 was used from `E:\pevvy-followon` after verifying its link file names the approved project. An initial CLI call failed only while renaming its user telemetry file (`EPERM`). `SUPABASE_TELEMETRY_DISABLED=true` for the current CLI process allowed the read-only database query; no project configuration was changed.

The two and only two pending migrations are:

| Order | Migration | Git-blob SHA-256 |
|---:|---|---|
| 1 | `20270101100000_wave1_deposit_integrity.sql` | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
| 2 | `20270102100000_wave1_nested_derived_guard.sql` | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |

Hashes were computed over `git show <candidate>:<path>` blob bytes. A Windows checkout hash for migration 2 (`EA094D...`) is line-ending-normalized and is not the candidate Git-blob hash. The payloads were not modified.

## Bounded security triage — release blocker

The owner reported a Hostinger notice for 37 vulnerabilities. Its itemized finding/dependency list is not available in the supplied evidence. GitHub Dependabot alerts are disabled for this repository (the read-only alerts endpoint returned 403 for that reason). A read-only `npm audit --json --ignore-scripts` on the exact candidate lockfile reported 14 vulnerable package entries: 1 critical, 2 high and 11 moderate. Production-only audit reported 2 package entries: 1 high and 1 moderate. The counts cannot be directly reconciled to Hostinger's 37 without Hostinger's list.

| Finding | Exact candidate exposure | Relevance |
|---|---|---|
| React Router route matching, GHSA-x8j4-g9rr-8j87 | `react-router@7.18.2`, production dependency; `src/app/routes/AppRouter.tsx` uses `BrowserRouter` and declarative `Routes` | **Applicable high-severity client-side availability risk.** The advisory covers Declarative/browser routing. A crafted route path can cause excessive CPU in the user’s browser. It is not the server-only SSR route-discovery issue. Patch is listed as 7.18.5. This finding is material and blocks release under the owner gate. [Advisory](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) |
| Other React Router advisories in npm audit | Same production package | SSR/RSC discovery, deserialization and server-action cases do not match the current static Vite SPA (no SSR/server router found); redirect cases are not reachable through an app `redirect()` call in the inspected router surface. The route-matching ReDoS remains reachable. [React Router advisory index](https://github.com/remix-run/react-router/security/advisories) |
| `cross-spawn` Windows command injection advisories | Lockfile package is `dev: true`; Windows batch-spawning issue, including critical GHSA-ghv9-86vm-4v8m | Not present in the browser runtime bundle. It may affect developer/build tooling on Windows when untrusted arguments reach batch execution; this source path was not demonstrated. No dependency change was made. [Advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) |
| `parse5` low-surrogate denial of service | Lockfile entry is `dev: true` | Development/test graph, not runtime bundle based on lockfile classification. Hostinger’s separate 37-item list may contain additional findings; not verified. |

This issue is **pre-existing**, not introduced by Wave 1: Wave 1’s changed-file manifest contains no `package.json` or lockfile change, and the router component itself is unchanged from the staging baseline. The conditional release authorization does not waive it. No dependency upgrade, forced audit fix, source edit or recertification was attempted. The required next decision is whether to authorize a separate bounded dependency-remediation candidate (starting from the certified source, not editing it) and exact-candidate recertification, plus provide the Hostinger 37-item report so the remaining findings can be classified.

## Data API, Auth, and served app observations

Safe GET checks against the approved project and currently served public client configuration observed:

- REST request to protected `public.rentals` returned HTTP 401 with PostgreSQL `42501` permission denial for `anon`.
- `Accept-Profile: app` and `Accept-Profile: graphql_public` were rejected with HTTP 406 (schema is not exposed).
- Auth settings returned `disable_signup=true` and `external.anonymous_users=false`.
- The staging site and its JavaScript assets returned HTTP 200, and the served bundle points to the approved project. The page includes `noindex, nofollow, noarchive`.
- Data API is currently ON. Nothing was disabled.

These are endpoint and served-asset observations, not Hostinger dashboard deployment-record evidence. The owner’s Hostinger screenshot reports repository/branch/auto-deploy/recovery settings and revision prefix `2c4def56`; the full remote Git SHA independently matches that prefix. Hostinger’s exact deployment record remains owner-supplied rather than independently accessible.

## Backup, Stripe, writers, functions and scheduler evidence

**Backup:** Owner-supplied Dashboard evidence reports eight completed backups, latest `2026-12-22 07:29:11 UTC`, for the approved staging project, with restore-to-new-project available. The owner is designated recovery operator. No restore or project creation is authorized. This is owner evidence; recovery has not been exercised and does not include the whole application environment.

**Stripe:** Owner evidence reports active sandbox endpoint `PevvyStaging`, the correct staging URL, no pending/scheduled retry, no active payment test, and a latest visible successful delivery returning HTTP 200 `ignored_unknown_customer`. Historical webhook 500s remain unresolved. The endpoint was not disabled; no event was replayed.

**Database activity:** A read-only sample at `2026-12-22 18:44:14 UTC` returned zero other active transactions. It is only a point-in-time sample. No drain was started.

**Scheduler:** The DB process list includes an internal `pg_cron launcher` and idle `pg_net` worker. Catalog inspection found no `pg_cron` extension, `cron` schema, `cron.job`, or `cron.job_run_details` relation visible in this database. The expected queue query did not finish within the bounded wait and was cancelled; no queue state is claimed. This does not prove there is no platform-level or external scheduler.

**Edge Functions:** Read-only inventory found seven active functions. Relevant versions: `public-booking` v3 (`verify_jwt=false`), `billing-webhook` v4 (`false`), `billing` v7 (`true`), `customer-messages` v2 (`false`), `pricing` v6 (`false`), `team-invitations` v2 (`false`), `mfa-reset` v3 (`true`). Deployed source was downloaded read-only to a temporary directory outside the repository and inspected. The current functions expose no direct deposit/rental payment ledger mutation path; public-booking writes leads, and billing/webhook paths write billing projections. Customer-messages can enqueue/record reminders. Edge invocation logs remain unavailable, and the owner’s no-known-external-writer attestation is not a continuous runtime barrier. Data API OFF alone would not stop these service-role functions or direct database sessions.

The owner reports no competing Codex sessions, deployments or known external writers. This is retained as an attestation. At present no direct concurrent writer is visible, but current direct database connections, future invocations, platform schedules and external service-role paths cannot all be proven quiet for the whole release window. A fresh continuous containment/drain is required after the security gate is resolved.

## Release actions and actual state

| Release step | Actual state |
|---|---|
| Data API isolation | Not started; Data API remains ON |
| Stripe isolation | Not started; endpoint remains active |
| Runtime drain >400 seconds | Not started; no drain timestamps |
| Migrations | None applied; ledger remains 216 |
| Staging promotion | None; remote branch remains at baseline `2c4def...` |
| Hostinger deployment | No new deployment |
| Restoration checks | Not applicable; no control was changed |

Stop-before-mutation is required because the React Router client ReDoS is an applicable high-severity production dependency finding. The Hostinger “37” report also remains incompletely classified, and writer/scheduler containment must be confirmed continuously at a future release window.

## Batched Wave 1 owner UAT after a future successful release

1. Optional Products: responsive catalogue, search/categories, pricing/tax detail, quantity controls and individual Add product; verify no new pricing/commitment policy.
2. Invoice replacement warning: compare gross-to-gross totals and show the $48 delta for the accepted fixture.
3. Advisory rental lifecycle indicator: Reservation → Preparation → Checkout → Return, with progress based on recorded facts and no new mandatory gate.
4. Deposit: authorized collection, application/return workflow and correct separate liability; do not test bypass by attempting prohibited direct writes in shared staging.
5. Normal reservation, preparation, checkout and physical-return behavior.
6. Customer/public-booking and ordinary rental regression checks. Prior C1 financial UAT remains accepted evidence and is not repeated absent a specific regression.

## Next actions and release boundary

1. Owner supplies the itemized Hostinger 37-vulnerability screen/export (package, installed version, advisory/severity and component/workload) in the restricted evidence area.
2. Owner authorizes or declines a separate dependency-hardening candidate for the confirmed React Router runtime finding. Any approved patch must be forward-only in source, preserve the original certified SHA, and receive exact-candidate full certification before a new release window.
3. After the vulnerability gate is resolved, recheck backup, source, ledger, current writers/schedulers and Stripe state, then conduct the authorized isolation/drain and Wave 1 release. Do not repeat general release authorization unless source, scope or a material condition changes.
4. Stop after Wave 1 deployment, restoration and owner UAT. Wave 2 requires a new explicit release authorization.

No production access, Wave 2, C2 activation, purge, Stripe replay, billing mutation, Marketing/Broker work, or unrelated source change occurred.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

Read-only evidence on 23 December UTC. Remote staging 2c4def5666582f2edd61794f0aa58e9091ddb796, both Verify conclusions successful, candidate branch tips and ancestry matched. All 49 saved evidence digests verified. Live 02:30:17 UTC inventory 216 through 20261231100000 with ordered ID digest c6cf3b46348e9e9e8ca7aed11c2362db matching C1. All predecessor Git migration blobs preserved. Sole Wave 1 delta in order, SHA-256 over Git bytes:

1. 20270101100000_wave1_deposit_integrity.sql — 2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996
2. 20270102100000_wave1_nested_derived_guard.sql — B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1

Seven completed backups, latest inserted 22 December 07:29:11.866 UTC. Owner is the recovery operator. No tested environment restore or expenditure authority. Samples at 02:30:17 and 02:31:23 UTC showed zero other transactions and zero prepared transactions. Second sample showed no other postgres/service_role clients, no local cron/net extensions or namespaces and two platform workers. Seven active Edge versions and JWT flags unchanged. No full invocation logs. REST protected read 401/42501, app and graphql_public 406/PGRST106, Auth signup disabled and anonymous disabled. Staging shell HTTP 200 with index-C4VXcpFA.js and noindex/nofollow/noarchive. This does not establish current hPanel controls.

No isolation or drain started. No migrations, promotion or restoration performed. Confirm current recovery point, freeze, external and scheduled callers, sandbox delivery status and deployment controls. Check each writer path for effective denial or pause. Data API isolation alone cannot control direct database, Auth administration or external effects. Only after checks pass, coordinate dashboard isolation, independently verify and start a fresh drain exceeding 400 seconds with interval transaction checks. Immediately recheck exact source and pending payloads. Verify each migration and 218 parity, guards, grants and record preservation before promotion. Verify Hostinger completion and served revision before public-only restoration. Check access boundaries and restore Stripe last if paused. Record actual timestamps. On pre-migration abort restore temporary controls when safe. For partial application or incompatibility retain containment pending separate forward recovery. No automatic rollback.

### Wave 1 resumption | 23 December 2026 UTC, 22 December local

Owner reconfirmed staging-only authority for 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, with prior provider risk exception unchanged. Live staging still 2c4def5666582f2edd61794f0aa58e9091ddb796 at 216 migrations. Linked CLI dry run from exact Git bytes selected only 20270101100000 and 20270102100000, no roles or seeds. No isolation, drain, application, promotion or restoration yet. Await current recovery-point suitability, continuous writer and scheduler freeze, Stripe and Hostinger deployment controls. No additional release approval required. Wave 1 UAT pending. Wave 2 remains held.

Fresh read-only observations at 02:39:02 and 02:39:58 UTC, project yeklucfthspvejlkffln. Live ordered ID digest c6cf3b46348e9e9e8ca7aed11c2362db matched C1. Verified the 49-entry evidence manifest and the unchanged migration pair hashes above. The first local CLI preparation lacked referenced Auth templates. Exporting those from the same commit allowed db push --linked --dry-run to pass. The isolated payload directory is E:/pevvy-evidence/wave1-preflight-dlccbb7g. Revalidate before use.

Seven completed backups, latest 22 December 07:29:11 UTC. No other active transaction or prepared transaction in either sample. No privileged client or enabled replication subscription in the second sample, rentals RLS enabled, new insert trigger absent as expected. Two platform workers, no local cron/net schemas or extensions. Seven Edge versions unchanged. No in-progress GitHub run at check. Auth restrictions and public-only schema probe passed, protected anonymous read 401/42501. Root, rental and public booking shell routes returned index-C4VXcpFA.js with noindex, nofollow and noarchive. No authenticated workflow result inferred. No fresh Stripe or hPanel dashboard access available. Maintain availability pending operational clearance.

### Wave 1 | Current window cleared for owner-operated isolation, 23 December 2026 UTC

The owner confirmed backup suitability and separate-project availability, an exclusive window with no known competing activity, sandbox PevvyStaging with no pending retries or active testing, and Hostinger staging branch, automatic deployment and recovery controls. These are owner attestations. The staging-only infrastructure deferral remains in force. Authorized target 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310. Certified, not yet deployed or accepted.

At 02:46:16 UTC the linked project remained at 216 versions through 20261231100000. No other active transaction, prepared transaction, privileged client, enabled subscription or installed cron/net extension observed. Remote staging still 2c4def5666582f2edd61794f0aa58e9091ddb796. No GitHub run in progress. The two staged SQL payload hashes still match. Require continuous exclusive window, temporary PevvyStaging pause to prevent new automated deliveries during the API outage, then staging Data API OFF. Preserve public-only exposure and disabled signup and anonymous sign-in. Await saved-state evidence before beginning the independently timed drain. No isolation timestamp, migration, promotion or restoration recorded yet.

### Wave 1 migration and promotion | 23 December 2026 UTC

Owner confirmed sandbox PevvyStaging disabled, Data API saved OFF and exclusive window maintained. Exact operator toggle times unavailable. Independently observed REST 503/PGRST002 at 02:49:25 UTC and again 02:55:22 with Auth restrictions preserved. Eleven quiet linked database samples spanned 02:49:49.091979–02:56:39.244661 UTC (410.152682 seconds). Applied only 20270101100000 and 20270102100000 from the certified Git bytes. Verified 218/218 at 02:57:16. Non-force staging push started 02:57:55 from 2c4def5666582f2edd61794f0aa58e9091ddb796 to 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Full remote SHA confirmed. At promotion time the previous assets still served. Keep controls in place until hosting verification. UAT and formal acceptance pending. No Wave 2 authority.

Linked CLI application started 02:56:53 UTC after the final dry run and payload checks. Both migration verification blocks completed. A local pg-delta catalog cache export failed because the Docker Desktop Linux engine was unavailable. Independent live version digest 5b3fdb7c5d9732c1c1116bdbf06a5fdb matched all 218 candidate IDs with no pending, divergent or remote-only IDs. No repair or rerun. The three enabled invoker triggers have exact expected source body digests, postgres owner, empty search path and no direct execution for anon, authenticated or service_role. Rental RLS enabled. Verified deposit protection, actor and lifecycle restrictions and nested synchronization requirements by installed body comparison. Previously certified native tests establish behavior in disposable environments. No hosted mutation probes.

Two pre-application and one post-application aggregate snapshots matched for 15 tables including 42 rentals, 131 payments, 92 financial documents, 37 credit provenance records, 11 deposit releases, 24 contracts and 132 line tax snapshots. Policy, relation grants/RLS and unrelated public/app function fingerprints unchanged. No pending or new ledger events during the observed interval. Owner attested Stripe disablement. No direct Stripe control-plane or Edge invocation-log verification. Evidence outside Git under E:/pevvy-evidence/wave1-preflight-dlccbb7g. Automatic staging Verify 51233065024 is separate from certified run 51225313310.

**Restoration checkpoint, 02:59 UTC.** Wave 1 served assets verified. New index-B5ab4tKN.js and index-BuaUd2P9.css, RentalDetailPage-sN5X8RLL.js containing lifecycle, catalogue and gross comparison markers, and env-B5obPimh.js with the approved project. Checked 19 asset responses and MIME types. Ordinary root, /rentals and /book/uat-preflight shell requests served the same entry with noindex. Entry, rental and environment asset hashes matched fresh requests. HTML retains nofollow/noarchive and robots rules were preserved. Scoped checks only. No whole-build equivalence claim. GitHub did not supply the Hostinger deployment record. Owner to confirm staging revision 6e202a1b Completed/Current and restore public-only Data API first. Keep Stripe paused until live API verification. Operational reopening, authenticated UAT and acceptance pending.

## Wave 1 | 2026-12-23 03:02 UTC | Data API restored

Owner confirmed Hostinger 6e202a1b Completed and Current. Independent checks passed for staging 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, 218/218 migrations, public-only REST, anonymous rental denial, signup and anonymous sign-in disabled, and 19 scoped hosted assets. PevvyStaging is owner-confirmed disabled and ready for sandbox reactivation only. Record Active status and restoration time, then reconcile the ledger read-only. No replay. Historical billing failures remain open. Authenticated UAT and formal acceptance pending. Wave 2 remains on hold.

Auth settings returned 200. Anonymous public rentals returned 401/42501. Both app and graphql_public returned 406/PGRST106 naming public as the sole exposed schema. Ordered migration digest matched through 20270102100000. No other active transactions observed at sampling. Nine webhook records, zero pending, zero recent failures and no receipts since the isolation check. Event and subscription fingerprints unchanged. This does not establish Stripe delivery health or exact isolation duration. Remote staging Verify 51233065024 succeeded. Root, rentals and booking shell returned the Wave 1 entry with noindex, nofollow and noarchive. robots.txt disallows Googlebot and allows wildcard crawling. Staging project reference matched. All 19 sampled asset status, MIME and SHA-256 values matched the deployment sample. This covers neither full artifact equivalence nor authenticated use. Evidence manifest E:/pevvy-evidence/wave1-preflight-dlccbb7g/api-restored.sha256

## Wave 1 deployment execution CLOSED | 2026-12-23 03:10 UTC | Owner UAT pending

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred. Use the nine-case guide at the top of [the owner checklist](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve the demonstrated C1 financial PASS. Stop for owner acceptance. Wave 2 and all excluded operations remain unauthorized.

Final read-only reconciliation on 2026-12-23 UTC (December 22 agency release record). Git staging and codex/undici-wave1 both matched the full SHA. Owner confirmed Hostinger 6e202a1b Completed and Current. Root, rental and booking shells served the expected entry and noindex, nofollow, noarchive. Googlebot disallowed, wildcard crawling allowed. Staging environment reference verified. All 19 sampled asset status, MIME and SHA-256 values matched the deployed sample. Auth 200 with signup and anonymous sign-in disabled. Public anonymous rentals denied 401/42501. app and graphql_public rejected 406/PGRST106 with only public exposed.

At 03:07:14 the ordered ledger matched through 20270102100000. Rentals RLS enabled. No other active transactions or prepared transactions observed. From observed API isolation at 02:49:25 through sampling, zero webhook receipts or processing completions. Nine ledger rows, zero pending or recorded failures, one subscription. At 03:08:23 the ordered per-row hash aggregates matched the earlier event and subscription fingerprints using the same empty separator. The plain JSON aggregate in final-ledger.json is a different calculation. No new delivery was generated to test end-to-end behavior.

Owner confirmed Active at https://yeklucfthspvejlkffln.supabase.co/functions/v1/billing-webhook with no manual replay, test payment, secret rotation or unrelated change. This confirms the restoration control. It cannot establish provider retry status, missed events, exact outage duration or projection correctness. No independent Stripe control-plane or Edge invocation-log visibility. No further isolation action due. No policy or security exceptions added. Evidence manifest outside Git at E:/pevvy-evidence/wave1-preflight-dlccbb7g/final-restoration.sha256

---

# Wave 1 authorized staging release — execution record (2026-12-24)

**Executed by:** Claude Code, lead integration controller
**Authorized candidate:** `8fcc1aca481f5c697229f3020550224a174f1434`
**Staging project:** `yeklucfthspvejlkffln` · **Production:** never contacted
**Evidence:** `E:\pevvy-evidence\20261224_WAVE1_RELEASE\` with `MANIFEST.sha256`

> **Status at the time of writing: migrations applied, candidate promoted, frontend verified,
> Data API restoration outstanding (owner dashboard action). Owner acceptance NOT given.**

## 1. Execution timeline, UTC

| Time | Event |
| --- | --- |
| 03:57:17 | Pre-mutation gates begun (read-only) |
| 04:02:37 | **Data API isolation independently verified** — `PGRST002` / HTTP 503 on table read and RPC; Auth 200 |
| 04:05:27 | **Drain start** |
| 04:12:37 | **Drain end — 430 s**, exceeding the 400 s minimum |
| 04:13:27 | Final pre-mutation recheck: SHA, tree, staging ref, checksums, project |
| 04:13:34 | Dry run — exactly two migrations, no seeds, no roles, no Wave 2 |
| **04:14:22** | **Migration apply START** |
| **04:14:35** | **Migration apply END** (13 s) |
| 04:16:03 | **Promotion** — non-force fast-forward `6e202a1..8fcc1ac` |
| ~04:31 | Hosted deployment verified **by content** |
| pending | Data API restoration (owner) |

## 2. Gates — how each was established

Evidence type is stated because the three are not interchangeable.

| Gate | Result | Evidence |
| --- | --- | --- |
| Candidate SHA and tree | match | verified |
| Local/remote branch parity, clean tree | pass | verified |
| Test baseline 307 files / 6258 tests | match | verified |
| Migration checksums vs authorization package | match | verified |
| Exact-SHA CI run 51491924200 | **11/11** | verified |
| Live ledger before = 218, 0 divergent, 2 pending | pass | verified |
| Exposed schemas = `public` only | **verified, not attested** — `PGRST106` returned *"Only the following schemas are exposed: public"* | verified |
| Dependency audit (lockfile, full and production) | **0 vulnerabilities** | verified by direct run |
| Manifests identical to deployed baseline | pass | verified |
| Backup | latest `2026-12-23T07:29:09.113Z`, seven COMPLETED daily backups | **verified** against the live backup list, matching the owner's figure |
| Recovery operator | project owner | owner attestation |
| Stripe endpoint active, no retries | — | owner attestation |
| Hostinger Node 22.x | — | owner attestation |
| Embedded undici version | not supplied | **UNAVAILABLE** |

### 2.1 Backup suitability — nothing waived

The established staging policy is **scheduled daily physical backups**, with explicit acceptance
that writes after the selected backup are lost
(`PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`, line 282). The latest
backup was the current daily one, 20 h 33 m old at gate time. The requirement is met on its own
terms rather than waived.

**`pitr_enabled: false`** — recovery granularity is the daily backup only. Recorded because it
bounds what recovery could achieve, and because database backup recovery does **not** cover Storage
objects, Edge Functions, Auth configuration or other external service settings.

## 3. Writer containment — positive, not timing

An earlier draft contained the scheduled job by timing alone. That was insufficient and was replaced.

| Writer | Containment | Evidence |
| --- | --- | --- |
| Browser and Data API clients | API disabled | verified `PGRST002` |
| Authenticated application sessions | same | verified |
| Scheduled `account-closure.yml` | **targets PRODUCTION** | `vars.SUPABASE_FUNCTIONS_URL` = `https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1`, **confirmed in the last run's log** |
| `account-closure-staging.yml` | no schedule; `workflow_dispatch` only, with an explicit refusal guard if its URL names production | verified in source |
| Any other scheduled job | **none exist** — one cron in the repository; no workflow references the staging ref | verified |
| Stripe sandbox webhook | writes only `billing_customers` and `billing_events`; **zero** references to `rentals`, `rental_contracts` or `storage` | verified in source |
| **All ten Edge Functions** | **none** reference `rental_contracts`, `rentals`, `storage.objects` or the `rental-documents` bucket | verified in source |
| Direct database connections | 0 open transactions, 0 idle-in-transaction, no `authenticator` sessions | verified before and after drain |
| Storage writers | the migration mutates no object; its policies constrain future writes only | classification, owner-accepted |

**Stripe was deliberately left unchanged**, on the test the directive set: no table overlap means no
lock-conflict path, and both migrations take only brief ACCESS EXCLUSIVE locks on tables the webhook
never touches. No event was replayed, and the endpoint was neither disabled nor modified.

**On the acknowledged Edge-runtime limitation:** it remains true that runtime inactivity cannot be
proven at the current subscription. It does not bear on *this* release, because no deployed function
has a code path to the tables these migrations lock. That is a narrower and stronger statement than
"we accepted the risk".

## 4. Migrations applied

| File | SHA-256 | Blob |
| --- | --- | --- |
| `20270102120000_wave1_document_evidence.sql` | `35edf5c53d9bb0e75b5e6908d1f3d5470ad7c78646c2fa61dad6c54ebef20fd2` | `f24ea93ef7e4047903b8b2c79de0e6988856b2fa` |
| `20270102130000_wave1_signed_agreement_delete_guard.sql` | `c699cdfe56f54c6a0a5da4d1672194b49a1c8efb873da8a8e41ea1336b2aefdc` | `58526798b54e9ff786a0cddbad46b320af23e891` |

**Resulting ledger: 220 applied · 0 missing · 0 divergent · 0 remote-only.** Newest `20270102130000`.

## 5. Post-migration integrity — read-only hosted verification

No synthetic hosted rental was created and no destructive negative test was run against historical
records, as required. Mutation-based proofs rest on the isolated certification evidence.

**All eleven objects present:**

| Kind | Objects |
| --- | --- |
| Functions (`app`) | `mark_document_presentation`, `protect_contract_evidence`, `protect_signed_agreements` |
| Policies | `contract_evidence_added_after_issue` on `rental_contracts`; `contract_evidence_insert/update/delete` on `storage.objects` |
| Triggers | `rental_contracts_protect_evidence`, `rentals_protect_signed_agreements`, `zz_agreement_presentation`, `zz_invoice_presentation` |

**Privileges:** all three functions are **SECURITY INVOKER** (`prosecdef = false`) and granted to
**none** of `anon`, `authenticated` or `PUBLIC`.

**Records:** 46 rentals · 29 contracts · 100 invoices · 142 payments · 155 line items · 18 customers
· 50 vehicles.

> **Qualification.** Pre-migration counts were not captured, so this is evidence that the tables are
> populated, not a before-and-after comparison. Preservation rests on the migrations containing no
> `DELETE` or `DROP` of data — verified by reading them — together with these counts.

## 6. Promotion and hosted deployment

`origin/staging` moved `6e202a1b → 8fcc1aca481f5c697229f3020550224a174f1434` by **non-force
fast-forward**. No merge commit, no modified deployment commit, no Wave 2.

### 6.1 Two invalid deployment checks, recorded rather than discarded

Hostinger **rebuilds from the branch** rather than publishing the certified artifact, so chunk-name
parity with the local build is not a valid test. Two of the lead's checks were wrong:

1. A poll matching any `index-*.js` reported a deployment 24 seconds after promotion; it would have
   matched the pre-existing build.
2. A poll using `grep -v` against multi-line HTML exited immediately — `grep -v` succeeds on any
   non-matching line — printing a success line while the old entry chunk was still served.

The served entry chunk name never changed, **and that is correct**: the remediation altered
route-level lazy chunks, not the application shell. Entry-chunk identity is not a deployment signal
for this release in either direction.

### 6.2 Verification by content, which is conclusive

| Served chunk | Marker | Result |
| --- | --- | --- |
| `VehicleDetailPage-DOLseONP.js` | "Settlements less direct costs" · "Rental settlements" | **PRESENT** |
| | "Rental revenue" · "Operating contribution" · "Revenue less direct costs" | **absent** — superseded wording gone |
| `RentalDetailPage-q1b8jUpz.js` | "Total tax" | **PRESENT** |
| `contract-document-CfIPKR_g.js` | "Rendered from the recorded signature" · "Signed copy" | **PRESENT** |
| `energy-CljqjdXD.js` | "Battery" and "Fuel" | **both PRESENT** |

Every asset returned `Content-Type: application/x-javascript`, excluding the SPA fallback that a
bare HTTP 200 can mask.

**Artifact correspondence:** `contract-document-CfIPKR_g.js` and `energy-CljqjdXD.js` carry **the
same content hash as the locally certified artifact**. Identical content-addressed names mean
identical content. Whole-site byte equivalence is **not** claimed.

Application root HTTP 200; staging indexing protection (`Googlebot / Disallow: /`) intact.

**The owner's report that the deployment succeeded and the hosted evidence above are recorded
separately and are not merged.**

---

## 7. Restoration and final operational reconciliation (2026-12-24 04:40–04:45 UTC)

The owner re-enabled the Data API with `public` as the sole exposed schema. Every item below was
verified after that restoration.

### 7.1 Restoration gates

| Check | Result | How |
| --- | --- | --- |
| Deployed candidate | `origin/staging` = **`8fcc1aca481f5c697229f3020550224a174f1434`** | verified |
| Migration parity | **220 / 220**, 0 missing, 0 divergent, 0 remote-only | verified |
| Data API operational | PostgREST answering with real database errors, not `PGRST002` | verified |
| Anonymous rental access | **DENIED** — `42501 permission denied`, hint confirms `anon` holds no `SELECT` | verified |
| `app` schema | **unexposed** — `PGRST106`, *"Only the following schemas are exposed: public"* | verified |
| `graphql_public` schema | **unexposed** — `PGRST106`, same message | verified |
| Signup | **disabled** (`disable_signup: true`) | verified |
| Anonymous sign-in | **disabled** (`external.anonymous_users: false`) | verified |
| Mailer autoconfirm | off; only the `email` provider enabled | verified |
| Storage policies | **33 total**, including the **3** new `contract_evidence_*` policies | verified |
| Document evidence guard | `rental_contracts_protect_evidence` present | verified |
| **Signed-agreement deletion protection** | `rentals_protect_signed_agreements` trigger **and** `app.protect_signed_agreements` present | verified |
| Hosted remediation assets | UAT-04 and UAT-02 markers served from the live site | verified |
| Staging indexing protection | `User-agent: Googlebot / Disallow: /` intact | verified |
| Billing webhook ledger | 9 webhook events, **0 unprocessed**; 8 billing events | verified |
| Subscription fingerprints | 1 subscription, 2 billing customers | verified |
| Stripe endpoint active and unchanged | — | **owner attestation only.** No Stripe credential or API access exists here. The endpoint was never disabled, modified or replayed by this release |

**The exposed-schema configuration was restored exactly**, and this is the pre-release state the
lead independently verified before isolation rather than a value taken on report.

### 7.2 Financial preservation — the section 5 limitation addressed

Section 5 recorded that pre-migration counts were not captured, so no before-and-after comparison
was performed. **That limitation stands and is not retracted.** It is now reconciled against
existing documented pre-release evidence instead.

| Source | Date | Rentals | Invoices |
| --- | --- | ---: | ---: |
| `PEVVY_CUSTOMER_IDENTITY_DRA_ASSESSMENT_20261219.md` | 2026-12-19 | 40 | — |
| `PEVVY_C3_SECURITY_INCIDENT_EVIDENCE_REPORT_20261220.md` | 2026-12-20 | — | 88 |
| `PEVVY_WAVE_1_STAGING_RELEASE_EXECUTION_REPORT_20261222.md` | 2026-12-22 | 42 | — |
| **This release, post-restoration** | **2026-12-24** | **46** | **100** |

Counts are **strictly greater at every documented point**, never lower, and the growth matches
recorded owner UAT activity (RNT-2026-00044, 00045 and 00046 were created during that campaign).
Current totals also include 142 payments, 155 line items, 18 customers and 50 vehicles.

**What this does and does not establish.** It establishes that no documented historical volume
disappeared across the release, by convergent evidence: monotonically increasing counts against
dated pre-release figures, plus the fact — verified by reading both migration files — that neither
contains any `DELETE`, `DROP TABLE`, `DROP COLUMN` or `TRUNCATE` of data. **It is not a direct
before-and-after diff, and is not presented as one.**

### 7.3 Live exercise of the new protections, observed not contrived

During reconciliation the contract count moved from 29 to 30. The cause was identified rather than
assumed: a new row created at **2026-12-24 04:41:14 UTC**, immediately after the Data API was
restored — ordinary application use, not an unexpected hosted change. No synthetic record was
created by this release.

It happens to be the best available evidence that the deployment works end to end:

| Version | Status | `signed_at` | Signer | Signature image | PDF + hash | Presentation marker |
| --- | --- | --- | --- | --- | --- | --- |
| v1 (issued pre-migration) | superseded | — | — | — | yes | **none** |
| v2 (issued post-migration) | **signed** | **set** | **yes** | **yes** | yes | **`hire-unit-v1`** |

Four designed behaviours are confirmed on live staging by this single pair:

1. **The presentation marker applies to new issues only.** The pre-migration v1 carries no marker;
   the post-migration v2 does. Historical documents keep their original presentation, exactly as the
   migration intends.
2. **`signed_at` was set**, server-side by `clock_timestamp()`, not from a client value.
3. **A drawn signature image was accepted** and bound to the contract, exercising the UAT-02 path.
4. **The new guards did not block the legitimate flow** — issuing a superseding version and signing
   it both completed normally.

This is stronger than the schema-level verification in section 5, because it is the real workflow
rather than an inspection of catalog entries.

### 7.4 Evidence classification, kept separate

- **Independently verified:** candidate SHA, migration ledger, schema exposure, anonymous denial,
  auth restrictions, storage policies, both guards, hosted assets, indexing protection, billing
  ledger, subscription counts, record counts.
- **Owner attestation, not independently verified:** recovery operator, Stripe endpoint state,
  Hostinger Node version, and the dashboard actions themselves.
- **Unavailable:** embedded undici version; Edge Function runtime inactivity; a post-remediation
  provider security rescan.

---

## 8. Final disposition

**WAVE 1 REMEDIATION DEPLOYED TO STAGING AND OPERATIONALLY RESTORED — TARGETED OWNER UAT PENDING.**

| State | What is true |
| --- | --- |
| Implemented | Six UAT remediations, document evidence protections, signed-agreement delete guard |
| Certified | `8fcc1aca481f5c697229f3020550224a174f1434` — local gates and 11/11 exact-SHA CI (run 51491924200) |
| **Deployed** | **Staging only.** Database at 220/220; `origin/staging` at the exact candidate; frontend serving the remediated code; services restored |
| **Owner accepted** | **NO.** Targeted UAT has not been performed, and formal acceptance is not claimed |

Production was never contacted. Wave 2, the maintenance gate, C2 activation, account purge, billing
webhook remediation and Stripe event replay remain undeployed and unauthorized.
