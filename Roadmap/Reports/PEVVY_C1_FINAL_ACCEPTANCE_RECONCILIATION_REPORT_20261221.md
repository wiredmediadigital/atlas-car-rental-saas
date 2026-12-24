# C1 Final Acceptance Reconciliation — 2026-12-21

## Current disposition

The owner-authenticated financial UAT for RNT-2026-00043 **passes for the demonstrated scenario** and its principal values reconcile to read-only staging rows. This does not close all C1 acceptance criteria. C1 remains deployed and operationally restored, with formal owner acceptance pending. The deposit authorization actor discrepancy is corrected below; it is no longer an unresolved membership mismatch. Confirmed deposit security defects, PDF binary/rendered evidence limitations, the replacement-warning presentation defect, and the separate billing-webhook package remain open.

No shared staging rows were changed. No mutation-capable RPC, webhook replay, source promotion, migration, deployment or production access occurred in this reconciliation.

## Repository and release identity

| Item | Verified current value |
|---|---|
| Core Product worktree | E:\pevvy-master-integration |
| Branch / HEAD | integration/master-roadmap / 213008b88c8447845655f89550d2a56c3f2c7d5f |
| C1 deployed source | 2c4def5666582f2edd61794f0aa58e9091ddb796 |
| Staging project | yeklucfthspvejlkffln |
| Expected/last reported applied migrations | 216 through 20261231100000; this directive did not re-query parity |
| C2 | 00a03c81ac2565f8363d1beee1282e151c090bde, certified but undeployed |

The primary worktree already contained unrelated modified and untracked documentation. They were preserved. No source, tests or migrations were changed by this work; no commit was created.

## 1. Owner financial UAT — PASS for the tested scenario

Owner UAT occurred December 21, 2026. Payment and refund entries were simulated manual cash records; no real funds were intended to move.

| Stage | Owner-observed result | Read-only backend reconciliation |
|---|---|---|
| Original invoice | INV-00054: $440.00 net + $88.00 VAT = **$528.00 gross**; duplicate issuance refused in UI | Frozen original snapshot reconciles to $528.00; persisted one-live-invoice behavior and certified tests support duplicate refusal. No mutation-capable refusal probe was run. |
| Standalone concession | CRN-00036: $100.00 net + $20.00 VAT = **$120.00** against INV-00054 | Classified as obligation-reducing; adjusted obligation became $408.00 before the genuine charge change. Original invoice facts remain represented by the issued snapshot. |
| Genuine charge change | Vehicle Collection: $40.00 net + $8.00 VAT = **$48.00** | Frozen replacement facts include $40.00 extras and $8.00 corresponding VAT. Current gross rental charges are $576.00. |
| Invoice replacement | CRN-00037: $340.00 net + $68.00 VAT = **$408.00** closure credit; INV-00054 fully credited. INV-00055: $480.00 net + $96.00 VAT = **$576.00 gross** | CRN-00037 is replacement closure, not a new obligation reduction. INV-00055 carries the $120.00 standalone concession exactly once; adjusted customer obligation is **$456.00**. One current collectible invoice observed. |
| Rental payment and refund | Cash payment $500.00, then separate cash refund $44.00; final net rental payments $456.00 | Two distinct non-void USD rental-purpose rows, +$500.00 and −$44.00; no duplicate refund or residual surplus in the final state. |
| Deposit | Cash collection $300.00 and separate cash refund $300.00; release authorized for $300.00 and later settled | Two deposit-purpose transactions remain distinct from rental settlement. One authorization is linked to the refund and is settled. Collected $300.00; refunded $300.00; applied $0; held $0; no residual pending authorization. Collection with agreed deposit $0 was observed but does not approve a future mandatory-deposit policy. |
| Final state | Reserved; Paid; charges $576.00; concession $120.00; obligation/payments $456.00; due $0; deposit held $0 | Persisted and derived values reconcile to the same final position. Original rental tax is $96.00. |

This confirms the workflows as exercised, not every role, tenant, concurrency or historical case. The owner observations and prior read-only backend evidence are detailed in PEVVY_C1_OWNER_UAT_AND_BACKEND_VERIFICATION_REPORT_20261221.md.

### Deposit authorization actor reconciliation

The persisted release row and payment rows identify the same actor. A corrected read-only join on the approved staging project found that exact actor in auth.users and in an active owner membership for the rental organization. The authorization timestamp is 2026-12-21T16:18:42.392577Z. The membership created_at and updated_at values are both 2026-11-21T03:38:17.375206Z. The current membership trigger refreshes updated_at on UPDATE; the one organization team-history event found is an unrelated invitation event. The corrected lookup found no current membership absence to explain: the earlier absence was caused by the query typo. No removal/deletion lifecycle event is indicated by the checked evidence. This strongly supports that the recorded actor was an active organization owner at authorization time.

