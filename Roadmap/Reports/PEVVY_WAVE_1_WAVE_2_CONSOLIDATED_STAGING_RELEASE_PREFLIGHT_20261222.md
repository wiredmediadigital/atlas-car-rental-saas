# PEVVY Wave 1 + Wave 2 Consolidated Staging Release Preflight

**Date:** 2026-12-22  
**Disposition:** Read-only preflight prepared; **STOP before hosted mutation**.  
**Project:** `yeklucfthspvejlkffln`

## 1. Scope and release decision

This packet prepares separate Wave 1 and Wave 2 checkpoints. It does not authorize disabling APIs or webhooks, applying migrations, promoting a branch, deploying Edge Functions, modifying hosted records, or performing financial operations. Wave 2 requires a separate affirmative release authorization after Wave 1 has deployed and passed hosted verification. A failed or unverified Wave 1 checkpoint blocks Wave 2.

The existing dirty and untracked documentation in `E:\pevvy-master-integration` was preserved. No source, migration, test, branch, hosted configuration, or hosted record was changed in this preflight.

## 2. Current Git and CI identities

| Item | Read-only result | Status |
|---|---|---|
| Remote `staging` | `2c4def5666582f2edd61794f0aa58e9091ddb796` | Verified with `git ls-remote`; equals the supplied baseline |
| Wave 1 remote branch `codex/wave1-derived-amount-guard` | `476f6e1ab2cd1bfd436d03b000722ce2993398fa` | Verified |
| Wave 2 remote branch `integration/wave2-final-certification` | `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` | Verified; this is the actual candidate branch name |
| Wave 1 ancestry | Wave 1 candidate descends from staging baseline `2c4def…` | Verified locally |
| Wave 2 ancestry | Wave 2 candidate descends from Wave 1 candidate | Verified locally |
| Primary worktree | `integration/master-roadmap`, HEAD `213008b88c8447845655f89550d2a56c3f2c7d5f`; existing modified and untracked roadmap files | Preserved; not clean |
| Wave 2 worktree | `E:\pevvy-wave2-commercial-integrated`, branch `integration/wave2-final-certification`, HEAD equals Wave 2 candidate | No `git status --short` entries observed |

Exact-SHA GitHub Verify evidence:

- Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`: run [50955877998](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/50955877998), completed, conclusion `success`, head SHA matches. The workflow includes canonical suite shards, migration/concurrency replay, static checks and guarded build.
- Wave 2 `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`: run [51091730008](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51091730008), completed, conclusion `success`, head SHA matches. The workflow includes canonical inventory reconciliation, PostgreSQL concurrency/full migration replay, static checks and guarded build.

The certified reported inventories are W1 218 migrations and W2 229 migrations. W1's prior report records 304 canonical files / 6,237 tests, 9 PostgreSQL concurrency files / 75 tests, and a 222-file guarded artifact with SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935`. W2's final report records 311 files / 6,291 tests, 11 native PostgreSQL files / 86 tests, and a 226-file guarded artifact with content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`. These are CI/reports evidence, not claims of current hosted asset equivalence.

## 3. Live database preflight status

The live database migration ledger and live project configuration could **not** be queried in this environment. The Supabase CLI is unavailable, and no project link reference or authorized read-only database credential was present in the inspected worktree/process. Anonymous GET requests to `/rest/v1/` and `/auth/v1/settings` returned HTTP 401; without a publishable key these responses do not establish migration parity, schema exposure, signup settings, anonymous sign-in policy, RLS, grants, or database activity.

Accordingly, the following remain **NOT VERIFIED** and are hard pre-isolation gates:

- Live migration history is exactly 216 applied through `20261231100000`, with no pending, divergent, or remote-only entries.
- The live project link/control plane is exactly `yeklucfthspvejlkffln` (the public served app bundle independently references that project, but that does not prove CLI/database linkage).
- Live exposed schemas, Data API setting, Auth signup/anonymous settings, and private `app` schema protection.
- Current database activity, in-flight transactions, direct PostgreSQL/service-role writers, active Edge Function database paths, scheduler state, and competing releases.
- Current backup completion/suitability, named recovery operator, recovery constraints and restoration readiness.
- Current Stripe delivery/retry state and the need/effectiveness of a temporary endpoint isolation control.
- Current Hostinger branch/deployment controls and recovery readiness.

