# PEVVY — MP-026 Targeted Staging Release Blocker Resolution

**Execution date:** 2026-12-10  
**Workstream:** Core Product  
**Authorized worktree:** `E:\pevvy-master-integration`  
**Branch:** `integration/master-roadmap`  
**Approved staging project:** `yeklucfthspvejlkffln`  
**Result:** **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**

## 1. Executive result

The MP-026 authoritative settlement implementation is correct in the local candidate and already has regression coverage for the overpaid replacement-invoice shape. It distinguishes:

- rental-level receipts: `$240.00`;
- document-level settlement attributable to `INV-00029`: `$100.00`;
- document outstanding: `$0.00`;
- document status: `Paid`; and
- rental/customer-level excess: `$140.00`.

This is not an arbitrary PDF display cap. The authoritative projection supplies document settlement, and the PDF adapter uses that document-level value. The existing staging data still shows the pre-migration `$240.00` document settlement because migration `20261206100400_mp026_authoritative_invoice_settlement.sql` has not been applied to staging. No staging record was changed.

At the earlier Final Staging checkpoint, no migration, push, deployment, Edge Function deployment, Marketing change, production access, or WP8 activity had occurred. The later Final Controlled migration state is recorded below.

## Final release-gate verification update — 2026-12-10

The independent PostgreSQL gate is now **PASS**. Docker Desktop Linux was healthy (`29.10.1`, `docker-desktop`), and the established disposable harness completed with 1/1 test file and 3/3 tests passed in 83.13 seconds. A separate disposable PostgreSQL probe completed with 1/1 test and verified the overpaid replacement-invoice shape against the replayed authoritative migration chain: rental receipt `24,000`, document settlement `10,000`, outstanding `0`, and settlement `paid`.

The four missing Edge Functions are covered by the owner-approved MP-026 staging exception. They remain separate unresolved platform-parity obligations and were not deployed.

Core Product has exclusive staging release priority under this directive. The Marketing staging promotion hold is explicitly recorded in the Final Release directive and the Marketing preflight/deployment reports; remote staging remains at the expected baseline and no concurrent migration, frontend deployment or Edge Function deployment was observed. The Marketing worktree remains preserved and untouched.

The earlier release state was **BLOCKED** by staging access/indexing protection evidence, the pending shared-staging migration, manual PDF visual acceptance, and separate controlled staging deployment authorization. Hostinger provenance, build and rollback evidence were resolved. This report does not grant owner acceptance or production authorization.

## 2. Overpaid replacement-invoice attribution

### Local source evidence

The authoritative migration is:

`E:\pevvy-master-integration\supabase\migrations\20261206100400_mp026_authoritative_invoice_settlement.sql`

The projection preserves `rental_paid_minor` as the rental receipt total and computes rental-payment document settlement as:

```sql
least(s.rental_paid_minor, greatest(s.total_minor - s.credited_minor, 0::bigint))
```

The same migration documents that `settled_minor` is capped at the net collectible document obligation while rental receipts remain visible separately.

The PDF data adapter is:

`E:\pevvy-master-integration\src\features\invoices\download.ts`

It passes `ledger.settled_minor` as `paidMinor`; it does not derive PDF payment presentation from the full rental receipt.

### Regression evidence

Existing coverage is present in:

- `E:\pevvy-master-integration\supabase\tests\invoice-ledger.test.ts` — overpayment regression asserts rental receipt `24,000`, document settlement `10,000`, outstanding `0`, and status `paid`.
- `E:\pevvy-master-integration\src\features\invoices\download.test.ts` — synthetic `INV-00029` replacement-invoice fixture carries `rental_paid_minor: 24,000`, `settled_minor: 10,000`, outstanding `0`, and `paid` status.
- `E:\pevvy-master-integration\supabase\tests\payment-reconciliation.test.ts` — document-level detail and allocation semantics remain covered.

The previously completed local evidence remains valid: the focused invoice/PDF suites passed, the affected suites passed, and the canonical regression/build evidence was not repeated because no source change was made during this targeted run.

### Staging read-only evidence

Approved staging was queried read-only. For `RNT-2026-00019` / `INV-00029`, before the corrective migration, staging reported:

