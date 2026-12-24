# Proposed Master Roadmap Reconciliation — 2026-12-20

**Proposal only.** The authoritative Master Roadmap has already received a factual C1 restoration update. The remaining updates below are proposed status and sequencing clarifications; they do not activate any work package or approve commercial policy.

## Current package dispositions to preserve

| Work package | Proposed authoritative wording |
|---|---|
| C1 invoice authorization | Certified candidate `2c4def5666582f2edd61794f0aa58e9091ddb796`; live migration pending; current Data API restored public-only; release authorization and fresh recovery/isolation gates outstanding. Do not say deployed/accepted. |
| C2 account closure | Candidate `08d0adfb640bc9cd5dea7065b833c6461c695f81` reported certified but held out of staging; environment/purge guard and independent owner approval outstanding. |
| DR-A | Assessment only; no application implementation; A1–A11 and schema-shaped decisions pending. |
| Commercial deposit | Separate integrity findings from policy; B1–B4 pending; no checkout gate is approved by the assessment. |
| Public Booking | Existing public request/lead workflow and opt-in boundary retained; form/conversion changes proposed only; shared conversion function needs single owner. |
| Fleet | Current Fleet work reported deployed, owner UAT incomplete. 75 labels exist in proposal, canonical enum IDs and public visibility pending; equipment expansion not implemented. |
| Guided rental | Four stages are Reservation, Rental preparation, Checkout and vehicle handover, Return and financial settlement. Derived/advisory proposal only; no duplicate status or unapproved mandatory gate. |
| DR-D | Implementation and deployment are distinct from owner acceptance. Retain targeted commercial acceptance as an outstanding item where current UAT evidence says so. |
| Document Integrity | Assessment only; no remediation authorization. |
| WP8 | GATED; accounting decisions and accepted upstream financial contracts required. |
| MFA / Edge | Proposals/follow-up hardening only; retain service-key/audit retention and Edge runtime coverage gaps. |
| Platform Administration / Vehicle Intelligence | Proposed only; no route, operator role or catalogue implementation authorized. |
| Marketing | Frozen/ON HOLD; isolated worktree unchanged. |
| Broker/OTA | On hold. |
| Production | Not authorized. |

## Sequencing and ownership proposals

1. Complete C1 under a fresh controlled release authorization, then keep C2 a separate candidate/release.
2. Before overlapping DR-A, deposit and Public Booking implementation, assign a single `convert_booking_lead` integration owner and reconcile all branches into one complete function body covering both taxed and legacy paths.
3. Resolve owner decisions and confirm current effective DB contracts before migration authorship; do not base security claims only on migration-text searches.
4. Before 75-value equipment migration, make current UI and CSV code preserve unknown values, then jointly add enum IDs and the public SQL privacy filter, then release the supporting grouped/search UI.
5. Guided workflow is derived/advisory unless the owner separately approves exact mandatory safeguards. Do not use `confirmed_at` as universal readiness evidence.
6. Do not activate WP8 until its accounting decisions are approved and DR-D inputs are accepted. MFA, Edge quality and Platform Admin each require separate security/certification plans.

## Evidence and status corrections

- The prior 9d7e migration checksum is ordered migration-path inventory hash, not C1 migration-file hash. File SHA is `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`.
- Local `integration/master-roadmap` is 11 commits ahead and zero behind `origin/integration/master-roadmap`; do not call it 11 behind and do not pull/reset.
- Assessment/proposal presence is not implementation. A referenced missing master assessment/dependency map/plan/proposed-roadmap document was not present at its stated path; this report and companion files now supply planning consolidation from existing evidence.
- Staging Data API is now restored and verified with public-only schema exposure. The C1 migration remains pending and the prior drain is stale.

## Adoption gate

Review these wording changes against current source and owner decisions before merging them into any shared branch. The local integration worktree is dirty and contains preserved untracked reports; no pull, push, reset or cleanup was performed. No proposed commercial policy has been written into an approved decision register by this document.