The actor UUID is an Auth user UUID and the same value is organization_members.user_id; the database row links it to the rental's organization. The applicable public.rental_authorize_deposit_release contract checks manager-or-higher for authenticated users, performs app.billing_require_write for the organization, and stores auth.uid() as authorized_by. Current membership role/status plus pre-authorization timestamps support that the actor met the role floor. The specialist report of an active owner membership is consistent with the corrected actor/organization join; earlier contradictory “no match” results were based on mismatched transcriptions, not evidence of removal.

The earlier “no matching user/membership” result came from a UUID transcription error in the query predicate: it used an actor UUID containing “bac6” where the persisted actor contains “baac”. Conflicting specialist transcription also contributed. The corrected result is authoritative for persisted rows. It is **not** a complete event-sourced audit of all possible privileged/manual changes; historical role is strongly supported, not absolutely proven. There is no evidence the action was unauthorized. No record was modified or actor recreated.

Exact actor, organization, authorization and linked transaction identifiers are retained only in restricted files:

- E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-rnt-00043-actor-membership-correction-20261221.sql — SHA-256 eaa2e92e47770aee647f410876557eeaf43b0ca41747eb1993f7425b17a276b7.
- E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-rnt-00043-actor-membership-correction-20261221.json — SHA-256 3f00d57be8bd45547aa706806c859da87a164d99ae0b38cc879a157525fd228b.
- The earlier query/output with the mistyped predicate remains preserved. It is superseded only for actor-membership interpretation; its other financial reconciliation remains valid.

## 2. Deposit security finding consolidation

Findings were checked against the canonical December 19 security/deposit assessments and December 20 owner decision register, deployed C1 lineage, relevant migrations and current local integration chain. C2 is a descendant of C1 whose reported diff is closure-notice tests only; it did not remedy these deposit paths. Severity below distinguishes technical assessment from the older register priority.

| Finding | Current classification | Evidence / existing control | Smallest proposed package (not implemented) |
|---|---|---|---|
| **F1 — deposit_held_minor writable by direct staff update** | **Confirmed security/integrity defect; High** | R3 migration 20261217100000_mp026_dr_d_r3_customer_credit_intent.sql replaced app.guard_rental_derived_amounts() and no longer preserves the derived-held guard. Authenticated has column UPDATE privilege under the staff/billing rentals_update policy. app.rental_deposit_position() trusts the value for held amount and the ceilings used by release, refund and application. An isolated PGlite reproduction accepted a direct staff update. Payment-sync recomputation is reactive, not a guard. | New forward-only migration restoring a derived-held guard for authenticated INSERT/UPDATE and preserving narrowly defined trusted payment-sync writes. Assert trigger contract and test forged initial/update values, valid payment synchronization, refunds/releases/applications and concurrency in native PostgreSQL. Audit trusted GUC/caller paths before finalizing. |
| **F2 — public lead conversion creates zero deposit** | **Confirmed behavior; policy-dependent functional gap, not a security bypass** | public.convert_booking_lead in 20261203100500_public_booking_all_models.sql omits a deposit requirement/value and conversion persists default zero. After commitment, app.guard_rental_pricing_inputs() prevents ordinary deposit_minor changes; there is no supported amendment path. The owner register’s “fund with deposit package” is not approval of automatic/mandatory deposit policy. | Keep separate from integrity repair. No automatic deposit, hierarchy, collection gate or waiver rule until explicit commercial policy approval. Then compose all lead-conversion branches once with provenance and tests. |
| **F3 / INS — direct active-rental INSERT** | **Confirmed lifecycle bypass; Medium technical severity (register previously rated High)** | Staff have INSERT privilege under rentals_insert RLS. Lifecycle/pricing protections are UPDATE triggers, and the table has no equivalent active-status/handover consistency constraint for INSERT. A temporary isolated PGlite reproduction accepted a staff INSERT with status active and handover facts. Tenant/FK/date/maintenance/overlap constraints still apply but do not enforce checkout lifecycle. | Add narrow INSERT lifecycle validation preventing direct active/checked-out creation and forged handover facts while retaining legitimate reservation creation and authorized checkout. Audit all insert callers and trusted operation context. Test staff/direct/service paths, RLS, checkout, maintenance and rollback in native PostgreSQL. |

The existing supabase/tests/security-deposits.test.ts suite passes 1 file / 68 tests and covers several authorization, refund-reservation, transfer-link and settlement safeguards, but not F1 direct held-balance writes or F3 direct active insertion. A temporary targeted local review test ran 1 file / 2 tests and reproduced both cases; it was removed afterward. This was PGlite, not native PostgreSQL or hosted proof. Restricted summary: E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-deposit-security-local-regression-summary-20261221.txt, SHA-256 daf92cdd2ea8654886b15c18748f88cc79db6fabe1813554691f97ff5dc73aa.

Existing controls include manager/billing checks in deposit authorization, select-only client access to release rows, capped/paired deposit application, guarded transfer-link fields and refund reservation checks. They do not remove F1/F3 and depend in part on integrity of deposit_held_minor. No mutation-capable security probe was run on staging.