| Field | Observed pre-migration value | Required post-migration value |
|---|---:|---:|
| Invoice total | `$100.00` | `$100.00` |
| Rental payment total | `$240.00` | `$240.00` |
| Document settlement | `$240.00` | `$100.00` |
| Outstanding | `$0.00` | `$0.00` |
| Status | `Paid` | `Paid` |
| Rental/customer excess | `$140.00` | `$140.00` |

This confirms the previously observed PDF presentation was a pre-migration projection result, not evidence that the local authoritative implementation is wrong. The staging migration is pending and must not be applied under this targeted instruction.

**Attribution result: PASS locally; BLOCKED for staging confirmation.** The replacement invoice will not misleadingly represent the entire `$240.00` rental payment once the authorized projection migration is applied and verified. No display cap was introduced.

## 3. Representative PDF evidence

The following synthetic PDFs remain available and contain no real customer personal information:

- [MP026 invoice header PDF](E:/pevvy-master-integration/.qa-scratch/MP026-invoice-header.pdf)
- [MP026 credit note header PDF](E:/pevvy-master-integration/.qa-scratch/MP026-credit-note-header.pdf)
- [MP026 overpaid replacement invoice PDF](E:/pevvy-master-integration/.qa-scratch/MP026-overpaid-replacement-invoice.pdf)

