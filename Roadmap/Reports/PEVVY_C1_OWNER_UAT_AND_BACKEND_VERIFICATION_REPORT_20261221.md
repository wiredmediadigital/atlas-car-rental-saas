# C1 Owner Financial UAT and Backend Verification

**Verification date:** 2026-12-21
**Scope:** Read-only staging verification and documentation. No hosted financial mutation, migration, source change, deployment, event replay, production access, C2 activation or billing remediation was performed.

## Disposition

The owner completed the planned authenticated C1 financial frontend sequence for `RNT-2026-00043`. Independent read-only database evidence reconciles the main document, concession, payment, deposit and final-balance results. The current staging source and migration inventory match the reported C1 release.

This is **not formal C1 acceptance or closure**. The actor membership discrepancy below is superseded by the dated correction at the end of this report. Known deposit authorization/integrity findings remain open; PDF content was owner-reviewed, but binary immutability and independent rendered-page comparison are not established; and the replacement warning presents a confirmed mixed-basis comparison. The owner must still explicitly accept C1 after remaining security criteria and evidence gaps are resolved or explicitly dispositioned.

## Owner UAT and backend reconciliation

Amounts below are USD. “Owner observed” is from the authenticated UI/PDF evidence supplied for the test. “Backend” is from linked staging `SELECT` queries and existing source/tests; no mutating RPC was called.

| Stage | Owner-observed result | Read-only backend reconciliation | Result |
|---|---|---|---|
| Rental and tenant | `RNT-2026-00043`; “Pevvy QA Tenant A” | Rental row and organization name match; exact UUIDs are in restricted evidence only. Actor identity is recorded on transactions. | Pass for tenant mapping; actor role-at-action is qualified below. |
| Original invoice | `INV-00054`: $440 net + $88 VAT = $528 gross | Invoice snapshot is issued with the same amounts and original tax facts. | Pass current snapshot; historical immutability is not proven by current state alone. |
| Standalone concession | `CRN-00036`: $100 net + $20 VAT = $120; adjusted obligation $408 | Provenance is `standalone_customer`, reduces obligation, $120. Original-line allocation uses original hire line and tax attribution. | Pass; obligation reduction is persisted once. |
| Charge change | Vehicle Collection: $40 net + $8 VAT = $48; revised gross rental charges $576 | Replacement snapshot includes $440 base hire and $40 extras, $96 tax, $576 total. The base-only subtotal `$440` plus `$40` extras explains the apparent subtotal difference. | Pass; no missing $40 charge. |
| Replacement | `CRN-00037` $340 + $68 = $408; replacement `INV-00055` $480 + $96 = $576; concession carried once; adjusted obligation $456 | CRN-00037 provenance is `invoice_replacement`, does not reduce obligation, and allocates the remaining original-line amount. INV-00054 is fully credited; INV-00055 has $120 carried concession and rental-payment settlement $456/$0 due. | Pass for this lifecycle. Exactly one live collectible invoice is observed. General one-live enforcement is supported by the RPC invariant and certified tests. |
| Rental payment/refund | Cash receipt `$500`; separate cash refund `$44`; net $456; no overpayment or due | One nonvoid inbound rental transaction +$500 and one nonvoid outbound rental transaction −$44; rental-purpose classification; persisted paid amount $456 and balance $0. | Pass. Original payment and refund remain separate. |
| Deposit | Cash collection `$300` with agreed deposit `$0`; separate cash return `$300`; final held $0 | One inbound and one outbound deposit-purpose transaction, separate from rental-charge settlement. One $300 authorization is settled and linked to refund; no cancellation or open authorization remains. Deposit position: collected $300, refunded $300, applied $0, held $0, pending $0. | Pass for recorded lifecycle. Collection despite zero agreed amount is observed behavior, not approval of mandatory deposit policy. |
| Final state | Reserved; Paid; charges $576; concession $120; obligation and net payments $456; due/credit/deposit held $0; VAT $96 | Rental row and invoice ledger reconcile to the same state. | Pass for current values. |
| Document access | Four documents accessible | Four issued document rows are present. | Pass for persisted records; independent PDF render/binary review remains qualified below. |

