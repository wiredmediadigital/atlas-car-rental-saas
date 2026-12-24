# PEVVY — Current Execution Checkpoint

**Execution date:** 2026-12-19
**Prepared by:** lead orchestrator
**Execution authority at the time of writing:** ASSESSMENT ONLY — implementation, deployment,
production access, git commits and pushes are NOT authorized
**Purpose:** allow a new agent to resume the programme without reconstructing it from chat history

> Everything in the "verified" column below was re-derived on 2026-12-19 from the repository, the
> GitHub API or the staging project. Anything inherited from an earlier narrative is labelled as
> such. This file records facts, not conclusions; the conclusions live in the reports listed in
> §9.

---

## 1. Repository state

| | |
| --- | --- |
| Repository | `wiredmediadigital/atlas-car-rental-saas` |
| Primary worktree | `E:\pevvy-master-integration` |
| Branch | `integration/master-roadmap` |
| Full SHA at assessment start | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| Working tree | clean — no uncommitted or untracked work |
| Worktrees registered | 33 |

**Verified:** repository root, branch, SHA, clean status and remote references were all read directly
on 2026-12-19.

## 2. Branches and candidates

| Reference | Full SHA | State |
| --- | --- | --- |
| `origin/staging` | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` | **Deployed to staging** |
| `origin/integration/security-remediation` | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` | same commit as staging |
| `origin/integration/invoice-hardening` | `2c4def5666582f2edd61794f0aa58e9091ddb796` | **Certified, NOT deployed** |
| `origin/integration/follow-on-remediation` | `48ea50fc365186372fb5a98427e4c7397ac94e36` | preserved certified reference |
| `origin/main` | `31383a97eb8e000f9189913b255af4da22bf3a26` | not part of this programme |
| `integration/marketing-m1-4a-r1-5` | `7b7527400fa2ffb461432361181062e29aff4544` | **FROZEN** — matches the expected candidate exactly |

## 3. Reported versus verified staging state

| Claim | Reported | Verified on 2026-12-19 |
| --- | --- | --- |
| Deployed source | `6f9299d` | **Confirmed** — `origin/staging` is `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` |
| CI run | `50569166220` | **Confirmed** — conclusion `success`, headSha matches exactly |
| Certification gates | 11/11 | Confirmed from the run's job list |
| Migrations | 215 | **Confirmed** — 215 `.sql` files in the `origin/staging` tree; staging database reports 215 applied, nothing pending |
| Test files | 302 | **Confirmed** from `origin/staging:scripts/test-baseline.json` |
| Automated tests | 6,198 | **Confirmed** from the same file |
| Migration inventory hash | `ff6d301c2bb…` (prefix `ff6d301c`) | From the CI log |
| Guarded build | 222 files, `f281a748…` | From the CI log |

**No discrepancy was found between the reported and verified staging checkpoint.**

## 4. Certified candidate awaiting deployment approval

| Field | Value |
| --- | --- |
| Branch | `integration/invoice-hardening` |
| Full SHA | `2c4def5666582f2edd61794f0aa58e9091ddb796` |
| CI run | `50575306232` — **confirmed** `success`, headSha matches |
| Gates | 11/11 |
| Migrations | 216 · inventory `9d7e924c2bb0deaee12bfc54cfe78a4cef15f49e2a06348b2663c150625f6d20` |
| Test inventory | 303 files · 6,219 tests |
| Guarded build | 222 files · `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3` — **byte-identical to `6f9299d`**, because the change is database-only |
| Content | A tenant boundary inside `app.assign_invoice_number` (migration `20261231100000`) |
| Status | **Certified, not deployed, not authorized for deployment** |

## 5. Deployed Edge Functions on staging

Read from the project on 2026-12-19. Seven deployed, three not.