Exact absolute paths:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice.pdf
```

These files were generated and retained for owner review. Rasterized visual inspection was not performed; therefore no visual acceptance PASS is claimed.

## 4. Blocker matrix

| Gate | Current evidence | Status | Required owner action |
|---|---|---|---|
| Authoritative staging migration | Local `20261206100400` is the only pending linked migration; remote staging ends at `20261206100300`. Dry-run listed only this migration. | **BLOCKED** | Authorize and apply the exact migration after the release-control gates are cleared, then capture migration-list evidence. |
| Independent real PostgreSQL validation | Docker Desktop Linux `29.10.1` / `docker-desktop` healthy. Established harness: 1 file / 3 tests passed in 83.13s. Separate overpaid attribution probe: 1 file / 1 test passed in 86.08s. Disposable PostgreSQL only; shared staging and production were not accessed. | **PASS** | Preserve the command output as evidence. No further broad regression is required. |
| Candidate provenance | Final Staging source candidate is `80f76d3459a15c54e8dad8f9faa50021ecd30652`, descended from `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`. The live HEAD is one or more documentation-only commits beyond the source candidate. | **PASS** | Release only the explicitly selected application candidate; do not infer the release SHA from the documentation HEAD. |
| Remote staging identity | `origin/staging` and the live remote staging ref both resolve to `6c38af14e5789bb57b8fcbe0c4dae0950397048b`. | **PASS** | Preserve this baseline evidence until an authorized promotion occurs. |
| Exclusive release control | Final Release directive records Core Product exclusive staging priority and suspends Marketing promotion. Marketing preflight/deployment reports record no promotion/Hostinger action; remote staging remains at baseline; no concurrent release process was observed. Marketing worktree remains preserved and untouched. | **PASS for MP-026 scope** | Keep Marketing promotion suspended until separate owner authorization. This is not a full Marketing release certification. |
| Hostinger deployment provenance | Owner dashboard evidence identifies deployment `01a2540b-e847-73f1-855b-3e68327d9218`, current revision `6c38af14e5789bb57b8fcbe0c4dae0950397048b`, repository, branch and completed status. | **PASS** | Preserve the evidence; no Hostinger change is required for provenance. |
| Hostinger build provenance | Owner evidence confirms Vite, Node 22.x, `npm install`, `npm run build`, guarded `node scripts/build-staging.mjs`, and `dist-staging`. | **PASS** | Preserve the evidence. |
| Hostinger rollback | Owner confirmed instant rollback target selection, explicit confirmation and CDN clearing; no rollback was executed. | **PASS** | Preserve the prior deployment target; do not execute rollback under this instruction. |
| Staging access/indexing protection | Fresh root is `index, follow`, has no `X-Robots-Tag`, and `robots.txt` permits `User-agent: *`. | **BLOCKED** | Apply a staging-only noindex response policy or obtain separate authorization for the proposed staging build fallback. Do not change Hostinger configuration under this instruction. |
| Edge Function parity | Remote inventory has six ACTIVE functions. Four local functions are absent remotely and are unrelated to MP-026. | **EXCEPTION ACCEPTED FOR MP-026** | Record the four functions as separate unresolved platform-parity obligations. Do not deploy them as part of MP-026. |
| Dependency security | Full audit: 10 moderate / 1 high / 1 critical; production scope: 1 moderate / 1 high. Dev-only critical is `cross-spawn`; runtime findings are React Router packages. | **OPEN SECURITY DEBT** | Do not run automatic fixes under MP-026. Review/remediate React Router before production certification; no MP-026-specific financial exposure was established. |
| Current frontend rollback compatibility | Baseline `6c38af14` API contract already consumes the existing ledger fields/RPC; migration preserves columns, types and authorization boundaries. | **PASS** | Keep the selected final candidate distinct from the current hosted revision. |
| Corrected PDF evidence | Two corrected synthetic PDFs generated and text-asserted through the production adapter. | **PASS — visual review OPEN** | Owner visually inspect the two files. |
| Authenticated tenant/currency evidence | Read-only staging PostgreSQL checks passed through a direct `postgres` connection; authenticated cross-tenant behavior and multi-currency isolation were not proven. | **OPEN** | After authorized migration, run the established authenticated tenant and currency checks with an authorized non-service role and synthetic fixtures only. |

## 5. Missing Edge Functions

Current local inventory contains ten function directories; current remote staging inventory contains six ACTIVE functions: `public-booking`, `billing-webhook`, `customer-messages`, `pricing`, `team-invitations`, and `billing`. The four local-only functions are:

| Function/path | Purpose and dependencies | MP-026 relevance | Classification |
|---|---|---|---|
| `supabase/functions/account-closure/index.ts` | Scheduled/runner account-closure processing. Uses `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ACCOUNT_CLOSURE_RUNNER_SECRET`; executes account-closure database work. | Not invoked by invoice ledger, invoice PDF, replacement invoice, payment allocation, or customer-credit projection. | Pre-existing staging parity gap; separate account-closure workstream. |
| `supabase/functions/account-closure-notice/index.ts` | Account-closure notice/drain flow. Uses Supabase URL/anonymous/service credentials, `ACCOUNT_CLOSURE_RUNNER_SECRET`, and team email provider configuration (`TEAM_EMAIL_PROVIDER`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM`, `CLOSURE_OPERATOR_EMAIL`, `TEAM_APP_URL`). | Not invoked by MP-026 financial/PDF path. | Pre-existing staging parity gap; separate account-closure/email workstream. |
| `supabase/functions/gps-provider/index.ts` | Authenticated GPS provider connect, sync, history and disconnect boundary. Uses Supabase URL/anonymous/service credentials, provider connection RPCs, and provider credentials stored by the GPS subsystem. | No dependency on invoice settlement, replacement invoice, PDF data adapter, or customer credit semantics. | Pre-existing staging parity gap; separate fleet/GPS workstream. |
| `supabase/functions/mfa-reset/index.ts` | Authenticated MFA recovery/reset flow. Uses Supabase URL/anonymous/service credentials, recovery-code RPCs, and Supabase Auth admin MFA factor operations. | No dependency on MP-026 settlement or PDF generation. | Pre-existing staging parity gap; separate identity/security workstream. |

Historical roadmap evidence records these four as pre-existing undeployed functions. The current remote inventory confirms they remain absent. They are not an MP-026 implementation defect, but the parity gate cannot be called clear without owner authorization or scope waiver.

## 6. PostgreSQL validation status

### Passed

- Local PGlite MP-026 validation: 3 files / 43 tests passed.
- Migration-chain parity and ordering checks passed.
- `npm run setup:check` passed in the authorized integration worktree.
- Linked migration list confirms the exact MP-026 migration is the only local migration pending on approved staging.
- `npx supabase db push --linked --dry-run` was read-only and listed only `20261206100400_mp026_authoritative_invoice_settlement.sql`.

### Completed

Docker Desktop Linux was available and healthy. In `E:\pevvy-master-integration`, the established command completed successfully:

```powershell
npx vitest run --config concurrency/vitest.config.ts concurrency/mp026-invoice-lifecycle.concurrency.test.ts
```

Result: **1 test file passed / 3 tests passed / 83.13 seconds**. The disposable PostgreSQL harness replayed the migration chain and verified independent-session credit/Void concurrency behavior.

