# PEVVY Wave 2 Final Integration and Certification Report — 2026-12-22

## Current disposition

**Wave 2 local implementation and automated technical certification: PASS on exact candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`, GitHub Verify `51091730008`. Authenticated integrated browser acceptance: NOT VERIFIED because the local Docker engine is unavailable.** No staging or production deployment is authorized by the Wave 2 directive. Account closure remains manual-only; no closure schedule, purge operation, Edge Function or hosted mutation was activated. Marketing and Broker remain ON HOLD. C1 financial UAT evidence is preserved, but C1 formal owner acceptance remains pending.

## Exact candidate and lineage

- Worktree: `E:\pevvy-wave2-commercial-integrated`
- Branch: `integration/wave2-final-certification`
- Candidate SHA: `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`
- Dedicated remote candidate branch: `origin/integration/wave2-final-certification` (remote readback matched the candidate)
- Corrected Wave 1 ancestor: `476f6e1ab2cd1bfd436d03b000722ce2993398fa`
- Commercial implementation ancestor: `c47e81e4d20e19110690926fe414c5ef25eee398`
- Expenses implementation ancestor: `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`
- Exact-SHA GitHub Verify: [run `51091730008`](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51091730008), head SHA `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`, success.
- Native CI found three concurrency fixture issues, not a confirmed runtime defect: two test customers were inserted while authenticated (direct inserts are intentionally denied), and checkout calls used `now()` before future 2029 scheduled starts (correctly invoking the early-handover amendment gate). The lock-race case now creates a $20,000 requirement and $10,000 release so it exercises deposit sufficiency after commit. These are test-only corrections; no runtime source or migration changed.

The integrated candidate contains the approved W2-D automatic deposit policy; W2-E customer eligibility and DNR; W2-I phone/identity; W2-P public request and staff conversion; W2-G eligibility data governance; E5 final purge classification; and the Expenses breakdown dashboard. The corrected Wave 1 deposit integrity and nested derived-amount guard are ancestors.

## E5 owner decision and implementation

The owner approved permanent deletion during authorized final agency purge for exactly:

- `customer_eligibility_commitment_approvals`
- `customer_eligibility_events`
- `customer_identity_decisions`

This supersedes the previous deferred status for these three tables only. Records remain during ordinary operations, suspension, subscription cancellation, customer archiving, closure initiation and the closure recovery period. No purge was run.

Migration `20270112100000_wave2_eligibility_closure_guard.sql` registers the three tables in dependency-safe order and adds fail-closed checks to both closure claim/preflight and the direct purge-data path before side effects. The migration is forward-only and was not rewritten. Independent security review of the exact candidate found no changed purge bypass or loss of the reviewed safeguards. The review confirmed purge remains fail-closed when an E5 record exists because there is no enforceable legal-retention/hold model in the current architecture. No jurisdictional retention period was invented; final purge of agencies with these records remains blocked until an applicable hold/retention outcome can be established.

## Migration inventory

The integrated candidate contains 229 ordered migrations: 218 corrected Wave 1 baseline migrations, 10 commercial migrations and one E5 migration. Wave 2 adds no Expenses schema migration. Ordered complete-chain replay outcome is recorded after exact-SHA Verify completion.

| Migration | SHA-256 |
|---|---|
| `20270101100000_wave1_deposit_integrity.sql` | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
| `20270102100000_wave1_nested_derived_guard.sql` | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |
| `20270103100000_wave2_deposit_policy.sql` | `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B` |
| `20270104100000_wave2_customer_eligibility.sql` | `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB` |
| `20270105100000_wave2_phone_identity.sql` | `8AFA439446F5063D3771BC0B574E440B83EA0411D6EA29E4C71607D6363A8AB3` |
| `20270106100000_wave2_customer_phone_server_boundary.sql` | `1F5D1B6C83D1F2673101C63885C004A07FBB1C39E9982647AA9A44A7A9E50B4A` |
| `20270106150000_wave2_booking_lead_phone_boundary.sql` | `61D7E4E52113A1E0332AFBF59B702DC2A7D05274D3B93E56024E2CAA1868686C` |
| `20270107100000_wave2_booking_conversion.sql` | `79DC50E912263DA84B3D61CA93584B5398BF38C2C9D836D07F8278FA58726287` |
| `20270108100000_wave2_deposit_draft_guard_compatibility.sql` | `10C9613E2FB4B5642D316215653D5AEEC3D9F58F061CA045723FDDC4B984E714` |
| `20270109100000_wave2_public_booking_wrapper_contract.sql` | `92861FBDA7290B3E48EBDDF6C016C4A2D2F4FAA3D75C14558C30762B191BB04E` |
| `20270110100000_wave2_legacy_customer_import_policy.sql` | `17EDD5251D00112D834F76754FAC3A853694A1D9005FF81340113398528A54A4` |
| `20270111100000_wave2_eligibility_billing_gate.sql` | `F18D7FDE6C7149F9712C557D53688CE1B5DE97CCF1BBDF94929049131978CB8D` |
| `20270112100000_wave2_eligibility_closure_guard.sql` | `CB1D1447001E72710BCF33322C9D11AA4D060D1E47591915D36734FB658D5021` |

The `B938…` checksum is the integrated candidate's exact migration bytes/Git content. A prior isolated Wave 1 working copy had mixed line endings and raw-file SHA `EA094D…`; that was a distinct raw representation and not the candidate migration blob. Do not interchange the values.

## Implementation and regression evidence

### Commercial packages

- **Deposits:** agency-level default including valid zero; freeze at reservation confirmation; existing confirmed reservations are unchanged by settings; conversion applies the default; checkout uses currently available held funds, excluding pending release/applied/refunded amounts; reasoned manager+ adjustments; separate deposit liability and rental settlement.
- **Eligibility/DNR:** agency-scoped states and role controls; explicit audited transition and reinstatement; hirer and additional-driver enforcement at commitment; restricted approvals bound to the commitment; existing confirmed obligations remain fulfillable; confidential reasons have management-scoped access and export protection.
- **Phone/identity:** country-qualified phone validation and E.164 for applicable new records; raw legacy import compatibility without invented codes; tenant-scoped match review and persisted different-person decisions.
- **Public booking/conversion:** public requests remain noncommitting leads and do not disclose eligibility details; one integrated conversion contract revalidates customer identity, eligibility, availability, pricing and deposits, preserving duplicate/concurrency protections and legacy wrapper compatibility.
- **E5:** listed above; no retention policy beyond the owner-approved deletion classification was invented.

### Expenses

The existing Record a cost form, expense details, suppliers/categories, tax/allocation, receipts, register search/filter/sort, and import/export remain in place. The dashboard has a collapsible Expense breakdown with Category, Allocation and Supplier views, ranked amount/share bars, totals and period, currency-separated groups, register filtering and reset. No new expense calculations, schema or recurring-expense behavior was added.

Seven synthetic responsive states are preserved at `E:\pevvy-wave2-expenses-corrected\\e2e-artifacts\\expenses-breakdown\\`: populated desktop, tablet, mobile, 200% zoom, and single-expense desktop, tablet and mobile. The populated and single fixtures reconcile to $2,480 and $1,285 respectively. The reviewer inspected the Expenses implementation and found the panel collapse/reopen behavior, accessible state, breakdown tabs, filtering/reset and currency separation present. The final candidate changed no Expenses files from the reviewed Expenses commit.

| Screenshot | Bytes | SHA-256 |
|---|---:|---|
| `populated-desktop.png` | 27,380 | `954E21C9F29AA626F1D4ABBD83B1D8DF084276EF43272EB88FFCC6BDB92E7F11` |
| `populated-tablet.png` | 27,740 | `9F333CDF2EFBA40A78047D2D49F05F873B3F22B4828BA88D00274587A20DFD6B` |
| `populated-mobile.png` | 27,397 | `9E0DEF090590332390B3728E9EB93D6F536851F9356D7D09F03E3B49DF77336E` |
| `populated-zoom-200.png` | 26,877 | `D55099EE67D5C0621E475AF6AFD75687A72C529D29916D98347C5F92AFBA2ED4` |
| `single-desktop.png` | 22,012 | `4AC94D2D703502A1A5824F0EC8B03BD87351745496C5F361B6BB622C0A673D2F` |
| `single-tablet.png` | 23,470 | `03FA58D8D6EF441964E74C0ED9614AC8EE29D8730C79BDD3C04CE46A69059C7E` |
| `single-mobile.png` | 22,017 | `58787C403BD5CE61492394E4649E31DFFEA139A93B0DA725E4BCC6FADB96B929` |

The local Docker daemon is unavailable (`npipe:////./pipe/dockerDesktopLinuxEngine` does not exist). Therefore authenticated integrated browser verification for commercial workflows could not be run in this local environment. Component and API contract tests are supporting evidence only; they do not substitute for authenticated integrated acceptance. Use synthetic staging owner UAT after a separately authorized release.

