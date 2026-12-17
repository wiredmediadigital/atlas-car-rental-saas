# PEVVY Core Product — Claude Start Here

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