A separate temporary disposable PostgreSQL probe completed successfully with **1 test file / 1 test / 86.08 seconds** for the overpaid replacement-invoice attribution shape. It verified `rental_paid_minor = 24,000`, `settled_minor = 10,000`, `outstanding_minor = 0`, and `settlement = paid`. The temporary probe was removed after execution; no candidate source or migration file remains changed.

No shared staging or production write was used. The real-PostgreSQL gate is closed; no further broad regression is required under this directive.

## 7. Hostinger owner evidence navigation

The owner should collect evidence without changing configuration:

1. hPanel → **Websites** → the staging site → **Manage**.
2. **Advanced** → **Git**, **Deployment**, or **Auto Deploy**: capture source repository, configured branch, latest deployment/run ID, timestamp, status and deployed Git SHA.
3. Open the deployment/build settings: capture Node version, install/build commands, output directory, and only environment-variable names.
4. Open deployment history: identify the prior known-good deployment and record its ID/SHA and the documented rollback/restore action.
5. Open access/security and domain settings: capture password/HTTP access protection, redirects, root response headers/HTML and `robots.txt` evidence demonstrating staging containment.

Do not trigger a deployment, rollback, configuration change or production action as part of this evidence collection.

## 8. Integrity and boundaries

- Original application candidate preserved as an ancestor: `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`.
- Final Staging source candidate: `80f76d3459a15c54e8dad8f9faa50021ecd30652`.
- Current integration HEAD is documentation-only beyond the source candidate; consult live Git state for its exact hash.
- Current remote staging SHA: `6c38af14e5789bb57b8fcbe0c4dae0950397048b`.
- Candidate relation to staging: fast-forward descendant, 5 commits ahead and 0 behind.
- Source candidate relation to staging: 7 commits ahead and 0 behind; later commits are documentation-only relative to the source candidate.
- Guarded staging artifact evidence: 208 files, content SHA `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`.
- No historical financial records, payments, allocations or customer-credit records were mutated by the migration.
- No Marketing file or worktree was modified.
- No frontend push/deployment, Edge Function deployment, Hostinger configuration change, production access or WP8 activity occurred.

The final documentation commit is complete and the worktree is clean. Source and migration files remain unchanged after the authorized correction commit.

## 9. Required owner decision / stop state

**BLOCKED. Stop and await separate owner direction.**

The next authorized sequence is: obtain Hostinger provenance/access evidence and manual owner visual inspection, then separately authorize the controlled staging migration and deployment. Manual visual acceptance is not claimed complete here.

The Docker, release-control and Hostinger provenance portions of that sequence are now complete. The remaining required actions are staging indexing protection, manual visual inspection and separate controlled staging deployment authorization. The migration remains unapplied.

## Final2 readiness consolidation — 2026-12-10

### Hostinger evidence: resolved

Owner dashboard evidence confirms the current staging deployment:

- Host: `quantum-lavenderblush-buffalo-97.hostingersite.com`
- Repository: `wiredmediadigital/atlas-car-rental-saas`
- Branch: `staging`
- Current revision: `6c38af14e5789bb57b8fcbe0c4dae0950397048b`
- Deployment version: `01a2540b-e847-73f1-855b-3e68327d9218`
- Status: Completed / Current
- Automatic deployment: enabled
- Node: 22.x; framework: Vite; install: `npm install`; build: `npm run build`; output: `dist-staging`
- Instant rollback target selection and CDN-clearing behavior were confirmed; no rollback was executed.

Hostinger configuration was not changed.

### Staging indexing assessment

Fresh read-only HTTP evidence remains insufficient for staging containment:

- `/`: HTTP 200; HTML meta robots is `index, follow`.
- `/`: no `X-Robots-Tag` header.
- `/robots.txt`: Googlebot is disallowed, but `User-agent: *` is allowed.
- The public staging host serves the SPA shell; robots/noindex controls do not provide authentication or confidentiality.

The smallest reliable staging-only correction is a Hostinger response policy for this staging host: `X-Robots-Tag: noindex, nofollow, noarchive` on all staging responses, plus a wildcard-disallow staging `robots.txt`. This must be paired with actual access protection if confidentiality is required. Hostinger configuration was not changed.