| Function | Version | `verify_jwt` | Status |
| --- | --- | --- | --- |
| `billing` | 7 | true | ACTIVE |
| `billing-webhook` | 4 | false | ACTIVE |
| `mfa-reset` | 3 | true | ACTIVE |
| `public-booking` | 3 | false | ACTIVE |
| `customer-messages` | 2 | false | ACTIVE |
| `pricing` | 6 | false | ACTIVE |
| `team-invitations` | 2 | false | ACTIVE |
| `account-closure` | — | — | **NOT DEPLOYED** |
| `account-closure-notice` | — | — | **NOT DEPLOYED** |
| `gps-provider` | — | — | **NOT DEPLOYED** |

## 6. Security posture

- The private `app` schema is **not exposed**: PostgREST answers `PGRST106 "Only the following
  schemas are exposed: public"` for `Content-Profile: app`.
- 27 public wrappers exist for the previously `app`-addressed Edge Function calls, plus 5 for public
  booking. None is `SECURITY DEFINER`; all pin `search_path`; all are `service_role` only.
- `supabase/config.toml` declares `schemas = ["public", "graphql_public"]` and `"app"` has **never**
  appeared in that file on any branch — the historical exposure was never declared in source.
- The historical exposure assessment and the counter reconciliation are recorded in
  `Roadmap/Reports/PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md`. Counter
  evidence speaks only to `app.assign_invoice_number`; **reads during the exposure window cannot be
  reconstructed from the database.**

## 7. Known open items carried into this assessment

1. **Owner confirmation of staging sign-in and TOTP** — the single item blocking DR-D A1 acceptance.
   A screenshot of an authenticated session does not establish it, and MFA must not be bypassed for
   automation.
2. **An approved test email address** before any public booking submission is completed end to end.
3. **Supabase audit-log and gateway-log retrieval** for the schema-exposure window — retention is
   short and this is time-sensitive.
4. **The MFA ordering defect is not resolved.** What shipped stops a successful reset being reported
   as a failure; the ordering itself still loses the audit trail when the recording call genuinely
   fails.
5. **Account closure lineage divergence** — the environment-isolation safeguard is on neither staging
   nor the certified candidate. Both closure functions are held out of any release until the lineages
   are reunited.
6. **Edge Function entrypoints are covered by Prettier only** — they sit in no tsconfig `include` and
   are explicitly listed in `eslint.config.js`'s ignore list. The eleven CI gates do not validate
   those files.
7. ~~A DR-D native PostgreSQL concurrency gate is recorded INVALIDATED.~~ **CLOSED 2026-12-19.**
   The re-run happened, repeatedly, in CI, as a required input to the certification gate — it was
   never written down. Read directly from the `2c4def5` run `50575306232`: 216 migrations replayed,
   **8 concurrency test files / 69 tests passed**. The invalidated inventory was 7 files / 52 tests;
   R4.3 added a 17-test lifecycle walk recorded as living outside that inventory, and the arithmetic
   closes exactly (52+17=69, 7+1=8). **The promoted package does not carry an invalidated gate.**
   `FEATURE_TRACKER.md` should be corrected to read Certified: Yes. DR-D's real remaining gap is
   owner acceptance, which is unaffected.
8. **`rental_credit_allocate` is granted to `service_role`** while `app.assign_invoice_number` is
   not, so a `service_role` call already fails at the nested EXECUTE. Pre-existing; flagged rather
   than changed.
9. ~~`rentals.customer_id` is directly writable and ungated.~~ **CORRECTED 2026-12-20 — the original
   finding overstated the hole, and the correction matters more than the finding.**

   What is still true, and was verified: `20261118100000` re-grants UPDATE on every non-generated
   column except `vehicle_id`, so `customer_id` is granted; it is **not** in
   `rentals_freeze_columns`; and there is **no column-scoped trigger** `of customer_id`.

   What was missed: a **row-level** `before update` trigger catches it anyway.
   `app.guard_rental_pricing_inputs`
   (`20261127100000_rental_pricing_amendment_history.sql:22,42,48`) returns early for `draft`
   rentals, and otherwise **raises** when `new.customer_id is distinct from old.customer_id`. So a
   direct PostgREST UPDATE of the hirer on a reserved, active, completed or cancelled rental is
   **refused today**.

   **The methodological lesson, recorded so it is not repeated:** the original verification searched
   for a trigger scoped `of customer_id` and, finding none, concluded no trigger existed. A
   row-level trigger with no column list does not match that search. **Absence from a column-scoped
   search is not absence of enforcement.**

   **The genuine hole is INSERT, not UPDATE.** No INSERT trigger on `public.rentals` constrains
   `status`, and `rentals_insert` RLS is role plus billing only — so a staff member can insert a row
   already at `status='active'` with arbitrary handover columns, bypassing both the transition guard
   (bound `before update of status`) and the lifecycle guard. Independently reached by two
   assessments. **Any new mandatory gate must bind `BEFORE INSERT OR UPDATE`.** Reasoned from
   trigger bindings; **not executed.**
