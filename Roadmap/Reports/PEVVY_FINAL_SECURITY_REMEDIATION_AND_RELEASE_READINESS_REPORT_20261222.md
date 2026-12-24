# Final security remediation and release readiness | 22 December 2026 EST

Both successors are implemented, published for certification and independently reviewed. Both passed exact-source Verify. **Wave 1 is blocked before isolation. Wave 2 awaits Wave 1 acceptance and separate clearance.** No application is deployed from these branches. No owner acceptance is inferred.

## Certification evidence

| Wave and branch | Commit | Verify | Canonical | Native PostgreSQL | Replayed |
|---|---|---|---|---|---|
| 1 codex/undici-wave1 | 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 | [51225313310](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51225313310) 11/11 | 305 files, 6242/6242 | 9 files, 75/75 | 218 |
| 2 codex/undici-wave2 | 6bc89ad54ee7317aa237e51e628a4142f1f90adb | [51225313423](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51225313423) 11/11 | 312 files, 6296/6296 | 11 files, 86/86 | 229 |

Both runs required guarded builds. CI clean npm ci, six shards, reconciled inventory with zero pending or todo, native replay and concurrency, TypeScript, ESLint, formatting and whitespace passed. Local Git diff whitespace passed. Only the root lock changed from each preserved parent. No test or migration changes. Native and canonical counts are unchanged. CI retained manifests only. Fresh staging build manifests for yeklucfthspvejlkffln matched prior content digests.

| Wave | Files | Guarded SHA-256 | Ordered Git migration manifest SHA-256 |
|---|---|---|---|
| 1 | 222 | 384c06cdd6dcbfe9ae8232065e04d8ea8bc841005c42f25d8cfa020bf3534714 | 0e7dc3bb074ae6e7e008c93ced0263db292318d4c45c6a85f4618fab475fd316 |
| 2 | 226 | cb8c89df5d21838fd078439d519c6e5415e234196b787d249f7777dfcb4de46e | 69783c3311b3f2de9b2692d460f4096f6f3973978c9d708575e6c8d3b56304fc |

Evidence in E:/pevvy-evidence/20261222_FINAL_UNDICI includes 49 files covered by verified SHA256SUMS.txt, digest 9f9ea5e1c80c9682cd3c1382a9d1c6daeef763c394b368c9d6a95eb2479979c0. Run directories contain inventory, native summaries, GitHub job results and manifests. Directories 1 and 2 contain candidate inputs, audits and migration hashes.

## Security disposition

The [37-item matrix](PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) describes the original snapshots. For both successors, 36 rows are now remediated in the repository and one Go-only row is inapplicable to the JavaScript path. No provider rescan is claimed. The actual scan revision and locations are still unknown.

* jsdom 29.1.1 accepts ^7.25.0. Both successors resolve 7.30.1 → 7.30.4. Fresh CNA checks confirmed six fixes at 7.30.2 and thirteen at 7.30.4. This covers eight high, nine moderate and two low rows. [Undici release](https://github.com/nodejs/undici/releases/tag/v7.30.4).
* Retained cross-spawn 7.1.2, react-router and react-router-dom 7.18.5, flatted 3.6.1, parse5 8.1.1, semver 6.3.2 and 7.8.6, minimatch 11.0.21. Both full and production-only npm audit checks returned zero. The advisory checks remain necessary given previous false negatives.
* Independent security review verified registry signatures and SHA-512 against the downloaded package. Only version, canonical registry URL and integrity changed. No introduced installation hooks, peers, dependencies, overrides or selector changes. Independent integration review confirmed parent b111b7b1a5230f7c7219eebb3d966f2d11191858 for Wave 1 and parents b1065fcdd82c9ba0884eb5e725c869e4b19a4b57 and 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 for Wave 2.
* Supplemental npm ls --all --package-lock-only exited 1 on both successors and both parents. Optional wasm32 Tailwind oxide requests 1.x @emnapi core/runtime/wasi-threads while Rolldown resolves beta 2 core/runtime and 2.2.0 threads. No wasm32 support claimed. Native CI installs passed. No unrelated override applied.
* Node 22.18 is the engine minimum. The local 22.23.5 embeds Undici 6.29.1, in the published ranges of CVE-2026-139849, 141996, 141997 and 144348. [Node 22.24.0](https://nodejs.org/en/blog/release/v22.24.0) includes 6.29.2. Obtain embedded version or equivalent backport evidence for the actual builder and any Node serving process. Local and hosted runtime patching is outside this lock change.

## Wave 1 conditional release packet

Remote staging remains 2c4def5666582f2edd61794f0aa58e9091ddb796. Linked project read at 02:07:53 UTC on 23 December showed 216 matching versions through 20261231100000. Seven physical backups, latest inserted 22 December 07:29:11.866 UTC, PITR off. Owner is designated operator. Reconfirm acceptable recovery point, separate-project availability and costs. No restore authorized. One quiet sample cannot establish containment. No accessible cron.job or net.http_request_queue at observation. Follow the [writer inventory](PEVVY_WAVE_1_FINAL_RELEASE_READINESS_20261222.md). Direct, Auth admin, service-role, public booking, external schedulers and webhook paths require continuous control. Invocation logs unavailable. Current protected anonymous read 401/42501, app and graphql_public 406/PGRST106, public only, both signup and anonymous sign-in disabled. Current shell HTTP 200, index-C4VXcpFA.js with indexing restrictions. Hostinger dashboard revision and live Stripe retries are unverified.

Only these two ordered migration blobs are eligible in Wave 1.

1. 20270101100000_wave1_deposit_integrity.sql — 2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996
2. 20270102100000_wave1_nested_derived_guard.sql — B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1

After evidence clearance request a fresh YES/NO decision for 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, the above two migrations only on yeklucfthspvejlkffln, temporary Data API and necessary PevvyStaging isolation, non-force staging fast-forward and controlled restoration. Exclude Edge deployment and Wave 2.

During that authorized window refresh source, project, ledger, backup, schedules, direct callers, deployment controls and sandbox deliveries. Stop on uncertainty. Verify effective isolation, monitor transactions during a fresh drain exceeding 400 seconds, recheck hashes and inventory immediately before applying. Verify 218/218, grants, tenant and actor checks, derived fields, deposit synchronization and lifecycle guards before promotion. Confirm Hostinger revision, completion, staging reference, fresh entry and chunks, SPA fallback and indexing. Restore public-only API, retain Auth restrictions, check privilege boundaries, restore paused Stripe last and record interval without replay. Restore temporary controls on safe pre-migration abort. After database changes contain incompatible callers pending separately approved forward recovery. Frontend rollback cannot restore the database.

Stop for [batched Wave 1 UAT](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve C1 financial PASS. Separate Wave 2 authority must cover the 11 remaining migrations, public barrier and compatible callers in the [coordinated plan](PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md). Verified compatibility with ea9f59219f0a4189d24d9c4f4ce91fea845ab266. Only public-booking/index.ts and _shared/public-booking-maintenance-gate.ts may be considered from that branch. No gate redeployment or recertification occurred.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.