At the Final2 snapshot, the application fallback was not yet implemented. Final Staging subsequently implemented the guarded `scripts/build-staging.mjs` fallback and validated the generated `dist-staging` artifact; production SEO files and production builds remain unchanged. Hosted verification is still required after separately authorized deployment.

### Dependency security assessment

Read-only `npm audit` results for the validated lockfile:

| Inventory | Findings | Relevant packages | Release assessment |
|---|---:|---|---|
| Full tree (`npm audit --json`) | 10 moderate, 1 high, 1 critical | `cross-spawn@7.0.6` critical, transitive development-only; `react-router@7.18.2` high, transitive runtime; `react-router-dom@7.18.2` moderate, direct runtime; remaining findings are development tooling/transitives | No MP-026 financial or migration defect established. Keep as separate security remediation; production security certification remains open. |
| Production scope (`npm audit --omit=dev --json`) | 1 moderate, 1 high | `react-router-dom` direct and `react-router` transitive | Not a hard MP-026 staging blocker under the current exposure assessment, but the high runtime advisory requires remediation review before production release. |

The Hostinger dashboard's 10-moderate/1-high/1-critical and 27-finding counts are not treated as the same inventory. The local lockfile shows `cross-spawn` and `minimatch` as development-only, while the runtime audit reaches the React Router packages. The application uses `BrowserRouter`; no SSR/static router or `redirect()` call was identified, and navigation targets are internal application paths. No advisory was proven reachable through the MP-026 invoice/PDF path. No `npm audit fix`, dependency upgrade or lockfile change was performed.

### Rollback compatibility

**PASS for data-contract compatibility.** The current deployed frontend revision `6c38af14` already queries `invoice_ledger` fields including `settled_minor` and `outstanding_minor` and calls `rental_invoice_detail`. The candidate-to-baseline diff contains no invoice API or database-type contract change; the changed invoice files are presentation/PDF implementation and tests. The corrective migration preserves the existing view columns/types, keeps `security_invoker = true`, grants the view only to `authenticated`, preserves RPC authorization boundaries, and changes only projection semantics. It does not rewrite historical payments, allocations, rentals or customer-credit records.

The current hosted revision is therefore compatible with the corrected views, but it is not the selected final application release candidate; the selected Final Staging source candidate is `80f76d3459a15c54e8dad8f9faa50021ecd30652`.

### Corrected PDF evidence

Generated through the existing production PDF adapter using synthetic fixtures and text assertions:

- `E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf` — invoice `INV-00029`, rental `RNT-2026-00019`, document paid `$100.00`, amount due `$0.00`, with the rental-level `$240.00` and `$140.00` excess preserved in the authoritative evidence rather than manually substituted into the document settlement.
- `E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-corrected.pdf` — original figures preserved with `VOID` and `Voided` presentation.

Evidence generation passed 1 file / 1 test. No real customer information was used. Rasterized visual inspection remains the owner's gate and is not claimed complete.

### Final2 decision

**PARTIAL / BLOCKED.** Technical readiness and rollback compatibility are established, but the candidate is **not yet ready for controlled staging migration and frontend deployment** because staging indexing protection remains unresolved, the migration is unapplied, visual PDF acceptance is open, and separate controlled deployment authorization has not been granted. Dependency advisories are separate security debt; the runtime React Router advisory must be reviewed before production certification.

## Final Staging closure — 2026-12-10

The two authorized Final Staging corrections are complete and validated locally.

### Staging-only indexing artifact

`E:\pevvy-master-integration\scripts\build-staging.mjs` now applies the policy through the existing guarded staging build only. `E:\pevvy-master-integration\scripts\staging-build-guard.mjs` asserts that the generated artifact contains:

```html
<meta name="robots" content="noindex, nofollow, noarchive">
```

and the staging `robots.txt` is:

```text
User-agent: *
Allow: /
```

The guard rejects missing or conflicting `index`/`follow` directives and rejects an invalid robots file. Production `public/robots.txt` was not changed; the isolation regression passed. The guarded build passed with **208 files**, content SHA-256 `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`, and project `yeklucfthspvejlkffln`.

The currently hosted staging revision remains the pre-correction `6c38af14e5789bb57b8fcbe0c4dae0950397048b` and was not redeployed. Therefore hosted indexing protection remains pending deployment verification; the local candidate artifact itself is protected.

### Voided invoice PDF presentation