10. **`rentals.deposit_held_minor` lost its write guard** (raised 2026-12-19). The restoring line
    `new.deposit_held_minor := old.deposit_held_minor` exists in the original guard
    (`20260815100000_rental_operations.sql`) and was **not carried forward** when DR-D R3 rewrote
    `app.guard_rental_derived_amounts` at `20261217100000:75-112` — verified, zero occurrences in the
    rewrite. Combined with the column-level UPDATE grant, the held-deposit liability figure is
    client-writable, and it is the ceiling for refunds, applications and release authorizations.
    **Static preconditions verified; not executed.** This is a regression, and restoring it is a
    restoration rather than new policy.
11. **Public-booking conversions create rentals with a zero deposit** (raised 2026-12-19).
    `convert_booking_lead` never writes `deposit_minor` — verified, zero occurrences. Any future
    deposit gate keyed on a required figure would be silently inert across the whole public-booking
    funnel unless conversion is taught to resolve it.
12. **The closure merge baseline is 304 / 6,230, not 303 / 6,209** (corrected 2026-12-19). The
    earlier figure was correct against `6f9299d` and is stale now that `2c4def5` is the candidate.
    **Resolving the conflict to the stale number would fail the Canonical inventory reconciliation
    gate.** The closure lineage adds **zero migrations** — verified — so the merge is Edge Function
    and workflow only, which materially lowers its risk.
13. **The webhook fix will not be exercised by ordinary staging traffic until about 2027-01-08**
    (raised 2026-12-19). There is **no backlog of retried Stripe events**, contrary to an earlier
    statement in this programme: `trial_end` was 2026-12-08 15:48:49, the last webhook was the first
    real charge an hour later at 16:49:26, and `current_period_end` is 2027-01-08 15:48:49. No event
    has been due since. The silence is the billing cycle, not breakage — and the corollary is that
    the deployed fix is **unproven** and must be tested deliberately or it reaches production that
    way.
14. **`security_events` is in `app.organization_purge_tables()`** (raised 2026-12-19) — verified, it
    is listed under the `-- security` comment in the purge list. A closing agency's security audit
    trail is **deleted** today. The two-phase MFA design must confront this: an MFA operation record
    is security-audit evidence, and purge-or-retain is an owner decision, not an implementation
    detail.
15. **Absence of failed webhook rows is not evidence of no failures** (raised 2026-12-19).
    `billing_claim_webhook_event` sits on the same broken path, so a webhook failing *because* `app`
    was unreachable could not write a failure row either. Only Stripe's own delivery log can answer.
16. **Hard lower bound on the exposure window** (raised 2026-12-19): the eight webhook ledger rows
    dated 2026-11-24 15:48 → 2026-12-08 16:49 were written through `service.schema('app')`, so the
    `app` schema was **demonstrably exposed** through PostgREST for at least that period.

## 8. Frozen and gated workstreams

| Workstream | State |
| --- | --- |
| Marketing | **FROZEN.** Worktree, branch and candidate `7b7527400fa2ffb461432361181062e29aff4544` verified unmodified |
| Account closure deployment | **GATED** — separately controlled; `ACCOUNT_CLOSURE_RUNNER_SECRET` untouched |
| WP8 financial reporting | **GATED** — 4 of 12 decisions blocking |
| Document Integrity | Assessment complete; remediation **not authorized** |
| DR-A | **No implementation exists.** 8 of 15 decisions blocking |
| Platform Administration | Proposed only |
| Vehicle Intelligence | Proposed only |