The last reported baseline and migration inventory in older reports are historical observations, not current substitutes. The current public site returns HTML with `noindex, nofollow, noarchive`; its served JavaScript references project `yeklucfthspvejlkffln`. `robots.txt` returns 200, disallows Googlebot, but allows other user agents. Therefore the page meta directives are observed, while blanket crawler exclusion is **not** established. This read-only HTTP check does not establish source SHA, deployment record, application authentication, API/schema settings, or full asset equivalence.

## 4. Candidate migration inventory and checksums

Candidate bytes were hashed from the integrated Wave 2 worktree. The same two Wave 1 migration files are present in its exact Wave 1 ancestor. These checksums identify local candidate files only; they do not prove which migrations are applied remotely.

### Wave 1 stage: expected two pending migrations from a 216-migration baseline

| Order | Migration | SHA-256 |
|---:|---|---|
| 1 | `20270101100000_wave1_deposit_integrity.sql` | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
| 2 | `20270102100000_wave1_nested_derived_guard.sql` | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |

Expected state after W1, contingent on verified starting parity and successful exact application: 218 applied migrations. Do not apply if the live baseline is not exactly 216 with only these two authorized versions pending.

### Wave 2 stage: expected eleven additional migrations after verified Wave 1 completion

| Order | Migration | SHA-256 |
|---:|---|---|
| 1 | `20270103100000_wave2_deposit_policy.sql` | `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B` |
| 2 | `20270104100000_wave2_customer_eligibility.sql` | `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB` |
| 3 | `20270105100000_wave2_phone_identity.sql` | `8AFA439446F5063D3771BC0B574E440B83EA0411D6EA29E4C71607D6363A8AB3` |
| 4 | `20270106100000_wave2_customer_phone_server_boundary.sql` | `1F5D1B6C83D1F2673101C63885C004A07FBB1C39E9982647AA9A44A7A9E50B4A` |
| 5 | `20270106150000_wave2_booking_lead_phone_boundary.sql` | `61D7E4E52113A1E0332AFBF59B702DC2A7D05274D3B93E56024E2CAA1868686C` |
| 6 | `20270107100000_wave2_booking_conversion.sql` | `79DC50E912263DA84B3D61CA93584B5398BF38C2C9D836D07F8278FA58726287` |
| 7 | `20270108100000_wave2_deposit_draft_guard_compatibility.sql` | `10C9613E2FB4B5642D316215653D5AEEC3D9F58F061CA045723FDDC4B984E714` |
| 8 | `20270109100000_wave2_public_booking_wrapper_contract.sql` | `92861FBDA7290B3E48EBDDF6C016C4A2D2F4FAA3D75C14558C30762B191BB04E` |
| 9 | `20270110100000_wave2_legacy_customer_import_policy.sql` | `17EDD5251D00112D834F76754FAC3A853694A1D9005FF81340113398528A54A4` |
| 10 | `20270111100000_wave2_eligibility_billing_gate.sql` | `F18D7FDE6C7149F9712C557D53688CE1B5DE97CCF1BBDF94929049131978CB8D` |
| 11 | `20270112100000_wave2_eligibility_closure_guard.sql` | `CB1D1447001E72710BCF33322C9D11AA4D060D1E47591915D36734FB658D5021` |

Expected state after both stages: 229 applied migrations, only if the independently verified post-W1 state is exactly 218 and those eleven files are the only authorized pending migrations. Wave 2 is not authorized by the Wave 1 gate.

## 5. Migration-first compatibility assessment

### Wave 1

Wave 1 adds the deposit/lifecycle and nested derived-amount guards, then promotes its matching application candidate. The migrations reuse existing lifecycle operations and were certified on the full disposable migration chain. No candidate source or migration mismatch was observed. Current hosted database structure and callers are not inspectable here, so live compatibility remains a pre-application and post-application gate. Keep the W1 maintenance/isolation window active until migration verification and exact W1 hosted application verification both pass.

### Wave 2

The Wave 2 migration-first interval is **not established as compatible with the currently served pre-Wave-2 frontend and Edge Functions**. Source inspection confirms material boundary changes:

- `20270105100000_wave2_phone_identity.sql` changes the customer insert policy to require `phone_e164`; `20270106100000_wave2_customer_phone_server_boundary.sql` revokes authenticated direct customer INSERT and introduces the trusted phone-identity operation. The current served app is not the Wave 2 candidate, so its customer-create callers must not be assumed compatible.
- `20270109100000_wave2_public_booking_wrapper_contract.sql` drops the old nine-argument `public.public_booking_create_lead` wrapper and requires the country-qualified eleven-argument service-only wrapper. The Wave 2 `public-booking` Edge Function is updated to call the new contract, but Hostinger frontend branch promotion does not itself deploy that Edge Function. The existing deployed Edge Function identity/current call signature was not independently observed. If it still calls the old wrapper, public booking can fail after this migration.
- Wave 2 also adds new eligibility and deposit checkout boundaries. Existing confirmed rentals and older callers require verification against the complete exact migration contract.

Before a Wave 2 authorization request is actionable, establish a coordinated compatible sequence for the frontend, database and affected Edge Functions. Do not apply the W2 migration set under a migration-first-only plan that leaves old callers active. Candidate CI success is not hosted compatibility evidence. This is a release-sequencing blocker, not an assertion that the candidate itself failed certification.

## 6. Recovery, isolation and restoration plan for later authorization

### Pre-isolation gates (each stage)

1. Reconfirm stage-specific exact candidate, branch, CI SHA, migration bytes/checksums, ancestry, current staging SHA and live ordered migration ledger.
2. Obtain current owner Dashboard evidence for suitable completed physical backup, named recovery operator, recovery method/limitations and release-specific readiness. Older owner attestations are not current proof. No restore, project creation or expenditure is included.
3. Confirm no competing release, live transaction, direct database/service-role writer, scheduler or external writer. Record which checks are independently observed and which remain owner attestations.
4. Check Stripe test endpoint delivery/retry state in Stripe's delivery surface. Database webhook rows alone are insufficient. If isolation is required, use only an explicitly authorized endpoint control; record actual times and the possible missed-event interval, and do not replay events.
5. Confirm Hostinger staging branch, auto-deployment, recovery controls and current deployment identity from current owner Dashboard evidence.
6. Record current Data API/Auth/schema settings before any owner-operated change. Keep production excluded.

### Controlled stage window (only after a separate affirmative stage-specific release authorization)

1. Owner disables and saves Data API for the approved staging project only; independently confirm the disabled response by a safe read-only request. Preserve the agreed public-only schema exposure and disabled signup/anonymous sign-in.
2. Apply the approved stage's isolation controls (including any Stripe webhook isolation only where authorized). Verify effective controls; do not rely on owner assertion or database activity alone.
3. Drain for more than 400 seconds with interval database activity/transaction checks. The previous 431-second drain is historical and cannot be reused. Edge invocation logs remain unavailable unless current access changes.
4. Immediately recheck project, source, migration list/checksum, backup readiness and active writer gates. Apply only the exact authorized ordered migrations through the established canonical procedure. Stop on any unexpected ledger or schema result.
5. Independently inspect effective functions, grants, RLS, tenant/role/billing checks, financial invariants and migration parity.
6. Promote only the exact authorized frontend by non-force fast-forward. Verify deployment record and fresh served assets; HTTP 200 alone is insufficient. Wave 2 must additionally verify affected Edge Function compatibility/deployment under its separately authorized plan.
7. Remove only controls created for the release and verify unrelated policies/settings remain intact. Ask the owner to restore Data API and any separately isolated webhook. Independently verify normal API access, expected anonymous denial, public booking, Auth restrictions, indexing and final migration/source identity.

### Stop/recovery conditions

Stop before applying migrations if source/checksum, project, live inventory, backup/recovery, writer, scheduler, Stripe or isolation evidence fails. If the database has changed but compatible application/Edge Function verification has not passed, maintain effective isolation and report actual state. Do not use frontend rollback as database rollback; no destructive migration rollback, history repair, production recovery or historical financial rewriting is allowed. Recovery remains a separately approved forward path or owner-operated, separately named staging recovery project. Keep E5 final purge disabled and do not activate closure schedules or operations.

## 7. Owner-controlled execution checklist and approval boundaries