`E:\pevvy-master-integration\src\features\invoices\invoice-document.tsx` now preserves the historical figures and renders a voided document as `VOID` / `Voided` with `Not payable` and an em dash instead of a misleading collectible `Amount due` value. The authoritative settlement path remains unchanged: invoice PDF data continues to consume document-level `settled_minor`, not the full rental receipt.

Fresh synthetic evidence was generated through the production PDF adapter and text-asserted:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-final-staging.pdf
```

SHA-256: `5CA8DD179DCE5BD0B37D242A6DA8656599834DB338DC6726CD424DFA350899B1`.
The evidence contains no real customer information. Rasterized visual inspection was not performed; owner visual acceptance remains open.

### Final local validation and integrity

- Staging guard tests: **4/4 passed**.
- Focused invoice/PDF suite: **75/75 passed** serially; PDF node suite **22/22 passed**.
- Canonical regression: **263/263 files and 5,490/5,490 tests passed**. The test-baseline guard was updated for the intentional +1 regression and then passed: all 263 files ran and the 5,490-test baseline was accounted for.
- TypeScript: PASS.
- ESLint: PASS, 0 errors and 14 existing warnings.
- Changed-file Prettier check and `git diff --check`: PASS.
- Application candidate commit: `80f76d3459a15c54e8dad8f9faa50021ecd30652`.
- Candidate is descended from the previously validated `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`; `origin/staging` remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`; relation is 7 ahead / 0 behind.

No migration, staging push, frontend deployment, Edge Function deployment, Hostinger configuration change, production action, Marketing action, or WP8 activity occurred. The migration and hosted verification remain separate authorization gates.

**Final Staging result: PASS for local implementation and validation. This was superseded by the Final Controlled checkpoint below.**

## Final Staging4 independent review notes — 2026-12-10

Two pre-existing scope conditions were independently identified and confirmed unchanged between the original candidate and the Final Staging source candidate:

- Both `npm run build` and `npm run build:staging` already point to `scripts/build-staging.mjs`. No package, README, production `index.html`, production `public/robots.txt`, sitemap, or Hostinger configuration change was made. The guarded staging artifact is correct; any production-build workflow distinction requires separate owner authorization and must not be inferred from this MP-026 staging candidate.
- The exact overpaid replacement PDF path has authoritative adapter/fixture coverage and previously reviewed corrected synthetic PDF evidence. A fresh byte-level PDF test for that exact overpaid replacement fixture was not added under this presentation-only directive. Adding that broader regression is a separate optional quality follow-up; it is not a financial-semantics defect.

The review also confirmed that route metadata does not add competing robots tags, the current download path passes `isVoid` and `statusLabel` consistently, and the existing staging artifact assertions reject conflicting directives. These conditions do not authorize production SEO changes or Hostinger changes.

**Final Staging4 handoff classification: PARTIAL for release governance, PASS for the authorized local corrections.** The source candidate is suitable for a separately authorized controlled staging migration/frontend deployment workflow, subject to hosted post-deployment indexing verification, owner visual acceptance, and the documented pre-existing build-contract assumption. Formal owner acceptance remains unclaimed.

## Final Controlled staging checkpoint — 2026-12-10

### Preflight

Mandatory preflight passed:

- Registered worktrees were inspected; the active worktree is `E:\pevvy-master-integration` on `integration/master-roadmap`.
- Source candidate `80f76d3459a15c54e8dad8f9faa50021ecd30652` is clean, descended from the original `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`, and eligible for non-force fast-forward promotion from staging baseline `6c38af14e5789bb57b8fcbe0c4dae0950397048b`.
- The latest documentation commits remain distinct from the source candidate and contain only report/checkpoint changes.
- Supabase CLI confirmed the linked target is the approved `Pevvy-Staging` project `yeklucfthspvejlkffln`.
- Before execution, migration history and dry-run showed exactly one pending migration: `20261206100400_mp026_authoritative_invoice_settlement.sql`.
- Core Product exclusive staging control and the Marketing HOLD were preserved. Hostinger automatic deployment remains the established mechanism; recovery revision `6c38af14` and deployment evidence `01a2540b-e847-73f1-855b-3e68327d9218` remain recorded.

### Migration and post-migration verification

The authorized migration applied successfully with exit 0. Post-migration history shows the local and remote migration chains agree through `20261206100400`; a new dry-run reports `upToDate=true` and no pending migrations. No migration-history repair or unrelated migration was used.