## 9. Documentation produced for this assessment

Paths are repository-relative to `E:\pevvy-master-integration`.

| Document | Path |
| --- | --- |
| This checkpoint | `Roadmap/Handover/Claude/PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md` |
| Master directive (archived) | `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` |
| Specialist prompts | `Roadmap/Prompts/PEVVY_AGENT_*_PROMPT_20261219.md` |
| Specialist assessments | `Roadmap/Reports/PEVVY_*_ASSESSMENT_20261219.md` |
| Independent review | `Roadmap/Reports/PEVVY_INDEPENDENT_ASSESSMENT_REVIEW_20261219.md` |
| Master assessment | `Roadmap/Reports/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_REPORT_20261219.md` |
| Owner decision register | `Roadmap/Reports/PEVVY_OWNER_DECISION_REGISTER_20261219.md` |
| Proposed roadmap updates | `Roadmap/Reports/PEVVY_MASTER_ROADMAP_PROPOSED_UPDATES_20261219.md` |
| Proposed tracker updates | `Roadmap/Reports/PEVVY_FEATURE_TRACKER_PROPOSED_UPDATES_20261219.md` |
| Implementation plan | `Roadmap/Reports/PEVVY_PROPOSED_IMPLEMENTATION_PLAN_20261219.md` |
| Dependency map | `Roadmap/Reports/PEVVY_IMPLEMENTATION_DEPENDENCY_MAP_20261219.md` |

### Directory mapping (per directive §16.1)

The directive proposed `Roadmap/Decisions/` and `Roadmap/Evidence/`. **Neither exists**, and the
established equivalents are used instead rather than creating parallel systems:

| Directive proposed | Established location used | Evidence for the mapping |
| --- | --- | --- |
| `Roadmap/Decisions/` | `Roadmap/Reports/` | `PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md` and `PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md` already live there |
| `Roadmap/Evidence/` | `Roadmap/Reports/Screenshots/` for visual evidence; textual evidence embedded in the reports | `Roadmap/Reports/Screenshots/SecurityDepositManagement/` already exists |

## 10. Authoritative documents that must not be overwritten without approval

- `Roadmap/RoadMapFiles/MASTER_ROADMAP.md`
- `Roadmap/RoadMapFiles/FEATURE_TRACKER.md`
- `Roadmap/Reports/PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md`
- `Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md`
- The eleven documents in `Roadmap/Handover/Claude/`

## 11. Exact authorization boundary at this checkpoint

**Authorized:** read-only investigation; assessment documentation; planning; proposed roadmap
amendments; owner decision registers; future execution prompts marked DRAFT; independent review.

**Not authorized:** application source changes; migrations; database or configuration changes;
staging mutations; deployment of any kind including Edge Functions; production access; Stripe or
authentication configuration; live email; account closure execution; modification of certified
candidates; Marketing resumption; **git commits and pushes**.

## 12. Next recommended action

1. Obtain owner confirmation of staging sign-in and TOTP — it is one sentence and unblocks the whole
   Fleet and DR-D acceptance chain.
2. Obtain an approved test email address so public booking can be closed end to end.
3. Review and approve the owner decision register, starting with the minimum set needed to authorize
   the first implementation package.
4. Decide whether to deploy the certified invoice hardening `2c4def5` — a database-only change with a
   byte-identical frontend, the lowest-risk release currently available.
5. Approve the account closure lineage reconciliation before either closure function is deployed.

**Do not begin implementation until the owner authorizes a specific package.**

---

## 2026-12-20 — Codex handover reconciliation: C1 release paused

**Current disposition: C1 INVOICE HARDENING NOT APPLIED; STAGING DATA API DISABLED; OWNER RELEASE/RESTORATION DECISION REQUIRED.** This dated read-only reconciliation supersedes the repository-clean statement and candidate status above where they conflict. It does not authorize a migration, Data API change, promotion, deployment or production access.