### Exact candidate certification

| Gate | Outcome |
|---|---|
| Canonical suite and inventory guard | PASS — 311/311 files, 6,291/6,291 tests; all 6 shards reconciled, zero failed, pending or todo. |
| Full disposable migration replay | PASS — complete 229-migration chain on native PostgreSQL in the isolated GitHub Verify runner. |
| Native PostgreSQL concurrency/security | PASS — 11/11 files, 86/86 tests. |
| TypeScript and ESLint | PASS — repository static-analysis job passed. |
| Formatting and whitespace | PASS — Prettier/QA formatting and whitespace gate passed. |
| Guarded staging build | PASS — 226 files; artifact content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`; manifest identifies staging mode and project `yeklucfthspvejlkffln`. |
| Exact-SHA GitHub Verify | PASS — run `51091730008`, exact head `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`. |
| Independent E5 and Expenses review | Passed for the implementation scope; exact final SHA comparison confirmed no runtime/migration/Expenses changes after their reviewed source, with only test-fixture corrections and canonical test baseline changes. |

The final exact-SHA results replace historical interim failure counts in the earlier report; those earlier results remain preserved as history. Exact run `51086452783` exposed three fixture failures (authenticated fixture inserts and future scheduled starts passed as `now()`); `51088496529` exposed a stale cross-tenant error-text/state assertion. Final test-only corrections seed through the disposable privileged fixture session, restore authenticated actors for tested operations, use scheduled on-time checkout timestamps, assert SQLSTATE `42501`, and verify both tenant records remain unchanged. The final run passed. PGlite is supplementary and is not used as a substitute for native PostgreSQL evidence.

Remote CI evidence is retained outside Git at `E:\pevvy-ci-wave2-51091730008`, including six shard reports, inventory reconciliation, and the guarded build manifest.

## Billing webhook workstream (separate candidate)

Candidate `e991a52e42087e41b0051731d1da61f8705f0779` remains independent. Existing focused evidence is 11 files/346 passing tests. Historical staging HTTP 500 root cause is unverified; local evidence identifies possible claim, apply, finish and failure-ledger error paths. No historical events were replayed, no hosted billing records were mutated and no function was deployed. Defensive testing does not establish historical incident resolution. This package requires separate release authorization.

## Wave 1 release readiness (separate Track A)

Corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed exact-SHA GitHub Verify run `50955877998`. Its staging release remains held: the run does not verify the current live migration inventory, backup/recovery state, external/direct writers, scheduler state, Stripe isolation, or current Hostinger release controls. The remote staging baseline remains the last independently read `2c4def5666582f2edd61794f0aa58e9091ddb796`. The two Wave 1 migrations are documented in the Wave 1 release report. Do not enter isolation or promote without fresh owner release authorization and passing live gates.

## Release boundary and next owner actions

1. Wave 1: provide fresh exact-candidate release authorization after a current read-only staging preflight and consolidated owner Dashboard controls. No isolation or promotion is authorized now.
2. Wave 2: separate owner authorization is required for a controlled staging release, database migrations and hosted frontend promotion. No current deployment authorization is implied by policy approval or CI certification.
3. Authenticated synthetic staging UAT remains required for deposits, eligibility/DNR, phone/identity, lead conversion, Expenses and applicable operational lifecycle behavior.
4. E5 purge stays unexecuted. Before an agency with E5 records can be purged, establish whether a legal retention obligation/hold applies under the applicable process; if not resolvable with existing architecture, retain fail-closed behavior and obtain a separate policy/architecture decision.
5. Billing webhook remediation remains a separate high-severity release package.

No production operation, staging migration, account closure activation/purge, Stripe replay/configuration change, hosted billing mutation, Edge Function deployment, Marketing or Broker action occurred as part of this Wave 2 candidate work.

### Wave 1 consolidated release authorization packet (prepared; not submitted)

Candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` is exact-SHA certified by run `50955877998`; the proposed transition is from the verified baseline only after fresh preflight to exactly the two ordered migration blobs above. The known remote staging SHA remains `2c4def5666582f2edd61794f0aa58e9091ddb796`. A fresh release request must be paired with current evidence for remote parity, the approved project, all migration inventory/checksum facts, latest suitable backup/recovery readiness, active direct/service-role writers, external Edge/webhook/scheduler writers, Stripe delivery/isolation need, Hostinger branch/deployment/recovery controls, and the original Data API/Auth settings. Existing old dashboard attestations and drain durations are not current proof.

