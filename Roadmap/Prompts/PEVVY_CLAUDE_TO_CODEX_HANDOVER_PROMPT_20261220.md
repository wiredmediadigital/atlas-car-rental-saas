# PEVVY — CLAUDE TO CODEX EXECUTION HANDOVER

## 1. Context

Claude Code has reached its usage limit. Codex is taking over as the primary engineering agent for PEVVY.

Continue from the existing execution checkpoint. Do not restart the assessment programme, repeat completed work or assume that planned features have been implemented.

Primary worktree: `E:\pevvy-master-integration`
Primary roadmap branch: `integration/master-roadmap`
Secondary application worktree: `E:\pevvy-followon`
Repository: `wiredmediadigital/atlas-car-rental-saas`
Authorized staging Supabase project: `yeklucfthspvejlkffln`

Production access and deployment are strictly unauthorized.

## 2. Mandatory documentation review

Read `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `MASTER_ROADMAP.md`, `FEATURE_TRACKER.md`, `Roadmap/Handover/Claude/`, and `Roadmap/Reports/PEVVY_OWNER_DECISION_REGISTER_20261220.md` before implementation. Locate and read the latest master multi-agent assessment, independent review, dependency map, proposed plan, proposed roadmap/tracker updates, execution checkpoint, invoice security release evidence, and seven specialist assessments. Determine which commissioned documents exist; do not infer completion from a reference in another report.

## 3. Immediate priority — interrupted staging security release

Last known candidate:

- Branch `integration/invoice-hardening`, SHA `2c4def5666582f2edd61794f0aa58e9091ddb796`.
- Previous staging SHA `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`.
- Migration `20261231100000_invoice_number_authorization.sql`.
- Expected migration inventory 215 → 216.
- Certified inventory 303 files / 6,219 tests; certification run `50575306232`, result 11/11.
- Claude reported Data API OFF and a 431-second drain. Those are historical observations, not current proof.

Perform read-only reconciliation of actual staging migration inventory, remote staging branch SHA, deployed function definition and authorization predicates, current Data API configuration, staging availability, backup/recovery position, incomplete release operations, and current authorization evidence. Do not reapply an applied migration. If Data API is disabled, report immediately and prioritize a safe release completion or restoration decision. If migration is outstanding, obtain fresh explicit owner authorization after presenting current release state and revalidated prerequisites. If partially applied, establish exact recovery checkpoint before proceeding.

The `app` schema must stay private; only `public` and `graphql_public` may be exposed. No extra migrations, Edge Function deployments, scheduler activation or backup restoration are authorized.

## 4. Preserve all existing work

Inspect Git status, worktrees, branches, commits and untracked files. Do not reset, clean, stash, discard, force-push or overwrite. Preserve account-closure and invoice-hardening lineages. Marketing stays frozen in its existing isolated worktree. Broker and OTA work stays on hold. Do not merge or resume these workstreams.

## 5. Consolidated Core programme

After the interrupted release is reconciled, establish actual status of DR-A identity/Do Not Rent; telephone normalization and duplicate resolution; public booking and lead conversion; automatic deposits and lifecycle integrity; fleet rental history; early checkout/overlapping reservations; 75-feature equipment expansion and CSV/interface compatibility; guided rental workflow; DR-D acceptance; Document Integrity; WP8 accounting; Edge Function gates; two-phase MFA recovery; account-closure lineage; Platform Administration; Global Vehicle Catalogue; Vehicle duplication and Vehicle Intelligence.

Represent the guided rental stages as: 1) Reservation, 2) Rental preparation, 3) Checkout and vehicle handover, 4) Return and financial settlement. Progress must derive from authoritative records with contextual next actions and approved safeguards. Do not build a competing lifecycle.

## 6. Multi-agent execution governance

Codex is lead orchestrator. Use specialist agents where available, with at most three concurrent unless resources and owner authorization permit more. Maintain independent review/certification. The lead exclusively coordinates migration numbering, canonical test baseline, generated DB types, authoritative roadmap/tracker, shared release manifests and staging slot. If delegation is unavailable, work sequentially and disclose that; never claim a review that did not occur.

## 7. Documentation and handover

Preserve Claude reports/evidence. Save this prompt as `Roadmap/Prompts/PEVVY_CLAUDE_TO_CODEX_HANDOVER_PROMPT_20261220.md`. Create `Roadmap/Reports/PEVVY_CODEX_HANDOVER_RECONCILIATION_REPORT_20261220.md`. Update the existing execution checkpoint, not a competing checkpoint system. Record actual repository/staging state, full SHAs, migration/test inventories, completed/incomplete operations, authorization boundaries, owner decisions, missing evidence, next work package, blockers and limitations. Exclude secrets and unnecessary personal information.

## 8. Execution authority

This prompt authorizes read-only reconciliation, documentation review and handover reporting only. It does not authorize implementation, migration, deployment, production access, destructive operations or unrelated changes. First reconcile the interrupted release. Then present minimum owner decisions and recommended implementation order. Stop for explicit owner authorization. Do not repeat the entire multi-agent assessment unless a specific evidence gap requires targeted review.