The replacement invoice snapshot's base subtotal is `$440` because it separately records `$40` as extras. Full net is `$480`, tax `$96`, gross `$576`. This is not an arithmetic defect.

### Persisted timing

The linked database stores separate `paid_at`, row `created_at`, release `authorized_at` and `settled_at` values. The deposit refund row's `created_at` equals the release's `settled_at`; `paid_at` is earlier. This explains the UI's different Money-history and authorization-completion times. No timezone is inferred from screenshots. Exact timestamps and IDs are in restricted query evidence.

### Actor authorization evidence — historical section superseded by correction below

The organization row maps to “Pevvy QA Tenant A”. The persisted transaction and release rows name one actor UUID. An earlier query returned no matching Auth or membership row, and specialist findings appeared to conflict. This initial interpretation was later found to use a mistyped UUID in the lookup predicate. See the correction below. The older paragraph is retained as historical evidence and is not the current conclusion.

## Backend safeguards and release identity

- The linked C1 release worktree is `E:\pevvy-followon`, branch `integration/invoice-hardening`, at C1 source `2c4def5666582f2edd61794f0aa58e9091ddb796`. Authenticated `origin/staging` readback matched that exact SHA during this verification.
- Project-scoped migration listing: 216 local/remote matches; zero pending, remote-only or divergent; latest `20261231100000`.
- Live `app.assign_invoice_number` readback: owner `postgres`; `SECURITY DEFINER`; pinned empty search path; execute for `authenticated`; no `anon` or `PUBLIC` execute; tenant staff-role and billing-write guards present. This matches the C1 migration and certified authorization test contract.
- Existing invoice issue/replacement RPC and certified `payment-reconciliation.test.ts` one-live-invoice tests enforce refusal before a second live invoice. Owner UI UAT also observed duplicate issuance prevention. No mutation refusal was probed on staging.
- Existing payment void and deposit release constraints are in the source/migration chain and covered by tests; the tested records show dependent refund and settled authorization state. This read-only verification does not prove all historical mutations or all deposit security findings are resolved.
- Inspected references: `supabase/migrations/20261231100000_invoice_number_authorization.sql`, `supabase/migrations/20261203100100_payment_reconciliation.sql`, `supabase/migrations/20261212150000_mp026_dr_c1_credit_allocation.sql`, `supabase/migrations/20261129100100_security_deposit_operations.sql`, `supabase/migrations/20261220100000_deposit_release_settlement_integrity.sql`, `supabase/tests/invoice-number-authorization.test.ts`, `supabase/tests/payment-reconciliation.test.ts`, `supabase/tests/security-deposits.test.ts`, and `src/features/invoices/components/InvoicePositionNotice.tsx`.
- Current REST/Auth exposure checks were not independently reissued in this pass because the served frontend bundle did not expose its public project configuration for a safe-key probe. The latest same-day operational evidence in the C1 release record independently verified public-only REST exposure, `app` and `graphql_public` rejection, signup disabled and anonymous sign-in disabled. Treat those as latest recorded release checks, not newly repeated checks in this UAT pass.

## Presentation finding: replacement warning compares unlike bases

The owner saw “Net invoiced amount after credits: $408”, “current gross rental charges: $576”, and “difference: $48”. The displayed operands differ by `$168`. The `$48` is correct only on equivalent bases: current gross charges `$576` minus original invoice gross `$528`, or adjusted obligation `$456` minus prior adjusted obligation `$408`. The server's replacement position calculation and persisted invoice/settlement values reconcile correctly. Root cause is presentational: `InvoicePositionNotice.tsx` renders `net_invoiced_minor`, `rental_total_minor`, and `difference_minor` in one sentence; existing component test codifies this mixed-basis wording. Severity: moderate clarity/auditability issue, no demonstrated financial calculation defect. No fix was authorized or made.

