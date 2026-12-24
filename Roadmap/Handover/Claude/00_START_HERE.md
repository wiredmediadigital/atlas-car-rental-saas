# PEVVY Core Product — Claude Start Here

## 2026-12-20 Codex continuation update

This note supersedes the staging snapshot below for current C1/repository work. The owner has conditionally authorized exact C1 execution and promotion after recovery readiness and fresh live gates. Read-only checks show Data API ON/public-only; `app` and `graphql_public` remain unexposed (`PGRST106`); signup and anonymous sign-in remain disabled. Candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` is not promoted. Recovery operator, backup suitability, separate-project restore eligibility and cost remain unverified; keep Data API ON until this gate passes. Do not use the previous 431-second drain as current evidence. See [Codex handover reconciliation](../../Reports/PEVVY_CODEX_HANDOVER_RECONCILIATION_REPORT_20261220.md), [C1 release report](../../Reports/PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md), and [C3 evidence report](../../Reports/PEVVY_C3_SECURITY_INCIDENT_EVIDENCE_REPORT_20261220.md).

**Prepared:** 2026-12-17
**Core Product worktree:** `E:\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Verified starting HEAD:** `e73157154708e1319a95c95c9ebb435607b58aa7` (documentation-only DR-D operational record)
**Certified/deployed application source:** `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`
**Live `origin/staging`:** `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`
**Supabase staging:** `yeklucfthspvejlkffln`
**Latest observed migration:** 208 applied through `20261223100000`; local/remote lists reconcile with zero pending, divergent, or remote-only versions.

## Current disposition

**PEVVY CORE PRODUCT — CLAUDE ENGINEERING HANDOVER PREPARED — DR-D R4.1 DEPLOYED — EARLY-HANDOVER OWNER UAT FAILURE REOPENED — FORMAL ACCEPTANCE PENDING.**

DR-D R4.1 is deployed and its operational release checks passed. Formal DR-D acceptance is still open. The owner's latest authenticated staging UAT reports that a future Reserved rental cannot complete the early-handover preview with “Keep the agreed hire price”; the preview is unavailable and Hand over stays disabled. The updated interface is visibly deployed. The exact failing RPC response and rental identity are not established. Reopen R4.1-01 and the domain-error part of R4.1-12. Do not assume the old formatted-odometer defect is recurring or that the editable-rate option has the same failure.

The current local form/schema and live RPC signature appear compatible by read-only inspection, but no authenticated request was made and no mutating preview was invoked against staging. Treat this as a diagnostic gap, not as a confirmed frontend or database root cause. The safest first action is captured in [04](04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md) and [09](09_CLAUDE_INITIAL_EXECUTION_PROMPT.md).

## Required reading order

1. Root `AGENTS.md` and `DESIGN.md`.
2. This handover, then [04 — DR-D current state](04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md), [05 — certification evidence](05_CERTIFICATION_AND_DEPLOYMENT_EVIDENCE.md), and [06 — UAT plan](06_OWNER_UAT_AND_ACCEPTANCE_PLAN.md).
3. [03 — settled commercial policies](03_COMMERCIAL_POLICIES_AND_INVARIANTS.md), then [01 — architecture](01_PRODUCT_AND_ARCHITECTURE.md).
4. [02 — roadmap/workstreams](02_ROADMAP_AND_WORKSTREAM_STATUS.md), [07 — staging/recovery runbook](07_STAGING_RELEASE_AND_RECOVERY_RUNBOOK.md), and [08 — Marketing boundaries](08_MARKETING_AND_INTEGRATION_BOUNDARIES.md).
5. Use [10 — source reference index](10_SOURCE_REFERENCE_INDEX.md) to open the authoritative implementation and evidence. The existing DR-D report and Core Product checkpoint remain primary evidence sources; historical entries are not current blockers where superseded by their later dated entries.

## Immediate task

Investigate the reopened early-handover failure using the existing staging owner evidence and current deployed implementation. First identify the rental by an owner-supplied identifier or directly corroborated evidence; do not infer its identity from January 25 and odometer alone. Obtain the actual RPC error details through an authorized authenticated browser/session or owner-provided browser network capture/log. Do not invoke preview or confirmation on staging, alter the rental, change migration/source state, push, or deploy under the handover authorization.

If the exact failure cannot be recovered with currently available read-only evidence, report what is known and the minimum authorized evidence needed. Do not change code, tests, migrations, staging financial facts, or release state as part of this handover.

## Hard boundaries

- This handover is documentation and read-only investigation only. No feature implementation or deployment is authorized by it.
- Do not access or mutate production; production project reference is intentionally omitted here.
- Do not modify, clean, stash, merge, cherry-pick, reset, delete, or promote any Marketing worktree or branch. Terminal 2 Marketing remains **ON HOLD**.
- WP8 remains **GATED**; DR-A remains **DEFERRED** until DR-D formal acceptance. Do not add readiness gates or other roadmap work.
- Do not repeat the completed R4.1 canonical suite/build/migration replay without a changed input or demonstrated need.
- Do not expose environment values, credentials, customer information, tokens, or secrets.

## Verified live snapshot

Read-only checks on 2026-12-17 observed remote `staging` at the certified source; the linked project ref matches. The migration list contains 208 matching local/remote versions through `20261223100000`. Data API is reachable and returns the expected anonymous `401 / 42501` privilege refusal; Auth settings report signup disabled and anonymous sign-ins disabled. Storage list returns HTTP 200; Storage RLS is enabled, 30 policies remain, and all three temporary R4.1 barriers are absent. Webhook ledger has six `applied` and two `ignored_unknown_customer` records, with no pending, processing, or failure-marked records. The staging host and `robots.txt` return HTTP 200 and retain `noindex`, `nofollow`, `noarchive`, and crawl-disallow protections. Hostinger deployment records and Edge Function invocation logs were not available. Recovery readiness remains owner-attested, not restore-tested.

## Handover map

- Policies: [03](03_COMMERCIAL_POLICIES_AND_INVARIANTS.md)
- Architecture: [01](01_PRODUCT_AND_ARCHITECTURE.md)
- Roadmap status: [02](02_ROADMAP_AND_WORKSTREAM_STATUS.md)
- All 17 findings and reopened defect: [04](04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md)
- Test/deployment evidence: [05](05_CERTIFICATION_AND_DEPLOYMENT_EVIDENCE.md)
- Accepted and pending owner cases: [06](06_OWNER_UAT_AND_ACCEPTANCE_PLAN.md)
- Release procedure: [07](07_STAGING_RELEASE_AND_RECOVERY_RUNBOOK.md)
- Marketing isolation: [08](08_MARKETING_AND_INTEGRATION_BOUNDARIES.md)
- Initial Claude task prompt: [09](09_CLAUDE_INITIAL_EXECUTION_PROMPT.md)
- Authoritative files and symbols: [10](10_SOURCE_REFERENCE_INDEX.md)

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