Required owner-controlled actions during the eventual approved window: confirm the current recovery operator and suitable backup; confirm current Hostinger recovery controls; confirm current writer/scheduler and Stripe delivery state and perform any specifically approved endpoint isolation; preserve the recorded Auth restrictions and public-only schema exposure; then, only after all pre-isolation gates pass, save Data API OFF and confirm. No action is requested now because fresh live migration/recovery/writer evidence is incomplete. The exact source and migration identities must be repeated in any future explicit release authorization. Do not migrate or promote under this readiness packet.

## 2026-12-22 — dependency-hardened Wave 2 recertification

Supersedes the prior candidate SHA as the current certified Wave 2 source while preserving its history. Final candidate `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57` (`codex/dependency-security-wave2`) merges the original certified Wave 2 lineage `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` and hardened Wave 1 lineage `b111b7b1a5230f7c7219eebb3d966f2d11191858`. Exact-SHA Verify run `51186159954` passed all gates.

The final candidate has 312/312 test files and 6,296/6,296 tests, 11/11 native PostgreSQL files and 86/86 tests, and replays all 229 migrations. All migration blobs match the preserved Wave 2 candidate. The guarded staging build passed for `yeklucfthspvejlkffln` with 226 files and content SHA-256 `cb8c89df5d21838fd078439d519c6e5415e234196b787d249f7777dfcb4de46e`. Full and production npm audits report zero findings. The candidate retains all approved commercial, E5 and Expenses work and the new BrowserRouter regression file. It is not deployed or owner accepted; no Wave 2 deployment, account closure, purge or hosted mutation is authorized.