## Evidence register

Restricted raw identifiers and query evidence are outside Git:

- `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-rnt-00043-readonly-verification-20261221.sql` — read-only query, SHA-256 `19d08acb0e31f03f54e16a437429ca8df097e185f467245c0c782622507e2f53`.
- `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-rnt-00043-readonly-verification-20261221.json` — raw query output, SHA-256 `a557f241e7519325288b6840f1bca2c388faedcb04caf66dbb97f01b3f9f4bb9`.
- `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\c1-rnt-00043-verification-summary-20261221.txt` — redacted reconciliation summary, SHA-256 `34dfb038a24cd38607a0840e3288806c5aa0b40313b3f3d0bad13748c43e90b9`.
- Existing release evidence and SHA-256 manifest remain in the same directory. All three new file hashes are appended to `MANIFEST.sha256` and re-read against the file hashes.

No owner-supplied PDF file was found in the inspected local evidence directory. The owner reports reviewing extracted PDF content and confirming document access. Different binary hashes across repeated CRN-00036 downloads mean byte-for-byte PDF immutability is not established; unchanged text/current snapshot is not substitute for binary proof. Fresh database-backed rendered-PDF review remains outstanding.

## Acceptance gaps retained

1. Actor discrepancy corrected: active owner membership is strongly supported by the corrected persisted actor-to-Auth/membership join; the limitation is that this is not a complete event-sourced historical audit.
2. Complete applicable outstanding deposit authorization/integrity security acceptance. Do not downgrade known deposit vulnerabilities based on this successful lifecycle.
3. Keep mandatory deposit policy and checkout enforcement separate; zero agreed deposit yet permitted collection is an observation, not a new rule.
4. Keep staging Stripe webhook failures high severity and separate. Endpoint disable/restore timestamps remain unavailable; no historical event replay or billing mutation occurred. Stripe-to-Pevvy consistency is not established by this rental UAT.
5. Obtain actual generated, database-backed PDF inspection and reconcile differing binary checksums for repeated credit-note downloads.
6. Complete ordinary rental, customer and public-booking regression acceptance and remaining C1 security acceptance criteria.
7. Correct the mixed-basis replacement warning only under separate implementation authorization.

## C1 disposition and next bounded work

The owner UAT financial workflow is reconciled against read-only database values. **C1 is not formally accepted or closed.** The remaining bounded work is disposition of confirmed deposit/security findings, PDF/document evidence, the replacement-warning presentation defect, and explicit owner acceptance. C2 `00a03c81ac2565f8363d1beee1282e151c090bde` remains integrated/certified only and is not deployed. Marketing/Broker remain on hold; production remains unauthorized.

No staging rows were changed. No mutation-capable RPC was called. No migration, source, deployment, webhook, C2 or production operation was performed.

## 2026-12-21 correction — actor membership and deposit findings

The earlier empty-match result was caused by an actor UUID transcription error in the query. The persisted deposit release actor and payment actor are identical; the corrected exact read-only query found the actor in Auth and an active owner membership in the same organization. Membership creation and last-update timestamps predate authorization. The team-history record found is unrelated to a role change. This strongly supports owner authorization at the time but is not a complete event-sourced audit trail. The operation is not classified as unauthorized. Exact identifiers remain in restricted evidence; the corrected SQL and JSON are checksum-listed in the restricted manifest. The mistaken original result remains preserved and is superseded only for actor-membership interpretation.

The full reconciliation report, including F1/F2/F3/INS classification, local regression evidence, PDF limitations, and UX backlog, is PEVVY_C1_FINAL_ACCEPTANCE_RECONCILIATION_REPORT_20261221.md. F1 (derived held balance direct write) and F3/INS (direct active rental INSERT) are confirmed technical defects; F2 (zero deposit on public lead conversion) is a policy-dependent functional gap, not a security bypass. These findings are not resolved by this successful owner UAT.
