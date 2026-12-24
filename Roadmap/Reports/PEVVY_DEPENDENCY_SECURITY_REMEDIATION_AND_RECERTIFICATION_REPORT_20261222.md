# Dependency Security Remediation and Recertification — 2026-12-22

## Current disposition

The dependency remediation is implemented, independently reviewed, and exact-SHA certified in two dedicated non-deployment candidate branches. Neither candidate has been deployed. The previously certified Wave 1 and Wave 2 commit identities remain intact.

- **Wave 1 hardened candidate:** `b111b7b1a5230f7c7219eebb3d966f2d11191858`, branch `codex/dependency-security-wave1`; parent is the interim dependency candidate `caedd808d586a1914f5731506f7b63e52112136d`, whose parent is the preserved Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa`.
- **Wave 2 hardened candidate:** `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57`, branch `codex/dependency-security-wave2`; merge parents are the prior integrated candidate `d6a251e09d6b8294b81509024e9f7e480cbb0fef` and final hardened Wave 1 candidate `b111b7b1a5230f7c7219eebb3d966f2d11191858`. Its ancestry preserves original Wave 2 `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`.
- **Git trees:** Wave 1 `dc1e13e59c1798ec565b5c63c6666aa1d8832c6f`; Wave 2 `80d770834987835fa65b7599f82e7aca26af6154`.
- **Current staging Git branch:** read-only `git ls-remote` returned `2c4def5666582f2edd61794f0aa58e9091ddb796`.
- **Staging project:** `yeklucfthspvejlkffln` (the build manifests identify this project; no hosted mutation occurred).

**Wave 1 remains BLOCKED BEFORE ISOLATION.** The prior exact-source release authorization does not transfer to the hardened source. Wave 2 remains a separate certified candidate and has no deployment authorization.

## Advisory verification and remediation

The official React Router advisory for [GHSA-x8j4-g9rr-8j87](https://github.com/remix-run/react-router/security/advisories/GHSA-x8j4-g9rr-8j87) identifies versions `>=6.0.0 <7.18.3` as affected on the 7.x line and lists 7.18.3 as patched. The advisory explicitly includes Declarative mode and browser route matching. The app uses `BrowserRouter` with declarative `Routes`, so the baseline production finding was applicable. The candidate selects the supported React Router 7.18.5 pair, which also clears the other React Router ranges reported by the baseline audit.

| Baseline finding | Baseline placement and risk | Candidate disposition |
| --- | --- | --- |
| React Router / React Router DOM, 7.18.2; six reported advisories including the high route-matching ReDoS | Production runtime, reachable through the app's route matching | `react-router` and `react-router-dom` resolve to 7.18.5; all applicable React Router audit entries cleared |
| `cross-spawn` 7.0.6; three Windows command/argument injection advisories | Development/tooling graph, reachable in Windows developer or CI command-spawn paths; not bundled in the browser | 7.1.2, outside all reported affected ranges |
| `parse5` 8.0.1; malformed low-surrogate denial of service | Development/test graph through jsdom/HTML parsing | 8.1.1, patched range |
| `minimatch` through 11.0.7 | Development tooling graph | 11.0.21 |
| `semver` 6.3.1 and 7.8.5 | Development tooling graph | 6.3.2 and 7.8.6 |
| `eslint` 10.8.1 and `typescript-eslint` 8.67.0 plus six related packages at or below 8.72.2 | Development, build, test and CI tooling | ESLint 10.15.0 and TypeScript ESLint 8.73.0; related packages resolve to 8.73.0 |
| `@eslint/config-array` 0.23.5 | Development lint tooling | 0.23.7 |

Baseline advisory register: React Router findings were GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj, GHSA-mjj8-rxh9-q8f5, GHSA-7m2v-44vx-v55w, GHSA-x8j4-g9rr-8j87, and GHSA-8wpx-2pj4-ggvx (ranges in the lock report include `<7.18.3`, `<7.18.4`, and `<7.18.5`). Cross-spawn findings were GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, and GHSA-w3gc-668g-rf8f. Parse5 was GHSA-wp8c-jm64-5g84. Minimatch was GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. Semver was GHSA-rfgr-cjwv-66j6 for both affected major lines. The ESLint and TypeScript ESLint entries inherited vulnerable minimatch ranges through their development dependency chains. Exact advisory metadata, affected ranges, direct/transitive package paths, and production-only/full audit JSON are preserved outside Git.

The original full lock audit contained 14 entries: 1 critical, 2 high and 11 moderate. The production-only audit contained 2 entries: 1 high and 1 moderate. On both hardened candidates, `npm audit` and `npm audit --omit=dev` returned exit code 0 with **zero findings**. Audit evidence is a dependency-state result; it is not proof of complete application security.

## Dependency integrity and compatibility

- `package.json` and lock root agree. Clean `npm ci --ignore-scripts --offline --no-audit --no-fund` completed on both candidates; exact-CI also ran `npm ci` successfully.
- Lockfile registry URLs remain on `registry.npmjs.org`; integrity values are retained. No arbitrary override or forced audit fix was used. No new install script was introduced; the only lock package marked with an install script is the pre-existing optional `fsevents@2.3.3`.
- Wave 2 retains `libphonenumber-js@1.13.19` with its registry/integrity entry and no install-script marker.
- Independent review identified six optional Rolldown Linux binding entries whose `glibc`/`musl` lock selectors had been lost during npm lock regeneration. The final candidates restore exactly the six selector arrays from the original baseline lock; package versions and integrity values are unchanged by this correction. The follow-on exact-SHA CI runs below include fresh Linux `npm ci`, static, test, native PostgreSQL and guarded-build gates. Interim candidates `caedd...` and `d6a251...` are preserved in history but are superseded by the selector-preserving final SHAs above.
- An independent dependency reviewer identified one runtime compatibility qualification in the development/build tool chain: `file-entry-cache@11.1.7 → flat-cache@6.1.25 → cacheable@2.6.0 → @cacheable/utils@2.5.2 → hashery@3.0.6` declares Node `>=22.18`. Local verification used Node `22.23.5`; GitHub Verify uses the workflow's Node `22` selector and passed. Hostinger has only been evidenced as “Node 22.x”; its exact minor release was not independently verified. Do not infer Hostinger compatibility from CI. Confirm Hostinger is at least 22.18 before relying on this lock for its build, or prepare a separately tested lock-only compatible resolution.
- The reported Hostinger notification of 37 vulnerabilities remains **UNRECONCILED**. Its itemized package/workload evidence is unavailable. npm audit results do not establish that hosting infrastructure or other workloads are clear.

## Routing regression coverage and limitations

The hardened Wave 1 adds `src/app/routes/router-regression.test.tsx` with five BrowserRouter integration cases: direct parameterized public help route; malformed encoded help route; popstate route transition; signed-out access to a protected rental route; and signed-in staff refusal at an owner-only billing route. The added test is included in both exact canonical inventories.

Independent review confirms the direct authentication and role route checks are meaningful. The test suite does not establish native browser back/forward controls, direct refresh/Hostinger SPA fallback, every public booking route, every private identifier route, responsive navigation at browser widths, or authenticated end-to-end behavior. The test harness mocks the workspace provider and app shell. Those cases remain targeted owner/browser acceptance requirements; no authenticated browser session was available locally. No production router source was changed.

## Wave 1 exact-candidate certification

- Final candidate: `b111b7b1a5230f7c7219eebb3d966f2d11191858` on `codex/dependency-security-wave1`.
- Preserved ancestor: `476f6e1ab2cd1bfd436d03b000722ce2993398fa`.
- Git tree: `dc1e13e59c1798ec565b5c63c6666aa1d8832c6f`; candidate publication is non-force and remote readback matched the full SHA.
- GitHub Verify run **51185958106**: completed `success` on the exact candidate SHA; all certification jobs passed.
- Canonical suite and inventory: **305/305 files, 6,242/6,242 tests**, six of six shards reconciled; zero failed, pending, or todo.
- Native PostgreSQL: **9/9 files, 75/75 tests**, on an isolated local PostgreSQL 17.12 cluster; the suite exercised the 218-migration candidate chain.
- TypeScript, lint, formatting, whitespace, migration replay and inventory certification: PASS. Lint reported 0 errors and 17 warnings.
- Guarded staging build: PASS, 222 files, content SHA-256 `384c06cdd6dcbfe9ae8232065e04d8ea8bc841005c42f25d8cfa020bf3534714`, project `yeklucfthspvejlkffln`.
- Existing two pending migration Git-blob SHA-256 values are unchanged:
  1. `20270101100000_wave1_deposit_integrity.sql` — `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`.
  2. `20270102100000_wave1_nested_derived_guard.sql` — `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1`.
- No frontend, database, migration, Edge Function, or hosted configuration changes were made by the dependency candidate apart from the additional routing test and inventory metadata.

## Wave 2 exact-candidate integration and certification

- Final candidate: `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57` on `codex/dependency-security-wave2`.
- Exact parents: preceding integrated candidate `d6a251e09d6b8294b81509024e9f7e480cbb0fef` and final hardened Wave 1 `b111b7b1a5230f7c7219eebb3d966f2d11191858`; the ancestry includes preserved Wave 2 `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`.
- Git tree: `80d770834987835fa65b7599f82e7aca26af6154`; non-force candidate branch readback matched the full SHA.
- Independent integration review: PASS. Relative to the preserved certified Wave 2 source, the integration delta is the dependency manifests/lock, canonical inventory and one routing regression file; no runtime, Edge Function, config or unrelated feature changes.
- Migration inventory: **229**. Every migration blob is identical to the preserved Wave 2 candidate; dependency remediation adds or modifies no migration. The two Wave 1 blob hashes above remain exact; the 11 approved Wave 2 migrations are preserved.
- GitHub Verify run **51186159954**: completed `success` on the exact candidate SHA; all certification jobs passed.
- Canonical suite and inventory: **312/312 files, 6,296/6,296 tests**, six of six shards reconciled; zero failed, pending, or todo. The prior Wave 2 candidate had 311 files/6,291 tests; the hardened Wave 1 ancestry contributes one file/five route tests.
- Native PostgreSQL: **11/11 files, 86/86 tests**, including complete disposable replay of the 229-migration chain.
- TypeScript, ESLint, formatting, workflow whitespace checks and exact inventory reconciliation: PASS. ESLint reported 0 errors and 17 warnings.
- Guarded staging build: PASS, 226 files, content SHA-256 `cb8c89df5d21838fd078439d519c6e5415e234196b787d249f7777dfcb4de46e`, project `yeklucfthspvejlkffln`.
- Independent dependency review: PASS for manifest/lock coherence, npm audit, peer ranges, registry/integrity and install-script review. The Node >=22.18 qualification remains as above.

The owner-approved Wave 2 commercial packages, E5 table classification and Expenses improvements remain in the candidate. Certification does not authorize deployment, account closure, purge or hosted mutations.

## Security monitoring recommendation

Read-only GitHub repository API inspection returned `dependabot_security_updates.status = disabled`, `automated-security-fixes.enabled = false`, no `.github/dependabot.yml`, and a 404 from the vulnerability-alert endpoint. Repository security settings were not changed. Recommend the repository owner enable the dependency graph/Dependabot alerts and add a reviewed Dependabot update schedule for npm, with security updates and grouping policy chosen by the owner. This is monitoring advice, not proof that current advisories will remain absent.

## Fresh Wave 1 release authorization packet

The exact candidate is now technically certified, but a fresh staging release window must be separately authorized. The old source authorization does not transfer. The current remote `staging` Git ref was read-only checked and remains `2c4def5666582f2edd61794f0aa58e9091ddb796`. No Supabase settings, database, Stripe endpoint, hosted records or staging branch were changed.

Before requesting execution authorization, close or explicitly assess these gates in a fresh release preflight:

1. Obtain and reconcile the itemized Hostinger 37-vulnerability report. Confirm the Hostinger Node minor is `>=22.18` or certify a compatible lock resolution.
2. Reconfirm exact staging project, live ledger at 216, exactly the two named pending migrations and their unchanged Git-blob checksums.
3. Reconfirm suitable completed backup and owner recovery readiness, with the previously recorded limitations; do not treat a separate-project DB restore as a full application-environment recovery.
4. Reconfirm continuous containment for direct database/service-role writers, Edge Function writers, scheduled jobs, external integrations and competing deployments. A single activity snapshot is insufficient. Invocation-log unavailability remains a disclosed limitation.
5. Reconfirm Stripe sandbox endpoint/retry state and whether temporary endpoint isolation is required; no event replay.
6. Reconfirm Hostinger staging branch/deployment/recovery controls and current Data API/Auth/private-schema settings.
7. Only after the above and explicit fresh owner authorization: isolate the approved staging write paths, perform a fresh drain over 400 seconds with interval activity checks, apply only the two authorized migrations, verify schema/security, non-force promote `b111b7b1a5230f7c7219eebb3d966f2d11191858`, verify hosted assets, and restore controls.

**Proposed fresh Wave 1 release target:** `b111b7b1a5230f7c7219eebb3d966f2d11191858`, Verify `51185958106`, 222-file artifact `384c06...4714`, 218 migrations with exactly the two listed hashes. The target is **not deployed or owner accepted**. Wave 1 remains blocked before isolation until material Hostinger/recovery/writer gates are evidenced and a new exact-source release window is explicitly authorized.

## Evidence files

Restricted downloaded CI and npm audit evidence is outside Git under `E:\\pevvy-evidence\\20261222_DEPENDENCY_SECURITY\\`. Final run directories are `github-verify-51185958106` and `github-verify-51186159954`; candidate audit and resolved-tree files are under `wave1-final` and `wave2-candidate`. Complete migration blob manifests are `wave1-final-migrations.sha256` and `wave2-final-migrations.sha256`. `SHA256SUMS.txt` contains SHA-256 checksums for 35 evidence files; its own SHA-256 is `E57D96F36EE0E00641BFC65EFDEC003D451B8A22C498E5AB864F6AC4DA4E1291`.


## 22 December 2026 | Itemized security decision superseding earlier release instructions

**Both waves blocked before isolation.** The [37-row review](PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) supersedes requests for the itemized list and any inference of security clearance from npm. The owner supplied every item. Both certified locks retain jsdom → undici 7.30.1 with 19 affected rows including eight high. Seventeen rows are fixed and one Go advisory is inapplicable to the npm JavaScript path. The prior release targets remain preserved for evidence. No successor is approved yet.

Request owner approval for the compatible Undici lock correction on separate successors and full recertification before requesting release authority. Confirm Hostinger build and bundled runtime versions, patch status, scan paths and revision. Refresh recovery, external schedules, writer containment and Stripe state during the actual window. No general release clearance, automatic patch or isolation now. Wave 1 acceptance must precede separate Wave 2 authorization. Payments and new product work stay deferred.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.