### Repository and release facts rechecked

- Primary `E:\pevvy-master-integration`, branch `integration/master-roadmap`, HEAD `213008b88c8447845655f89550d2a56c3f2c7d5f`. It is dirty: `PEVVY_ACCOUNT_CLOSURE_LINEAGE_INTEGRATION_PROPOSAL.md` is modified; 2026-12-19/20 prompts, assessments and reports are untracked. All preserved. **Correction:** current `git rev-list --left-right --count origin/integration/master-roadmap...HEAD` returns `0 11`: local is 11 commits ahead and 0 behind `origin/integration/master-roadmap` at `bec81a356642aa16529443cc6834f0a0a4a9e1d2`. No pull is needed; no push is authorized.
- Secondary `E:\pevvy-followon`, branch `integration/invoice-hardening`, SHA `2c4def5666582f2edd61794f0aa58e9091ddb796`, clean and equal to its remote branch. It descends from `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`.
- Fresh `origin/staging` is still `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`. Candidate not promoted.
- Linked project `yeklucfthspvejlkffln`; read-only migration list: 215 matching through `20261230100000`, one local-only `20261231100000_invoice_number_authorization.sql`, zero remote-only or divergent. File SHA-256 `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.
- Actual deployed `app.assign_invoice_number(uuid, public.invoice_kind)` remains SECURITY DEFINER, pinned empty search path, executable by authenticated but not anon. Read-only source predicates show no `auth.uid()`, role, membership or billing helper and counter update keyed by caller-supplied organization. C1 migration remains unapplied.
- Safe keyed REST GET: HTTP 503 `PGRST002`; **Data API currently disabled**. Auth settings remain reachable (HTTP 200), signup disabled and anonymous sign-in false. Host root returned 200 and `noindex`. With Data API disabled, database-backed staging application paths are not normally available.
- Latest read-only backup inventory: seven completed physical backups; latest `2026-12-20T07:29:15.370Z`; PITR off. Named recovery operator and separate-project restore readiness remain unconfirmed in current owner evidence. One `pg_stat_activity` snapshot showed no other active session and no idle transaction. The reported 431-second drain is historical; Edge invocation logs remain unavailable.
- CI run `50575306232` was rechecked: candidate SHA matches, success, 11/11 gates; 303 test files / 6,219 tests. Candidate delta is baseline file + one migration + one test; no frontend or Edge Function change.

### Authorization and next action

The C1 report header says owner-approved, but its own §7 leaves recovery and Data API owner gates outstanding; the owner decision register is assessment-only and lists C1 as pending. The 2026-12-20 Codex handover authorizes read-only reconciliation and documents only. Do not assume earlier ChatGPT approval reached this execution. No migration or dashboard action occurred.

First obtain an owner decision: (1) restore staging Data API to the previously recorded `public`-only setting (keep signup and anonymous sign-in disabled), or (2) authorize a fresh controlled C1 migration-first release. For option 2, require current named recovery operator/separate-project readiness and repeat all time-sensitive isolation/drain/writer checks; the prior 431-second drain does not carry forward. No action is permitted until owner authorization.


---

## 2026-12-20 — Owner-selected Data API restoration and C1 continuation

**Current disposition: DATA API RESTORED AND READ-ONLY VERIFIED; C1 STILL NOT APPLIED; FRESH RELEASE AUTHORIZATION REQUIRED.** This section supersedes the earlier Data API-disabled status and its recommendation to choose restore versus release. Owner chose restoration. Codex did not change dashboard controls.

- Public REST returned expected anonymous 401/42501; `app` and `graphql_public` request profiles returned HTTP 406/PGRST106, Invalid schema. Exposed schemas are public only; `app` and `graphql_public` remain private/unexposed. Auth settings returned HTTP 200, signup disabled and anonymous sign-in disabled. Host root returned HTTP 200.
- Live migration inventory remains 215 applied through `20261230100000`, one local-only pending `20261231100000_invoice_number_authorization.sql`, zero remote-only/divergent. Current source SHA remains `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`; C1 candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` remains clean/equal to its remote branch.
- Latest backup listing: seven completed physical backups, latest `2026-12-20T07:29:15.370Z`; PITR off. Current recovery operator, separate-project recovery readiness and possible cost/subscription effects require fresh owner confirmation. Historical drain is stale; a new isolation/drain is required.
- Candidate checksum meanings: `9d7e924...f6d20` is the ordered-name SHA-256 of the 216 migration paths; `65903658...56782` is SHA-256 of migration file bytes; `341202f6d55874582d6a14727d2e489dd3ea8d16` is the Git blob ID. All reproduced and distinct.
- Current report, consolidated owner request and programme plan are linked from `PEVVY_CODEX_HANDOVER_RECONCILIATION_REPORT_20261220.md` and the four dated proposed reports. No migration, deployment, database write or production access occurred.

