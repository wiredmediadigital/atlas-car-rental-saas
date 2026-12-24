# PEVVY — C1 Invoice Hardening Staging Release Report

## Current disposition — 2026-12-21

C1 is deployed at the certified source and operationally restored. The owner completed focused authenticated financial UAT on RNT-2026-00043, and the demonstrated scenario passed read-only backend reconciliation. C1 is **not formally owner-accepted or closed**: confirmed deposit-security defects remain open; owner PDF binary/rendered evidence remains qualified; the replacement warning has a confirmed mixed-basis presentation inconsistency; and the Stripe webhook finding is separate and high severity. The actor membership discrepancy previously stated in this report is superseded by the corrected read-only join in the dated reconciliation addendum and C1 final acceptance report.

**Report status:** PREFLIGHT COMPLETE — **MIGRATION NOT YET APPLIED**
**Current status (fresh checks 2026-12-21 03:08–03:10 UTC):** The owner has approved conditional C1 execution. Staging Data API is enabled and independently verified as public-only. The candidate and 215+1 migration inventory still match. **Recovery readiness is not yet established**; do not disable the Data API or apply the migration until the operator, suitability, separate-project restore availability and cost gate is supported. A read-only org-wide Supabase project metadata listing occurred during current checks; no production database/API request or mutation was made. See the disclosed scope note below.
**Execution date:** 2026-12-20
**Workstream / package:** Core Security Stabilization — C1
**Assigned agent:** Lead orchestrator
**Historical execution authority recorded at preparation:** Owner-approved C1 staging release, **Option (a) — full established isolation
runbook, no gate waiver granted**. The current conditional authorization is recorded below and in `Roadmap/Prompts/PEVVY_C1_FINAL_RELEASE_CLEARANCE_20261220.md`.
**Repository:** `wiredmediadigital/atlas-car-rental-saas`
**Worktree:** `E:\pevvy-followon` (release operations) · `E:\pevvy-master-integration` (documentation)
**Branch:** `integration/invoice-hardening`
**Starting SHA:** `2c4def5666582f2edd61794f0aa58e9091ddb796`
**Ending SHA:** unchanged — no repository change has been made
**Environment accessed:** staging `yeklucfthspvejlkffln` only. **Production
`ysnumxtzcgzyabrghxwq` was never contacted.**

---

## 1. Outcome so far

Every gate that can be satisfied without owner action **is satisfied**. Two owner-controlled gates
remain outstanding. **The migration has not been applied and will not be until they are confirmed.**

In the original release-preparation operation, no candidate file was changed, no migration was
applied, no Edge Function was deployed and no setting was modified. The later Codex continuation
added documentation-only reconciliation below; it did not change the certified candidate or commit
the documentation.

---

## 2. Candidate verification — re-derived, not inherited

| Item | Expected | Verified |
| --- | --- | --- |
| Candidate SHA | `2c4def5666582f2edd61794f0aa58e9091ddb796` | **Match** |
| CI run | `50575306232` | **Match** — headSha identical, conclusion `success` |
| Certification jobs | 11 of 11 | **11 of 11** |
| Migrations | 216 | **216** |
| Test files | 303 | **303** |
| Tests | 6,219 | **6,219** |
| Pending migration | `20261231100000_invoice_number_authorization.sql` | **Exactly one, matching** |
| Migration SHA-256 | — | `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782` |

**Source delta is exactly three files** — the migration, its regression test, and the canonical
baseline. **Zero** frontend changes. **Zero** Edge Function changes. **Zero** existing migrations
modified.

**Migration scope is three statements**: one `create or replace function app.assign_invoice_number`,
one `revoke`, one `grant`. No table DDL, no data migration, no view change, no index build, no
storage object. This scope statement is load-bearing for gate 6 below.

---

## 3. Isolation and release gate accounting

Twelve controls. **Seven satisfied · one not applicable with justification · two owner-controlled and
outstanding · two pending post-application.**

| # | Control | Status | Evidence or justification |
| --- | --- | --- | --- |
| 1 | Current completed backup and named recovery operator | **OWNER ACTION — OUTSTANDING** | Not verifiable through the CLI. The runbook records this as owner-attested throughout: PITR is off, storage objects are excluded from database backups, and no restore exercise has ever been performed. It must be attested, not assumed |
| 2 | Data API disablement | **OWNER ACTION — OUTSTANDING** | Dashboard-only control. Current Exposed schemas value to be recorded before disabling, so it can be restored verbatim |
| 3 | Signup and anonymous sign-in remain disabled | **SATISFIED** | Read live from `GET /auth/v1/settings`: `disable_signup: true`, `external.anonymous_users: false`, `mailer_autoconfirm: false`. Only `email` provider enabled |
| 4 | Staging scheduler and external writer isolation | **SATISFIED BY DESIGN** | The only scheduler in the repository is `.github/workflows/account-closure.yml`, cron `17 3 * * *`, and it targets **production**. `account-closure-staging.yml` carries **no schedule, deliberately** — `workflow_dispatch` only, with the file's own comment stating destructive scheduled staging processing is not authorized. **No scheduled writer targets staging** |
| 5 | Stripe webhook delivery and retry status | **SATISFIED** | `billing_webhook_events`: 8 rows, last received 2026-12-08 16:49:27 UTC, **0 unprocessed, 0 failed**. Subscription `active` with `current_period_end` 2027-01-08 15:48:49 UTC — **no event is due**, so there is no delivery queue or retry backlog to drain |
| 6 | Restrictive Storage write-freeze policies | **NOT APPLICABLE — justified** | The migration's entire scope is three statements against one function in the `app` schema. It touches no table, no row, no storage object and no storage policy. A storage write-freeze protects against concurrent object mutation during schema change; there is no schema change to any storage-backed object here. **Recorded as a documented non-applicability, not a waiver** |
| 7 | In-flight Edge Function drain | **SATISFIED, with a stated limitation** | `pg_stat_activity` shows the PostgREST role `authenticator` holding 2 connections, both **idle**, with no active query and no transaction. Database-side drain is confirmed. **Limitation:** Edge Function *invocation* logs are not retrievable under the current subscription, so Edge runtime drain cannot be independently confirmed — the runbook already records this exact limitation, and it is carried forward rather than resolved |
| 8 | Direct database and service-role writer isolation | **SATISFIED** | `pg_stat_activity`: no session in `idle in transaction`; no active session other than this assessment's own read-only query. No service-role writer active |
| 9 | Open transaction verification | **SATISFIED** | Longest transaction age is `None` for every idle session and `00:00:00` for the single active one. **Zero open transactions** |
| 10 | Exact candidate and migration checksum verification | **SATISFIED** | See §2. Candidate SHA, CI run, job count, inventories, source delta and migration SHA-256 all re-derived |
| 11 | Independent post-migration verification | **PENDING** | Executes after application — see §5 |
| 12 | Controlled restoration of temporarily modified settings | **PENDING** | Executes after application — see §6 |

### Additional verified security precondition

**The private `app` schema is not exposed in the deployed configuration.** Verified against the
running Data API, not the repository file:

    Content-Profile: app     ->  PGRST106  "Only the following schemas are exposed: public"
    Content-Profile: public  ->  42501     permission denied for function vehicle_count_of

