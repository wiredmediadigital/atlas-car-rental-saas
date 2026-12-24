# PEVVY Core Proposed Implementation Plan — 2026-12-20

**Status: proposed; not execution authorization.** Sequence minimizes risk and respects owner decisions. See [dependency map](PEVVY_CORE_IMPLEMENTATION_DEPENDENCY_MAP_20261220.md) and [owner register](PEVVY_OWNER_DECISION_REGISTER_20261220.md).

## Phase 0 — C1 release decision and controlled execution

**Current state:** Data API restored public-only and independently verified. C1 migration remains pending. Do not implement or recertify candidate. Candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` has CI 11/11.

1. Send one current owner request covering recovery operator; latest completed backup suitability; separate-project restore readiness and costs; no competing writer/payment test; Data API OFF during new window, Auth restrictions unchanged; Storage-freeze N/A for function-only migration; fresh drain; exact migration and non-force source promotion authorization.
2. Once authorized, revalidate project/ref/source/migration hash, competing release, recovery and external writers; owner turns Data API OFF. Repeat >400s drain plus interval transaction/activity observations. Edge invocation log absence remains a qualification.
3. Apply only `20261231100000_invoice_number_authorization.sql`, verify exact migration 216 and deployed function contract/grants/callers/schema privacy, then promote only exact candidate non-force. Verify served frontend and availability; as database-only candidate, frontend artifact is expected identical but verify rather than assume.
4. Owner restores public-only Data API; verify public REST reachable, app/graphql profiles rejected, Auth stays restricted.

## Phase 1 — targeted security and financial integrity corrections

After independent source verification of the recorded defects and separate approval:

- Restore `deposit_held_minor` protections on INSERT and UPDATE, and test derived financial facts/privilege boundary against real PostgreSQL. Do not couple this restoration to deposit collection policy.
- Address high-impact completed-rental deletion integrity (independent review R-05) with a focused database test and forward-only fix if confirmed. Re-read current effective triggers; do not rely on migration text alone.
- Correct closure response raw-error handling (R-24) and public-booking forwarded-IP/rate-limiter verification (R-26) where reachable and approved.
- Add a mechanical invariant test that `app` is excluded from exposed schemas (R-27). Never expose it.
- Fix `gps-provider` credential/baseUrl/private-address issue (R-23) before any function deployment; it is currently reported undeployed.

Each item needs owner authorization where touching security/accounting. Do not change financial policy under the label of “guard restoration.”

## Phase 2 — C2 account closure lineage

Reconcile account-closure isolation changes and current lineages without changing C1 candidate. Preserve candidate `08d0adfb640bc9cd5dea7065b833c6461c695f81` and the later integration baseline of 304 files / 6,230 tests as a distinct snapshot, not as current C2 certification. Verify the intended C2 candidate, migration inventory and test baseline before integration. Require a project/environment guard for every destructive purge, account closure owner approval, explicit `CLOSURE_NOTICE_ENVIRONMENT`, keep Edge functions held until separately authorized and verify workflow is non-scheduled on staging. Re-certify C2 and any shared test inventory changes; no automatic deployment.

## Phase 3 — DR-A, deposits and public-booking conversion as one coordinated dependency group

First resolve the blocking decisions, then nominate one lead for `convert_booking_lead`:

1. DR-A A1–A11 decisions and schema-shaped questions; re-derive actual effective triggers/functions and write paths. Confirm role/state semantics, driver/hirer/reassignment scope, customer insert annotation, international phone/country capture, customer resolver signature, public request privacy and data retention.
2. Deposit B1–B4: agency default vs hierarchy, freeze point, collection/waiver, satisfaction arithmetic. Independently resolve high-severity write guards first.
3. Public booking form/confirmation changes maintain request → lead, opt-in and privacy. Require controlled test email and conversion UAT.
4. Compose taxed and legacy conversion branches in one transaction and migration/function body; preserve identity resolution and deposit provenance. Add uniqueness/concurrency/tenant tests and regression fixtures for existing reservations.

Do not write parallel conversions or let separate migrations overwrite the same RPC. No policy recommendations become accepted without owner answers.

## Phase 4 — Fleet history and equipment expansion

- Verify the DEMO-003/RNT-00002 prior-vehicle omission with owner/UAT. Decide OD-2 draft inclusion and OD-3 history scope. Mark historical completeness according to assignment-lineage coverage.
- Obtain D1 canonical equipment identifiers and public visibility decision. Correct Fleet assessment’s enum and CSV findings using IR-28/29/30. Implement frontend tolerance/preservation before adding values; then one additive enum migration with SQL-side public projection filter; then searchable/grouped interface and CSV import/export round-trip.
- Keep tracking/dash-camera values out of public projection server-side. Test privacy, aliases, old/new values, ordering and unrelated vehicle saves across migration window.

## Phase 5 — guided workflow and Document Integrity

Guided workflow remains derived from authoritative records, no duplicate lifecycle table. Obtain D2/OD-1/OD-3 and clear historical `confirmed_at` inconsistency. Start advisory-only unless owner approves specific mandatory safeguards; physical return remains separate from final financial settlement.

Document Integrity remains assessment-only. Define immutability, hash write protection, attachment/version chain, void/replacement semantics and backfill policy before any migration. Verify fresh generated PDFs and historical records without rewriting issued documents. Owner acceptance requires actual rendered output, not adapter assertions.

## Phase 6 — WP8, MFA, Edge quality, Platform Administration and Vehicle Intelligence

- WP8 stays GATED until metric definitions, tax/credit/deposit treatment and owner accounting decisions are closed. Consume existing authoritative ledgers; do not build a competing settlement model.
- MFA two-phase recovery follows owner decision on service-key custody and security-event retention on account closure; specify crash/failure/idempotency and recovery proof.
- Edge Function quality: close reachable security defects first, adopt a truthful Deno quality check (advisory before blocking), test runtime input/error behavior, do not deploy functions without own release authorization.
- Platform Admin requires separate operator identity, least privilege, audit and two-operator decisions; no service key in browser, no app schema exposure.
- Global vehicle catalogue requires licensing/provenance decisions. Vehicle duplication/intelligence follows only approved field-copy and source contracts; never copy financial or rental lifecycle history.

## Certification and release discipline for each authorized package

Agree candidate boundaries before editing. Lead owns migration order, generated types, canonical test baseline and shared integration files. For DB changes use fresh PostgreSQL migration replay, actual SQL authorization/tenant/concurrency tests, account-closure purge checks and post-migration contracts. For UI changes follow `DESIGN.md` and authenticated/responsive owner acceptance. Certify candidate SHA exactly; keep deployment and formal acceptance separate. Do not combine unrelated migrations or promote a candidate because another package’s release gate is green.


## Addendum — Core Rental UX package and deposit integrity findings

Add a bounded, presentation-only Core Rental UX package containing (1) the like-for-like invoice replacement warning correction and (2) the responsive three-column Optional Products catalogue with search/category filters, compact cards, expandable price/tax detail, aligned quantity/price/actions, individual Add controls, collapsible catalogue and retained custom-charge action. Preserve all pricing, tax, product lifecycle, protection and invoice eligibility rules. This is proposed planning, not implementation authorization.

Separately track the confirmed F1 and F3/INS deposit security/lifecycle defects for a forward-only guard migration and native PostgreSQL certification. Keep F2 public lead conversion deposit behavior outside that package until explicit commercial policy is approved. No changes were made under the acceptance-reconciliation directive.
