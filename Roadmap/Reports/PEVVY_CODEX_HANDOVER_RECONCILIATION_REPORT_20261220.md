# PEVVY Codex Handover Reconciliation — 2026-12-20

## Current disposition

**Owner has approved conditional C1 execution; the candidate is not applied or promoted; recovery readiness remains unproven.** Current read-only checks confirm the Data API is enabled and exposes `public` only, Auth restrictions remain disabled, and candidate/live migration identities match. Do not disable the Data API until recovery readiness passes. The prior 431-second drain is historical.

## Repository and candidate state

| Item | Observed state |
|---|---|
| Primary worktree | `E:\pevvy-master-integration`, branch `integration/master-roadmap`, HEAD `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| Primary worktree status | Dirty, preserved. The account-closure lineage proposal was already modified; this continuation also updates the Claude start/checkpoint, owner register, C1 release report, Master Roadmap and Feature Tracker and creates the handover reconciliation plus four 2026-12-20 programme documents. Existing untracked specialist prompts/reports/checkpoint remain preserved. No source or migration files changed; no commit was made. |
| Primary remote integration head | `origin/integration/master-roadmap` observed at `bec81a356642aa16529443cc6834f0a0a4a9e1d2`; local is **11 commits ahead, 0 behind**. `git rev-list --left-right --count origin/integration/master-roadmap...HEAD` returned `0 11`. |
| Secondary worktree | `E:\pevvy-followon`, branch `integration/invoice-hardening`, HEAD `2c4def5666582f2edd61794f0aa58e9091ddb796`, clean and equal to `origin/integration/invoice-hardening`. |
| Candidate ancestry | Candidate descends from prior staging `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`. |
| Remote staging | `origin/staging` freshly observed at `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`. Candidate has not been promoted. |
| Candidate source delta | Exactly `scripts/test-baseline.json` modified, one new migration and one new migration regression test; no frontend or Edge Function delta. |

The primary worktree also contains all 33 registered worktrees; Marketing worktrees were only listed and left untouched. Do not clean or overwrite any existing state.

## Interrupted C1 release reconciliation

### Database migration and deployed function

Read-only `supabase migration list --linked` used the linked project metadata `yeklucfthspvejlkffln`:

- **215 matching applied migrations** through `20261230100000`.
- **1 local-only pending** migration: `20261231100000_invoice_number_authorization.sql`.
- 0 remote-only and 0 divergent versions.
- Candidate migration SHA-256: `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.

Read-only query of deployed `app.assign_invoice_number(uuid, public.invoice_kind)` confirms the migration is not applied. Function remains `SECURITY DEFINER`, `search_path=""`, executable by `authenticated`, not executable by `anon`. Its current source has no `auth.uid()`, `app.has_min_role`, `app.is_org_member`, or billing reference and updates the organization counter using the supplied organization id. The candidate adds the tenant/role and billing authorization predicates and assertion checks; this closes the known cross-tenant counter mutation path. No function or migration was changed here.

### Data API and staging availability

A prior read-only check found HTTP 503 / `PGRST002`. After the owner's Option 1 restoration, the fresh read-only check returned an expected anonymous 401/42501 on `public`, and HTTP 406 / `PGRST106` for both `app` and `graphql_public`, each explicitly “Invalid schema.” This verifies Data API availability with public-only exposure; `app` and `graphql_public` remain unexposed. Auth settings returned HTTP 200 with signup disabled and anonymous sign-in disabled. Staging website returned HTTP 200 and retained `noindex`. No dashboard settings were changed by Codex.

Historical release evidence and the current direct read-only PostgREST probes both show `public` only; `app` and `graphql_public` currently return `PGRST106`. Keep both unexposed and do not “correct” configuration drift during restoration. Current API exposure was independently rechecked on 2026-12-21; Auth settings remain signup OFF and anonymous sign-in OFF.

### Backups, recovery and activity

Fresh read-only `supabase backups list` for `yeklucfthspvejlkffln` shows seven completed physical backups, latest `2026-12-20T07:29:15.370Z`; PITR is disabled. The CLI result establishes backup inventory only. It does not establish a current named recovery operator, separate-project restore readiness, subscription/cost implications or an exercised restore. Obtain current owner confirmation before migration execution.

One read-only `pg_stat_activity` sample showed zero other active sessions and zero sessions idle in transaction. The 431-second drain reported in the release report ended Dec 20 and is not current evidence. Edge Function invocation logs are unavailable, so Edge runtime inactivity cannot be independently established. The candidate is DB-only; current function list shows seven active deployed functions, while C1 release evidence says the two account-closure functions are not deployed. No deployment occurred.

### CI and release authorization

GitHub run `50575306232` is freshly confirmed successful for candidate SHA `2c4def5…`, 11/11 gates, 303 files / 6,219 tests. CI’s guarded artifact was 222 files and byte-identical to the staging artifact, per the release report; this is a historical certified artifact fact, not a newly rebuilt artifact.

Earlier C1 candidate/certification evidence and earlier C1/C2/C3 programme decisions are distinct from the current release window. The owner has now explicitly approved this exact C1 release path, conditional on recovery readiness and fresh live gates. C2 integration/certification authorization does not authorize its deployment or account-closure activation. C3 evidence-retrieval authorization does not establish an incident all-clear.

## Current release gate — recovery readiness

The Data API is ON with `public` only exposed; `app` and `graphql_public` are unexposed. Signup and anonymous sign-in remain OFF. The latest completed physical backup shown by the CLI is `2026-12-20T07:29:15.370Z`; PITR is disabled.