**CORRECTION (2026-12-20, from owner dashboard evidence).** An earlier revision of this report
asserted that deployed and declared configuration match. **They do not, and the assertion was
wrong.** The dashboard shows the Exposed schemas selection as:

| Schema | Selected |
| --- | --- |
| `public` | **yes** |
| `graphql_public` | **no** |
| `app` | **no** |

`supabase/config.toml` declares `schemas = ["public", "graphql_public"]`. So the deployed
configuration is **`public` only** and the declared configuration names two schemas. This is
**configuration drift**, and it was concealed by the fact that the live PGRST106 message names only
the exposed schemas that matter to the question being asked.

The security conclusion is unchanged and if anything stronger: **`app` is not exposed, and the
deployed surface is narrower than the repository declares.**

**The restoration target is the actual pre-release configuration: `public` ONLY.**
`graphql_public` must **not** be enabled merely to match `config.toml`, and `app` must never be
exposed. Reconciling the two is a separate hardening decision, recorded in §11, not a release action.

No containment escalation is required and routine release execution may proceed.

### Other preflight gates, all satisfied

Project identity (linked ref = `.env.local` ref = `yeklucfthspvejlkffln`, TOTP recorded for that
ref) · staging migration history 215 applied / 1 pending / **0 mismatched** · the invoice migration
**not already applied** · fast-forward possible with **no force-push** · **no competing release** (no
CI run in progress) · function inventory recorded: 7 deployed, and **both account-closure functions
confirmed NOT deployed**.

---

## 3a. Post-disablement drain observation (control 7, completed)

Data API disablement was independently verified **before** the drain began, by non-mutating request:
the RPC that previously answered `42501 permission denied` answered `PGRST002 / HTTP 503` instead,
while `GET /auth/v1/settings` continued to answer `200` — Auth is a separate service and was
correctly left untouched.

| | |
| --- | --- |
| Drain start | **2026-12-20 15:34:41 UTC** |
| Drain end | **2026-12-20 15:41:52 UTC** |
| Observed duration | **431 seconds** (minimum required: >400) |

**Post-drain session state — zero open transactions:**