Read-only post-migration ledger evidence:

| Reference | Total | Rental receipt | Document settled | Outstanding | Status |
|---|---:|---:|---:|---:|---|
| `RNT-2026-00019` / `INV-00029` | $100.00 | $240.00 | $100.00 | $0.00 | Paid |
| `RNT-2026-00018` / `INV-00025` | $660.00 | $528.00 | $528.00 | $132.00 | Part paid |

The authoritative `invoice_ledger` and `rental_invoice_detail` contract checks passed: expected columns/types remain present, `security_invoker=true`, anonymous SELECT is denied, authenticated SELECT is granted, anonymous RPC execution is denied, and authenticated RPC execution is granted. The migration is projection/function DDL only; no payment, allocation, rental or customer-credit records were rewritten.

### Authenticated verification gate

The established real-identity staging harness passed **11/11** checks, including AAL2, anonymous denial, primary-tenant scoping, cross-tenant denial and refused writes. However, the required target-record authenticated probe could not proceed: the available non-service QA owner identity could not read `INV-00029` in the existing target tenant. The privileged PostgreSQL result cannot substitute for authenticated tenant/currency evidence, so the target-record financial/currency gate is **BLOCKED**, not claimed PASS.

### Release stop state

Because the mandatory authenticated target-tenant verification failed to establish the required identity scope, the exact application candidate was **not promoted**, `origin/staging` remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`, and Hostinger did not deploy a new frontend revision. No rollback was executed. The next action requires an authorized non-service identity for the target tenant or an explicitly authorized synthetic target-tenant fixture, followed by the same read-only verification.

**Final Controlled result: BLOCKED before frontend promotion.** Migration state: applied successfully. Frontend deployment state: not executed. Formal MP-026 owner acceptance and production authorization remain unclaimed.

## Authenticated continuation and hosted deployment — 2026-12-10

The owner supplied the required authenticated staging evidence through the existing Pevvy QA Tenant A account. Both reference checks are **PASS** and used existing records only:

- `RNT-2026-00019` / `INV-00029`: rental payment `$240.00`; authoritative document settlement `$100.00`; outstanding `$0.00`; customer credit `$140.00`; invoice `Paid`; PDF paid `$100.00`; PDF due `$0.00`.
- `RNT-2026-00018` / `INV-00025`: rental total `$660.00`; payment and settlement `$528.00`; outstanding `$132.00`; invoice `Issued / Part paid`; PDF paid `$528.00`; PDF due `$132.00`.

The 11/11 authenticated security harness remains PASS. These owner-authenticated target-tenant results resolve the prior identity gate; no privileged SQL was substituted, no tenant membership was changed, and no currency or financial records were created.

Migration parity remains PASS: `20261206100400_mp026_authoritative_invoice_settlement.sql` is applied and linked dry-run reports `upToDate=true` with no pending migrations. The exact candidate `80f76d3459a15c54e8dad8f9faa50021ecd30652` was promoted non-force to `origin/staging`, which now points exactly to that SHA. Hostinger automatic deployment propagated afterward; the prior `6c38af14e5789bb57b8fcbe0c4dae0950397048b` commit remains an ancestor/recovery target.

Hosted verification is PASS for HTTP 200 on `/`, `/invoices`, `/customers`, and `/vehicles`; noindex metadata is present on all four; the hosted runtime contains the approved project ref `yeklucfthspvejlkffln` and no production project ref; the hosted manifest reports staging mode and 208 files. The hosted public manifest hash is `d7a5f4085994e8247be702f493557c25d65156a02a9b0a28c346811874df8146`, versus local guarded artifact `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`; the manifest exposes no Git SHA, so the environment-specific hash difference is retained as a provenance note. Hosted robots contains wildcard allow and an existing Googlebot disallow rule; no Hostinger configuration was changed.

**Historical prior result:** MP-026 frontend was deployed to staging and ready for final manual presentation acceptance. The current Final Presentation 4 result is recorded below; do not proceed to production, Marketing, Edge Functions, Hostinger configuration, or WP8.

## Final Presentation 4 local remediation — 2026-12-10

This directive authorized exactly three presentation corrections and no deployment. All three are complete:

1. **Discrepancy banner:** corrected to “Replacing it credits the remaining creditable amount and issues a new invoice for the current rental charges.” Existing discrepancy amounts, credit eligibility, replacement action and transaction behavior are unchanged.
2. **Invoice PDF summary:** existing snapshot lines are grouped by `is_taxable` for presentation only. Mixed or untaxed documents show `Taxable subtotal` and `Untaxed charges`; ordinary taxable documents retain `Subtotal`. The renderer continues to consume the snapshot total, tax, currency and existing paid/outstanding inputs; no tax or financial calculation was introduced.
3. **Cancellation fee dialog:** corrected to “The cancellation fee is charged to the customer's account. Any payment exceeding the fee remains as customer credit, which can be refunded or retained on account.” Existing fee input, validation, controls, authorization and cancellation workflow are unchanged.

The owner’s agency identity observation remains resolved as intended configuration behavior. No agency identity rendering or automatic deduplication change was made.

Targeted tests passed 72/72. Canonical regression passed 263/263 files and 5,493/5,493 tests; the +3 baseline growth is deliberate and accounted for. TypeScript PASS, ESLint PASS with 14 existing warnings, changed-file formatting PASS, Git whitespace PASS. Guarded staging build PASS: 208 files, project `yeklucfthspvejlkffln`, artifact SHA-256 `bb17b5490cd694f5ed356ce72b561efedd9cc891ccd3dad5d34a00a69f5c93d2`.

Synthetic evidence is preserved at `E:\pevvy-master-integration\.qa-scratch\MP026-final-presentation-*.pdf`. The six files contain synthetic identities only. No rasterized PDF visual inspection was possible because no PDF rendering utility was available; automated generation and text/regression validation must not be represented as visual acceptance.

The exact candidate `22bffd9f0442e710d432e3f114d71da941415266` was promoted non-force to `origin/staging`. Hostinger automatic deployment propagated. Hosted manifest evidence is staging mode, approved project `yeklucfthspvejlkffln`, 208 files, SHA-256 `8c71e37e873512d46b6db988f5e72ccccdcfbfa0328476c03fc5dff65573f2bb`; no production ref is present. Root and direct routes return HTTP 200 with staging noindex metadata. The deployed route bundle contains the corrected banner/dialog wording and the PDF bundle contains both new summary labels; the old wording is absent. Hostinger exposes no public deployment ID; deployment was observed at `Last-Modified: Fri, 11 Dec 2026 00:33:58 GMT`. Recovery target remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`; no rollback executed.