The following are current release-window confirmations, not requests to repeat settled commercial policies:

- [ ] Named recovery operator confirms role/responsibilities for this window.
- [ ] Current completed backup and suitability; separate-project recovery readiness, limitations and any cost; no recovery project is created.
- [ ] Hostinger staging branch/deployment/recovery controls confirmed for this window.
- [ ] Stripe sandbox endpoint state/retry delivery checked in Stripe Dashboard; no active test; any temporary endpoint disablement expressly authorized.
- [ ] Competing direct writers, schedulers and external service-role writers ruled out or controlled.
- [ ] Current Data API, exposed schemas, signup and anonymous-sign-in settings recorded.
- [ ] For Wave 1 only, separately authorize Data API isolation and exact W1 migration + source promotion after all W1 gates pass.
- [ ] Wave 1 post-migration and hosted compatibility verified; otherwise **STOP—do not enter Wave 2**.
- [ ] Resolve Wave 2 frontend/database/Edge Function migration-first sequencing and verify current deployed Edge Function call contracts.
- [ ] For Wave 2 only, separately authorize its exact migration + compatible frontend/Edge deployment sequence after a fresh W2 preflight. No inference from W1 authorization.

No Dashboard action is requested or authorized by this packet itself.

## 8. Batched authenticated UAT checklist

Use the existing `PEVVY_WAVE_1_STAGING_RELEASE_REPORT_20261221.md` and `PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md`. Record actor/role, synthetic tenant, result, exact displayed messages/amounts and screenshots. Do not repeat accepted C1 financial UAT absent a specific regression.

### Wave 1 (after separate W1 release; complete before W2 checkpoint)

- Responsive Optional Products catalogue: desktop/tablet/mobile, search and category filter, quantity where applicable, product details/tax, individual Add and custom-charge behavior.
- Invoice replacement warning compares equivalent gross values and gives the correct delta.
- Four-stage Rental Details indicator is advisory; progress reflects authoritative records and physical return remains independent of settlement.
- Deposit integrity: legitimate authorized collect/apply/release/refund flows work; direct unauthorized derived amount/lifecycle writes remain refused; tenant/role isolation and atomic rollback hold.
- Normal reservation/preparation/checkout/return flows and customer/rental regression checks.
- PDF and financial history remain intact for established C1 scenarios; only repeat exact scenarios affected by an identified regression.

### Wave 2 (only after separate W2 release and compatible function sequence)

- Deposit default including zero, freeze at reservation, no retroactive default changes, currently available funds, reasoned adjustment/waiver role boundary and checkout enforcement.
- Eligibility states, confidential reason access, transition/reinstatement roles, restricted approval, DNR refusal for hirer/additional driver, reassignment, and no cancellation/block of existing obligations.
- Country selector/E.164 validation, ambiguous match review, existing customer reuse and recorded different-person decision.
- Public request privacy/noncommitment and booking conversion: availability/pricing/customer eligibility/deposit checks, duplicate and concurrency refusal, correct tax behavior.
- Expenses Category/Allocation/Supplier breakdown, reporting period, filtering/reset, responsive layout, imports/exports and existing Record a cost behavior.
- Confirm C1 invoice/payment/deposit regression and ensure no account closure/purge was executed. E5 retains fail-closed behavior when retention/hold disposition is not established.

Wave 2 authenticated integrated browser acceptance is not present in current local evidence; it remains an owner UAT requirement. Candidate-level automated certification does not establish hosted acceptance.

## 9. Exact preflight disposition

**Git and CI candidate identities: PASS.** **Current public site identity and page indexing meta: PARTIAL PASS.** **Live migration parity, backup/recovery, active writers/schedulers, current Stripe state, Hostinger control-plane state, Data API/Auth/schema exposure and current deployed function inventory: NOT VERIFIED.** **Wave 2 migration-first compatibility with currently deployed application/Edge Functions: NOT ESTABLISHED; a concrete public-booking RPC signature transition needs coordinated sequencing.**

No hosted operation occurred. The minimum next executable action is to obtain current authorized read-only live ledger and Dashboard evidence to complete the W1 release preflight; separately, establish a compatible W2 Edge Function/database/frontend rollout order before requesting W2 release authorization.