The unresolved gate is the named recovery operator and their duties, confirmation that this backup is suitable for C1, Dashboard availability/eligibility for **Restore to a New Project**, and known subscription/cost implications. Supabase's current docs say new-project restore is available on paid plans with physical backups and the new project incurs separate monthly costs; do not upgrade, create or restore a project. The exact Dashboard inspection steps and forward-only C1 recovery position are in the current C1 release report. Keep Data API enabled until this gate is established. Then run fresh writer/Stripe/scheduler checks, owner disables Data API, independently verify it and perform a new >400-second drain before application.

## Completed and missing programme documents

Present: current Claude execution checkpoint; C1 staging release report; C3 incident evidence report; owner decision register; independent assessment review; proposed feature-tracker updates; seven specialist assessments (customer identity/DR-A, public booking, fleet/history, core security, commercial/deposit, platform admin/vehicle intelligence, guided rental workflow); and proposed 75-equipment catalogue.

At the start of this reconciliation, the following four commissioned documents were missing at their named paths. They have now been prepared from the seven specialist assessments, independent review, owner register and current source/release checks; they are consolidation/planning evidence and do not certify implementation or grant execution authority:

- `PEVVY_CORE_MASTER_ASSESSMENT_REPORT_20261220.md`
- `PEVVY_CORE_IMPLEMENTATION_DEPENDENCY_MAP_20261220.md`
- `PEVVY_CORE_PROPOSED_IMPLEMENTATION_PLAN_20261220.md`
- `PEVVY_CORE_PROPOSED_MASTER_ROADMAP_UPDATES_20261220.md`

The guided rental proposal exists as `Roadmap/Reports/PEVVY_GUIDED_RENTAL_WORKFLOW_ASSESSMENT_20261220.md` and its prompt exists under `Roadmap/Prompts/`; it is not implemented or accepted. Preserve its four stages: Reservation; Rental preparation; Checkout and vehicle handover; Return and financial settlement. It must derive progress from authoritative records and must not create a competing lifecycle or unapproved mandatory gates.

The specialist assessments and independent review informed the consolidation; this is not a new independent source audit of every finding. Evidence lineage and uncertainty remain stated in the master assessment and its source reports.

The guided rental proposal exists as `Roadmap/Reports/PEVVY_GUIDED_RENTAL_WORKFLOW_ASSESSMENT_20261220.md` and its prompt exists under `Roadmap/Prompts/`; it is not implemented or accepted. Preserve its four stages: Reservation; Rental preparation; Checkout and vehicle handover; Return and financial settlement. It must derive progress from authoritative records and must not create a competing lifecycle or unapproved mandatory gates.

## Preserve and restrict

- Marketing worktrees/branches remain frozen and untouched.
- Broker/OTA integrations remain on hold.
- Production remains unauthorized.
- No migration, Data API setting change, deployment, Edge Function change, scheduler activation, database mutation, reset, backup restore, commit or push was performed. The documentation listed above was prepared locally; no source or migration file changed.
- Existing worktree modifications/untracked reports and prompts are preserved; no cleanup was done.

## Next executable work package

**Current next action:** keep Data API enabled and obtain evidence for the recovery readiness gate using the exact Dashboard instructions in the C1 release report. Confirm the named operator/duties, backup suitability, separate-project restore eligibility and cost. Once this gate passes, recheck writers, Stripe, scheduler and competing-release conditions; then proceed under the already approved conditional C1 release path. No further broad release authorization is needed.

**After the C1 checkpoint is resolved:** reconcile completed assessment artifacts against current roadmap and owner decision register, without rerunning the full assessment. Correct missing-document inventory; prepare the consolidated roadmap/feature update only after owner decisions authorize packages. Start with the smallest authorized implementation package. The seven specialist assessment files are evidence, not execution authorization.

## Verification limits

Current API health is independently confirmed available with `public` only exposed; `app` and `graphql_public` are rejected. The CLI backup inventory is available, but named recovery operator, separate-project restore readiness and cost/subscription implications remain owner-confirmation items. Edge invocation logs and current Hostinger deployment-record evidence remain unavailable. No authenticated agency browser UAT was performed.

## 2026-12-21 — final C1 clearance and C3 supplementary evidence

The owner has conditionally authorized C1 migration and exact non-force source promotion. Recovery readiness remains the blocker before disabling Data API: latest completed physical backup `2026-12-20T07:29:15.370Z`, PITR off; operator, release suitability, Restore-to-New-Project eligibility and cost are unconfirmed. Keep API enabled. Exact owner dashboard steps, forward-only recovery position and UAT checklist are recorded in `PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md`.

Fresh read-only validation (2026-12-21 03:08–03:10 UTC) confirms public REST available, `app`/`graphql_public` rejected with PGRST106, Auth signup and anonymous sign-in disabled, 215 applied and one exact C1 migration pending, exact source/migration identities, and current pre-C1 function/grant state. A single `pg_stat_activity` sample is not a drain. Fresh Stripe, external-writer and scheduler attestations are still required before isolation. The current C3 addendum records 1,000 restricted owner-exported rows and current private-schema checks; it does not clear the historical exposure window.

Scope deviation disclosed: one `supabase projects list --output json` command returned organization-level project metadata including a production project's metadata. No production database/API request or mutation was made. The command was not repeated; all later staging commands were project-ref scoped. See C1 § “Scope deviation — read-only organization project metadata.”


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