**Current result: PASS — deployed to staging and ready for final manual owner acceptance.** Stop here: do not deploy again, access production, modify Marketing, deploy Edge Functions, change Hostinger configuration, begin WP8, or formally close MP-026.

## Formal Owner 2 closure — 2026-12-11

The preceding handoff is historical. The owner has now completed final staging acceptance and formally classified MP-026 as **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS** on accepted application SHA `22bffd9f0442e710d432e3f114d71da941415266`.

The outstanding overpaid replacement invoice PDF attribution is **PASS**. For `RNT-2026-00019` / `INV-00029`, the authoritative `public.invoice_ledger` projection reports `$240.00` at rental level, `$100.00` settled on the replacement document, `$0.00` outstanding and `$140.00` customer credit. `src/features/invoices/download.ts` uses `settled_minor`, and the existing tests `supabase/tests/invoice-ledger.test.ts` and `src/features/invoices/download.test.ts` cover this distinction. No display cap was introduced and no records were mutated.

Final owner evidence is 7 tests: 6 PASS and 1 QUALIFIED PASS. The qualified item is credit note `CRN-00018`; future tax breakdown and document-compliance requirements remain deferred. Representative synthetic files are `E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf`, `E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf` and `E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf`.

Closure does not authorize production, Marketing promotion, WP8, Edge Function deployment, Hostinger configuration changes or further financial changes. React Router advisories, four undeployed Edge Functions, the build alias, hosted provenance limitations, optional exact PDF byte-level coverage, multi-currency/tenant-isolation qualifications, noindex versus access protection and production certification remain separate obligations. Deferred closure IDs are `MP026-DR-A` (Do Not Rent / eligibility architecture assessment), `MP026-DR-B` (configurable cancellation/no-show taxation) and `MP026-DR-C` (credit-note tax breakdown/document compliance).