**Minimum implementation package:** one scoped forward-only deposit-integrity migration for F1 and F3 with native PostgreSQL concurrency/authorization regression tests and independent review. Keep F2 out until policy is settled. This directive did not authorize implementation.

## 3. PDF integrity classification

The application renders invoice and credit-note PDFs on demand from persisted immutable document snapshots: src/features/invoices/download.ts, src/features/invoices/invoice-pdf.tsx, and src/features/invoices/invoice-document.tsx. This flow has no persisted PDF binary path. The document component sets title/author but does not pin creation time; the installed React PDF renderer defaults creationDate to the current time. That makes metadata-driven binary variance plausible.

Owner reports repeated CRN-00036 downloads had equal extracted text and different binary hashes, and that the content was reviewed. The actual owner PDFs were not available in inspected repository/evidence paths, so their SHA-256, metadata, extracted text and pages could not be independently compared. No content drift was established; metadata variation is only a hypothesis.

Keep claims separate:

- **Financial snapshot immutability:** supported by persisted issued snapshots and existing document contracts/tests; current read-only checks show relevant values but are not a full historical audit trail.
- **Rendered content consistency:** owner reports equal extracted text for repeated CRN-00036 downloads; not independently verified from binary files here.
- **Binary immutability:** **not established**; differing hashes were reported. On-demand rendering plus variable creation metadata is plausible but unproven.
- **Visual acceptance:** owner-reviewed content is reported, but actual pages were unavailable for independent layout inspection. Owner review of the actual database-backed pages remains an acceptance item if required; no new rendering/storage policy is proposed.

No PDF persistence, versioning, storage, historical regeneration or binary-hash policy was introduced.

## 4. Core Rental UX backlog

### Confirmed replacement-warning defect

src/features/invoices/components/InvoicePositionNotice.tsx combines net invoiced amount with gross rental charges while labeling the difference as $48. This is a display inconsistency, not a backend arithmetic defect. Compare like-for-like and name the bases:

- Original gross invoice $528 → revised gross charges $576: **+$48**.
- Previous adjusted obligation $408 → revised adjusted obligation $456: **+$48**.
- Existing standalone concession remains $120 and is not the $48 charge amendment.

No implementation was authorized. Retain server settlement and replacement safeguards.

### Optional Products catalogue direction

Add to existing Core Rental UX planning: responsive three-column product catalogue; search and category filtering; compact cards; expandable price/tax detail; consistent quantity, price and action alignment; an individual Add action per product; collapsible catalogue; retain the custom-charge action. Preserve pricing basis, taxes, product commitment/reversal, protection lifecycle and invoice eligibility. No separate UX planning document was found; the existing proposed implementation plan and dependency map are the appropriate records.

Both UX items remain proposed, not implemented or owner-accepted. They do not change commercial policy.

## 5. Acceptance and programme status

- **C1 invoice authorization:** deployed at 2c4def5666582f2edd61794f0aa58e9091ddb796; operational restoration was previously verified with documented limits. The RNT-2026-00043 financial scenario passes. **Formal C1 acceptance remains pending.**
- **Deposit security:** F1 and F3/INS confirmed and require a separately authorized local remediation/certification package. F2 is policy-dependent and does not approve automatic/mandatory behavior.
- **PDF:** snapshot facts retained; binary immutability not established; owner files unavailable to this review.
- **Replacement notice:** confirmed moderate presentation defect; not fixed.
- **C2:** candidate 00a03c81ac2565f8363d1beee1282e151c090bde, certified but undeployed. No closure activation/purge.
- **Billing webhook:** separate high-severity package; historical 500s and projection consistency unresolved. No replay/mutation.
- **Marketing and Broker:** ON HOLD. **Production:** unauthorized.

### Minimum owner action

No repetition of the completed financial sequence is requested. For C1 formal acceptance, the owner should review the corrected actor disposition, decide whether the limited historical audit qualification is acceptable, review remaining F1/F3 risk and choose a separately authorized remediation priority, and complete any desired direct visual review of the database-backed PDFs. The owner should explicitly accept or hold C1 after those items. No new commercial deposit-policy decision is requested by this report.

### Recommended next bounded implementation package

Prepare a deposit-integrity-only candidate restoring the derived held-balance guard and preventing direct active-rental inserts, after explicit local implementation authorization. Exclude F2 commercial deposit behavior, Stripe webhook remediation, C2 deployment, the invoice-warning UI and the Optional Products catalogue UX. Keep each separately scoped and authorized.

## Evidence and limitations

- Raw rental/actor/transaction identifiers and query output remain outside Git under E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION; see MANIFEST.sha256.
- Corrected actor evidence supersedes the prior membership interpretation only; historical raw evidence remains preserved.
- The temporary local reproduction is PGlite, not a native PostgreSQL concurrency test.
- No fresh live migration parity or endpoint configuration recheck was authorized/performed in this reconciliation; C1 identity/inventory are the last reported release state.
- No owner-supplied PDF binaries were present in searched evidence paths.
- git diff --check and exact final branch/worktree status are reported in the assistant handback.