### 2026-12-20 — consolidated planning documents completed

The formerly missing consolidation documents now exist under `Roadmap/Reports/`:

- `PEVVY_CORE_MASTER_ASSESSMENT_REPORT_20261220.md`
- `PEVVY_CORE_IMPLEMENTATION_DEPENDENCY_MAP_20261220.md`
- `PEVVY_CORE_PROPOSED_IMPLEMENTATION_PLAN_20261220.md`
- `PEVVY_CORE_PROPOSED_MASTER_ROADMAP_UPDATES_20261220.md`

They are proposals and evidence consolidation, not feature authorization. C1 later received conditional release clearance; the named recovery operator, backup suitability, separate-project restore eligibility and cost gate remains open. C2 snapshots differ (210 migrations / 277 files / 5,687 tests in one report versus a later 304-file / 6,230-test integration baseline); no current C2 candidate certification is asserted.

### 2026-12-21 — C1 final clearance and recovery gate

The owner authorized exact C1 execution conditional on recovery readiness and fresh preflight. Keep Data API enabled until recovery readiness is evidenced. Fresh live checks: Data API ON/public-only; `app` and `graphql_public` return PGRST106; signup/anonymous sign-in OFF; 215 applied / one C1 migration pending; candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` and migration SHA `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782` match. Latest CLI backup is `2026-12-20T07:29:15.370Z` COMPLETED, PITR off.

Next: obtain the owner's named recovery operator, responsibilities, backup suitability confirmation, separate-project restore eligibility and cost/plan facts via the exact Dashboard procedure in the C1 release report. Do not create/restore a project, upgrade, disable Data API or apply migration before this gate passes. Then fresh-check writers, Stripe, scheduler and competing release; owner disables API; run a new >400-second drain with interval DB checks; apply only C1 and promote exact candidate after post-migration gates.

Current C3 addendum summarizes two restricted owner exports and current PGRST106 checks; historical gateway coverage remains incomplete and no all-clear exists. C2 integration/certification approval remains separate from deployment/activation. A staging CLI organization project-metadata list was inadvertently run; it returned metadata including production metadata, but no production database/API request or mutation. This deviation is disclosed in the C1 report; do not repeat org-wide listing.

Marketing worktrees remain untouched. Broker/OTA remain on hold; production unauthorized. No code, migration, staging data, Edge Function, schedule, backup or deployment changed.

## 2026-12-21 C1 recovery-clearance update

Owner recovery readiness is established by direct Dashboard inspection, as summarized in the C1 release report: designated operator is the owner; seven completed physical backups, latest 2026-12-20 07:29:15 UTC; Restore to New Project available without subscription upgrade; estimated incremental compute $9.68/month, disk $0; no restore is authorized or tested. No Data API isolation or migration has occurred. Fresh release facts still needed are current Stripe delivery/no-payment-test status, absence of external/direct/service-role staging writers, and current Hostinger staging auto-deploy/recovery controls. C1 remains pending those operational confirmations and subsequent isolation/migration gates. The original assessment-only status paragraphs above are historical and superseded by owner approvals and this addendum.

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