| Role | State | Longest transaction |
| --- | --- | --- |
| `authenticator` (PostgREST) | idle | none |
| `supabase_storage_admin` | idle | none |
| `postgres` | idle | none |
| `postgres` | active | 00:00:00 *(this assessment's own read-only query)* |
| `supabase_admin` | — | none |

`supabase_storage_admin` holds one **idle** connection with no transaction, so no storage write is in
flight. It did not appear in the pre-drain snapshot and is recorded here rather than omitted.

**Observability limitation, stated accurately and not resolved.** Database-side inactivity is
confirmed. **Edge Function runtime inactivity is NOT independently verified** — invocation logs are
unavailable under the current subscription. The drain period and the Data API disablement together
make in-flight Edge work very unlikely, but that is a reasoned expectation, not evidence. This
limitation is carried forward exactly as the runbook already records it, and must not be represented
as verified Edge runtime inactivity.

---

## 3b. Artifact equivalence — checksum reconciliation (completed)

Two previously reported checksums were reconciled. **They are different artifacts and there is no
discrepancy.** CI's own log line names its hash *"Ordered-name SHA-256"*.

| Value | Artifact | Verification |
| --- | --- | --- |
| `9d7e924c2bb0deaee12bfc54cfe78a4cef15f49e2a06348b2663c150625f6d20` | SHA-256 of the **ordered list of 216 migration file paths** | **Reproduced byte-for-byte** locally using CI's exact method: `git ls-files -- 'supabase/migrations/*.sql'` piped through `LC_ALL=C sort` and `sha256sum` |
| `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782` | SHA-256 of the **file bytes** of `20261231100000_invoice_number_authorization.sql` | Computed directly |
| `341202f6d55874582d6a14727d2e489dd3ea8d16` | **Git blob id** of that file at `2c4def5` | Resolved from the certified commit |

The working-tree file is **byte-identical to the certified blob** — `git diff` against `2c4def5`
reports no difference, and hashing the blob content yields `65903658…`, matching the working file
exactly. **No line-ending drift. Artifact equivalence established. No stop condition.**

---

## 4. Pre-release baseline and recovery position

Captured before any change, preserved outside Git at
`E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\` with a SHA-256 manifest:

| Artefact | SHA-256 |
| --- | --- |
| `pre-C1-schema.sql` (1,607,482 bytes · **1,330 grant lines**) | `a175d53fd7152bbe7d6db74e38410891dcf5b57e659ac45d7439f6fc2257eb75` |
| `C1-recovery-position.sql` | `7541ae824a0c9fd464809faf4351fe6f5ddb0daa4b694778ca45e3452663cfcc` |

The pre-release function body was confirmed to **lack** the authorization predicate — the vulnerable
definition is what is deployed today.

**Recovery is forward-only.** The pre-release definition is preserved for the record and is
explicitly marked *do not replay*: restoring it would reintroduce the only confirmed cross-tenant
write primitive in the product. A failed or regretted C1 is corrected by a new, later-dated
migration — never by restoring the vulnerable body, and never by migration-history repair.

There is no data to restore. The migration alters no row.

---

## 5. Post-application verification plan (not yet executed)

On application, to be verified and recorded as **actual** results:

- Migration history advances 215 → 216.
- The authorization predicate is present in the **deployed** function body.
- `SECURITY DEFINER` intact; `search_path` still pinned empty; owner unchanged.
- Grant ledger diffed against the 1,330-line baseline — **no privilege widening**, nothing to `anon`
  or `authenticated`.
- Anonymous execution still denied.
- The three legitimate callers — `rental_invoice_issue`, `rental_credit_note_issue`,
  `rental_credit_allocate` — still `SECURITY INVOKER`.
- `app` schema still unexposed.
- Function inventory unchanged at 7, with **no version change on any function**.
- Public booking still operational.

---

## 6. Restoration plan (not yet executed; corrected)

Owner re-enables the Data API and restores Exposed schemas to **`public` only**, matching the
recorded pre-release configuration. Keep `app` and `graphql_public` unexposed; keep signup and
anonymous sign-in disabled. The lead independently verifies public REST availability and expected
anonymous denial, `PGRST106` for both private profiles, Auth restrictions, and absence of release-only
controls. Do not enable `graphql_public` to match local `config.toml`.

---

## 7. Initial outstanding owner actions — historical, updated below

1. **Confirm recovery clearance** — a current completed physical backup exists, with a restore target
   and a named recovery operator.
2. **Record the current Exposed schemas value, then disable the staging Data API** and confirm it
   saved. Signup and anonymous sign-in remain disabled (both verified already off).

---

## 8. Deviations from the approved plan

None. Option (a) was selected by the owner and **no gate waiver was granted or taken**. Control 6 is
recorded as *not applicable* with a documented scope justification rather than waived.

## 9. Remaining risks

- Edge Function runtime drain is unverifiable under the current subscription (control 7 limitation).
- Backup and recovery readiness are owner-attested and have never been exercised — a pre-existing
  condition of this environment, not introduced by C1.

## 10. Exact next action at initial preflight — historical, updated below

Await owner confirmation of the two gates in §7. On confirmation: re-verify project identity, backup
attestation, migration checksum and competing-release status immediately before applying, then apply
the single authorized migration.

---

## 2026-12-20 — Codex read-only continuation after Data API restoration

**Current status: PRE-APPLICATION; MIGRATION NOT APPLIED; FRESH RELEASE WINDOW NOT AUTHORIZED.** This addendum supersedes the prior Data API-off status and next-action wording above. It does not authorize application, push or deployment.

### Owner-selected restoration, independently verified

The owner selected restoration of the staging Data API. Codex made no dashboard changes. Using a read-only request to project `yeklucfthspvejlkffln`:

- Public REST request returned the expected anonymous 401/42501 privilege denial, proving the Data API is available.
- `Accept-Profile: app` returned HTTP 406 / `PGRST106`, Invalid schema: app.
- `Accept-Profile: graphql_public` returned HTTP 406 / `PGRST106`, Invalid schema: graphql_public.
- Auth settings returned HTTP 200: signup disabled; anonymous sign-in disabled.
- Host root returned HTTP 200. No write or financial operation was used.

The current exposed-schema boundary is **public only**. Do not enable `graphql_public` to match the local config, and never expose `app`.

### Fresh candidate and migration reconciliation

- Current `origin/staging`: `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`.
- Candidate: `2c4def5666582f2edd61794f0aa58e9091ddb796`, clean in `E:\pevvy-followon`, branch `integration/invoice-hardening`, equal to its remote branch and two commits beyond staging.
- Live migration inventory: 215 applied through `20261230100000`; exactly one local-only migration `20261231100000_invoice_number_authorization.sql`; no remote-only or divergent versions.
- Migration file SHA-256: `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.
- CI certification remains run `50575306232`, candidate SHA exact, completed success, 11/11 jobs. Baseline is 303 files / 6,219 tests, 216 candidate migration files. The candidate has exactly three changed paths: `scripts/test-baseline.json`, the new migration and `supabase/tests/invoice-number-authorization.test.ts`; no frontend or Edge Function changes.

### Checksum reconciliation

The earlier `9d7e924c2bb0deaee12bfc54cfe78a4cef15f49e2a06348b2663c150625f6d20` value is not the migration file hash. It is SHA-256 of the C-locale-sorted, newline-terminated list of all 216 migration paths. It was reproduced exactly from the candidate tree. `65903658...` is SHA-256 of the bytes of `20261231100000_invoice_number_authorization.sql`. Its Git blob ID is `341202f6d55874582d6a14727d2e489dd3ea8d16`. These identify different artifacts; there is no checksum discrepancy.

### Current recovery and isolation state

Latest physical backup inventory: seven completed, newest `2026-12-20T07:29:15.370Z`; PITR disabled. This is CLI-observed backup inventory. The restore operator, ability to restore into a separately named staging project and any cost/subscription implications need fresh owner confirmation. The historical 431-second drain is not current. A current single DB activity snapshot was idle; Edge invocation logs remain unavailable. This is a function-only migration and changes no table, row or Storage object; the release report justifies Storage write barriers as not applicable to this exact scope, subject to owner acknowledgement. This is a documented scope determination, not a general waiver. Auth restrictions remain signup disabled and anonymous sign-in disabled.

The deployed function remains the pre-migration definition: `SECURITY DEFINER`, `search_path=""`, execute allowed to `authenticated`, denied to anon. The live body lacks actor/membership/role and billing predicates and updates the counter using the supplied organization argument. This confirms C1 is still technically needed. The current API probes confirm the private `app` schema remains unexposed.

### Previous consolidated owner request — authorization answered; recovery evidence remains outstanding

The owner has answered the conditional authorization items in the 2026-12-21 directive. Do not repeat this broad request. Its recovery questions remain open and are reduced to the **Exact recovery instructions for the owner** below. Its prior wording that execution remains unauthorized is historical; the current owner has conditionally authorized execution after recovery readiness and live gates.

Please provide one current response that:

1. Names the recovery operator and confirms the latest completed backup is suitable and available for recovery, the separately named staging-project restore route is available, and states known subscription/cost implications. No paid upgrade or restore project is authorized by this request.
2. Confirms no competing staging release or direct database/external service-role writer is active; Stripe remains in test mode with no pending/retrying deliveries or payment test; and no staging scheduler needs pausing. These conditions must be rechecked immediately before the window.
3. Acknowledges the C1-specific Storage determination: no Storage policy freeze applies because this migration changes one function definition only, with no table, row, object or Storage policy changes. This is a scope determination, not a general waiver for other migrations.
4. Authorizes fresh isolation checks: record the public-only schema setting, owner disables the Data API and confirms it saved, Auth restrictions remain off, and Terminal 1 observes a new greater-than-400-second drain with interval database activity checks. Invocation-log unavailability remains a stated limitation.
5. Explicitly authorizes application of only `20261231100000_invoice_number_authorization.sql` at the listed file checksum, followed by exact non-force promotion of only `2c4def5666582f2edd61794f0aa58e9091ddb796` to `origin/staging`, after post-migration function/grant and compatibility gates pass.

Until that clearance and all live gates pass, migration and source promotion remain unauthorized. After application, verify migration 216, deployed function predicates/ACL/owner/search path, caller modes, private schema boundary, no grant widening and no function deployment; then verify Hostinger/served assets. Keep the Data API off until compatibility is verified. The owner then restores public-only Data API and Terminal 1 verifies normal read-only API/Auth behavior. Do not change the certified candidate or repeat CI/build without a material discrepancy.

---

## 2026-12-21 — Final conditional release clearance and fresh read-only recheck

The owner has approved the exact C1 release path, subject to recovery readiness and fresh live gates. This supersedes the prior wording that requested another broad release authorization. It does not waive the recovery gate or any technical stop condition.

### Current exact identity and migration state

- `E:\pevvy-followon`, branch `integration/invoice-hardening`, working tree clean at `2c4def5666582f2edd61794f0aa58e9091ddb796`.
- Fresh authenticated `git ls-remote`: `origin/staging` is `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`; `origin/integration/invoice-hardening` is the exact certified candidate.
- Fresh `supabase migration list --linked`: 215 applied through `20261230100000`; exactly one local-only pending migration, `20261231100000_invoice_number_authorization.sql`; no remote-only/divergent versions.
- Fresh file SHA-256: `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`. Candidate source delta remains exactly three paths: baseline inventory, the migration and its regression test. No frontend or Edge Function change.
- GitHub certification run `50575306232` remains completed/successful on the exact candidate. It was not rerun.
- Current deployed Edge Function list contains seven active functions: `billing` v7, `billing-webhook` v4, `customer-messages` v2, `pricing` v6, `public-booking` v3, `team-invitations` v2 and `mfa-reset` v3. No account-closure functions are listed. This inventory does not prove absence of in-flight Edge executions.

### Current public/private API and function baseline

At approximately 2026-12-21 03:08 UTC, using a project-scoped public anonymous key for safe GET requests:

- Public profile returned HTTP 401 / `42501`, the expected anonymous table-privilege denial; the Data API is available.
- `Accept-Profile: app` returned HTTP 406 / `PGRST106`, stating only `public` is exposed.
- `Accept-Profile: graphql_public` returned HTTP 406 / `PGRST106`, with the same exposed-schema statement.
- `GET /auth/v1/settings` returned HTTP 200 with signup disabled and anonymous sign-in disabled.

A current read-only database check reports `app` exists, `authenticated` retains `USAGE` on `app`, `anon` does not; 35 SECURITY DEFINER functions are executable by `authenticated`, none by `anon`; 68 app functions are executable by `authenticated`; no app relation read/write grants were found for those roles. The current API-level `PGRST106` checks establish that `app` and `graphql_public` are not exposed through PostgREST. They do not erase the importance of keeping `app` unexposed.

The current `app.assign_invoice_number(uuid, public.invoice_kind)` remains owned by `postgres`, SECURITY DEFINER, with `search_path=""`; `authenticated` has EXECUTE, `anon` does not. Its body lacks caller identity, membership/role, MFA and billing predicates. C1 remains necessary.

### Recovery status — blocking before Data API isolation

Fresh `supabase backups list --project-ref yeklucfthspvejlkffln` returned seven physical backups, all `COMPLETED`; newest is `2026-12-20T07:29:15.370Z`. PITR is disabled. This is current CLI-observed availability, but the backup is about 20 hours old at this check and its suitability for this exact release has not been confirmed by the recovery operator.

The CLI output does not identify a named recovery operator, prove the operator can use Restore to a New Project, reveal plan eligibility or show the restore cost. Supabase's current documentation says Restore to a New Project requires a paid plan and enabled physical backups, creates an independent project, and displays the new project's cost before confirmation. No plan upgrade, project creation or restore has been performed. See [Supabase restore-to-new-project documentation](https://supabase.com/docs/guides/platform/clone-project) and [database backup documentation](https://supabase.com/docs/guides/platform/backups).

**Release gate:** keep Data API enabled. The owner must confirm the named operator and duties, backup suitability, the Dashboard's separate-project restore control and eligibility, expected process/limitations, and known project/subscription cost. The exact owner Dashboard steps are in the current handover report. Do not press Restore, create a recovery project, upgrade a plan or incur costs. Once this gate is established, continue the already authorized fresh isolation and execution path; no further broad authorization is required.

### Fresh preflight limits

- One database activity snapshot at 2026-12-21 03:09:55 UTC had zero other active sessions, zero idle-in-transaction sessions and zero waiting non-idle sessions. This is a point-in-time sample, not a drain.
- GitHub's current staging run list showed no in-progress run among the returned recent runs. This does not establish that no external scheduler/writer exists.
- Current Stripe dashboard delivery/retry state and active-payment-test absence are not independently available here. The database webhook ledger cannot establish those conditions. Owner must check Stripe test-mode delivery status and current external writer/scheduler conditions in the release window.
- A new >400-second drain is required after effective isolation. The prior 431-second measurement remains stale. Invocation logs are unavailable; runtime inactivity must not be claimed as independently verified.

### Exact recovery instructions for the owner

1. Open Supabase Dashboard and select the project whose reference is exactly `yeklucfthspvejlkffln`.
2. Open **Database → Backups**. Confirm the newest backup timestamp and status and whether it is suitable for this function-only migration.
3. Open **Restore to a New Project** and confirm the control is available under the current organization plan. Do not start restoration or confirm project creation.
4. Record whether the plan qualifies and any cost estimate shown for the new project. Stop if eligibility requires an upgrade or the cost is not acceptable; no upgrade or purchase is authorized.
5. Identify who will operate recovery and confirm they can select the approved physical backup and restore to a separately named staging project without targeting production. State that the physical database restore does not recover Storage objects and PITR is disabled.
6. Confirm the recovery response is forward-only for C1: never restore the vulnerable invoice-number function into staging as an automatic rollback. If post-migration state is unexpected, preserve isolation and seek a corrective forward-path decision.

After recovery readiness is confirmed, owner disables the staging Data API and confirms it is saved. Terminal 1 will independently verify disablement, run the new >400-second interval drain, apply only the exact migration, verify 216/216 and post-migration contracts, then promote only the exact candidate non-force. The owner restores Data API to enabled with `public` only exposed, signup/anonymous sign-in still disabled. No HTTP availability check is run while Data API is intentionally disabled.

### Scope note

The owner-approved Storage write-freeze non-applicability remains limited to this function-only migration; it changes no table, row, Storage object or policy. Earlier C1 candidate certification, the historical C3 evidence-retrieval approval, and current C2 integration/certification work authorization are distinct package decisions. C2 work remains a separate candidate and is not technically certified by this directive; no C2 deployment or account-closure activation is authorized.

### Focused authenticated owner UAT after deployment

Use an authorized staging staff account and appropriate synthetic or approved existing rental records. Record the actor role, rental/invoice references, result and screenshots/PDF files without exposing customer credentials.

1. Issue an invoice for an eligible rental; confirm the expected number and one-live-invoice invariant.
2. Attempt a second live invoice; confirm a clear refusal and no second invoice record/document.
3. Issue an authorized credit note against the correct invoice line; verify reference, tax facts and document retrieval.
4. Exercise supported credit allocation and confirm original invoice, credit note and payment history remain immutable.
5. Exercise an authorized replacement after a genuine charge change; verify reason, references and one-live-invoice state.
6. Retrieve the invoice PDF and confirm identifiers, amounts, tax and rental references match the stored snapshot.
7. Review existing invoice/credit-note history and confirm no historical document, payment, deposit or credit facts changed.
8. Verify normal rental, customer and public-booking access after restoration, including expected anonymous privilege denial.

No owner UAT has been performed under this directive. Do not mark C1 owner-accepted from CI or technical release evidence alone.

### Scope deviation — read-only organization project metadata

During preflight, `supabase projects list --output json` was run without a project filter. The Management API returned organization-level project metadata, including metadata for a production project. No production database connection, Data API/Auth request, function query, deployment or mutation was made, and no production credential was requested or revealed. The output was not copied into reports. This exceeded the intended staging-only selection boundary. No further organization-wide listing will be used; subsequent commands are project-ref scoped to staging. The owner should review this disclosed metadata-only read as part of the release record.

## 2026-12-21 — owner recovery clearance and current pre-isolation gate

### Recovery readiness (owner dashboard evidence)

The owner confirms they are the named recovery operator and will select the appropriate backup and initiate a separately named staging recovery project only if recovery is needed and any additional expense is separately authorized. Supabase Dashboard showed seven completed physical backups, latest `2026-12-20 07:29:15 UTC`. In-place restore is available but destructive to subsequent database changes. Restore to New Project is available under the current subscription; the configuration page is accessible. One prior restoration is listed, but its result is not independently established. Estimated incremental cost is $9.68/month compute and $0 disk, with no subscription upgrade indicated. Compute matches staging; disk is set to 1.5x. Spend Cap may remain enabled, with an expected disk warning.

This is owner-attested recovery readiness, not an exercised recovery. Database restoration does not restore Storage objects/settings, Edge Functions, Auth settings/API keys, database extensions/settings or read replicas. Any restored project must remain isolated until its security and function authorization are verified. No restore, new project, subscription upgrade, Spend Cap change or expenditure was initiated or authorized. Production is excluded; the vulnerable pre-C1 function must not be automatically restored.

An owner-supplied observation note is preserved outside Git at `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\owner-recovery-dashboard-observations-20261221.txt`, SHA-256 `b28811f1cd6c3338d622bd642da17d6b7c5a8ca7ab5f1c9dbe97eb972d0f8ea9`, and included in the restricted evidence manifest. No dashboard screenshot was available locally; none is claimed.

### Fresh independent checks (2026-12-21 03:32–03:39 UTC)

- Candidate remains `2c4def5666582f2edd61794f0aa58e9091ddb796`; release worktree remains clean; migration SHA remains `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.
- `origin/staging` remains `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`; no in-progress GitHub staging workflow was observed.
- Project-scoped migration listing: 215 applied through `20261230100000`, exactly one pending `20261231100000`, no remote-only/divergent versions.
- Project-scoped backup listing: seven completed physical backups, latest `2026-12-20T07:29:15.370Z`, PITR disabled.
- Data API is ON and exposes `public` only. A public REST request returned the expected anonymous `42501`; `app` and `graphql_public` returned `PGRST106`. Auth settings report signup disabled and anonymous sign-in disabled.
- Read-only database activity snapshot showed no other active session and no idle transaction. `pg_cron` and `pg_net` are absent. This single sample is not a runtime drain.
- The repository production account-closure workflow is scheduled at `17 3 * * *`; the staging workflow is manual-only. This repository evidence does not rule out external writers.
- Current Stripe Dashboard delivery/retry state and current direct PostgreSQL/service-role Storage/Hostinger external-writer conditions are unavailable to independent verification here. The historical webhook ledger is not a substitute. Edge Function invocation logs remain unavailable.

### Remaining owner-operated current-condition check

Before Data API isolation, provide one confirmation that: Stripe remains in test mode, the Stripe delivery surface has no pending/retrying events, and no payment test is active; no external Hostinger cron or other scheduler, direct PostgreSQL writer or service-role Storage writer is active against staging; and Hostinger still targets this repository's `staging` branch with automatic deployment and staging recovery controls available. The owner recovery confirmation is already accepted and is not being requested again.

After these current conditions are confirmed, request the saved Data API OFF action. Independently verify the disabled boundary, then conduct a fresh drain exceeding 400 seconds with interval database activity checks. No Storage freeze, API isolation, migration, push or deployment has occurred. The C1-specific Storage freeze remains not applicable because the verified migration only replaces one function and adjusts its execute grant; it changes no table, row, object or Storage policy.

## 2026-12-21 — staging billing webhook delivery failures (new high-severity integrity finding; C1 held)

### Owner-supplied Stripe evidence

The owner inspected Stripe Dashboard in sandbox mode. Endpoint `PevvyStaging` is active, points at the approved staging project, subscribes to 14 event types, and reports a 100% error rate. Visible deliveries from December 17–18 include `invoice.paid` and `customer.subscription.updated`, each returning HTTP 500 with `{"ok":false}`. One selected December 18 event says all delivery attempts failed. This is owner-attested dashboard evidence; the event IDs and full delivery-attempt export were not supplied in this record.

### Targeted deployed-function inspection

A project-scoped read-only `supabase functions list` reports staging `billing-webhook` ACTIVE, version 4, `verify_jwt=false`, bundle `ezbr_sha256=f84cffd4fbe3dc1d40bf1a6b64369649efc27c9a8f924ff64a291a951b128b20`. A read-only `functions download` was stored outside Git at `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\billing-webhook-readonly-20261221`. Its entrypoint and relevant shared files hash-identically to the release worktree; the `index.ts` SHA-256 is `3c3527db88a855375c4408b26f620f182bc8604523e198180358f73429441919` and `_shared/billing-webhook-processing.ts` is `251ed4ba8137046aafb98b88ed295b32c7dbd9036bf414023f3663e3654e39c5`.

The deployed handler verifies configuration/signature/mode before calling `processStripeEvent`. It calls `service.rpc('billing_claim_webhook_event', ...)` using the public schema wrapper, not `.schema('app')`. `processStripeEvent` claims the event before its processing `try` block. If the claim RPC errors, `claimEvent` throws and the outer handler returns exactly HTTP 500 `{"ok":false}`. Other exceptions can produce the same body if failure-ledger recording itself throws; failures after a successful claim can therefore also be represented. The normal structured domain-failure path returns a body including `outcome`, unlike the observed bare response.

Staging catalog inspection confirms public wrapper functions for claim/finish/fail/apply-invoice/apply-subscription exist. `service_role` can execute them; `anon` and `authenticated` cannot. The wrapper functions are owned by `postgres`, SECURITY INVOKER, pinned `search_path=""`; the internal `app` functions are SECURITY DEFINER with the same pinned search path and are executable by `service_role`. Thus the private `app` schema being unexposed is not by itself the confirmed cause for deployed v4; the public wrappers intentionally preserve that boundary. No obvious wrapper-grant mismatch was found. This does not establish that runtime RPCs are succeeding.

### Staging database evidence and limits

A fresh read-only aggregate shows the webhook ledger has 8 rows total, 0 open, 0 failure-marked, maximum attempts 2, with the latest persisted row at `2026-12-08 16:49:27.648895+00`. The requested event-type/time-window aggregate has no rows for `invoice.paid` or `customer.subscription.updated` received from Dec 16 through Dec 20. The observed Dec 17–18 failures therefore have no corresponding records in this ledger window. This is consistent with failure before or while claiming/persisting the event, but without the Stripe event IDs and exact delivery timestamps it cannot be conclusively matched to those rows or exclude a persistence rollback/record-cleanup explanation.

A separate aggregate shows one test-mode subscription projection, status `active`, `latest_invoice_status='paid'`, no payment-failure marker, and latest projected event/sync around `2026-12-20 04:48 UTC`. That is a current database snapshot, not proof it agrees with the Stripe objects or that the failed Dec 17–18 events were applied. Billing state may have been stale after those failures and may have been updated later through another path; exact staleness is **not verified**. The current database evidence does not establish an all-clear.

### C1 release impact

C1's certified migration only replaces `app.assign_invoice_number` and restates its execute grants. It does not change `billing-webhook`, the public wrapper contract, subscription/invoice projections or the webhook ledger. It contains no Edge Function change. However, the approved C1 isolation disables the Data API, which would make the webhook's public PostgREST RPCs unavailable during the isolation interval and could produce further 500 deliveries or retries. With a 100% endpoint error rate and incomplete current retry-state evidence, C1 remains **HELD BEFORE ISOLATION**. Do not disable the Data API, apply the migration, push or deploy until current delivery/retry status and competing-writer conditions are confirmed. Any billing-webhook remediation or billing-state reconciliation must be separate from the certified C1 candidate.

### Classification

- Finding: **STAGING BILLING WEBHOOK DELIVERY FAILURE / POSSIBLE BILLING PROJECTION STALENESS**.
- Severity: **High**; staging billing state and the release isolation boundary are affected.
- Confirmed: owner-reported 100% error rate and named failed deliveries; active deployed v4; deployed-source match to the C1 release checkout; response-code path in source; no ledger records since Dec 8 in the read-only aggregate.
- Not established: exact failing RPC/exception, exact event-to-ledger correlation, whether current projection is stale relative to Stripe, whether the selected failure is terminal versus other deliveries still retrying, and external competing-writer state.
- No event was resent; no billing record, webhook, function, Stripe setting, migration or deployment was mutated.

## 2026-12-21 — supplementary Stripe event evidence and C1 hold

The owner confirms staging Stripe uses test keys and no payment processing or payment testing is active. Automatic webhook retry status remains unverified. One supplied sandbox subscription-update event was checked read-only: no staging webhook ledger row matches its event ID; the supplied organization and subscription IDs are absent from staging; and its legacy price key is absent from the staging catalogue. The event's Stripe customer ID was not supplied, so its customer mapping could not be independently checked. Full evidence and exact IDs are preserved outside Git at `E:\\pevvy-evidence\\20261220_CORE_SECURITY_STABILIZATION\\stripe-event-owner-supplemental-20261221.txt` (SHA-256 `1b96a8c14330df62b5243199d5f1ecf1e4676a67f423e9ddb86edf031edef707`).

`pending_webhooks = 1` does not establish that an automatic retry is scheduled. The deployed handler maps tenants by Stripe customer mapping and plans by exact Stripe price ID; it does not trust event organization metadata, `plan_key`, price nickname or lookup key. It fetches current subscription state using its configured Stripe request API version and reads periods from subscription items. Flexible billing has no explicit branch in the normalized projection path. A generic 500 can arise before event persistence if the claim RPC fails, but later failure paths can also produce it. Exact exception, event-to-staging mapping and projection staleness are unestablished. See the Core Security Assessment addendum for detail.

**C1 remains held before Data API isolation.** The owner's no-payment activity attestation is accepted; current retry disposition and competing-writer conditions remain gates. Proposed narrow control: with separate explicit owner authorization, temporarily disable only the staging `PevvyStaging` endpoint during the migration window; verify disabled status; keep it disabled until Data API restoration; then re-enable and perform read-only billing reconciliation. This carries an event-gap risk and does not prove attempts are cleared. No Stripe configuration was changed. If the owner does not authorize this or endpoint/retry/writer conditions cannot be established, do not isolate or apply C1. No event replay or billing mutation occurred.

Current read-only checks found no in-progress GitHub staging workflow; the public staging HTML and robots file returned HTTP 200 with observed indexing markers. They do not verify Hostinger dashboard branch, auto-deployment or recovery settings, or rule out external schedulers/writers. Invocation logs remain unavailable. The certified candidate, migration and certification run `50575306232` are unchanged.

### Scheduler evidence refinement

The repository also has a daily scheduled account-closure workflow on `main`; a recent scheduled run completed and the required GitHub secret name is configured. Its `SUPABASE_FUNCTIONS_URL` setting was compared without publishing its value and does not match the approved staging project URL. No function was invoked and no secret value was read. This supports that this repository workflow is not configured to call the approved staging project's Functions URL at the time checked; it does not identify the target here, prove runtime effects, or rule out other external schedulers/writers. Current Hostinger control-plane settings remain unverified.

## 2026-12-21 — fresh C1 pre-isolation preflight

**Preflight passed; waiting only for the two owner-operated isolation actions.** At 2026-12-21 04:40–04:50 UTC, the C1 worktree was clean on `integration/invoice-hardening` at the exact candidate `2c4def5666582f2edd61794f0aa58e9091ddb796`. It descends from `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`; authenticated `origin/staging` matched that baseline. Candidate diff remains the certified three paths: inventory baseline, the authorized migration, and its test. No application frontend or Edge Function source changed. The migration SHA-256 remains `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.

Project-scoped remote query returned **215 applied**, latest `20261230100000`, zero remote-only, and exactly one local pending migration `20261231100000`. Project-scoped backup listing returned seven completed physical backups; newest is `2026-12-20T07:29:15.370Z`, with PITR off. Recovery is available for database state only under the owner-attested separate-project path; it is not a tested full-environment restore and no recovery project or expense was authorized.

The safe REST table request returned HTTP 401 / `42501` (API reachable; anonymous table privilege denied). Selecting `app` and `graphql_public` returned HTTP 406 / `PGRST106`; both remain unexposed. Auth settings show signup disabled; anonymous sign-in remains owner-attested OFF because the settings response does not expose that flag. Data API is currently ON.

Current function inspection confirms the **pre-C1** `app.assign_invoice_number` is owned by postgres, SECURITY DEFINER, pinned to empty search path; authenticated execute is true, anon and PUBLIC execute false. The tenant and billing predicates are absent as expected before the authorized migration. Three legitimate invoker callers remain present with authenticated execute. A project-scoped deployed-functions list includes active billing and webhook functions; local candidate Edge source contains no call to `assign_invoice_number`, `rental_invoice_issue`, `rental_credit_note_issue`, or `rental_invoice_reissue`. Invocation logs are unavailable, so runtime inactivity is not claimed.

One point-in-time database snapshot had zero active other sessions and zero idle-in-transaction sessions, with seven other sessions idle. `pg_cron` and `pg_net` are absent. GitHub returned no in-progress staging run. Its daily account-closure workflow on `main` completed recently; its configured Functions URL does not match the approved staging project URL. The owner attests no external scripts or cron jobs to their knowledge. These checks do not prove absence of every future direct or service-role writer. The owner also attests Hostinger targets the staging branch, auto-deploy is enabled, and deployment history/recovery controls are available; public HTML and robots checks succeeded, but Hostinger's dashboard was not independently inspected.

Preflight evidence is preserved outside Git in `E:\\pevvy-evidence\\20261220_CORE_SECURITY_STABILIZATION\\c1-preflight-results-20261221T0450Z.txt` and `c1-live-preflight-readonly-20261221.sql`, both added to the restricted SHA-256 manifest. The linked CLI displayed “Initialising login role...” before the SELECT result; a separate migration-list invocation stalled at that step and was stopped. The SQL itself was read-only; the CLI login-role lifecycle was not independently checked.

### Immediate isolation checkpoint

The owner has authorized disabling only `PevvyStaging` for this release and accepts the sandbox event-gap risk. That action has not yet been reported complete. After the owner confirms endpoint disabled with its UTC timestamp, independently check available evidence, then request Data API OFF/save with timestamp. Verify disabled API, run a fresh drain over 400 seconds with interval activity/transaction checks, and recheck the five release controls immediately before applying the exact single migration. No Stripe or Data API setting has yet changed; migration, staging branch and billing data remain untouched.

## 2026-12-21 — C1 execution update

The prior “waiting for owner isolation” state is superseded below. The owner reports PevvyStaging disabled and Data API OFF/saved. The endpoint-disable timestamp in the owner message was a literal placeholder; the exact dashboard time is unavailable. Data API OFF was independently observed at **2026-12-21T04:54:18.719Z** by safe REST request returning HTTP 503 / PGRST002, and remained OFF on a second safe check at 05:02:41.575Z. Signup remains disabled; anonymous sign-in remains owner-attested OFF. No Stripe API/dashboard connector was available for independent endpoint status readback, so webhook disabled state and its endpoint identity are owner-attested (the owner supplied the expected staging URL). The potential event-gap start time is therefore not exact.

### Drain, migration and post-migration verification

The >400-second drain began at the independent Data API OFF observation and ended at the final pre-migration database snapshot **2026-12-21T05:02:19.381Z**, approximately **481 seconds** later. Six interval snapshots plus the final check all showed zero active other database sessions and zero idle-in-transaction sessions; eight other sessions were idle in the queries. This is not proof of no Edge invocation because invocation logs are unavailable. The staging PevvyStaging endpoint is owner-attested disabled; it was not deleted or otherwise modified.

Immediately before application: exact project and remote baseline matched; migration SHA matched; 215 applied through 20261230100000, exactly one pending 20261231100000, zero remote-only; no in-progress competing GitHub staging run. The canonical command applied only 20261231100000_invoice_number_authorization.sql; CLI output listed no seed, role, or additional migration and returned success.

Independent post-application readback at **2026-12-21T05:04:12.019Z** confirmed 216 applied, latest 20261231100000, zero pending and remote-only. app.assign_invoice_number is postgres-owned, SECURITY DEFINER, pinned search_path=""; authenticated execute remains true, anon/PUBLIC false; tenant, billing and authenticated-role guards are present. The three required invoice/credit callers exist, remain SECURITY INVOKER, and retain authenticated execute. No financial tables or documents were changed by the migration. Independent security review passed the stated invoice-number boundary; it notes that PostgREST schema exposure is a separate configuration check, independently verified before isolation.

### Promotion and hosting

The exact certified candidate was non-force pushed to staging. Authenticated remote readback is **2c4def5666582f2edd61794f0aa58e9091ddb796**. GitHub Verify run 50732629590 for that SHA completed **success** at 2026-12-21T05:09:54Z: six canonical shards, inventory reconciliation, static analysis, guarded build, PostgreSQL concurrency/full migration replay, and final certification gate all passed.

At 05:06:27Z, hosted HTML and referenced JavaScript/CSS assets were served; the approved project reference appears in the served bundles and noindex/nofollow/noarchive plus robots protections are present. Candidate changes no frontend files. The Hostinger dashboard deployment record/source SHA is not independently available to this execution; an owner confirmation was requested. No whole-site or artifact byte equivalence is claimed. Keep Data API and PevvyStaging isolated until the Hostinger source-specific deployment gate is confirmed or the owner makes an explicit disposition.

### Restoration checkpoint

Do not reopen Data API before the Hostinger gate. After the deployment record/compatibility check passes, ask the owner to restore Data API ON with public only exposed and preserve signup/anonymous-sign-in OFF; then independently verify REST availability and expected anonymous privilege denial. Only after Data API restoration is verified should the owner re-enable PevvyStaging. Record the actual webhook re-enable time; it will bound the known endpoint-isolation interval as closely as available evidence permits. Do not replay events. Then perform read-only reconciliation of the available billing projection and webhook ledger, including the isolation interval. The unresolved delivery failures remain a separate high-severity remediation package. C1 owner UAT remains pending.

## 2026-12-21 — post-promotion execution checkpoint

This section supersedes the preceding restoration checkpoint. The owner explicitly authorized C1 and reports the two temporary isolation actions saved. Owner-reported PevvyStaging disablement has no exact timestamp in the supplied message (it contained a placeholder); Data API OFF was independently observed at 04:54:18.719Z and 05:02:41.575Z. Production remained outside the operation.

**Applied migration:** `20261231100000_invoice_number_authorization.sql`, SHA-256 `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`. The canonical linked migration command applied exactly that one file. Read-only post-check found 216 applied through `20261231100000`, zero pending and remote-only. Function ownership, SECURITY DEFINER, pinned search path, authenticated-only execute, tenant/billing/role predicates, and legitimate invoker callers matched the certified contract. No financial rows/documents or unrelated schema/policies were mutated.

**Promotion:** exact certified source `2c4def5666582f2edd61794f0aa58e9091ddb796` was pushed non-force to `origin/staging`; authenticated remote readback matched. GitHub Verify run `50732629590` completed successfully for that SHA at `2026-12-21T05:09:54Z` (all six canonical shards, inventory reconciliation, static analysis, guarded build, PostgreSQL concurrency/full migration replay, final certification gate). The candidate remains unchanged and the C1 release worktree was clean after promotion.

**Hosted verification:** read-only HTTP checks observed the staging page and referenced assets available, the approved project reference in served bundles, and `noindex`, `nofollow`, `noarchive` plus robots restrictions. C1 changed no frontend source. Scoped checks do not prove whole-site byte equivalence. The Hostinger deployment record identifying this exact source is not accessible to this session; owner confirmation has been requested. Until that record is confirmed, mark the source-specific Hostinger dashboard gate **NOT VERIFIED**, even though remote Git, CI and served-asset observations pass.

**Current hold:** Data API remains independently observed OFF; PevvyStaging disablement is owner-attested only; exact endpoint isolation start is unavailable. The owner has been asked to confirm the Hostinger deployment record and to restore Data API ON with only `public` exposed, leaving signup and anonymous sign-in OFF. Do not claim full reopening until that restoration is independently read back. After Data API verification, request/reconcile restoration of PevvyStaging and inspect the available billing ledger/projection read-only, including the interval; do not replay events. Invocation logs remain unavailable and Stripe-side retry quiescence is not established. C1 authenticated owner UAT and the separate webhook remediation remain open. No C2 deployment or account-closure activation is authorized.

## 2026-12-21 — owner-confirmed deployment and Data API restoration checks

The preceding hold is superseded for Hostinger source identity and Data API restoration. The owner reports Hostinger repository `atlas-car-rental-saas`, branch `staging`, deployment `Completed and Current`, commit prefix `2c4def56`, displayed time `2026-12-21 00:05:49` (timezone unspecified). The full authenticated remote SHA independently read back as `2c4def5666582f2edd61794f0aa58e9091ddb796`; the prefix matches. The owner also reports the staging Data API toggle ON.

At approximately 05:31 UTC, an approved public-client REST request reached staging and returned HTTP 401 / `42501` for an anonymous organization-table read. Requests explicitly selecting `app` and `graphql_public` returned HTTP 406 / `PGRST106`, confirming those schemas remain unexposed. The intended `public`-only exposure is owner-supplied dashboard state; these non-mutating probes independently confirm `app` and `graphql_public` are rejected. Auth settings returned HTTP 200, `disable_signup=true`, and `external.anonymous_users=false`; both signup and anonymous sign-in are independently verified disabled.

Fresh migration parity readback reports 216 local/remote matching entries, zero pending, zero remote-only and zero divergent, latest `20261231100000`. Scoped availability checks: staging HTML HTTP 200 with `noindex,nofollow,noarchive`; robots.txt HTTP 200 with Googlebot disallowed; Storage read endpoint HTTP 200. No writes, objects, payments or webhooks were created or replayed. This is operational service verification, not authenticated rental/invoice acceptance.

Evidence is preserved at `E:\\pevvy-evidence\\20261220_CORE_SECURITY_STABILIZATION\\owner-hostinger-c1-current-20261221.txt` (SHA-256 `af4f62bc64a5f8b065b46d842b67549cc64166360c6c91d3de88b927c7a79a2d`) and `c1-post-restoration-readonly-20261221T0531Z.txt` (SHA-256 `59fba1e04f8cc95ddd777e275683c668fb9436b7097024e7460aba984d756a5e`); both are listed in the restricted manifest. Hostinger's evidence remains owner-supplied; its timestamp timezone is unknown. Edge invocation logs remain unavailable.

**Next owner action:** re-enable only the existing `PevvyStaging` endpoint at the approved staging billing-webhook URL and provide the actual saved restoration timestamp (including timezone if the dashboard does not show UTC). Do not edit endpoint URL, secret or subscribed events. Afterward, perform read-only webhook-ledger and billing-projection reconciliation across the isolation interval. Automatic retry status and historical HTTP 500 failures remain unresolved and high severity. No replay or billing mutation is authorized. C1 owner UAT remains pending; C2 has not started and stays gated on complete operational restoration.

### Focused authenticated C1 owner UAT checklist

1. Issue a normal invoice for a new synthetic rental; confirm identifier, immutable snapshot and collectible amount.
2. Attempt a second live invoice for the same rental; confirm the server refuses the duplicate without changing financial state.
3. Issue a standalone credit note against an eligible original invoice line; verify original-line allocation, frozen tax attribution and credit provenance.
4. Allocate the credit and reconcile original gross, credit document, adjusted obligation, payment allocation, outstanding balance and any eligible payment surplus.
5. Replace an invoice only for an authorized charge change; confirm the concession carries exactly once, original invoice/credit documents remain unchanged, and one-live-invoice enforcement holds.
6. Retrieve invoice and credit-note PDFs; confirm references, amounts, tax, status and document immutability.
7. Verify existing rental/customer workflows and standard overpayment/refund behavior; confirm deposits remain separate.
8. Record authenticated role and tenant context, screenshots/IDs, observed totals, and any refusal/error text. Do not replay historical Stripe events.

## 2026-12-21 — PevvyStaging restoration and read-only billing reconciliation

The owner reports `PevvyStaging` re-enabled and saved, with its URL verified against the approved staging project. The supplied restoration time remains a literal placeholder, so the exact timestamp/timezone and isolation-window end cannot be established. No Stripe API/dashboard connector is available for independent status readback; active state is owner-attested. No events were replayed, and no payment or billing state was mutated.

Read-only database reconciliation at `2026-12-21T05:48:38.876524Z` found 9 webhook ledger rows total, 0 open, 0 marked failed, max attempts 2, latest receipt `2026-12-21T04:07:07.650985Z`. Since 2026-12-20, the ledger summary contained one `invoice.paid` row with `ignored_unknown_customer` and one attempt. This event is not correlated to the outage or isolation interval. The earlier Dec 17–18 owner-reported `invoice.paid` and `customer.subscription.updated` HTTP 500 deliveries still have no established matching ledger rows or root cause.

Projection read at `2026-12-21T05:49:55.317819Z` found one test subscription, active, latest invoice status paid, no `latest_payment_failed_at`, latest projected event `2026-12-20T04:48:08.047Z`, latest sync `2026-12-20T04:48:08.345214Z`. No payment-failure marker rows. A first aggregate query incorrectly tested whether a Boolean aggregate was non-null and therefore displayed a false marker as true. A corrected direct-column query confirms the marker is absent; this was a query interpretation error, not a database mutation. This snapshot does not establish that Stripe and Pevvy projections agree.

The independent C1 restoration probes and reconciliation SQL/results are preserved in `E:\\pevvy-evidence\\20261220_CORE_SECURITY_STABILIZATION\\`; `MANIFEST.sha256` includes their SHA-256 hashes. Edge Function invocation logs and Stripe's delivery/retry status remain unavailable. The webhook failure finding remains separate and high severity; no automatic retry or complete billing all-clear is claimed.

**C1 operational restoration:** owner reports the endpoint active; independently verified Data API, Auth restrictions, migration parity, site/indexing and Storage read checks pass as above. C1 authenticated owner UAT remains pending. The next work package for separate authorization is C2 account-closure integration and certification only: reconcile the existing lineage into a separate candidate; preserve manual-only staging and production-target refusal; keep purge disabled and schedules/functions inactive; independently review and run the full applicable certification/build. No C2 deployment or activation is authorized.


## 2026-12-21 — C1 authenticated financial owner UAT and backend reconciliation

Owner completed the focused authenticated financial UAT on synthetic rental `RNT-2026-00043`. Read-only linked staging evidence reconciles INV-00054 ($528), standalone CRN-00036 ($120 obligation reduction), the $48 Vehicle Collection charge, replacement closure credit CRN-00037 ($408, non-obligation-reducing), and INV-00055 ($576 gross with the $120 concession carried once; adjusted collectible $456). Rental cash payment/refund rows are separate (+$500/−$44), deposit collection/refund rows are separately classified (+$300/−$300), and the settled $300 deposit-return authorization is linked to the refund; final rental due and deposit held are zero. Full evidence is in `PEVVY_C1_OWNER_UAT_AND_BACKEND_VERIFICATION_REPORT_20261221.md` and restricted query files listed there.

A material actor-role evidence conflict remains: the lead's exact linked query and one independent review found no current auth user or organization membership for the recorded deposit authorizer; another specialist reported an active owner membership. The operation is not proven unauthorized, but historical role is **not verified**. C1 is not formally accepted or closed.

The replacement invoice warning compares `$408` net invoiced with `$576` gross charges while saying `$48` difference. The $48 is only correct on like bases ($576 vs $528 gross or $456 vs $408 adjusted obligation); this is a confirmed presentation inconsistency, not a backend settlement mismatch. No change was made.

Owner-reviewed PDF content does not establish PDF byte identity: repeated CRN-00036 downloads reportedly had equal extracted text and different binary checksums. Fresh database-backed rendered-PDF inspection remains outstanding. Current same-day release checks remain the latest record for REST exposure/Auth settings; they were not reissued during the UAT query pass. No staging mutation, replay, migration, source edit or deployment occurred.

## 2026-12-21 final acceptance reconciliation — current disposition

Owner financial UAT for RNT-2026-00043 passed the demonstrated invoice, standalone concession, replacement, payment/refund and separate deposit lifecycle. The full values and read-only backend reconciliation are in PEVVY_C1_FINAL_ACCEPTANCE_RECONCILIATION_REPORT_20261221.md. This does not constitute formal C1 acceptance.

Correction to earlier actor finding: the empty membership lookup used a mistyped actor UUID. A corrected linked read-only join found the persisted release/payment actor as an active owner in the rental organization; membership timestamps predate authorization. This strongly supports authorization at the time but is not a complete historical audit. The prior “unverified membership” statement is superseded, not erased.

Deposit findings remain open: F1 direct deposit_held_minor write is confirmed High; F3/INS direct active-rental INSERT is confirmed Medium technical severity (the old register priority was High); F2 public lead conversion at zero deposit is a policy-dependent behavior, not an approved mandatory-deposit requirement. See the reconciliation report for local reproduction and the smallest proposed forward-only correction package. No remediation was implemented.

Repeated CRN-00036 PDFs reportedly had equal extracted text and differing binary hashes. Owner files were not locally available, so binary variance cause remains unverified; renderer-dependent creation metadata is a plausible explanation only. The mixed-basis invoice warning is a confirmed presentation defect with correct underlying $48 arithmetic. The financial UAT does not close either issue.
